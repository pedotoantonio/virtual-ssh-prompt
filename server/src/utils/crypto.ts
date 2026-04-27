/**
 * Encryption utilities for credential storage
 * Uses AES-256-GCM for authenticated encryption
 */

import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16; // 128 bits
const AUTH_TAG_LENGTH = 16; // 128 bits
const KEY_LENGTH = 32; // 256 bits

/**
 * Get the master key from environment
 * Must be a 32-byte base64-encoded string
 */
function getMasterKey(): Buffer {
  const masterKeyBase64 = process.env.MASTER_KEY;

  if (!masterKeyBase64) {
    throw new Error('MASTER_KEY environment variable is not set');
  }

  const key = Buffer.from(masterKeyBase64, 'base64');

  if (key.length !== KEY_LENGTH) {
    throw new Error(`MASTER_KEY must be ${KEY_LENGTH} bytes (256 bits). Got ${key.length} bytes.`);
  }

  return key;
}

/**
 * Encrypt plaintext data
 * @param plaintext - Data to encrypt
 * @returns Base64-encoded encrypted data (iv:authTag:ciphertext)
 */
export function encrypt(plaintext: string): string {
  const key = getMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'base64');
  encrypted += cipher.final('base64');

  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:ciphertext (all base64)
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted}`;
}

/**
 * Decrypt encrypted data
 * @param encryptedData - Base64-encoded encrypted data (iv:authTag:ciphertext)
 * @returns Decrypted plaintext
 */
export function decrypt(encryptedData: string): string {
  const key = getMasterKey();

  const parts = encryptedData.split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted data format');
  }

  const iv = Buffer.from(parts[0], 'base64');
  const authTag = Buffer.from(parts[1], 'base64');
  const ciphertext = parts[2];

  if (iv.length !== IV_LENGTH) {
    throw new Error('Invalid IV length');
  }

  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Invalid auth tag length');
  }

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(ciphertext, 'base64', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}

/**
 * Generate a new master key for .env
 * @returns Base64-encoded 32-byte key
 */
export function generateMasterKey(): string {
  return crypto.randomBytes(KEY_LENGTH).toString('base64');
}

/**
 * Mask sensitive patterns in commands for logging
 * @param command - Command string to mask
 * @returns Masked command string
 */
export function maskSensitiveData(command: string): string {
  // Patterns to mask (case-insensitive)
  const sensitivePatterns = [
    // Key-value patterns
    /(\b(?:password|passwd|pwd|secret|token|apikey|api_key|auth|credential|private_key|access_key|secret_key)\s*[=:]\s*)([^\s;'"&|]+)/gi,
    // Inline passwords in URLs
    /(https?:\/\/[^:]+:)([^@]+)(@)/gi,
    // MySQL/PostgreSQL connection strings
    /(-p)([^\s]+)/gi,
    // SSH key contents (multi-line)
    /(-----BEGIN[^-]+-----)([\s\S]*?)(-----END[^-]+-----)/gi,
    // Bearer tokens
    /(Bearer\s+)([^\s'"]+)/gi,
    // Base64-encoded secrets (long base64 strings)
    /(\b[A-Za-z0-9+/]{40,}={0,2}\b)/g,
  ];

  let maskedCommand = command;

  for (const pattern of sensitivePatterns) {
    maskedCommand = maskedCommand.replace(pattern, (match, ...groups) => {
      // Handle different pattern structures
      if (groups.length >= 3 && groups[2] === '@') {
        // URL with password
        return `${groups[0]}***${groups[2]}`;
      } else if (groups.length >= 2) {
        // Key-value or other patterns
        return `${groups[0]}***`;
      } else {
        // Single group patterns
        return '***REDACTED***';
      }
    });
  }

  return maskedCommand;
}

/**
 * Generate a secure session ID
 */
export function generateSessionId(): string {
  return crypto.randomUUID();
}

export default {
  encrypt,
  decrypt,
  generateMasterKey,
  maskSensitiveData,
  generateSessionId,
};
