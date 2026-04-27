/**
 * Email Service
 * Handles sending OTP codes and other email notifications
 */

import nodemailer from 'nodemailer';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { query } from '../db/connection.js';

interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

type OTPPurpose = 'login' | 'password_reset' | 'mfa_setup';

class EmailService {
  private transporter: nodemailer.Transporter | null = null;
  private isConfigured: boolean = false;

  constructor() {
    this.initializeTransporter();
  }

  /**
   * Initialize the email transporter
   */
  private initializeTransporter(): void {
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587');
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !user || !pass) {
      console.warn('[Email] SMTP not configured. Email features will be disabled.');
      this.isConfigured = false;
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user, pass },
      tls: {
        rejectUnauthorized: process.env.NODE_ENV === 'production',
      },
    });

    this.isConfigured = true;
    console.log('[Email] SMTP transporter initialized');
  }

  /**
   * Check if email service is configured
   */
  isAvailable(): boolean {
    return this.isConfigured && this.transporter !== null;
  }

  /**
   * Generate and store OTP code
   * Returns the plain OTP (to be sent via email)
   */
  async generateOTP(
    userId: number,
    purpose: OTPPurpose,
    ipAddress: string
  ): Promise<string> {
    // Generate 6-digit OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    const codeHash = await bcrypt.hash(otp, 10);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Invalidate any existing unused codes for this user and purpose
    await query(
      `UPDATE otp_codes SET used_at = NOW()
       WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`,
      [userId, purpose]
    );

    // Store new code
    await query(
      `INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at, ip_address)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, codeHash, purpose, expiresAt, ipAddress]
    );

    return otp;
  }

  /**
   * Verify OTP code
   * Returns true if valid, false otherwise
   */
  async verifyOTP(
    userId: number,
    code: string,
    purpose: OTPPurpose
  ): Promise<boolean> {
    // Get the most recent unused code for this user and purpose
    const result = await query(
      `SELECT id, code_hash FROM otp_codes
       WHERE user_id = $1 AND purpose = $2 AND expires_at > NOW() AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId, purpose]
    );

    if (result.rows.length === 0) {
      return false;
    }

    const { id, code_hash } = result.rows[0];
    const isValid = await bcrypt.compare(code, code_hash);

    if (isValid) {
      // Mark code as used
      await query(
        `UPDATE otp_codes SET used_at = NOW() WHERE id = $1`,
        [id]
      );
    }

    return isValid;
  }

  /**
   * Send OTP email for login verification
   */
  async sendLoginOTP(email: string, otp: string): Promise<boolean> {
    if (!this.isAvailable()) {
      console.error('[Email] Cannot send OTP: SMTP not configured');
      return false;
    }

    try {
      await this.transporter!.sendMail({
        from: process.env.SMTP_FROM || '"Virtual SSH" <noreply@example.com>',
        to: email,
        subject: 'Your Login Verification Code',
        html: this.buildOTPEmailTemplate(otp, 'login'),
        text: `Your Virtual SSH login verification code is: ${otp}\n\nThis code expires in 10 minutes.\n\nIf you did not request this code, please ignore this email.`,
      });

      console.log(`[Email] Login OTP sent to ${email}`);
      return true;
    } catch (error) {
      console.error('[Email] Failed to send OTP:', error);
      return false;
    }
  }

  /**
   * Send OTP email for MFA setup
   */
  async sendMFASetupOTP(email: string, otp: string): Promise<boolean> {
    if (!this.isAvailable()) {
      console.error('[Email] Cannot send OTP: SMTP not configured');
      return false;
    }

    try {
      await this.transporter!.sendMail({
        from: process.env.SMTP_FROM || '"Virtual SSH" <noreply@example.com>',
        to: email,
        subject: 'Enable Two-Factor Authentication',
        html: this.buildOTPEmailTemplate(otp, 'mfa_setup'),
        text: `Your verification code to enable two-factor authentication is: ${otp}\n\nThis code expires in 10 minutes.\n\nIf you did not request this, please secure your account immediately.`,
      });

      console.log(`[Email] MFA setup OTP sent to ${email}`);
      return true;
    } catch (error) {
      console.error('[Email] Failed to send MFA setup OTP:', error);
      return false;
    }
  }

  /**
   * Send password reset OTP
   */
  async sendPasswordResetOTP(email: string, otp: string): Promise<boolean> {
    if (!this.isAvailable()) {
      console.error('[Email] Cannot send OTP: SMTP not configured');
      return false;
    }

    try {
      await this.transporter!.sendMail({
        from: process.env.SMTP_FROM || '"Virtual SSH" <noreply@example.com>',
        to: email,
        subject: 'Password Reset Verification Code',
        html: this.buildOTPEmailTemplate(otp, 'password_reset'),
        text: `Your password reset verification code is: ${otp}\n\nThis code expires in 10 minutes.\n\nIf you did not request a password reset, please ignore this email and secure your account.`,
      });

      console.log(`[Email] Password reset OTP sent to ${email}`);
      return true;
    } catch (error) {
      console.error('[Email] Failed to send password reset OTP:', error);
      return false;
    }
  }

  /**
   * Send security alert email
   */
  async sendSecurityAlert(
    email: string,
    alertType: 'new_login' | 'password_changed' | 'mfa_enabled' | 'mfa_disabled',
    details: { ip?: string; userAgent?: string; timestamp?: Date }
  ): Promise<boolean> {
    if (!this.isAvailable()) {
      return false;
    }

    const alertMessages = {
      new_login: 'New login to your account',
      password_changed: 'Your password was changed',
      mfa_enabled: 'Two-factor authentication was enabled',
      mfa_disabled: 'Two-factor authentication was disabled',
    };

    try {
      await this.transporter!.sendMail({
        from: process.env.SMTP_FROM || '"Virtual SSH" <noreply@example.com>',
        to: email,
        subject: `Security Alert: ${alertMessages[alertType]}`,
        html: this.buildSecurityAlertTemplate(alertType, details),
        text: `Security Alert: ${alertMessages[alertType]}\n\nIP: ${details.ip || 'Unknown'}\nTime: ${details.timestamp?.toISOString() || new Date().toISOString()}\n\nIf this wasn't you, please secure your account immediately.`,
      });

      return true;
    } catch (error) {
      console.error('[Email] Failed to send security alert:', error);
      return false;
    }
  }

  /**
   * Build OTP email HTML template
   */
  private buildOTPEmailTemplate(otp: string, purpose: OTPPurpose): string {
    const titles = {
      login: 'Login Verification',
      password_reset: 'Password Reset',
      mfa_setup: 'Two-Factor Authentication Setup',
    };

    const descriptions = {
      login: 'Enter this code to complete your login',
      password_reset: 'Enter this code to reset your password',
      mfa_setup: 'Enter this code to enable two-factor authentication',
    };

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f4f4f5;">
        <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <div style="background-color: #18181b; border-radius: 12px; padding: 40px; text-align: center;">
            <h1 style="color: #ffffff; font-size: 24px; margin: 0 0 8px 0;">
              Virtual SSH Prompt
            </h1>
            <h2 style="color: #a1a1aa; font-size: 16px; font-weight: normal; margin: 0 0 32px 0;">
              ${titles[purpose]}
            </h2>

            <p style="color: #d4d4d8; font-size: 14px; margin: 0 0 24px 0;">
              ${descriptions[purpose]}:
            </p>

            <div style="background-color: #27272a; border-radius: 8px; padding: 24px; margin: 0 0 24px 0;">
              <span style="color: #22d3ee; font-size: 32px; font-weight: bold; letter-spacing: 8px; font-family: monospace;">
                ${otp}
              </span>
            </div>

            <p style="color: #71717a; font-size: 12px; margin: 0;">
              This code expires in <strong style="color: #a1a1aa;">10 minutes</strong>
            </p>
          </div>

          <div style="text-align: center; padding: 24px 0;">
            <p style="color: #71717a; font-size: 12px; margin: 0;">
              If you didn't request this code, you can safely ignore this email.
            </p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  /**
   * Build security alert email HTML template
   */
  private buildSecurityAlertTemplate(
    alertType: string,
    details: { ip?: string; userAgent?: string; timestamp?: Date }
  ): string {
    const alertMessages: Record<string, { title: string; description: string; color: string }> = {
      new_login: {
        title: 'New Login Detected',
        description: 'A new login to your account was detected.',
        color: '#3b82f6',
      },
      password_changed: {
        title: 'Password Changed',
        description: 'Your account password was changed.',
        color: '#f59e0b',
      },
      mfa_enabled: {
        title: 'Two-Factor Authentication Enabled',
        description: 'Two-factor authentication was enabled on your account.',
        color: '#22c55e',
      },
      mfa_disabled: {
        title: 'Two-Factor Authentication Disabled',
        description: 'Two-factor authentication was disabled on your account.',
        color: '#ef4444',
      },
    };

    const alert = alertMessages[alertType] || alertMessages.new_login;
    const timestamp = details.timestamp || new Date();

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; margin: 0; padding: 0; background-color: #f4f4f5;">
        <div style="max-width: 600px; margin: 0 auto; padding: 40px 20px;">
          <div style="background-color: #18181b; border-radius: 12px; padding: 40px;">
            <div style="text-align: center; margin-bottom: 32px;">
              <h1 style="color: #ffffff; font-size: 24px; margin: 0 0 8px 0;">
                Virtual SSH Prompt
              </h1>
              <h2 style="color: #a1a1aa; font-size: 16px; font-weight: normal; margin: 0;">
                Security Alert
              </h2>
            </div>

            <div style="background-color: ${alert.color}20; border-left: 4px solid ${alert.color}; border-radius: 4px; padding: 16px; margin-bottom: 24px;">
              <h3 style="color: ${alert.color}; font-size: 16px; margin: 0 0 8px 0;">
                ${alert.title}
              </h3>
              <p style="color: #d4d4d8; font-size: 14px; margin: 0;">
                ${alert.description}
              </p>
            </div>

            <div style="background-color: #27272a; border-radius: 8px; padding: 16px;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="color: #71717a; font-size: 12px; padding: 8px 0;">IP Address</td>
                  <td style="color: #d4d4d8; font-size: 14px; text-align: right; padding: 8px 0;">${details.ip || 'Unknown'}</td>
                </tr>
                <tr>
                  <td style="color: #71717a; font-size: 12px; padding: 8px 0;">Time</td>
                  <td style="color: #d4d4d8; font-size: 14px; text-align: right; padding: 8px 0;">${timestamp.toLocaleString()}</td>
                </tr>
              </table>
            </div>
          </div>

          <div style="text-align: center; padding: 24px 0;">
            <p style="color: #71717a; font-size: 12px; margin: 0;">
              If this wasn't you, please secure your account immediately by changing your password.
            </p>
          </div>
        </div>
      </body>
      </html>
    `;
  }

  /**
   * Clean up expired OTP codes
   */
  async cleanupExpiredCodes(): Promise<number> {
    const result = await query(
      `DELETE FROM otp_codes WHERE expires_at < NOW() RETURNING id`
    );
    return result.rowCount || 0;
  }
}

// Export singleton instance
export const emailService = new EmailService();
