/**
 * User Management Routes (Admin only)
 */

import { Router, Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { query } from '../db/connection.js';
import { requireAdmin } from '../middleware/auth.js';
import type { SafeUser, UserRole } from '../types/index.js';

const router = Router();
const SALT_ROUNDS = 12;

/**
 * GET /api/users
 * List all users
 */
router.get('/', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const result = await query<SafeUser>(
      `SELECT id, email, role, created_at FROM users ORDER BY created_at DESC`
    );

    res.json({ users: result.rows });
  } catch (error) {
    console.error('[Users] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/users/:id
 * Get user details with server access
 */
router.get('/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = parseInt(req.params.id);

    const userResult = await query<SafeUser>(
      `SELECT id, email, role, created_at FROM users WHERE id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Get server access
    const accessResult = await query(
      `SELECT usa.server_id, s.name as server_name
       FROM user_server_access usa
       LEFT JOIN servers s ON usa.server_id = s.id
       WHERE usa.user_id = $1`,
      [userId]
    );

    res.json({
      user: userResult.rows[0],
      serverAccess: accessResult.rows,
    });
  } catch (error) {
    console.error('[Users] Get error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/users
 * Create new user
 */
router.post('/', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password, role = 'operator' } = req.body;

    // Validation
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    if (!['admin', 'operator'].includes(role)) {
      res.status(400).json({ error: 'Invalid role' });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters' });
      return;
    }

    // Check if email exists
    const existingUser = await query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase().trim()]
    );

    if (existingUser.rows.length > 0) {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Create user
    const result = await query<SafeUser>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, $3)
       RETURNING id, email, role, created_at`,
      [email.toLowerCase().trim(), passwordHash, role]
    );

    console.log(`[Users] Created user: ${result.rows[0].email}`);
    res.status(201).json({ user: result.rows[0] });
  } catch (error) {
    console.error('[Users] Create error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/users/:id
 * Update user
 */
router.put('/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = parseInt(req.params.id);
    const { email, password, role } = req.body;

    // Check user exists
    const existingUser = await query('SELECT id FROM users WHERE id = $1', [userId]);
    if (existingUser.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Build update query
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (email) {
      // Check if new email is taken
      const emailCheck = await query(
        'SELECT id FROM users WHERE email = $1 AND id != $2',
        [email.toLowerCase().trim(), userId]
      );
      if (emailCheck.rows.length > 0) {
        res.status(409).json({ error: 'Email already exists' });
        return;
      }

      updateFields.push(`email = $${paramCount++}`);
      values.push(email.toLowerCase().trim());
    }

    if (password) {
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters' });
        return;
      }
      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      updateFields.push(`password_hash = $${paramCount++}`);
      values.push(passwordHash);
    }

    if (role) {
      if (!['admin', 'operator'].includes(role)) {
        res.status(400).json({ error: 'Invalid role' });
        return;
      }
      updateFields.push(`role = $${paramCount++}`);
      values.push(role);
    }

    if (updateFields.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    values.push(userId);
    const result = await query<SafeUser>(
      `UPDATE users SET ${updateFields.join(', ')}
       WHERE id = $${paramCount}
       RETURNING id, email, role, created_at`,
      values
    );

    console.log(`[Users] Updated user: ${result.rows[0].email}`);
    res.json({ user: result.rows[0] });
  } catch (error) {
    console.error('[Users] Update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/users/:id
 * Delete user
 */
router.delete('/:id', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = parseInt(req.params.id);
    const currentUserId = req.session.userId;

    // Prevent self-deletion
    if (userId === currentUserId) {
      res.status(400).json({ error: 'Cannot delete your own account' });
      return;
    }

    // Check user exists
    const existingUser = await query('SELECT email FROM users WHERE id = $1', [userId]);
    if (existingUser.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    await query('DELETE FROM users WHERE id = $1', [userId]);

    console.log(`[Users] Deleted user: ${existingUser.rows[0].email}`);
    res.json({ message: 'User deleted' });
  } catch (error) {
    console.error('[Users] Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/users/:id/servers
 * Update user server access
 */
router.put('/:id/servers', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = parseInt(req.params.id);
    const { serverIds } = req.body;

    if (!Array.isArray(serverIds)) {
      res.status(400).json({ error: 'serverIds must be an array' });
      return;
    }

    // Check user exists
    const existingUser = await query('SELECT id FROM users WHERE id = $1', [userId]);
    if (existingUser.rows.length === 0) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    // Remove all existing access
    await query('DELETE FROM user_server_access WHERE user_id = $1', [userId]);

    // Add new access
    for (const serverId of serverIds) {
      await query(
        `INSERT INTO user_server_access (user_id, server_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id, server_id) DO NOTHING`,
        [userId, serverId]
      );
    }

    res.json({ message: 'Server access updated' });
  } catch (error) {
    console.error('[Users] Update servers error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
