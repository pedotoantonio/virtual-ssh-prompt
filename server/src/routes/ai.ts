/**
 * AI Assistant Routes
 */

import { Router, Request, Response } from 'express';
import { requireAuth, checkServerAccess } from '../middleware/auth.js';
import { getAIService } from '../ai/services/ai.service.js';
import { getAvailableProviders } from '../ai/providers/index.js';
import type { AISuggestRequest, AIMode, UserRole } from '../types/index.js';

const router = Router();
const aiService = getAIService();

// Terminal context cache (populated via WebSocket)
const terminalContextCache = new Map<string, {
  output: string[];
  currentDirectory: string;
  osInfo?: string;
  fileList?: string[];
  updatedAt: number;
}>();

/**
 * POST /api/ai/suggest
 * Generate AI command suggestions
 */
router.post('/suggest', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const userRole = req.session.userRole as UserRole;
    const body = req.body as AISuggestRequest;

    // Validate request
    if (!body.serverId || !body.goal || !body.mode) {
      res.status(400).json({ error: 'Missing required fields: serverId, goal, mode' });
      return;
    }

    // Validate mode
    const validModes: AIMode[] = ['suggest', 'draft', 'safe-execute'];
    if (!validModes.includes(body.mode)) {
      res.status(400).json({ error: 'Invalid mode. Must be: suggest, draft, or safe-execute' });
      return;
    }

    // Check server access
    const hasAccess = await checkServerAccess(userId, body.serverId, userRole);
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied to this server' });
      return;
    }

    // Get terminal context from cache if session provided
    let terminalContext;
    if (body.sessionId) {
      const cached = terminalContextCache.get(body.sessionId);
      if (cached && Date.now() - cached.updatedAt < 60000) { // 1 minute TTL
        terminalContext = cached;
      }
    }

    // Generate suggestions
    const result = await aiService.suggest({
      userId,
      serverId: body.serverId,
      sessionId: body.sessionId,
      goal: body.goal,
      mode: body.mode,
      contextOptions: {
        shareTerminalOutput: body.context?.shareTerminalOutput ?? true,
        shareFileList: body.context?.shareFileList ?? false,
        terminalOutputLines: body.context?.terminalOutputLines ?? 50,
      },
      terminalContext,
    });

    res.json({
      suggestions: result.suggestions,
      summary: result.summary,
      auditId: result.auditId,
    });
  } catch (error) {
    console.error('[AI] Suggest error:', error);

    if (error instanceof Error && error.message.includes('Rate limit')) {
      res.status(429).json({ error: error.message });
      return;
    }

    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to generate suggestions',
    });
  }
});

/**
 * POST /api/ai/insert
 * Record command insertion (actual execution happens via WebSocket)
 */
router.post('/insert', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const { auditId, commandIndex, confirmed } = req.body;

    if (typeof auditId !== 'number' || typeof commandIndex !== 'number') {
      res.status(400).json({ error: 'Missing required fields: auditId, commandIndex' });
      return;
    }

    // Record the execution in audit
    await aiService.recordExecution(auditId, commandIndex);

    res.json({ success: true });
  } catch (error) {
    console.error('[AI] Insert error:', error);
    res.status(500).json({ error: 'Failed to record command insertion' });
  }
});

/**
 * POST /api/ai/cancel/:id
 * Cancel/mark audit as cancelled
 */
router.post('/cancel/:id', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const auditId = parseInt(req.params.id);

    if (isNaN(auditId)) {
      res.status(400).json({ error: 'Invalid audit ID' });
      return;
    }

    await aiService.updateAuditStatus(auditId, 'cancelled');

    res.json({ success: true });
  } catch (error) {
    console.error('[AI] Cancel error:', error);
    res.status(500).json({ error: 'Failed to cancel' });
  }
});

/**
 * GET /api/ai/history
 * Get AI interaction history for current user
 */
router.get('/history', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.session.userId!;
    const limit = parseInt(req.query.limit as string) || 50;
    const serverId = req.query.serverId ? parseInt(req.query.serverId as string) : undefined;

    const history = await aiService.getHistory(userId, { limit, serverId });

    res.json({ history });
  } catch (error) {
    console.error('[AI] History error:', error);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

/**
 * GET /api/ai/providers
 * Get available AI providers
 */
router.get('/providers', requireAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    const providers = getAvailableProviders();
    res.json({ providers });
  } catch (error) {
    console.error('[AI] Providers error:', error);
    res.status(500).json({ error: 'Failed to fetch providers' });
  }
});

/**
 * Update terminal context from WebSocket
 * Called internally, not an HTTP endpoint
 */
export function updateTerminalContext(
  sessionId: string,
  context: {
    output: string[];
    currentDirectory: string;
    osInfo?: string;
    fileList?: string[];
  }
): void {
  terminalContextCache.set(sessionId, {
    ...context,
    updatedAt: Date.now(),
  });

  // Cleanup old entries (older than 5 minutes)
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  for (const [key, value] of terminalContextCache.entries()) {
    if (value.updatedAt < fiveMinutesAgo) {
      terminalContextCache.delete(key);
    }
  }
}

/**
 * Clear terminal context when session ends
 */
export function clearTerminalContext(sessionId: string): void {
  terminalContextCache.delete(sessionId);
}

export default router;
