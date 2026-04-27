/**
 * Authentication Routes
 * Includes MFA support, strong password policy, and enhanced security
 */

import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { query } from '../db/connection.js';
import { requireAuth } from '../middleware/auth.js';
import { loginLimiter, mfaLimiter, passwordChangeLimiter, otpEmailLimiter } from '../middleware/rateLimit.js';
import { validate, schemas, calculatePasswordStrength } from '../middleware/validation.js';
import { getClientIP } from '../middleware/security.js';
import { emailService } from '../services/email.service.js';
import { generateTOTPSecret, verifyAndEnableTOTP, verifyTOTP, disableTOTP } from '../services/totp.service.js';
import type { User, SafeUser } from '../types/index.js';

const router = Router();

// Session types are declared in types/index.ts

interface MFASettings {
  mfa_enabled: boolean;
  mfa_type: 'email_otp' | 'totp';
}

/**
 * Check if user has MFA enabled
 */
async function getUserMFASettings(userId: number): Promise<MFASettings | null> {
  const result = await query<MFASettings>(
    `SELECT mfa_enabled, mfa_type FROM user_mfa WHERE user_id = $1`,
    [userId]
  );
  return result.rows.length > 0 ? result.rows[0] : null;
}

/**
 * POST /api/auth/login
 * Authenticate user and create session (with MFA support)
 */
router.post('/login', loginLimiter, validate(schemas.login), async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, mfaCode } = req.body;
    const clientIP = getClientIP(req);

    // Find user
    const result = await query<User>(
      'SELECT * FROM users WHERE email = $1',
      [email]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const user = result.rows[0];

    // Verify password
    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    // Check MFA settings
    const mfaSettings = await getUserMFASettings(user.id);

    if (mfaSettings?.mfa_enabled) {
      // MFA is enabled
      if (!mfaCode) {
        // No MFA code provided - send OTP and return pending status
        if (mfaSettings.mfa_type === 'email_otp') {
          const otp = await emailService.generateOTP(user.id, 'login', clientIP);
          await emailService.sendLoginOTP(user.email, otp);
        }

        // Store pending MFA state in session
        req.session.mfaPending = true;
        req.session.mfaUserId = user.id;

        res.status(200).json({
          mfaRequired: true,
          mfaType: mfaSettings.mfa_type,
          message: 'MFA verification required. Check your email for the code.',
        });
        return;
      }

      // MFA code provided - verify it based on type
      let otpValid = false;

      if (mfaSettings.mfa_type === 'totp') {
        otpValid = await verifyTOTP(user.id, mfaCode);
      } else {
        otpValid = await emailService.verifyOTP(user.id, mfaCode, 'login');
      }

      if (!otpValid) {
        res.status(401).json({ error: 'Invalid or expired verification code' });
        return;
      }
    }

    // Create full session
    req.session.userId = user.id;
    req.session.userRole = user.role;
    req.session.mfaPending = false;
    req.session.mfaUserId = undefined;
    req.session.sessionIP = clientIP;

    // Return user info (without password)
    const safeUser: SafeUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      created_at: user.created_at,
    };

    // Send security alert for new login
    await emailService.sendSecurityAlert(user.email, 'new_login', {
      ip: clientIP,
      userAgent: req.headers['user-agent'],
      timestamp: new Date(),
    });

    console.log(`[Auth] User ${user.email} logged in from ${clientIP}`);
    res.json({ user: safeUser, mfaEnabled: mfaSettings?.mfa_enabled || false });
  } catch (error) {
    console.error('[Auth] Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/verify-mfa
 * Verify MFA code for pending login
 */
router.post('/verify-mfa', mfaLimiter, validate(schemas.mfaVerify), async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.body;

    // Check for pending MFA
    if (!req.session.mfaPending || !req.session.mfaUserId) {
      res.status(400).json({ error: 'No pending MFA verification' });
      return;
    }

    const userId = req.session.mfaUserId;

    // Get MFA type
    const mfaSettings = await getUserMFASettings(userId);

    // Verify based on type
    let otpValid = false;
    if (mfaSettings?.mfa_type === 'totp') {
      otpValid = await verifyTOTP(userId, code);
    } else {
      otpValid = await emailService.verifyOTP(userId, code, 'login');
    }

    if (!otpValid) {
      res.status(401).json({ error: 'Invalid or expired verification code' });
      return;
    }

    // Get user
    const result = await query<User>(
      'SELECT id, email, role, created_at FROM users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = result.rows[0];
    const clientIP = getClientIP(req);

    // Complete session
    req.session.userId = user.id;
    req.session.userRole = user.role;
    req.session.mfaPending = false;
    req.session.mfaUserId = undefined;
    req.session.sessionIP = clientIP;

    const safeUser: SafeUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      created_at: user.created_at,
    };

    console.log(`[Auth] User ${user.email} completed MFA verification`);
    res.json({ user: safeUser });
  } catch (error) {
    console.error('[Auth] MFA verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/resend-otp
 * Resend OTP code for pending MFA
 */
router.post('/resend-otp', otpEmailLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    // Check for pending MFA
    if (!req.session.mfaPending || !req.session.mfaUserId) {
      res.status(400).json({ error: 'No pending MFA verification' });
      return;
    }

    const userId = req.session.mfaUserId;

    // Get user email
    const result = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const clientIP = getClientIP(req);
    const otp = await emailService.generateOTP(userId, 'login', clientIP);
    await emailService.sendLoginOTP(result.rows[0].email, otp);

    res.json({ message: 'Verification code sent' });
  } catch (error) {
    console.error('[Auth] Resend OTP error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/logout
 * Destroy session
 */
router.post('/logout', requireAuth, (req: Request, res: Response): void => {
  const userId = req.session.userId;

  req.session.destroy((err) => {
    if (err) {
      console.error('[Auth] Logout error:', err);
      res.status(500).json({ error: 'Failed to logout' });
      return;
    }

    res.clearCookie('connect.sid');
    console.log(`[Auth] User ${userId} logged out`);
    res.json({ message: 'Logged out successfully' });
  });
});

/**
 * GET /api/auth/me
 * Get current user info with MFA status
 */
router.get('/me', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await query<SafeUser>(
      'SELECT id, email, role, created_at FROM users WHERE id = $1',
      [req.session.userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Get MFA status
    const mfaSettings = await getUserMFASettings(req.session.userId!);

    res.json({
      user: result.rows[0],
      mfa: {
        enabled: mfaSettings?.mfa_enabled || false,
        type: mfaSettings?.mfa_type || null,
      },
    });
  } catch (error) {
    console.error('[Auth] Get user error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/change-password
 * Change current user's password (with strong policy)
 */
router.post('/change-password', requireAuth, passwordChangeLimiter, validate(schemas.changePassword), async (req: Request, res: Response): Promise<void> => {
  try {
    const { currentPassword, newPassword } = req.body;

    // Get current user
    const userResult = await query<User>(
      'SELECT * FROM users WHERE id = $1',
      [req.session.userId]
    );

    if (userResult.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = userResult.rows[0];

    // Verify current password
    const passwordValid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!passwordValid) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    // Check password is not same as current
    const sameAsOld = await bcrypt.compare(newPassword, user.password_hash);
    if (sameAsOld) {
      res.status(400).json({ error: 'New password must be different from current password' });
      return;
    }

    // Check password doesn't contain email
    if (newPassword.toLowerCase().includes(user.email.split('@')[0].toLowerCase())) {
      res.status(400).json({ error: 'Password cannot contain your username' });
      return;
    }

    // Hash new password
    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    // Update password
    await query(
      'UPDATE users SET password_hash = $1 WHERE id = $2',
      [newPasswordHash, user.id]
    );

    // Send security alert
    await emailService.sendSecurityAlert(user.email, 'password_changed', {
      ip: getClientIP(req),
      userAgent: req.headers['user-agent'],
      timestamp: new Date(),
    });

    console.log(`[Auth] User ${user.email} changed password`);
    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('[Auth] Change password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/auth/password-strength
 * Check password strength without saving
 */
router.post('/password-strength', (req: Request, res: Response): void => {
  try {
    const { password } = req.body;

    if (!password || typeof password !== 'string') {
      res.status(400).json({ error: 'Password is required' });
      return;
    }

    const strength = calculatePasswordStrength(password);
    res.json(strength);
  } catch (error) {
    console.error('[Auth] Password strength check error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/enable
 * Enable MFA for current user
 */
router.post('/mfa/enable', requireAuth, otpEmailLimiter, validate(schemas.mfaSetup), async (req: Request, res: Response): Promise<void> => {
  try {
    const { mfaType } = req.body;
    const userId = req.session.userId!;

    // Get user email
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const clientIP = getClientIP(req);

    if (mfaType === 'email_otp') {
      // Generate and send verification code
      const otp = await emailService.generateOTP(userId, 'mfa_setup', clientIP);
      await emailService.sendMFASetupOTP(userResult.rows[0].email, otp);

      res.json({
        message: 'Verification code sent to your email',
        requiresVerification: true,
      });
    } else {
      res.status(400).json({ error: 'Only email_otp MFA is currently supported' });
    }
  } catch (error) {
    console.error('[Auth] MFA enable error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/confirm
 * Confirm MFA setup with verification code
 */
router.post('/mfa/confirm', requireAuth, mfaLimiter, validate(schemas.mfaVerify), async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    const userId = req.session.userId!;

    // Verify OTP
    const otpValid = await emailService.verifyOTP(userId, code, 'mfa_setup');
    if (!otpValid) {
      res.status(401).json({ error: 'Invalid or expired verification code' });
      return;
    }

    // Enable MFA
    await query(
      `INSERT INTO user_mfa (user_id, mfa_enabled, mfa_type)
       VALUES ($1, true, 'email_otp')
       ON CONFLICT (user_id) DO UPDATE SET mfa_enabled = true, mfa_type = 'email_otp', updated_at = NOW()`,
      [userId]
    );

    // Get user email for notification
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length > 0) {
      await emailService.sendSecurityAlert(userResult.rows[0].email, 'mfa_enabled', {
        ip: getClientIP(req),
        timestamp: new Date(),
      });
    }

    console.log(`[Auth] User ${userId} enabled MFA`);
    res.json({ message: 'Two-factor authentication enabled successfully' });
  } catch (error) {
    console.error('[Auth] MFA confirm error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/disable
 * Disable MFA for current user
 */
router.post('/mfa/disable', requireAuth, validate(schemas.mfaVerify), async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    const userId = req.session.userId!;

    // Verify OTP before disabling
    const otpValid = await emailService.verifyOTP(userId, code, 'login');
    if (!otpValid) {
      res.status(401).json({ error: 'Invalid or expired verification code' });
      return;
    }

    // Disable MFA
    await query(
      `UPDATE user_mfa SET mfa_enabled = false, updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );

    // Get user email for notification
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length > 0) {
      await emailService.sendSecurityAlert(userResult.rows[0].email, 'mfa_disabled', {
        ip: getClientIP(req),
        timestamp: new Date(),
      });
    }

    console.log(`[Auth] User ${userId} disabled MFA`);
    res.json({ message: 'Two-factor authentication disabled' });
  } catch (error) {
    console.error('[Auth] MFA disable error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/send-code
 * Send OTP code for MFA disable verification
 */
router.post('/mfa/send-code', requireAuth, otpEmailLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    // Get user email
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const clientIP = getClientIP(req);
    const otp = await emailService.generateOTP(userId, 'login', clientIP);
    await emailService.sendLoginOTP(userResult.rows[0].email, otp);

    res.json({ message: 'Verification code sent' });
  } catch (error) {
    console.error('[Auth] Send MFA code error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/totp/setup
 * Start TOTP setup - generate secret and QR code
 */
router.post('/mfa/totp/setup', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    // Get user email
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Generate TOTP secret and QR code
    const setup = await generateTOTPSecret(userId, userResult.rows[0].email);

    console.log(`[Auth] TOTP setup initiated for user ${userId}`);
    res.json({
      qrCode: setup.qrCode,
      manualEntryKey: setup.manualEntryKey,
      message: 'Scan the QR code with your authenticator app',
    });
  } catch (error) {
    console.error('[Auth] TOTP setup error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/totp/verify
 * Verify TOTP code and complete setup
 */
router.post('/mfa/totp/verify', requireAuth, mfaLimiter, validate(schemas.mfaVerify), async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    const userId = req.session.userId!;

    // Verify and enable TOTP
    const isValid = await verifyAndEnableTOTP(userId, code);

    if (!isValid) {
      res.status(401).json({ error: 'Invalid verification code. Please try again.' });
      return;
    }

    // Get user email for notification
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length > 0) {
      await emailService.sendSecurityAlert(userResult.rows[0].email, 'mfa_enabled', {
        ip: getClientIP(req),
        timestamp: new Date(),
      });
    }

    console.log(`[Auth] TOTP enabled for user ${userId}`);
    res.json({ message: 'Two-factor authentication enabled successfully' });
  } catch (error) {
    console.error('[Auth] TOTP verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/auth/mfa/totp/disable
 * Disable TOTP with verification
 */
router.post('/mfa/totp/disable', requireAuth, mfaLimiter, validate(schemas.mfaVerify), async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.body;
    const userId = req.session.userId!;

    // Verify code before disabling
    const isValid = await verifyTOTP(userId, code);

    if (!isValid) {
      res.status(401).json({ error: 'Invalid verification code' });
      return;
    }

    // Disable TOTP
    await disableTOTP(userId);

    // Get user email for notification
    const userResult = await query<User>(
      'SELECT email FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length > 0) {
      await emailService.sendSecurityAlert(userResult.rows[0].email, 'mfa_disabled', {
        ip: getClientIP(req),
        timestamp: new Date(),
      });
    }

    console.log(`[Auth] TOTP disabled for user ${userId}`);
    res.json({ message: 'Two-factor authentication disabled' });
  } catch (error) {
    console.error('[Auth] TOTP disable error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
