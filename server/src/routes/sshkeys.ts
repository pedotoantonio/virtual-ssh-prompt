/**
 * SSH Keys API Routes
 * Key generation and management
 */

import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../db/connection.js';
import { requireAuth } from '../middleware/auth.js';
import { generateSSHKey, validatePrivateKey, getPublicKeyFromPrivate, SSHKeyType } from '../services/sshkeys.js';
import { encrypt, decrypt } from '../utils/crypto.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

/**
 * GET /api/sshkeys - List user's SSH keys
 */
router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;

    const result = await query(
      `SELECT id, name, description, key_type, key_bits, public_key,
              fingerprint_sha256, has_passphrase, tags, expires_at,
              last_used_at, created_at, updated_at
       FROM ssh_keys
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    res.json({ keys: result.rows });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/sshkeys/:id - Get single SSH key
 */
router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const keyId = parseInt(req.params.id);

    const result = await query(
      `SELECT id, name, description, key_type, key_bits, public_key,
              fingerprint_sha256, has_passphrase, tags, expires_at,
              last_used_at, created_at, updated_at
       FROM ssh_keys
       WHERE id = $1 AND user_id = $2`,
      [keyId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }

    // Get associated servers
    const serversResult = await query(
      `SELECT s.id, s.name, s.host
       FROM ssh_key_servers sks
       JOIN servers s ON s.id = sks.server_id
       WHERE sks.key_id = $1`,
      [keyId]
    );

    res.json({
      key: result.rows[0],
      servers: serversResult.rows,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/sshkeys/generate - Generate new SSH key
 */
router.post('/generate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const {
      name,
      description,
      keyType = 'ed25519',
      keyBits = 4096,
      passphrase,
      comment,
      tags = [],
      expiresAt,
    } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Key name is required' });
    }

    // Validate key type
    const validTypes: SSHKeyType[] = ['rsa', 'ed25519', 'ecdsa'];
    if (!validTypes.includes(keyType)) {
      return res.status(400).json({ error: 'Invalid key type. Must be: rsa, ed25519, or ecdsa' });
    }

    // Generate key
    const generatedKey = await generateSSHKey(keyType, keyBits, passphrase, comment);

    // Encrypt private key for storage
    const encryptedPrivateKey = encrypt(generatedKey.privateKey);

    // Store key in database
    const result = await query(
      `INSERT INTO ssh_keys (
        user_id, name, description, key_type, key_bits, public_key,
        encrypted_private_key, has_passphrase, fingerprint_sha256,
        tags, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, name, description, key_type, key_bits, public_key,
                fingerprint_sha256, has_passphrase, tags, expires_at,
                created_at`,
      [
        userId,
        name,
        description || null,
        keyType,
        generatedKey.keyBits,
        generatedKey.publicKey,
        encryptedPrivateKey,
        !!passphrase,
        generatedKey.fingerprint,
        JSON.stringify(tags),
        expiresAt || null,
      ]
    );

    res.status(201).json({
      key: result.rows[0],
      privateKey: generatedKey.privateKey, // Return private key only on generation
      message: 'Key generated successfully. Save the private key securely - it cannot be retrieved later.',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/sshkeys/import - Import existing SSH key
 */
router.post('/import', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const {
      name,
      description,
      privateKey,
      passphrase,
      tags = [],
      expiresAt,
    } = req.body;

    if (!name || !privateKey) {
      return res.status(400).json({ error: 'Name and private key are required' });
    }

    // Validate and determine key type
    if (!validatePrivateKey(privateKey, passphrase)) {
      return res.status(400).json({ error: 'Invalid private key or passphrase' });
    }

    // Determine key type from private key header
    let keyType: SSHKeyType = 'rsa';
    if (privateKey.includes('-----BEGIN OPENSSH PRIVATE KEY-----')) {
      // Could be ed25519 or ecdsa
      if (privateKey.includes('ed25519')) {
        keyType = 'ed25519';
      } else {
        keyType = 'ecdsa';
      }
    } else if (privateKey.includes('EC PRIVATE KEY')) {
      keyType = 'ecdsa';
    }

    // Get public key from private key
    const publicKey = getPublicKeyFromPrivate(privateKey, keyType, passphrase);

    // Encrypt private key for storage
    const encryptedPrivateKey = encrypt(privateKey);

    // Calculate fingerprint (simplified - using the public key)
    const crypto = require('crypto');
    const keyData = publicKey.split(' ')[1];
    const keyBuffer = Buffer.from(keyData, 'base64');
    const fingerprint = 'SHA256:' + crypto.createHash('sha256').update(keyBuffer).digest('base64').replace(/=+$/, '');

    // Store key in database
    const result = await query(
      `INSERT INTO ssh_keys (
        user_id, name, description, key_type, public_key,
        encrypted_private_key, has_passphrase, fingerprint_sha256,
        tags, expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id, name, description, key_type, public_key,
                fingerprint_sha256, has_passphrase, tags, expires_at,
                created_at`,
      [
        userId,
        name,
        description || null,
        keyType,
        publicKey,
        encryptedPrivateKey,
        !!passphrase,
        fingerprint,
        JSON.stringify(tags),
        expiresAt || null,
      ]
    );

    res.status(201).json({
      key: result.rows[0],
      message: 'Key imported successfully',
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/sshkeys/:id - Update SSH key metadata
 */
router.put('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const keyId = parseInt(req.params.id);
    const { name, description, tags, expiresAt } = req.body;

    const result = await query(
      `UPDATE ssh_keys
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           tags = COALESCE($3, tags),
           expires_at = $4,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $5 AND user_id = $6
       RETURNING id, name, description, key_type, key_bits, public_key,
                 fingerprint_sha256, has_passphrase, tags, expires_at,
                 created_at, updated_at`,
      [name, description, tags ? JSON.stringify(tags) : null, expiresAt, keyId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }

    res.json({ key: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/sshkeys/:id - Delete SSH key
 */
router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const keyId = parseInt(req.params.id);

    const result = await query(
      `DELETE FROM ssh_keys WHERE id = $1 AND user_id = $2 RETURNING id`,
      [keyId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }

    res.json({ success: true, message: 'Key deleted' });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/sshkeys/:id/assign - Assign key to servers
 */
router.post('/:id/assign', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const keyId = parseInt(req.params.id);
    const { serverIds } = req.body;

    if (!serverIds || !Array.isArray(serverIds)) {
      return res.status(400).json({ error: 'Server IDs array is required' });
    }

    // Verify key belongs to user
    const keyResult = await query(
      `SELECT id FROM ssh_keys WHERE id = $1 AND user_id = $2`,
      [keyId, userId]
    );

    if (keyResult.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }

    // Remove existing assignments
    await query(`DELETE FROM ssh_key_servers WHERE key_id = $1`, [keyId]);

    // Add new assignments
    if (serverIds.length > 0) {
      const values = serverIds.map((serverId: number, i: number) =>
        `($1, $${i + 2})`
      ).join(', ');

      await query(
        `INSERT INTO ssh_key_servers (key_id, server_id) VALUES ${values}`,
        [keyId, ...serverIds]
      );
    }

    res.json({ success: true, message: 'Key assignments updated' });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/sshkeys/:id/download - Download private key
 */
router.get('/:id/download', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.session.userId!;
    const keyId = parseInt(req.params.id);

    const result = await query(
      `SELECT name, encrypted_private_key, has_passphrase
       FROM ssh_keys
       WHERE id = $1 AND user_id = $2`,
      [keyId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }

    const { name, encrypted_private_key, has_passphrase } = result.rows[0];

    // Decrypt private key
    const privateKey = decrypt(encrypted_private_key);

    // Set filename
    const filename = `${name.replace(/[^a-zA-Z0-9-_]/g, '_')}.pem`;

    res.setHeader('Content-Type', 'application/x-pem-file');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(privateKey);
  } catch (error) {
    next(error);
  }
});

export default router;
