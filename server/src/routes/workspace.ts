/**
 * Workspace State Routes
 * Handles saving and restoring terminal session state
 */

import { Router, Request, Response } from 'express';
import { query } from '../db/connection.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

interface WorkspaceState {
  tabs: any[];
  layout: any;
  active_tab_id: string | null;
  updated_at: string;
}

/**
 * GET /api/workspace
 * Get saved workspace state for current user
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    const result = await query<WorkspaceState>(
      'SELECT tabs, layout, active_tab_id, updated_at FROM workspace_state WHERE user_id = $1',
      [userId]
    );

    res.json({ workspace: result.rows[0] || null });
  } catch (error) {
    console.error('[Workspace] Error getting workspace:', error);
    res.status(500).json({ error: 'Failed to get workspace' });
  }
});

/**
 * PUT /api/workspace
 * Save workspace state (UPSERT)
 */
router.put('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const { tabs, layout, activeTabId } = req.body;

    if (!Array.isArray(tabs)) {
      res.status(400).json({ error: 'tabs must be an array' });
      return;
    }

    await query(
      `INSERT INTO workspace_state (user_id, tabs, layout, active_tab_id, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         tabs = EXCLUDED.tabs,
         layout = EXCLUDED.layout,
         active_tab_id = EXCLUDED.active_tab_id,
         updated_at = NOW()`,
      [userId, JSON.stringify(tabs), JSON.stringify(layout || {}), activeTabId || null]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('[Workspace] Error saving workspace:', error);
    res.status(500).json({ error: 'Failed to save workspace' });
  }
});

/**
 * DELETE /api/workspace
 * Clear workspace state (user wants fresh start)
 */
router.delete('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;

    await query('DELETE FROM workspace_state WHERE user_id = $1', [userId]);

    res.json({ success: true });
  } catch (error) {
    console.error('[Workspace] Error clearing workspace:', error);
    res.status(500).json({ error: 'Failed to clear workspace' });
  }
});

export default router;
