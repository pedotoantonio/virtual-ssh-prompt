-- TOTP (Google Authenticator) Support
-- Adds totp_secret column to user_mfa and pending setup table

-- Add totp_secret column to user_mfa
ALTER TABLE user_mfa ADD COLUMN IF NOT EXISTS totp_secret TEXT;

-- Create pending TOTP setup table
CREATE TABLE IF NOT EXISTS user_totp_pending (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    encrypted_secret TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create index for cleanup
CREATE INDEX IF NOT EXISTS idx_user_totp_pending_created_at ON user_totp_pending(created_at);
