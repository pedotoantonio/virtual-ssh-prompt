/**
 * Snippet Management Routes
 */

import { Router, Request, Response } from 'express';
import { query } from '../db/connection.js';
import { requireAuth, checkServerAccess } from '../middleware/auth.js';
import type { Snippet, SnippetCreateRequest, UserRole } from '../types/index.js';

const router = Router();

/**
 * GET /api/snippets
 * List all snippets accessible to user
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const serverId = req.query.serverId ? parseInt(req.query.serverId as string) : null;

    let snippets: Snippet[];

    if (userRole === 'admin') {
      // Admin sees all snippets
      if (serverId) {
        const result = await query<Snippet>(
          `SELECT s.*, u.email as created_by_email, srv.name as server_name
           FROM snippets s
           LEFT JOIN users u ON s.created_by = u.id
           LEFT JOIN servers srv ON s.server_id = srv.id
           WHERE s.scope = 'global' OR s.server_id = $1
           ORDER BY s.name ASC`,
          [serverId]
        );
        snippets = result.rows;
      } else {
        const result = await query<Snippet>(
          `SELECT s.*, u.email as created_by_email, srv.name as server_name
           FROM snippets s
           LEFT JOIN users u ON s.created_by = u.id
           LEFT JOIN servers srv ON s.server_id = srv.id
           ORDER BY s.scope DESC, s.name ASC`
        );
        snippets = result.rows;
      }
    } else {
      // Operators see global + their own + assigned server snippets
      if (serverId) {
        // Check server access
        const hasAccess = await checkServerAccess(userId, serverId, userRole);
        if (!hasAccess) {
          res.status(403).json({ error: 'Access denied to this server' });
          return;
        }

        const result = await query<Snippet>(
          `SELECT s.*, u.email as created_by_email, srv.name as server_name
           FROM snippets s
           LEFT JOIN users u ON s.created_by = u.id
           LEFT JOIN servers srv ON s.server_id = srv.id
           WHERE s.scope = 'global'
              OR s.server_id = $1
              OR s.created_by = $2
           ORDER BY s.name ASC`,
          [serverId, userId]
        );
        snippets = result.rows;
      } else {
        const result = await query<Snippet>(
          `SELECT s.*, u.email as created_by_email, srv.name as server_name
           FROM snippets s
           LEFT JOIN users u ON s.created_by = u.id
           LEFT JOIN servers srv ON s.server_id = srv.id
           WHERE s.scope = 'global'
              OR s.created_by = $1
              OR s.server_id IN (SELECT server_id FROM user_server_access WHERE user_id = $1)
           ORDER BY s.scope DESC, s.name ASC`,
          [userId]
        );
        snippets = result.rows;
      }
    }

    res.json({ snippets });
  } catch (error) {
    console.error('[Snippets] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/snippets/:id
 * Get snippet by ID
 */
router.get('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const snippetId = parseInt(req.params.id);

    const result = await query<Snippet>(
      `SELECT s.*, u.email as created_by_email, srv.name as server_name
       FROM snippets s
       LEFT JOIN users u ON s.created_by = u.id
       LEFT JOIN servers srv ON s.server_id = srv.id
       WHERE s.id = $1`,
      [snippetId]
    );

    if (result.rows.length === 0) {
      res.status(404).json({ error: 'Snippet not found' });
      return;
    }

    res.json({ snippet: result.rows[0] });
  } catch (error) {
    console.error('[Snippets] Get error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/snippets
 * Create new snippet
 */
router.post('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const data: SnippetCreateRequest = req.body;

    // Validation
    if (!data.name || !data.command_template) {
      res.status(400).json({ error: 'Name and command template are required' });
      return;
    }

    // If scope is server, check server access
    if (data.scope === 'server') {
      if (!data.server_id) {
        res.status(400).json({ error: 'Server ID is required for server-scoped snippets' });
        return;
      }

      const hasAccess = await checkServerAccess(userId, data.server_id, userRole);
      if (!hasAccess) {
        res.status(403).json({ error: 'Access denied to this server' });
        return;
      }
    }

    const result = await query<Snippet>(
      `INSERT INTO snippets (name, command_template, scope, server_id, created_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        data.name.trim(),
        data.command_template,
        data.scope || 'global',
        data.scope === 'server' ? data.server_id : null,
        userId,
      ]
    );

    console.log(`[Snippets] Created: ${result.rows[0].name} (ID: ${result.rows[0].id})`);
    res.status(201).json({ snippet: result.rows[0] });
  } catch (error) {
    console.error('[Snippets] Create error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/snippets/:id
 * Update snippet
 */
router.put('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const snippetId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const data: Partial<SnippetCreateRequest> = req.body;

    // Check ownership (admin can edit any, others only their own)
    const snippetCheck = await query<Snippet>(
      'SELECT created_by FROM snippets WHERE id = $1',
      [snippetId]
    );

    if (snippetCheck.rows.length === 0) {
      res.status(404).json({ error: 'Snippet not found' });
      return;
    }

    if (userRole !== 'admin' && snippetCheck.rows[0].created_by !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Build update query
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    if (data.name) {
      updateFields.push(`name = $${paramCount++}`);
      values.push(data.name.trim());
    }
    if (data.command_template) {
      updateFields.push(`command_template = $${paramCount++}`);
      values.push(data.command_template);
    }
    if (data.scope) {
      updateFields.push(`scope = $${paramCount++}`);
      values.push(data.scope);

      if (data.scope === 'server' && data.server_id) {
        updateFields.push(`server_id = $${paramCount++}`);
        values.push(data.server_id);
      } else if (data.scope === 'global') {
        updateFields.push(`server_id = NULL`);
      }
    }

    if (updateFields.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    values.push(snippetId);
    const result = await query<Snippet>(
      `UPDATE snippets SET ${updateFields.join(', ')} WHERE id = $${paramCount} RETURNING *`,
      values
    );

    console.log(`[Snippets] Updated: ${result.rows[0].name} (ID: ${snippetId})`);
    res.json({ snippet: result.rows[0] });
  } catch (error) {
    console.error('[Snippets] Update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/snippets/:id
 * Delete snippet
 */
router.delete('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const snippetId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    // Check ownership
    const snippetCheck = await query<Snippet>(
      'SELECT name, created_by FROM snippets WHERE id = $1',
      [snippetId]
    );

    if (snippetCheck.rows.length === 0) {
      res.status(404).json({ error: 'Snippet not found' });
      return;
    }

    if (userRole !== 'admin' && snippetCheck.rows[0].created_by !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    await query('DELETE FROM snippets WHERE id = $1', [snippetId]);

    console.log(`[Snippets] Deleted: ${snippetCheck.rows[0].name} (ID: ${snippetId})`);
    res.json({ message: 'Snippet deleted' });
  } catch (error) {
    console.error('[Snippets] Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/snippets/:id/expand
 * Expand snippet variables
 */
router.post('/:id/expand', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const snippetId = parseInt(req.params.id);
    const { serverId, variables = {} } = req.body;

    // Get snippet
    const snippetResult = await query<Snippet>(
      'SELECT command_template FROM snippets WHERE id = $1',
      [snippetId]
    );

    if (snippetResult.rows.length === 0) {
      res.status(404).json({ error: 'Snippet not found' });
      return;
    }

    let command = snippetResult.rows[0].command_template;

    // Get server info if provided
    if (serverId) {
      const serverResult = await query(
        'SELECT host, username FROM servers WHERE id = $1',
        [serverId]
      );

      if (serverResult.rows.length > 0) {
        const server = serverResult.rows[0];
        command = command
          .replace(/\{\{HOST\}\}/g, server.host)
          .replace(/\{\{USER\}\}/g, server.username);
      }
    }

    // Replace date
    command = command.replace(/\{\{DATE\}\}/g, new Date().toISOString().split('T')[0]);

    // Replace custom variables
    for (const [key, value] of Object.entries(variables)) {
      command = command.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value as string);
    }

    res.json({ command });
  } catch (error) {
    console.error('[Snippets] Expand error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
