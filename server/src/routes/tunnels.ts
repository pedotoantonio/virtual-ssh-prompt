/**
 * SSH Tunnel Routes
 * API endpoints for managing SSH tunnels (Local/Remote/Dynamic port forwarding)
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { validate } from '../middleware/validation.js';
import { query } from '../db/connection.js';
import tunnelService, { TunnelConfig, TunnelType } from '../services/tunnel.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);

// ============================================================================
// SCHEMAS
// ============================================================================

const createTunnelSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  server_id: z.number().int().positive(),
  tunnel_type: z.enum(['local', 'remote', 'dynamic']),
  local_host: z.string().default('127.0.0.1'),
  local_port: z.number().int().min(1).max(65535),
  remote_host: z.string().max(255).optional(),
  remote_port: z.number().int().min(1).max(65535).optional(),
  auto_start: z.boolean().default(false),
  auto_reconnect: z.boolean().default(true),
  keep_alive: z.boolean().default(true),
  tags: z.array(z.string()).default([]),
  folder_id: z.number().int().positive().optional(),
});

const updateTunnelSchema = createTunnelSchema.partial().extend({
  id: z.number().int().positive(),
});

// ============================================================================
// TUNNEL CRUD
// ============================================================================

/**
 * GET /api/tunnels
 * List all tunnels for current user
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole;

    let tunnels;

    if (userRole === 'admin') {
      // Admin sees all tunnels
      tunnels = await query<TunnelConfig & { server_name: string; server_host: string; running: boolean }>(
        `SELECT t.*, s.name as server_name, s.host as server_host
         FROM tunnels t
         JOIN servers s ON t.server_id = s.id
         ORDER BY t.name`
      );
    } else {
      // Operator sees own tunnels + tunnels for accessible servers
      tunnels = await query<TunnelConfig & { server_name: string; server_host: string }>(
        `SELECT t.*, s.name as server_name, s.host as server_host
         FROM tunnels t
         JOIN servers s ON t.server_id = s.id
         WHERE t.created_by = $1
            OR t.server_id IN (SELECT server_id FROM user_server_access WHERE user_id = $1)
         ORDER BY t.name`,
        [userId]
      );
    }

    // Add running status
    const tunnelsWithStatus = tunnels.rows.map(tunnel => ({
      ...tunnel,
      ...tunnelService.getTunnelStatus(tunnel.id),
    }));

    res.json(tunnelsWithStatus);
  } catch (error) {
    console.error('[Tunnels] List error:', error);
    res.status(500).json({ error: 'Failed to list tunnels' });
  }
});

/**
 * GET /api/tunnels/active
 * List all currently active/running tunnels
 */
router.get('/active', async (req: Request, res: Response) => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole;

    const activeTunnels = tunnelService.getAllActiveTunnels();

    // Filter by access
    let filtered = activeTunnels;
    if (userRole !== 'admin') {
      const accessResult = await query<{ server_id: number }>(
        `SELECT server_id FROM user_server_access WHERE user_id = $1`,
        [userId]
      );
      const accessibleServers = new Set(accessResult.rows.map(r => r.server_id));

      filtered = activeTunnels.filter(t =>
        t.userId === userId || accessibleServers.has(t.serverId)
      );
    }

    // Get tunnel details
    const tunnelIds = filtered.map(t => t.tunnelId);
    if (tunnelIds.length === 0) {
      return res.json([]);
    }

    const details = await query<TunnelConfig & { server_name: string }>(
      `SELECT t.*, s.name as server_name
       FROM tunnels t
       JOIN servers s ON t.server_id = s.id
       WHERE t.id = ANY($1)`,
      [tunnelIds]
    );

    const detailsMap = new Map(details.rows.map(d => [d.id, d]));

    const result = filtered.map(t => ({
      ...t,
      ...detailsMap.get(t.tunnelId),
    }));

    res.json(result);
  } catch (error) {
    console.error('[Tunnels] Active list error:', error);
    res.status(500).json({ error: 'Failed to list active tunnels' });
  }
});

/**
 * GET /api/tunnels/:id
 * Get tunnel details
 */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole;

    const result = await query<TunnelConfig & { server_name: string; server_host: string }>(
      `SELECT t.*, s.name as server_name, s.host as server_host
       FROM tunnels t
       JOIN servers s ON t.server_id = s.id
       WHERE t.id = $1`,
      [tunnelId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Tunnel not found' });
    }

    const tunnel = result.rows[0];

    // Check access
    if (userRole !== 'admin' && tunnel.created_by !== userId) {
      const accessCheck = await query(
        `SELECT 1 FROM user_server_access WHERE user_id = $1 AND server_id = $2`,
        [userId, tunnel.server_id]
      );
      if (accessCheck.rows.length === 0) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    // Get status and instances history
    const status = tunnelService.getTunnelStatus(tunnelId);

    const instances = await query(
      `SELECT id, status, error_message, bytes_sent, bytes_received, connections_count,
              started_at, ended_at
       FROM tunnel_instances
       WHERE tunnel_id = $1
       ORDER BY started_at DESC
       LIMIT 10`,
      [tunnelId]
    );

    res.json({
      ...tunnel,
      ...status,
      history: instances.rows,
    });
  } catch (error) {
    console.error('[Tunnels] Get error:', error);
    res.status(500).json({ error: 'Failed to get tunnel' });
  }
});

/**
 * POST /api/tunnels
 * Create a new tunnel
 */
router.post('/', validate(createTunnelSchema), async (req: Request, res: Response) => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole;
    const data = req.body;

    // Validate tunnel type requirements
    if (data.tunnel_type === 'local' && (!data.remote_host || !data.remote_port)) {
      return res.status(400).json({ error: 'Local tunnel requires remote_host and remote_port' });
    }

    if (data.tunnel_type === 'remote' && !data.remote_port) {
      return res.status(400).json({ error: 'Remote tunnel requires remote_port' });
    }

    // Check server access
    if (userRole !== 'admin') {
      const accessCheck = await query(
        `SELECT 1 FROM servers WHERE id = $1 AND created_by = $2
         UNION
         SELECT 1 FROM user_server_access WHERE server_id = $1 AND user_id = $2`,
        [data.server_id, userId]
      );
      if (accessCheck.rows.length === 0) {
        return res.status(403).json({ error: 'No access to this server' });
      }
    }

    // Check for port conflict
    const portCheck = await query(
      `SELECT id, name FROM tunnels
       WHERE local_port = $1 AND local_host = $2 AND created_by = $3`,
      [data.local_port, data.local_host, userId]
    );

    if (portCheck.rows.length > 0) {
      return res.status(400).json({
        error: `Port ${data.local_port} already used by tunnel "${portCheck.rows[0].name}"`,
      });
    }

    // Create tunnel
    const result = await query<TunnelConfig>(
      `INSERT INTO tunnels (
        name, description, server_id, created_by, tunnel_type,
        local_host, local_port, remote_host, remote_port,
        auto_start, auto_reconnect, keep_alive, tags, folder_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *`,
      [
        data.name,
        data.description || null,
        data.server_id,
        userId,
        data.tunnel_type,
        data.local_host,
        data.local_port,
        data.remote_host || null,
        data.remote_port || null,
        data.auto_start,
        data.auto_reconnect,
        data.keep_alive,
        data.tags,
        data.folder_id || null,
      ]
    );

    // Log audit
    await query(
      `INSERT INTO tunnel_audit (tunnel_id, user_id, action, details, ip_address)
       VALUES ($1, $2, 'created', $3, $4)`,
      [result.rows[0].id, userId, JSON.stringify(data), req.ip]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('[Tunnels] Create error:', error);
    res.status(500).json({ error: 'Failed to create tunnel' });
  }
});

/**
 * PUT /api/tunnels/:id
 * Update a tunnel
 */
router.put('/:id', validate(updateTunnelSchema), async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole;
    const data = req.body;

    // Check ownership
    const existing = await query<TunnelConfig>(
      `SELECT * FROM tunnels WHERE id = $1`,
      [tunnelId]
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Tunnel not found' });
    }

    if (userRole !== 'admin' && existing.rows[0].created_by !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Check if running
    const status = tunnelService.getTunnelStatus(tunnelId);
    if (status.running) {
      return res.status(400).json({ error: 'Cannot edit running tunnel. Stop it first.' });
    }

    // Build update query
    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 0;

    const fields = [
      'name', 'description', 'server_id', 'tunnel_type',
      'local_host', 'local_port', 'remote_host', 'remote_port',
      'auto_start', 'auto_reconnect', 'keep_alive', 'tags', 'folder_id'
    ];

    for (const field of fields) {
      if (data[field] !== undefined) {
        paramCount++;
        updates.push(`${field} = $${paramCount}`);
        values.push(data[field]);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No fields to update' });
    }

    paramCount++;
    updates.push(`updated_at = NOW()`);
    values.push(tunnelId);

    const result = await query<TunnelConfig>(
      `UPDATE tunnels SET ${updates.join(', ')} WHERE id = $${paramCount} RETURNING *`,
      values
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error('[Tunnels] Update error:', error);
    res.status(500).json({ error: 'Failed to update tunnel' });
  }
});

/**
 * DELETE /api/tunnels/:id
 * Delete a tunnel
 */
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole;

    // Check ownership
    const existing = await query<TunnelConfig>(
      `SELECT * FROM tunnels WHERE id = $1`,
      [tunnelId]
    );

    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Tunnel not found' });
    }

    if (userRole !== 'admin' && existing.rows[0].created_by !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Stop if running
    const status = tunnelService.getTunnelStatus(tunnelId);
    if (status.running) {
      await tunnelService.stopTunnel(tunnelId, userId, req.ip);
    }

    // Delete (cascade will remove instances and audit)
    await query('DELETE FROM tunnels WHERE id = $1', [tunnelId]);

    res.json({ success: true });
  } catch (error) {
    console.error('[Tunnels] Delete error:', error);
    res.status(500).json({ error: 'Failed to delete tunnel' });
  }
});

// ============================================================================
// TUNNEL CONTROL
// ============================================================================

/**
 * POST /api/tunnels/:id/start
 * Start a tunnel
 */
router.post('/:id/start', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;

    const result = await tunnelService.startTunnel(tunnelId, userId, req.ip);

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    res.json({
      success: true,
      instanceId: result.instanceId,
      ...tunnelService.getTunnelStatus(tunnelId),
    });
  } catch (error) {
    console.error('[Tunnels] Start error:', error);
    res.status(500).json({ error: 'Failed to start tunnel' });
  }
});

/**
 * POST /api/tunnels/:id/stop
 * Stop a tunnel
 */
router.post('/:id/stop', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;

    const result = await tunnelService.stopTunnel(tunnelId, userId, req.ip);

    if (!result.success) {
      return res.status(400).json({ error: result.error });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('[Tunnels] Stop error:', error);
    res.status(500).json({ error: 'Failed to stop tunnel' });
  }
});

/**
 * GET /api/tunnels/:id/status
 * Get tunnel status
 */
router.get('/:id/status', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const status = tunnelService.getTunnelStatus(tunnelId);
    res.json(status);
  } catch (error) {
    console.error('[Tunnels] Status error:', error);
    res.status(500).json({ error: 'Failed to get status' });
  }
});

// ============================================================================
// AUDIT LOGS
// ============================================================================

/**
 * GET /api/tunnels/:id/audit
 * Get tunnel audit log
 */
router.get('/:id/audit', async (req: Request, res: Response) => {
  try {
    const tunnelId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const userRole = req.session.userRole;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const offset = parseInt(req.query.offset as string) || 0;

    // Check access
    const tunnel = await query<TunnelConfig>(
      `SELECT * FROM tunnels WHERE id = $1`,
      [tunnelId]
    );

    if (tunnel.rows.length === 0) {
      return res.status(404).json({ error: 'Tunnel not found' });
    }

    if (userRole !== 'admin' && tunnel.rows[0].created_by !== userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const audit = await query(
      `SELECT ta.*, u.email as user_email
       FROM tunnel_audit ta
       JOIN users u ON ta.user_id = u.id
       WHERE ta.tunnel_id = $1
       ORDER BY ta.created_at DESC
       LIMIT $2 OFFSET $3`,
      [tunnelId, limit, offset]
    );

    const count = await query(
      `SELECT COUNT(*) FROM tunnel_audit WHERE tunnel_id = $1`,
      [tunnelId]
    );

    res.json({
      logs: audit.rows,
      total: parseInt(count.rows[0].count),
      limit,
      offset,
    });
  } catch (error) {
    console.error('[Tunnels] Audit error:', error);
    res.status(500).json({ error: 'Failed to get audit log' });
  }
});

// ============================================================================
// FOLDERS
// ============================================================================

/**
 * GET /api/tunnels/folders
 * List session folders
 */
router.get('/folders/list', async (req: Request, res: Response) => {
  try {
    const userId = req.session.userId!;

    const folders = await query(
      `SELECT * FROM session_folders WHERE user_id = $1 ORDER BY sort_order, name`,
      [userId]
    );

    res.json(folders.rows);
  } catch (error) {
    console.error('[Folders] List error:', error);
    res.status(500).json({ error: 'Failed to list folders' });
  }
});

/**
 * POST /api/tunnels/folders
 * Create a folder
 */
router.post('/folders', async (req: Request, res: Response) => {
  try {
    const userId = req.session.userId!;
    const { name, description, icon, color, parent_id } = req.body;

    const result = await query(
      `INSERT INTO session_folders (name, description, icon, color, parent_id, user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [name, description, icon || 'folder', color || '#6366f1', parent_id, userId]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('[Folders] Create error:', error);
    res.status(500).json({ error: 'Failed to create folder' });
  }
});

/**
 * PUT /api/tunnels/folders/:id
 * Update a folder
 */
router.put('/folders/:id', async (req: Request, res: Response) => {
  try {
    const folderId = parseInt(req.params.id);
    const userId = req.session.userId!;
    const { name, description, icon, color, parent_id, sort_order } = req.body;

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

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    console.error('[Folders] Update error:', error);
    res.status(500).json({ error: 'Failed to update folder' });
  }
});

/**
 * DELETE /api/tunnels/folders/:id
 * Delete a folder
 */
router.delete('/folders/:id', async (req: Request, res: Response) => {
  try {
    const folderId = parseInt(req.params.id);
    const userId = req.session.userId!;

    const result = await query(
      `DELETE FROM session_folders WHERE id = $1 AND user_id = $2 RETURNING id`,
      [folderId, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    res.json({ success: true });
  } catch (error) {
    console.error('[Folders] Delete error:', error);
    res.status(500).json({ error: 'Failed to delete folder' });
  }
});

export default router;
