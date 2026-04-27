/**
 * Multi-Execution Routes
 * Execute commands across multiple SSH sessions simultaneously
 */

import { Router, Request, Response } from 'express';
import { query } from '../db/connection.js';
import { requireAuth } from '../middleware/auth.js';
import { getSession, getActiveSessions } from '../services/ssh.js';
import { broadcastToSession } from '../services/websocket.js';

const router = Router();

interface MultiExecJob {
  id: number;
  user_id: number;
  name: string | null;
  command: string;
  session_ids: string[];
  server_ids: number[];
  status: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  timeout_ms: number;
}

interface MultiExecResult {
  id: number;
  job_id: number;
  session_id: string;
  server_id: number;
  server_name: string;
  output: string | null;
  exit_code: number | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  error_message: string | null;
}

/**
 * POST /api/multiexec/execute
 * Execute a command on multiple sessions
 */
router.post('/execute', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const { sessionIds, command, name, timeout = 30000 } = req.body;

    if (!Array.isArray(sessionIds) || sessionIds.length === 0) {
      res.status(400).json({ error: 'sessionIds must be a non-empty array' });
      return;
    }

    if (!command || typeof command !== 'string') {
      res.status(400).json({ error: 'command is required' });
      return;
    }

    // Validate all sessions exist and belong to user
    const activeSessions = getActiveSessions();
    const validSessions: { sessionId: string; serverId: number; serverName: string }[] = [];

    for (const sessionId of sessionIds) {
      const session = activeSessions.find(s => s.sessionId === sessionId && s.userId === userId);
      if (session) {
        validSessions.push({
          sessionId: session.sessionId,
          serverId: session.serverId,
          serverName: session.serverName || `Server ${session.serverId}`,
        });
      }
    }

    if (validSessions.length === 0) {
      res.status(400).json({ error: 'No valid active sessions found' });
      return;
    }

    // Create job
    const jobResult = await query<MultiExecJob>(
      `INSERT INTO multi_exec_jobs (user_id, name, command, session_ids, server_ids, status, timeout_ms)
       VALUES ($1, $2, $3, $4, $5, 'running', $6)
       RETURNING *`,
      [
        userId,
        name || null,
        command,
        validSessions.map(s => s.sessionId),
        validSessions.map(s => s.serverId),
        timeout,
      ]
    );

    const job = jobResult.rows[0];

    // Create result entries for each session
    for (const session of validSessions) {
      await query(
        `INSERT INTO multi_exec_results (job_id, session_id, server_id, server_name, status)
         VALUES ($1, $2, $3, $4, 'pending')`,
        [job.id, session.sessionId, session.serverId, session.serverName]
      );
    }

    // Execute command on all sessions
    const results: any[] = [];

    await Promise.all(
      validSessions.map(async (session) => {
        const sshSession = getSession(session.sessionId);
        if (!sshSession || !sshSession.stream) {
          await query(
            `UPDATE multi_exec_results SET status = 'failed', error_message = 'Session not found or not connected'
             WHERE job_id = $1 AND session_id = $2`,
            [job.id, session.sessionId]
          );
          results.push({
            sessionId: session.sessionId,
            serverName: session.serverName,
            status: 'failed',
            error: 'Session not found or not connected',
          });
          return;
        }

        // Store stream reference (TypeScript narrowing)
        const stream = sshSession.stream;

        // Mark as running
        await query(
          `UPDATE multi_exec_results SET status = 'running', started_at = NOW()
           WHERE job_id = $1 AND session_id = $2`,
          [job.id, session.sessionId]
        );

        // Collect output for this command
        let output = '';
        const outputPromise = new Promise<{ output: string; exitCode: number | null }>((resolve) => {
          const timeoutId = setTimeout(() => {
            resolve({ output, exitCode: null });
          }, timeout);

          // Listen for output - we'll use a marker to know when command is done
          const marker = `__MULTIEXEC_END_${job.id}_${session.sessionId}__`;
          const commandWithMarker = `${command}; echo "${marker}"`;

          // Write command to stream
          stream.write(commandWithMarker + '\n');

          // Capture output
          const outputHandler = (data: Buffer) => {
            const chunk = data.toString();
            if (chunk.includes(marker)) {
              clearTimeout(timeoutId);
              output += chunk.replace(marker, '').replace(/\n$/, '');
              stream.removeListener('data', outputHandler);
              resolve({ output: output.trim(), exitCode: 0 });
            } else {
              output += chunk;
            }
          };

          stream.on('data', outputHandler);
        });

        const { output: finalOutput, exitCode } = await outputPromise;

        // Update result
        await query(
          `UPDATE multi_exec_results
           SET status = 'completed', output = $1, exit_code = $2, completed_at = NOW()
           WHERE job_id = $3 AND session_id = $4`,
          [finalOutput, exitCode, job.id, session.sessionId]
        );

        results.push({
          sessionId: session.sessionId,
          serverName: session.serverName,
          serverId: session.serverId,
          status: 'completed',
          output: finalOutput,
          exitCode,
        });
      })
    );

    // Mark job as completed
    await query(
      `UPDATE multi_exec_jobs SET status = 'completed', completed_at = NOW(), started_at = NOW()
       WHERE id = $1`,
      [job.id]
    );

    res.json({
      jobId: job.id,
      command,
      sessionsCount: validSessions.length,
      results,
    });
  } catch (error) {
    console.error('[MultiExec] Error:', error);
    res.status(500).json({ error: 'Failed to execute multi-command' });
  }
});

/**
 * GET /api/multiexec/jobs
 * List multi-exec jobs for current user
 */
router.get('/jobs', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 100);
    const offset = parseInt(req.query.offset as string) || 0;

    const result = await query<MultiExecJob>(
      `SELECT * FROM multi_exec_jobs
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );

    const countResult = await query<{ count: string }>(
      'SELECT COUNT(*) FROM multi_exec_jobs WHERE user_id = $1',
      [userId]
    );

    res.json({
      jobs: result.rows,
      total: parseInt(countResult.rows[0].count),
    });
  } catch (error) {
    console.error('[MultiExec] Error listing jobs:', error);
    res.status(500).json({ error: 'Failed to list jobs' });
  }
});

/**
 * GET /api/multiexec/jobs/:id
 * Get a specific job with results
 */
router.get('/jobs/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const jobId = parseInt(req.params.id);

    const jobResult = await query<MultiExecJob>(
      'SELECT * FROM multi_exec_jobs WHERE id = $1 AND user_id = $2',
      [jobId, userId]
    );

    if (jobResult.rows.length === 0) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }

    const resultsResult = await query<MultiExecResult>(
      'SELECT * FROM multi_exec_results WHERE job_id = $1 ORDER BY server_name',
      [jobId]
    );

    res.json({
      job: jobResult.rows[0],
      results: resultsResult.rows,
    });
  } catch (error) {
    console.error('[MultiExec] Error getting job:', error);
    res.status(500).json({ error: 'Failed to get job' });
  }
});

/**
 * GET /api/multiexec/sessions
 * Get list of active sessions for current user (for session selection UI)
 */
router.get('/sessions', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const activeSessions = getActiveSessions();

    const userSessions = activeSessions
      .filter(s => s.userId === userId)
      .map(s => ({
        sessionId: s.sessionId,
        serverId: s.serverId,
        serverName: s.serverName || `Server ${s.serverId}`,
        connected: !!s.stream,
      }));

    res.json({ sessions: userSessions });
  } catch (error) {
    console.error('[MultiExec] Error listing sessions:', error);
    res.status(500).json({ error: 'Failed to list sessions' });
  }
});

export default router;
