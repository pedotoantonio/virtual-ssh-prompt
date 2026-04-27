/**
 * Sessions and Audit Log Routes
 */

import { Router, Request, Response } from 'express';
import { query } from '../db/connection.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import type { SSHSession, AuditCommand, UserRole } from '../types/index.js';

const router = Router();

/**
 * GET /api/sessions
 * List sessions (paginated)
 */
router.get('/', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const offset = (page - 1) * limit;

    const serverId = req.query.serverId ? parseInt(req.query.serverId as string) : null;
    const status = req.query.status as string;
    const fromDate = req.query.from as string;
    const toDate = req.query.to as string;

    // Build query
    let whereClause = '';
    const params: any[] = [];
    let paramCount = 1;

    // Non-admins can only see their own sessions
    if (userRole !== 'admin') {
      whereClause = `WHERE s.user_id = $${paramCount++}`;
      params.push(userId);
    }

    // Filter by server
    if (serverId) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `s.server_id = $${paramCount++}`;
      params.push(serverId);
    }

    // Filter by status
    if (status) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `s.status = $${paramCount++}`;
      params.push(status);
    }

    // Filter by date range
    if (fromDate) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `s.started_at >= $${paramCount++}`;
      params.push(fromDate);
    }

    if (toDate) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `s.started_at <= $${paramCount++}`;
      params.push(toDate);
    }

    // Count total
    const countResult = await query(
      `SELECT COUNT(*) FROM sessions s ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Get sessions
    params.push(limit, offset);
    const result = await query<SSHSession & { user_email: string; server_name: string }>(
      `SELECT s.*, u.email as user_email, srv.name as server_name, srv.host as server_host
       FROM sessions s
       LEFT JOIN users u ON s.user_id = u.id
       LEFT JOIN servers srv ON s.server_id = srv.id
       ${whereClause}
       ORDER BY s.started_at DESC
       LIMIT $${paramCount++} OFFSET $${paramCount}`,
      params
    );

    res.json({
      sessions: result.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('[Sessions] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/sessions/history
 * Get command history for current user (for Ctrl+R search)
 * NOTE: Must be defined BEFORE /:id to avoid matching "history" as an ID
 */
router.get('/history', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const limit = Math.min(parseInt(req.query.limit as string) || 500, 1000);
    const serverId = req.query.serverId ? parseInt(req.query.serverId as string) : null;
    const search = req.query.search as string;

    let whereClause = 'WHERE s.user_id = $1';
    const params: any[] = [userId];
    let paramCount = 2;

    if (serverId) {
      whereClause += ` AND s.server_id = $${paramCount++}`;
      params.push(serverId);
    }

    if (search) {
      whereClause += ` AND ac.command_masked ILIKE $${paramCount++}`;
      params.push(`%${search}%`);
    }

    params.push(limit);

    const result = await query(
      `SELECT DISTINCT ON (ac.command_masked)
         ac.command_masked as command,
         ac.ts as timestamp,
         s.server_id,
         srv.name as server_name
       FROM audit_commands ac
       JOIN sessions s ON ac.session_id = s.id
       LEFT JOIN servers srv ON s.server_id = srv.id
       ${whereClause}
       ORDER BY ac.command_masked, ac.ts DESC
       LIMIT $${paramCount}`,
      params
    );

    // Re-sort by timestamp descending
    const history = result.rows.sort((a: any, b: any) =>
      new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    res.json({ history });
  } catch (error) {
    console.error('[Sessions] History error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/sessions/stats/overview
 * Get session statistics (admin only)
 * NOTE: Must be defined BEFORE /:id
 */
router.get('/stats/overview', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const fromDate = req.query.from as string || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    // Total sessions
    const totalResult = await query(
      `SELECT COUNT(*) FROM sessions WHERE started_at >= $1`,
      [fromDate]
    );

    // Sessions by status
    const byStatusResult = await query(
      `SELECT status, COUNT(*) FROM sessions
       WHERE started_at >= $1
       GROUP BY status`,
      [fromDate]
    );

    // Sessions by server
    const byServerResult = await query(
      `SELECT srv.name, srv.host, COUNT(*) as count
       FROM sessions s
       LEFT JOIN servers srv ON s.server_id = srv.id
       WHERE s.started_at >= $1
       GROUP BY srv.id, srv.name, srv.host
       ORDER BY count DESC
       LIMIT 10`,
      [fromDate]
    );

    // Sessions by user
    const byUserResult = await query(
      `SELECT u.email, COUNT(*) as count
       FROM sessions s
       LEFT JOIN users u ON s.user_id = u.id
       WHERE s.started_at >= $1
       GROUP BY u.id, u.email
       ORDER BY count DESC
       LIMIT 10`,
      [fromDate]
    );

    // Average session duration
    const durationResult = await query(
      `SELECT AVG(EXTRACT(EPOCH FROM (ended_at - started_at))) as avg_duration
       FROM sessions
       WHERE started_at >= $1 AND ended_at IS NOT NULL`,
      [fromDate]
    );

    res.json({
      total: parseInt(totalResult.rows[0].count),
      byStatus: byStatusResult.rows.reduce((acc, row) => {
        acc[row.status] = parseInt(row.count);
        return acc;
      }, {} as Record<string, number>),
      topServers: byServerResult.rows,
      topUsers: byUserResult.rows,
      avgDurationSeconds: parseFloat(durationResult.rows[0].avg_duration) || 0,
    });
  } catch (error) {
    console.error('[Sessions] Stats error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/sessions/:id
 * Get session details with commands
 */
router.get('/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const sessionId = req.params.id;
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;

    // Get session
    const sessionResult = await query<SSHSession & { user_email: string; server_name: string }>(
      `SELECT s.*, u.email as user_email, srv.name as server_name, srv.host as server_host
       FROM sessions s
       LEFT JOIN users u ON s.user_id = u.id
       LEFT JOIN servers srv ON s.server_id = srv.id
       WHERE s.id = $1`,
      [sessionId]
    );

    if (sessionResult.rows.length === 0) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    const session = sessionResult.rows[0];

    // Check access (non-admins can only see their own sessions)
    if (userRole !== 'admin' && session.user_id !== userId) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    // Get commands for this session
    const commandsResult = await query<AuditCommand>(
      `SELECT * FROM audit_commands WHERE session_id = $1 ORDER BY ts ASC`,
      [sessionId]
    );

    res.json({
      session,
      commands: commandsResult.rows,
    });
  } catch (error) {
    console.error('[Sessions] Get error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/audit/commands
 * Search audit commands (admin only)
 */
router.get('/audit/commands', requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 100, 500);
    const offset = (page - 1) * limit;

    const search = req.query.search as string;
    const sessionId = req.query.sessionId as string;
    const fromDate = req.query.from as string;
    const toDate = req.query.to as string;

    // Build query
    let whereClause = '';
    const params: any[] = [];
    let paramCount = 1;

    if (sessionId) {
      whereClause = `WHERE ac.session_id = $${paramCount++}`;
      params.push(sessionId);
    }

    if (search) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `ac.command_masked ILIKE $${paramCount++}`;
      params.push(`%${search}%`);
    }

    if (fromDate) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `ac.ts >= $${paramCount++}`;
      params.push(fromDate);
    }

    if (toDate) {
      whereClause += (whereClause ? ' AND ' : 'WHERE ') + `ac.ts <= $${paramCount++}`;
      params.push(toDate);
    }

    // Count total
    const countResult = await query(
      `SELECT COUNT(*) FROM audit_commands ac ${whereClause}`,
      params
    );
    const total = parseInt(countResult.rows[0].count);

    // Get commands
    params.push(limit, offset);
    const result = await query(
      `SELECT ac.*, s.user_id, u.email as user_email, srv.name as server_name
       FROM audit_commands ac
       LEFT JOIN sessions s ON ac.session_id = s.id
       LEFT JOIN users u ON s.user_id = u.id
       LEFT JOIN servers srv ON s.server_id = srv.id
       ${whereClause}
       ORDER BY ac.ts DESC
       LIMIT $${paramCount++} OFFSET $${paramCount}`,
      params
    );

    res.json({
      commands: result.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('[Audit] Commands error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
