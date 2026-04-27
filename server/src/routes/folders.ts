/**
 * Session Folders Routes
 * CRUD operations for organizing servers into folders
 */

import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { query } from '../db/connection.js';

const router = Router();

interface Folder {
  id: number;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  parent_id: number | null;
  user_id: number;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

/**
 * GET /api/folders
 * List all folders for current user
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    const result = await query<Folder>(
      `SELECT id, name, description, icon, color, parent_id, user_id, sort_order, created_at, updated_at
       FROM session_folders
       WHERE user_id = $1
       ORDER BY sort_order ASC, name ASC`,
      [userId]
    );

    res.json({ folders: result.rows });
  } catch (error) {
    console.error('[Folders] List error:', error);
    res.status(500).json({ error: 'Failed to list folders' });
  }
});

/**
 * POST /api/folders
 * Create a new folder
 */
router.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const { name, description, icon, color, parent_id, sort_order } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Folder name is required' });
      return;
    }

    // Verify parent folder belongs to user if specified
    if (parent_id) {
      const parentCheck = await query(
        'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
        [parent_id, userId]
      );
      if (parentCheck.rows.length === 0) {
        res.status(400).json({ error: 'Invalid parent folder' });
        return;
      }
    }

    const result = await query<Folder>(
      `INSERT INTO session_folders (name, description, icon, color, parent_id, user_id, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        name.trim(),
        description || null,
        icon || 'folder',
        color || '#6366f1',
        parent_id || null,
        userId,
        sort_order || 0
      ]
    );

    res.status(201).json({ folder: result.rows[0] });
  } catch (error) {
    console.error('[Folders] Create error:', error);
    res.status(500).json({ error: 'Failed to create folder' });
  }
});

/**
 * PUT /api/folders/:id
 * Update a folder
 */
router.put('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const folderId = parseInt(req.params.id);
    const { name, description, icon, color, parent_id, sort_order } = req.body;

    if (isNaN(folderId)) {
      res.status(400).json({ error: 'Invalid folder ID' });
      return;
    }

    // Verify folder belongs to user
    const folderCheck = await query(
      'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
      [folderId, userId]
    );
    if (folderCheck.rows.length === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }

    // Prevent folder from being its own parent
    if (parent_id === folderId) {
      res.status(400).json({ error: 'Folder cannot be its own parent' });
      return;
    }

    // Verify parent folder belongs to user if specified
    if (parent_id) {
      const parentCheck = await query(
        'SELECT id FROM session_folders WHERE id = $1 AND user_id = $2',
        [parent_id, userId]
      );
      if (parentCheck.rows.length === 0) {
        res.status(400).json({ error: 'Invalid parent folder' });
        return;
      }
    }

    const result = await query<Folder>(
      `UPDATE session_folders
       SET name = COALESCE($1, name),
           description = $2,
           icon = COALESCE($3, icon),
           color = COALESCE($4, color),
           parent_id = $5,
           sort_order = COALESCE($6, sort_order),
           updated_at = NOW()
       WHERE id = $7 AND user_id = $8
       RETURNING *`,
      [
        name?.trim(),
        description,
        icon,
        color,
        parent_id,
        sort_order,
        folderId,
        userId
      ]
    );

    res.json({ folder: result.rows[0] });
  } catch (error) {
    console.error('[Folders] Update error:', error);
    res.status(500).json({ error: 'Failed to update folder' });
  }
});

/**
 * DELETE /api/folders/:id
 * Delete a folder (servers will have folder_id set to null)
 */
router.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const folderId = parseInt(req.params.id);

    if (isNaN(folderId)) {
      res.status(400).json({ error: 'Invalid folder ID' });
      return;
    }

    const result = await query(
      'DELETE FROM session_folders WHERE id = $1 AND user_id = $2 RETURNING id',
      [folderId, userId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Folder not found' });
      return;
    }

    res.json({ success: true });
  } catch (error) {
    console.error('[Folders] Delete error:', error);
    res.status(500).json({ error: 'Failed to delete folder' });
  }
});

export default router;
