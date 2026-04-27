/**
 * Password Vault Service
 * Secure password storage with AES-256-GCM encryption
 */

import crypto from 'crypto';
import { query } from '../db/connection.js';

// Encryption parameters
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const SALT_LENGTH = 32;
const KEY_ITERATIONS = 100000;

export interface VaultEntry {
  id: number;
  title: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  customFields?: Record<string, string>;
  tags: string[];
  favorite: boolean;
  categoryId?: number;
  lastUsedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface VaultCategory {
  id: number;
  name: string;
  icon: string;
  color: string;
  parentId?: number;
  sortOrder: number;
}

export interface VaultEntryCreate {
  title: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  customFields?: Record<string, string>;
  tags?: string[];
  favorite?: boolean;
  categoryId?: number;
  expiresAt?: Date;
}

class VaultService {
  /**
   * Derive encryption key from master password using PBKDF2
   */
  private deriveKey(masterPassword: string, salt: Buffer): Buffer {
    return crypto.pbkdf2Sync(
      masterPassword,
      salt,
      KEY_ITERATIONS,
      32,
      'sha256'
    );
  }

  /**
   * Encrypt data with AES-256-GCM
   */
  private encrypt(plaintext: string, key: Buffer): string {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(plaintext, 'utf8', 'base64');
    encrypted += cipher.final('base64');

    const authTag = cipher.getAuthTag();

    // Format: iv:authTag:ciphertext (all base64)
    return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted}`;
  }

  /**
   * Decrypt data with AES-256-GCM
   */
  private decrypt(encryptedData: string, key: Buffer): string {
    const parts = encryptedData.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid encrypted data format');
    }

    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = parts[2];

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'base64', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Create a new vault entry
   */
  async createEntry(
    userId: number,
    entry: VaultEntryCreate,
    masterPassword: string
  ): Promise<number> {
    const salt = crypto.randomBytes(SALT_LENGTH);
    const key = this.deriveKey(masterPassword, salt);

    // Encrypt sensitive fields
    const encryptedPassword = entry.password
      ? this.encrypt(entry.password, key)
      : '';
    const encryptedNotes = entry.notes
      ? this.encrypt(entry.notes, key)
      : null;
    const encryptedCustomFields = entry.customFields
      ? this.encrypt(JSON.stringify(entry.customFields), key)
      : null;

    // Store with salt prefix
    const passwordBlob = entry.password
      ? `${salt.toString('base64')}|${encryptedPassword}`
      : '';

    const result = await query(
      `INSERT INTO vault_entries (
        user_id, category_id, title, username, encrypted_password,
        url, notes, custom_fields, tags, favorite, expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id`,
      [
        userId,
        entry.categoryId || null,
        entry.title,
        entry.username || null,
        passwordBlob,
        entry.url || null,
        encryptedNotes ? `${salt.toString('base64')}|${encryptedNotes}` : null,
        encryptedCustomFields,
        entry.tags || [],
        entry.favorite || false,
        entry.expiresAt || null,
      ]
    );

    return result.rows[0].id;
  }

  /**
   * Get entry with decrypted password
   */
  async getEntry(
    userId: number,
    entryId: number,
    masterPassword: string
  ): Promise<VaultEntry | null> {
    const result = await query(
      `SELECT * FROM vault_entries WHERE id = $1 AND user_id = $2`,
      [entryId, userId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const row = result.rows[0];

    // Decrypt password
    let password: string | undefined;
    if (row.encrypted_password) {
      const [saltB64, encryptedPassword] = row.encrypted_password.split('|');
      const salt = Buffer.from(saltB64, 'base64');
      const key = this.deriveKey(masterPassword, salt);
      try {
        password = this.decrypt(encryptedPassword, key);
      } catch {
        throw new Error('Invalid master password');
      }
    }

    // Decrypt notes
    let notes: string | undefined;
    if (row.notes) {
      const [saltB64, encryptedNotes] = row.notes.split('|');
      const salt = Buffer.from(saltB64, 'base64');
      const key = this.deriveKey(masterPassword, salt);
      notes = this.decrypt(encryptedNotes, key);
    }

    // Update last used
    await query(
      `UPDATE vault_entries SET last_used_at = NOW() WHERE id = $1`,
      [entryId]
    );

    return {
      id: row.id,
      title: row.title,
      username: row.username,
      password,
      url: row.url,
      notes,
      customFields: row.custom_fields,
      tags: row.tags || [],
      favorite: row.favorite,
      categoryId: row.category_id,
      lastUsedAt: row.last_used_at,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * List entries (metadata only, no passwords)
   */
  async listEntries(
    userId: number,
    options?: {
      categoryId?: number;
      favorite?: boolean;
      search?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{ entries: Omit<VaultEntry, 'password' | 'notes' | 'customFields'>[]; total: number }> {
    let whereClause = 'WHERE user_id = $1';
    const params: any[] = [userId];
    let paramIndex = 2;

    if (options?.categoryId !== undefined) {
      whereClause += ` AND category_id = $${paramIndex}`;
      params.push(options.categoryId);
      paramIndex++;
    }

    if (options?.favorite !== undefined) {
      whereClause += ` AND favorite = $${paramIndex}`;
      params.push(options.favorite);
      paramIndex++;
    }

    if (options?.search) {
      whereClause += ` AND (title ILIKE $${paramIndex} OR username ILIKE $${paramIndex} OR url ILIKE $${paramIndex})`;
      params.push(`%${options.search}%`);
      paramIndex++;
    }

    // Count total
    const countResult = await query(
      `SELECT COUNT(*) FROM vault_entries ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Get entries
    let orderClause = 'ORDER BY favorite DESC, title ASC';
    let limitClause = '';

    if (options?.limit) {
      limitClause = ` LIMIT ${options.limit}`;
      if (options?.offset) {
        limitClause += ` OFFSET ${options.offset}`;
      }
    }

    const result = await query(
      `SELECT id, title, username, url, tags, favorite, category_id,
              last_used_at, expires_at, created_at, updated_at
       FROM vault_entries ${whereClause} ${orderClause}${limitClause}`,
      params
    );

    return {
      entries: result.rows.map(row => ({
        id: row.id,
        title: row.title,
        username: row.username,
        url: row.url,
        tags: row.tags || [],
        favorite: row.favorite,
        categoryId: row.category_id,
        lastUsedAt: row.last_used_at,
        expiresAt: row.expires_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      })),
      total,
    };
  }

  /**
   * Update entry
   */
  async updateEntry(
    userId: number,
    entryId: number,
    updates: Partial<VaultEntryCreate>,
    masterPassword: string
  ): Promise<boolean> {
    // First verify entry exists and belongs to user
    const existing = await query(
      `SELECT id FROM vault_entries WHERE id = $1 AND user_id = $2`,
      [entryId, userId]
    );

    if (existing.rows.length === 0) {
      return false;
    }

    const setClauses: string[] = ['updated_at = NOW()'];
    const params: any[] = [];
    let paramIndex = 1;

    if (updates.title !== undefined) {
      setClauses.push(`title = $${paramIndex}`);
      params.push(updates.title);
      paramIndex++;
    }

    if (updates.username !== undefined) {
      setClauses.push(`username = $${paramIndex}`);
      params.push(updates.username);
      paramIndex++;
    }

    if (updates.password !== undefined) {
      const salt = crypto.randomBytes(SALT_LENGTH);
      const key = this.deriveKey(masterPassword, salt);
      const encrypted = this.encrypt(updates.password, key);
      setClauses.push(`encrypted_password = $${paramIndex}`);
      params.push(`${salt.toString('base64')}|${encrypted}`);
      paramIndex++;
    }

    if (updates.url !== undefined) {
      setClauses.push(`url = $${paramIndex}`);
      params.push(updates.url);
      paramIndex++;
    }

    if (updates.notes !== undefined) {
      const salt = crypto.randomBytes(SALT_LENGTH);
      const key = this.deriveKey(masterPassword, salt);
      const encrypted = this.encrypt(updates.notes, key);
      setClauses.push(`notes = $${paramIndex}`);
      params.push(`${salt.toString('base64')}|${encrypted}`);
      paramIndex++;
    }

    if (updates.tags !== undefined) {
      setClauses.push(`tags = $${paramIndex}`);
      params.push(updates.tags);
      paramIndex++;
    }

    if (updates.favorite !== undefined) {
      setClauses.push(`favorite = $${paramIndex}`);
      params.push(updates.favorite);
      paramIndex++;
    }

    if (updates.categoryId !== undefined) {
      setClauses.push(`category_id = $${paramIndex}`);
      params.push(updates.categoryId);
      paramIndex++;
    }

    if (updates.expiresAt !== undefined) {
      setClauses.push(`expires_at = $${paramIndex}`);
      params.push(updates.expiresAt);
      paramIndex++;
    }

    params.push(entryId);
    params.push(userId);

    await query(
      `UPDATE vault_entries SET ${setClauses.join(', ')}
       WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}`,
      params
    );

    return true;
  }

  /**
   * Delete entry
   */
  async deleteEntry(userId: number, entryId: number): Promise<boolean> {
    const result = await query(
      `DELETE FROM vault_entries WHERE id = $1 AND user_id = $2`,
      [entryId, userId]
    );
    return (result.rowCount || 0) > 0;
  }

  /**
   * Create category
   */
  async createCategory(userId: number, category: Omit<VaultCategory, 'id'>): Promise<number> {
    const result = await query(
      `INSERT INTO vault_categories (user_id, name, icon, color, parent_id, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        userId,
        category.name,
        category.icon || 'folder',
        category.color || '#6366f1',
        category.parentId || null,
        category.sortOrder || 0,
      ]
    );
    return result.rows[0].id;
  }

  /**
   * List categories
   */
  async listCategories(userId: number): Promise<VaultCategory[]> {
    const result = await query(
      `SELECT id, name, icon, color, parent_id, sort_order
       FROM vault_categories WHERE user_id = $1
       ORDER BY sort_order ASC, name ASC`,
      [userId]
    );

    return result.rows.map(row => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      parentId: row.parent_id,
      sortOrder: row.sort_order,
    }));
  }

  /**
   * Delete category
   */
  async deleteCategory(userId: number, categoryId: number): Promise<boolean> {
    // First, update entries to remove category
    await query(
      `UPDATE vault_entries SET category_id = NULL WHERE category_id = $1 AND user_id = $2`,
      [categoryId, userId]
    );

    const result = await query(
      `DELETE FROM vault_categories WHERE id = $1 AND user_id = $2`,
      [categoryId, userId]
    );
    return (result.rowCount || 0) > 0;
  }

  /**
   * Generate secure password
   */
  generatePassword(options: {
    length?: number;
    uppercase?: boolean;
    lowercase?: boolean;
    numbers?: boolean;
    symbols?: boolean;
    excludeSimilar?: boolean;
    excludeAmbiguous?: boolean;
  } = {}): string {
    const {
      length = 20,
      uppercase = true,
      lowercase = true,
      numbers = true,
      symbols = true,
      excludeSimilar = true,
      excludeAmbiguous = false,
    } = options;

    let charset = '';

    if (uppercase) {
      charset += excludeSimilar ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    }
    if (lowercase) {
      charset += excludeSimilar ? 'abcdefghjkmnpqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
    }
    if (numbers) {
      charset += excludeSimilar ? '23456789' : '0123456789';
    }
    if (symbols) {
      charset += excludeAmbiguous ? '!@#$%^&*' : '!@#$%^&*()-_=+[]{}|;:,.<>?';
    }

    if (charset.length === 0) {
      charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    }

    let password = '';
    const randomBytes = crypto.randomBytes(length);

    for (let i = 0; i < length; i++) {
      password += charset[randomBytes[i] % charset.length];
    }

    return password;
  }

  /**
   * Export vault (encrypted)
   */
  async exportVault(
    userId: number,
    exportPassword: string
  ): Promise<string> {
    const entries = await query(
      `SELECT * FROM vault_entries WHERE user_id = $1`,
      [userId]
    );

    const categories = await query(
      `SELECT * FROM vault_categories WHERE user_id = $1`,
      [userId]
    );

    const exportData = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      entries: entries.rows,
      categories: categories.rows,
    };

    const salt = crypto.randomBytes(SALT_LENGTH);
    const key = this.deriveKey(exportPassword, salt);
    const encrypted = this.encrypt(JSON.stringify(exportData), key);

    return `${salt.toString('base64')}|${encrypted}`;
  }

  /**
   * Verify master password (try to decrypt a sample entry)
   */
  async verifyMasterPassword(userId: number, masterPassword: string): Promise<boolean> {
    const result = await query(
      `SELECT encrypted_password FROM vault_entries
       WHERE user_id = $1 AND encrypted_password IS NOT NULL AND encrypted_password != ''
       LIMIT 1`,
      [userId]
    );

    if (result.rows.length === 0) {
      // No entries yet, can't verify but assume valid
      return true;
    }

    const encryptedPassword = result.rows[0].encrypted_password;
    if (!encryptedPassword.includes('|')) {
      return true;
    }

    const [saltB64, encrypted] = encryptedPassword.split('|');
    const salt = Buffer.from(saltB64, 'base64');
    const key = this.deriveKey(masterPassword, salt);

    try {
      this.decrypt(encrypted, key);
      return true;
    } catch {
      return false;
    }
  }
}

export const vaultService = new VaultService();
