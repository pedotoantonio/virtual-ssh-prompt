/**
 * AI Service - Main orchestration for AI features
 */

import type { AIMode, CommandSuggestion, AIContext, RiskLevel, AIAuditRecord } from '../../types/ai.js';
import { getAIProvider } from '../providers/index.js';
import { getSafetyService } from './safety.service.js';
import { getContextService } from './context.service.js';
import { pool, query } from '../../db/connection.js';

interface SuggestOptions {
  userId: number;
  serverId: number;
  sessionId?: string;
  goal: string;
  mode: AIMode;
  contextOptions: {
    shareTerminalOutput: boolean;
    shareFileList: boolean;
    terminalOutputLines?: number;
  };
  terminalContext?: {
    output: string[];
    currentDirectory: string;
    osInfo?: string;
    fileList?: string[];
  };
}

interface SuggestResult {
  suggestions: CommandSuggestion[];
  summary: string;
  auditId: number;
}

// Simple in-memory rate limiter
const rateLimitMap = new Map<number, { count: number; resetAt: number }>();

export class AIService {
  private safetyService = getSafetyService();
  private contextService = getContextService();
  private rateLimitWindow = parseInt(process.env.AI_RATE_LIMIT_WINDOW || '60000'); // 1 minute
  private rateLimitMax = parseInt(process.env.AI_RATE_LIMIT_MAX || '10');

  /**
   * Generate AI suggestions for a goal
   */
  async suggest(options: SuggestOptions): Promise<SuggestResult> {
    const startTime = Date.now();

    // Check rate limit
    this.checkRateLimit(options.userId);

    // Build context
    const context = await this.contextService.buildContext(
      options.serverId,
      options.sessionId,
      options.contextOptions,
      options.terminalContext
    );

    // Add file list if available and allowed
    if (options.contextOptions.shareFileList && options.terminalContext?.fileList) {
      context.fileList = options.terminalContext.fileList;
    }

    // Get AI provider and generate suggestions
    const provider = getAIProvider();
    let suggestions: CommandSuggestion[] = [];
    let summary = '';
    let tokensUsed = 0;
    let errorMessage: string | null = null;

    try {
      const result = await provider.generateSuggestions(options.goal, options.mode, context);
      suggestions = this.safetyService.validateSuggestions(result.suggestions);
      summary = result.summary;
      tokensUsed = result.tokensUsed;

      // Filter out any blocked commands
      suggestions = suggestions.filter(s => !this.safetyService.isBlocked(s.command));
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw error;
    } finally {
      // Log to audit table
      const responseTime = Date.now() - startTime;
      const auditId = await this.createAuditRecord({
        userId: options.userId,
        serverId: options.serverId,
        sessionId: options.sessionId,
        goal: options.goal,
        context,
        provider: provider.name,
        suggestions,
        tokensUsed,
        responseTime,
        errorMessage,
      });

      if (errorMessage) {
        // Re-throw after logging
        return { suggestions: [], summary: '', auditId };
      }

      return { suggestions, summary, auditId };
    }
  }

  /**
   * Record command execution in audit
   */
  async recordExecution(auditId: number, commandIndex: number): Promise<void> {
    await pool.query(
      `UPDATE ai_audit
       SET commands_executed = commands_executed || $1::jsonb,
           execution_status = CASE
             WHEN commands_executed = '[]'::jsonb THEN 'partial'
             ELSE execution_status
           END
       WHERE id = $2`,
      [JSON.stringify([commandIndex]), auditId]
    );
  }

  /**
   * Mark audit record as completed or cancelled
   */
  async updateAuditStatus(auditId: number, status: 'completed' | 'cancelled'): Promise<void> {
    await pool.query(
      'UPDATE ai_audit SET execution_status = $1 WHERE id = $2',
      [status, auditId]
    );
  }

  /**
   * Get AI history for a user
   */
  async getHistory(
    userId: number,
    options: { limit?: number; serverId?: number }
  ): Promise<AIAuditRecord[]> {
    let query = `
      SELECT id, user_id, server_id, session_id, ts, goal_text, context_summary,
             provider, model, commands_proposed, risk_levels, commands_executed,
             execution_status, tokens_used, response_time_ms, error_message
      FROM ai_audit
      WHERE user_id = $1
    `;
    const params: (number | undefined)[] = [userId];

    if (options.serverId) {
      query += ' AND server_id = $2';
      params.push(options.serverId);
    }

    query += ' ORDER BY ts DESC LIMIT $' + (params.length + 1);
    params.push(options.limit || 50);

    const result = await pool.query(query, params);

    return result.rows.map((row: Record<string, unknown>) => ({
      ...row,
      commands_proposed: row.commands_proposed as CommandSuggestion[],
      risk_levels: row.risk_levels as RiskLevel[],
      commands_executed: row.commands_executed as number[],
    })) as AIAuditRecord[];
  }

  /**
   * Check rate limit for user
   */
  private checkRateLimit(userId: number): void {
    const now = Date.now();
    const userLimit = rateLimitMap.get(userId);

    if (!userLimit || now > userLimit.resetAt) {
      rateLimitMap.set(userId, { count: 1, resetAt: now + this.rateLimitWindow });
      return;
    }

    if (userLimit.count >= this.rateLimitMax) {
      const waitSeconds = Math.ceil((userLimit.resetAt - now) / 1000);
      throw new Error(`Rate limit exceeded. Please wait ${waitSeconds} seconds.`);
    }

    userLimit.count++;
  }

  /**
   * Create audit record in database
   */
  private async createAuditRecord(params: {
    userId: number;
    serverId: number;
    sessionId?: string;
    goal: string;
    context: AIContext;
    provider: string;
    suggestions: CommandSuggestion[];
    tokensUsed: number;
    responseTime: number;
    errorMessage: string | null;
  }): Promise<number> {
    const contextSummary = this.contextService.summarizeContext(params.context);
    const riskLevels = params.suggestions.map(s => s.riskLevel);

    const result = await pool.query<{ id: number }>(
      `INSERT INTO ai_audit (
        user_id, server_id, session_id, goal_text, context_summary,
        provider, commands_proposed, risk_levels, tokens_used,
        response_time_ms, error_message, execution_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING id`,
      [
        params.userId,
        params.serverId,
        params.sessionId || null,
        params.goal,
        contextSummary,
        params.provider,
        JSON.stringify(params.suggestions),
        JSON.stringify(riskLevels),
        params.tokensUsed,
        params.responseTime,
        params.errorMessage,
        params.errorMessage ? 'cancelled' : 'pending',
      ]
    );

    return result.rows[0].id;
  }
}

// Singleton instance
let aiService: AIService | null = null;

export function getAIService(): AIService {
  if (!aiService) {
    aiService = new AIService();
  }
  return aiService;
}
