/**
 * Server Management Routes
 */

import { Router, Request, Response } from 'express';
import { query, getClient } from '../db/connection.js';
import { requireAuth, requireAdmin, checkServerAccess } from '../middleware/auth.js';
import { encrypt } from '../utils/crypto.js';
import type { Server, ServerCreateRequest, UserRole } from '../types/index.js';

const router = Router();

/**
 * GET /api/servers
 * List all servers accessible to user
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    let servers: Server[];

    if (userRole === 'admin') {
      // Admin sees all servers
      const result = await query<Server>(
        `SELECT s.*, u.email as created_by_email, f.name as folder_name
         FROM servers s
         LEFT JOIN users u ON s.created_by = u.id
         LEFT JOIN session_folders f ON s.folder_id = f.id
         ORDER BY COALESCE(s.is_favorite, false) DESC, s.sort_order ASC, s.name ASC`
      );
      servers = result.rows;
    } else {
      // Operators see only assigned servers
      const result = await query<Server>(
        `SELECT s.*, u.email as created_by_email, f.name as folder_name
         FROM servers s
         LEFT JOIN users u ON s.created_by = u.id
         LEFT JOIN session_folders f ON s.folder_id = f.id
         INNER JOIN user_server_access usa ON s.id = usa.server_id
         WHERE usa.user_id = $1
         ORDER BY COALESCE(s.is_favorite, false) DESC, s.sort_order ASC, s.name ASC`,
        [userId]
      );
      servers = result.rows;
    }

    res.json({ servers });
  } catch (error) {
    console.error('[Servers] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/servers/:id
 * Get server details
 */
router.get('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    // Check access
    const hasAccess = await checkServerAccess(userId, serverId, userRole);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const result = await query<Server>(
      `SELECT s.*,
              c.type as credential_type,
              js.name as jump_host_name
       FROM servers s
       LEFT JOIN server_credentials c ON s.id = c.server_id
       LEFT JOIN servers js ON s.jump_host_id = js.id
       WHERE s.id = $1`,
      [serverId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    res.json({ server: result.rows[0] });
  } catch (error) {
    console.error('[Servers] Get error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/servers
 * Create new server
 */
router.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const client = await getClient();

  try {
    const userId = req.session.userId!;
    const data: ServerCreateRequest = req.body;

    // Validation
    if (!data.name || !data.host || !data.username) {
      res.status(400).json({ error: 'Name, host, and username are required' });
      return;
    }

    if (!data.credential_type || !data.credential_value) {
      res.status(400).json({ error: 'Credential type and value are required' });
      return;
    }

    await client.query('BEGIN');

    // Create server
    const serverResult = await client.query<Server>(
      `INSERT INTO servers (name, host, port, username, tags, note, base_directory, jump_host_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        data.name.trim(),
        data.host.trim(),
        data.port || 22,
        data.username.trim(),
        data.tags || [],
        data.note || null,
        data.base_directory || null,
        data.jump_host_id || null,
        userId,
      ]
    );

    const server = serverResult.rows[0];

    // Encrypt and store credentials
    const encryptedCredential = encrypt(data.credential_value);
    const encryptedPassphrase = data.passphrase ? encrypt(data.passphrase) : null;

    await client.query(
      `INSERT INTO server_credentials (server_id, type, encrypted_blob, passphrase_blob)
       VALUES ($1, $2, $3, $4)`,
      [server.id, data.credential_type, encryptedCredential, encryptedPassphrase]
    );

    await client.query('COMMIT');

    console.log(`[Servers] Created server: ${server.name} (ID: ${server.id})`);
    res.status(201).json({ server });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[Servers] Create error:', error);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

/**
 * PUT /api/servers/:id
 * Update server
 */
router.put('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  const client = await getClient();

  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const data: ServerCreateRequest = req.body;

    // Check access (only admin or creator can update)
    const serverCheck = await query<Server>(
      'SELECT created_by FROM servers WHERE id = $1',
      [serverId]
    );

    if (serverCheck.rows.length === 0) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    if (userRole !== 'admin' && serverCheck.rows[0].created_by !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    await client.query('BEGIN');

    // Update server
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.name) {
      updateFields.push(`name = $${paramCount++}`);
      values.push(data.name.trim());
    }
    if (data.host) {
      updateFields.push(`host = $${paramCount++}`);
      values.push(data.host.trim());
    }
    if (data.port !== undefined) {
      updateFields.push(`port = $${paramCount++}`);
      values.push(data.port);
    }
    if (data.username) {
      updateFields.push(`username = $${paramCount++}`);
      values.push(data.username.trim());
    }
    if (data.tags !== undefined) {
      updateFields.push(`tags = $${paramCount++}`);
      values.push(data.tags);
    }
    if (data.note !== undefined) {
      updateFields.push(`note = $${paramCount++}`);
      values.push(data.note || null);
    }
    if (data.base_directory !== undefined) {
      updateFields.push(`base_directory = $${paramCount++}`);
      values.push(data.base_directory || null);
    }
    if (data.jump_host_id !== undefined) {
      updateFields.push(`jump_host_id = $${paramCount++}`);
      values.push(data.jump_host_id || null);
    }

    if (updateFields.length > 0) {
      values.push(serverId);
      await client.query(
        `UPDATE servers SET ${updateFields.join(', ')} WHERE id = $${paramCount}`,
        values
      );
    }

    // Update credentials if provided
    if (data.credential_type && data.credential_value) {
      const encryptedCredential = encrypt(data.credential_value);
      const encryptedPassphrase = data.passphrase ? encrypt(data.passphrase) : null;

      await client.query(
        `INSERT INTO server_credentials (server_id, type, encrypted_blob, passphrase_blob)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (server_id) DO UPDATE SET
           type = $2,
           encrypted_blob = $3,
           passphrase_blob = $4,
           created_at = NOW()`,
        [serverId, data.credential_type, encryptedCredential, encryptedPassphrase]
      );
    }

    await client.query('COMMIT');

    // Get updated server
    const result = await query<Server>(
      'SELECT * FROM servers WHERE id = $1',
      [serverId]
    );

    console.log(`[Servers] Updated server: ${result.rows[0].name} (ID: ${serverId})`);
    res.json({ server: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[Servers] Update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  } finally {
    client.release();
  }
});

/**
 * DELETE /api/servers/:id
 * Delete server
 */
router.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    // Check access (only admin or creator can delete)
    const serverCheck = await query<Server>(
      'SELECT name, created_by FROM servers WHERE id = $1',
      [serverId]
    );

    if (serverCheck.rows.length === 0) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    if (userRole !== 'admin' && serverCheck.rows[0].created_by !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    await query('DELETE FROM servers WHERE id = $1', [serverId]);

    console.log(`[Servers] Deleted server: ${serverCheck.rows[0].name} (ID: ${serverId})`);
    res.json({ message: 'Server deleted' });
  } catch (error) {
    console.error('[Servers] Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/servers/:id/access
 * Grant user access to server (admin only)
 */
router.post('/:id/access', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const { userId } = req.body;

    if (!userId) {
      res.status(400).json({ error: 'User ID is required' });
      return;
    }

    // Check server exists
    const serverCheck = await query('SELECT id FROM servers WHERE id = $1', [serverId]);
    if (serverCheck.rows.length === 0) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    // Check user exists
    const userCheck = await query('SELECT id FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Grant access
    await query(
      `INSERT INTO user_server_access (user_id, server_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, server_id) DO NOTHING`,
      [userId, serverId]
    );

    res.json({ message: 'Access granted' });
  } catch (error) {
    console.error('[Servers] Grant access error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/servers/:id/access/:userId
 * Revoke user access to server (admin only)
 */
router.delete('/:id/access/:userId', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = parseInt(req.params.userId);

    await query(
      'DELETE FROM user_server_access WHERE user_id = $1 AND server_id = $2',
      [userId, serverId]
    );

    res.json({ message: 'Access revoked' });
  } catch (error) {
    console.error('[Servers] Revoke access error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================================
// FAVORITES & FOLDERS
// ============================================================================

/**
 * POST /api/servers/:id/favorite
 * Toggle server favorite status
 */
router.post('/:id/favorite', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    // Check access
    const hasAccess = await checkServerAccess(userId, serverId, userRole);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Toggle favorite
    const result = await query<Server>(
      `UPDATE servers
       SET is_favorite = NOT COALESCE(is_favorite, false)
       WHERE id = $1
       RETURNING *`,
      [serverId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Server not found' });
      return;
    }

    res.json({ server: result.rows[0], is_favorite: result.rows[0].is_favorite });
  } catch (error) {
    console.error('[Servers] Favorite toggle error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/servers/:id/folder
 * Move server to folder
 */
router.put('/:id/folder', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const { folder_id } = req.body;

    // Check access
    const hasAccess = await checkServerAccess(userId, serverId, userRole);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Verify folder belongs to user (if specified)
    if (folder_id) {
      const folderCheck = await query(
        'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
        [folder_id, userId]
      );
      if (folderCheck.rows.length === 0) {
        res.status(404).json({ error: 'Folder not found' });
        return;
      }
    }

    // Update server folder
    const result = await query<Server>(
      `UPDATE servers
       SET folder_id = $1
       WHERE id = $2
       RETURNING *`,
      [folder_id || null, serverId]
    );

    res.json({ server: result.rows[0] });
  } catch (error) {
    console.error('[Servers] Move to folder error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/servers/:id/sort
 * Update server sort order
 */
router.put('/:id/sort', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const { sort_order } = req.body;

    // Check access
    const hasAccess = await checkServerAccess(userId, serverId, userRole);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    await query(
      'UPDATE servers SET sort_order = $1 WHERE id = $2',
      [sort_order, serverId]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('[Servers] Sort order update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/servers/:id/connected
 * Update last connected timestamp
 */
router.post('/:id/connected', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const serverId = parseInt(req.params.id);

    await query(
      'UPDATE servers SET last_connected_at = NOW() WHERE id = $1',
      [serverId]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('[Servers] Update connected error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ============================================================================
// SESSION FOLDERS
// ============================================================================

/**
 * GET /api/servers/folders
 * List all folders for current user
 */
router.get('/folders/list', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    const result = await query(
      `SELECT * FROM session_folders
       WHERE user_id = $1
       ORDER BY sort_order, name`,
      [userId]
    );

    res.json({ folders: result.rows });
  } catch (error) {
    console.error('[Folders] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/servers/folders
 * Create a new folder
 */
router.post('/folders', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const { name, description, icon, color, parent_id } = req.body;

    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }

    const result = await query(
      `INSERT INTO session_folders (name, description, icon, color, parent_id, user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name.trim(), description || null, icon || 'folder', color || '#6366f1', parent_id || null, userId]
    );

    res.status(201).json({ folder: result.rows[0] });
  } catch (error) {
    console.error('[Folders] Create error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/servers/folders/:id
 * Update a folder
 */
router.put('/folders/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const folderId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const { name, description, icon, color, parent_id, sort_order } = req.body;

    // Check ownership
    const folderCheck = await query(
      'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
      [folderId, userId]
    );

    if (folderCheck.rows.length === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }

    // Prevent circular reference
    if (parent_id === folderId) {
      res.status(400).json({ error: 'Folder cannot be its own parent' });
      return;
    }

    const result = await query(
      `UPDATE session_folders
       SET name = COALESCE($1, name),
           description = COALESCE($2, description),
           icon = COALESCE($3, icon),
           color = COALESCE($4, color),
           parent_id = $5,
           sort_order = COALESCE($6, sort_order),
           updated_at = NOW()
       WHERE id = $7 AND user_id = $8
       RETURNING *`,
      [name, description, icon, color, parent_id, sort_order, folderId, userId]
    );

    res.json({ folder: result.rows[0] });
  } catch (error) {
    console.error('[Folders] Update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/servers/folders/:id
 * Delete a folder (servers inside will be moved to root)
 */
router.delete('/folders/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const folderId = parseInt(req.params.id);
    const userId = req.session.userId!;

    // Check ownership
    const folderCheck = await query(
      'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
      [folderId, userId]
    );

    if (folderCheck.rows.length === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }

    // Move servers to root
    await query(
      'UPDATE servers SET folder_id = NULL WHERE folder_id = $1',
      [folderId]
    );

    // Delete folder (cascade will handle subfolders)
    await query('DELETE FROM session_folders WHERE id = $1', [folderId]);

    res.json({ success: true });
  } catch (error) {
    console.error('[Folders] Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
