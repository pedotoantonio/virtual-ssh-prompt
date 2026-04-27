/**
 * Procedure Service
 * AI-generated and template-based multi-step procedures
 */

import { query } from '../db/connection.js';

export type ProcedureStepType = 'command' | 'snippet' | 'condition' | 'wait' | 'prompt';
export type ProcedureOnFailure = 'stop' | 'continue' | 'ask';
export type ProcedureStatus = 'pending' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type StepResultStatus = 'pending' | 'running' | 'success' | 'failed' | 'skipped';

export interface ProcedureStep {
  id: string;
  type: ProcedureStepType;
  command?: string;
  snippetId?: number;
  description: string;
  requiresConfirmation: boolean;
  onFailure: ProcedureOnFailure;
  timeout?: number;
  expectedOutput?: string;
  variables?: Record<string, string>;
}

export interface ProcedureVariable {
  default?: string;
  description?: string;
  required: boolean;
}

export interface ProcedureTemplate {
  id: number;
  name: string;
  description?: string;
  steps: ProcedureStep[];
  variables: Record<string, ProcedureVariable>;
  tags: string[];
  isPublic: boolean;
  createdBy: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface StepResult {
  stepId: string;
  status: StepResultStatus;
  output?: string;
  error?: string;
  executedAt?: Date;
  duration?: number;
}

export interface ProcedureExecution {
  id: number;
  templateId?: number;
  userId: number;
  serverId: number;
  sessionId?: string;
  name: string;
  steps: ProcedureStep[];
  currentStep: number;
  status: ProcedureStatus;
  variables: Record<string, string>;
  stepResults: StepResult[];
  startedAt?: Date;
  completedAt?: Date;
  createdAt: Date;
}

class ProcedureService {
  /**
   * Create procedure template
   */
  async createTemplate(
    userId: number,
    template: Omit<ProcedureTemplate, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>
  ): Promise<number> {
    const result = await query(
      `INSERT INTO procedure_templates (name, description, steps, variables, tags, is_public, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        template.name,
        template.description || null,
        JSON.stringify(template.steps),
        JSON.stringify(template.variables),
        template.tags || [],
        template.isPublic || false,
        userId,
      ]
    );
    return result.rows[0].id;
  }

  /**
   * Get template by ID
   */
  async getTemplate(userId: number, templateId: number): Promise<ProcedureTemplate | null> {
    const result = await query(
      `SELECT * FROM procedure_templates
       WHERE id = $1 AND (created_by = $2 OR is_public = true)`,
      [templateId, userId]
    );

    if (result.rows.length === 0) return null;

    const row = result.rows[0];
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      steps: row.steps,
      variables: row.variables,
      tags: row.tags || [],
      isPublic: row.is_public,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * List templates
   */
  async listTemplates(
    userId: number,
    options?: { search?: string; tags?: string[]; publicOnly?: boolean }
  ): Promise<ProcedureTemplate[]> {
    let whereClause = '(created_by = $1 OR is_public = true)';
    const params: any[] = [userId];
    let paramIndex = 2;

    if (options?.publicOnly) {
      whereClause = 'is_public = true';
    }

    if (options?.search) {
      whereClause += ` AND (name ILIKE $${paramIndex} OR description ILIKE $${paramIndex})`;
      params.push(`%${options.search}%`);
      paramIndex++;
    }

    if (options?.tags && options.tags.length > 0) {
      whereClause += ` AND tags && $${paramIndex}`;
      params.push(options.tags);
      paramIndex++;
    }

    const result = await query(
      `SELECT * FROM procedure_templates WHERE ${whereClause}
       ORDER BY created_at DESC`,
      params
    );

    return result.rows.map(row => ({
      id: row.id,
      name: row.name,
      description: row.description,
      steps: row.steps,
      variables: row.variables,
      tags: row.tags || [],
      isPublic: row.is_public,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Update template
   */
  async updateTemplate(
    userId: number,
    templateId: number,
    updates: Partial<Omit<ProcedureTemplate, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>
  ): Promise<boolean> {
    const setClauses: string[] = ['updated_at = NOW()'];
    const params: any[] = [];
    let paramIndex = 1;

    if (updates.name !== undefined) {
      setClauses.push(`name = $${paramIndex}`);
      params.push(updates.name);
      paramIndex++;
    }

    if (updates.description !== undefined) {
      setClauses.push(`description = $${paramIndex}`);
      params.push(updates.description);
      paramIndex++;
    }

    if (updates.steps !== undefined) {
      setClauses.push(`steps = $${paramIndex}`);
      params.push(JSON.stringify(updates.steps));
      paramIndex++;
    }

    if (updates.variables !== undefined) {
      setClauses.push(`variables = $${paramIndex}`);
      params.push(JSON.stringify(updates.variables));
      paramIndex++;
    }

    if (updates.tags !== undefined) {
      setClauses.push(`tags = $${paramIndex}`);
      params.push(updates.tags);
      paramIndex++;
    }

    if (updates.isPublic !== undefined) {
      setClauses.push(`is_public = $${paramIndex}`);
      params.push(updates.isPublic);
      paramIndex++;
    }

    params.push(templateId);
    params.push(userId);

    const result = await query(
      `UPDATE procedure_templates SET ${setClauses.join(', ')}
       WHERE id = $${paramIndex} AND created_by = $${paramIndex + 1}`,
      params
    );

    return (result.rowCount || 0) > 0;
  }

  /**
   * Delete template
   */
  async deleteTemplate(userId: number, templateId: number): Promise<boolean> {
    const result = await query(
      `DELETE FROM procedure_templates WHERE id = $1 AND created_by = $2`,
      [templateId, userId]
    );
    return (result.rowCount || 0) > 0;
  }

  /**
   * Start procedure execution
   */
  async startExecution(
    userId: number,
    serverId: number,
    options: {
      templateId?: number;
      sessionId?: string;
      name?: string;
      steps?: ProcedureStep[];
      variables?: Record<string, string>;
    }
  ): Promise<number> {
    let steps: ProcedureStep[];
    let name: string;

    if (options.templateId) {
      // Load from template
      const template = await this.getTemplate(userId, options.templateId);
      if (!template) {
        throw new Error('Template not found');
      }

      steps = this.resolveVariables(template.steps, options.variables || {}, template.variables);
      name = template.name;
    } else if (options.steps) {
      // Ad-hoc execution
      steps = options.steps;
      name = options.name || 'Ad-hoc Procedure';
    } else {
      throw new Error('Either templateId or steps must be provided');
    }

    const result = await query(
      `INSERT INTO procedure_executions
       (template_id, user_id, server_id, session_id, name, steps, variables, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id`,
      [
        options.templateId || null,
        userId,
        serverId,
        options.sessionId || null,
        name,
        JSON.stringify(steps),
        JSON.stringify(options.variables || {}),
      ]
    );

    return result.rows[0].id;
  }

  /**
   * Get execution by ID
   */
  async getExecution(userId: number, executionId: number): Promise<ProcedureExecution | null> {
    const result = await query(
      `SELECT * FROM procedure_executions WHERE id = $1 AND user_id = $2`,
      [executionId, userId]
    );

    if (result.rows.length === 0) return null;

    const row = result.rows[0];
    return {
      id: row.id,
      templateId: row.template_id,
      userId: row.user_id,
      serverId: row.server_id,
      sessionId: row.session_id,
      name: row.name,
      steps: row.steps,
      currentStep: row.current_step,
      status: row.status,
      variables: row.variables,
      stepResults: row.step_results || [],
      startedAt: row.started_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    };
  }

  /**
   * Update execution status
   */
  async updateExecution(
    executionId: number,
    updates: {
      currentStep?: number;
      status?: ProcedureStatus;
      stepResults?: StepResult[];
      startedAt?: Date;
      completedAt?: Date;
    }
  ): Promise<void> {
    const setClauses: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (updates.currentStep !== undefined) {
      setClauses.push(`current_step = $${paramIndex}`);
      params.push(updates.currentStep);
      paramIndex++;
    }

    if (updates.status !== undefined) {
      setClauses.push(`status = $${paramIndex}`);
      params.push(updates.status);
      paramIndex++;
    }

    if (updates.stepResults !== undefined) {
      setClauses.push(`step_results = $${paramIndex}`);
      params.push(JSON.stringify(updates.stepResults));
      paramIndex++;
    }

    if (updates.startedAt !== undefined) {
      setClauses.push(`started_at = $${paramIndex}`);
      params.push(updates.startedAt);
      paramIndex++;
    }

    if (updates.completedAt !== undefined) {
      setClauses.push(`completed_at = $${paramIndex}`);
      params.push(updates.completedAt);
      paramIndex++;
    }

    if (setClauses.length === 0) return;

    params.push(executionId);

    await query(
      `UPDATE procedure_executions SET ${setClauses.join(', ')} WHERE id = $${paramIndex}`,
      params
    );
  }

  /**
   * Record step result
   */
  async recordStepResult(
    executionId: number,
    result: StepResult
  ): Promise<void> {
    // Get current results
    const execResult = await query(
      `SELECT step_results FROM procedure_executions WHERE id = $1`,
      [executionId]
    );

    if (execResult.rows.length === 0) return;

    const stepResults: StepResult[] = execResult.rows[0].step_results || [];

    // Update or add result
    const existingIndex = stepResults.findIndex(r => r.stepId === result.stepId);
    if (existingIndex >= 0) {
      stepResults[existingIndex] = result;
    } else {
      stepResults.push(result);
    }

    await query(
      `UPDATE procedure_executions SET step_results = $1 WHERE id = $2`,
      [JSON.stringify(stepResults), executionId]
    );
  }

  /**
   * List executions
   */
  async listExecutions(
    userId: number,
    options?: { serverId?: number; status?: ProcedureStatus; limit?: number }
  ): Promise<ProcedureExecution[]> {
    let whereClause = 'user_id = $1';
    const params: any[] = [userId];
    let paramIndex = 2;

    if (options?.serverId) {
      whereClause += ` AND server_id = $${paramIndex}`;
      params.push(options.serverId);
      paramIndex++;
    }

    if (options?.status) {
      whereClause += ` AND status = $${paramIndex}`;
      params.push(options.status);
      paramIndex++;
    }

    let limitClause = '';
    if (options?.limit) {
      limitClause = ` LIMIT ${options.limit}`;
    }

    const result = await query(
      `SELECT * FROM procedure_executions WHERE ${whereClause}
       ORDER BY created_at DESC${limitClause}`,
      params
    );

    return result.rows.map(row => ({
      id: row.id,
      templateId: row.template_id,
      userId: row.user_id,
      serverId: row.server_id,
      sessionId: row.session_id,
      name: row.name,
      steps: row.steps,
      currentStep: row.current_step,
      status: row.status,
      variables: row.variables,
      stepResults: row.step_results || [],
      startedAt: row.started_at,
      completedAt: row.completed_at,
      createdAt: row.created_at,
    }));
  }

  /**
   * Get dry-run preview of procedure
   */
  async dryRun(
    userId: number,
    templateId: number,
    variables: Record<string, string>
  ): Promise<ProcedureStep[]> {
    const template = await this.getTemplate(userId, templateId);
    if (!template) {
      throw new Error('Template not found');
    }

    return this.resolveVariables(template.steps, variables, template.variables);
  }

  /**
   * Resolve variables in procedure steps
   */
  private resolveVariables(
    steps: ProcedureStep[],
    providedVars: Record<string, string>,
    templateVars: Record<string, ProcedureVariable>
  ): ProcedureStep[] {
    // Merge provided vars with defaults
    const variables: Record<string, string> = {};

    for (const [key, def] of Object.entries(templateVars)) {
      if (providedVars[key] !== undefined) {
        variables[key] = providedVars[key];
      } else if (def.default !== undefined) {
        variables[key] = def.default;
      } else if (def.required) {
        throw new Error(`Required variable "${key}" not provided`);
      }
    }

    // Also include any extra provided vars
    for (const [key, value] of Object.entries(providedVars)) {
      if (!(key in variables)) {
        variables[key] = value;
      }
    }

    // Resolve variables in steps
    return steps.map(step => ({
      ...step,
      command: step.command ? this.substituteVars(step.command, variables) : undefined,
      description: this.substituteVars(step.description, variables),
    }));
  }

  /**
   * Substitute ${VAR} patterns in string
   */
  private substituteVars(template: string, variables: Record<string, string>): string {
    return template.replace(/\$\{(\w+)(?::([^}]*))?\}/g, (_, name, defaultVal) => {
      return variables[name] ?? defaultVal ?? '';
    });
  }

  /**
   * Cancel execution
   */
  async cancelExecution(userId: number, executionId: number): Promise<boolean> {
    const result = await query(
      `UPDATE procedure_executions
       SET status = 'cancelled', completed_at = NOW()
       WHERE id = $1 AND user_id = $2 AND status IN ('pending', 'running', 'paused')`,
      [executionId, userId]
    );
    return (result.rowCount || 0) > 0;
  }
}

export const procedureService = new ProcedureService();
