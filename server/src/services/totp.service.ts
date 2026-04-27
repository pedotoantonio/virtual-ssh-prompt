/**
 * TOTP Service
 * Time-based One-Time Password (Google Authenticator compatible)
 */

import { generateSecret, generateURI, verifySync } from 'otplib';
import * as QRCode from 'qrcode';
import { query } from '../db/connection.js';
import { encrypt, decrypt } from '../utils/crypto.js';

const APP_NAME = 'Virtual SSH Prompt';

export interface TOTPSetupResult {
  secret: string;
  qrCode: string;
  manualEntryKey: string;
}

/**
 * Generate a new TOTP secret and QR code
 */
export async function generateTOTPSecret(userId: number, email: string): Promise<TOTPSetupResult> {
  // Generate secret
  const secret = generateSecret();

  // Create otpauth URL for QR code
  const otpauthUrl = generateURI({
    label: email,
    issuer: APP_NAME,
    secret,
    algorithm: 'sha1',
    digits: 6,
    period: 30,
  });

  // Generate QR code as data URL
  const qrCode = await QRCode.toDataURL(otpauthUrl);

  // Format secret for manual entry (space-separated groups of 4)
  const manualEntryKey = secret.match(/.{1,4}/g)?.join(' ') || secret;

  // Store encrypted secret (pending setup)
  const encryptedSecret = encrypt(secret);

  await query(
    `INSERT INTO user_totp_pending (user_id, encrypted_secret, created_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id) DO UPDATE SET encrypted_secret = $2, created_at = NOW()`,
    [userId, encryptedSecret]
  );

  return {
    secret,
    qrCode,
    manualEntryKey,
  };
}

/**
 * Verify TOTP code and complete setup
 */
export async function verifyAndEnableTOTP(userId: number, code: string): Promise<boolean> {
  // Get pending secret
  const pendingResult = await query<{ encrypted_secret: string }>(
    `SELECT encrypted_secret FROM user_totp_pending WHERE user_id = $1`,
    [userId]
  );

  if (pendingResult.rows.length === 0) {
    throw new Error('No pending TOTP setup found');
  }

  const secret = decrypt(pendingResult.rows[0].encrypted_secret);

  // Verify code
  const verifyResult = verifySync({
    token: code,
    secret,
  }) as unknown;
  const isValid = verifyResult === true || (typeof verifyResult === 'object' && verifyResult !== null && (verifyResult as { valid?: boolean }).valid === true);

  if (!isValid) {
    return false;
  }

  // Enable TOTP - store encrypted secret
  const encryptedSecret = encrypt(secret);

  await query(
    `INSERT INTO user_mfa (user_id, mfa_enabled, mfa_type, totp_secret)
     VALUES ($1, true, 'totp', $2)
     ON CONFLICT (user_id) DO UPDATE SET mfa_enabled = true, mfa_type = 'totp', totp_secret = $2, updated_at = NOW()`,
    [userId, encryptedSecret]
  );

  // Remove pending setup
  await query(`DELETE FROM user_totp_pending WHERE user_id = $1`, [userId]);

  return true;
}

/**
 * Verify TOTP code for login
 */
export async function verifyTOTP(userId: number, code: string): Promise<boolean> {
  // Get stored secret
  const result = await query<{ totp_secret: string }>(
    `SELECT totp_secret FROM user_mfa WHERE user_id = $1 AND mfa_type = 'totp' AND mfa_enabled = true`,
    [userId]
  );

  if (result.rows.length === 0 || !result.rows[0].totp_secret) {
    return false;
  }

  const secret = decrypt(result.rows[0].totp_secret);

  // Verify with tolerance for time drift (1 window before/after)
  const verifyResult = verifySync({
    token: code,
    secret,
  }) as unknown;
  return verifyResult === true || (typeof verifyResult === 'object' && verifyResult !== null && (verifyResult as { valid?: boolean }).valid === true);
}

/**
 * Disable TOTP for user
 */
export async function disableTOTP(userId: number): Promise<void> {
  await query(
    `UPDATE user_mfa SET mfa_enabled = false, totp_secret = NULL, updated_at = NOW() WHERE user_id = $1`,
    [userId]
  );
}

/**
 * Check if user has TOTP enabled
 */
export async function hasTOTPEnabled(userId: number): Promise<boolean> {
  const result = await query<{ count: number }>(
    `SELECT COUNT(*) as count FROM user_mfa WHERE user_id = $1 AND mfa_type = 'totp' AND mfa_enabled = true`,
    [userId]
  );

  return result.rows[0].count > 0;
}
