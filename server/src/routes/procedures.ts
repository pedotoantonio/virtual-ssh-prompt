/**
 * Procedure Routes
 * Multi-step command procedures and playbooks
 */

import { Router, Request, Response } from 'express';
import { requireAuth, checkServerAccess as checkAccess } from '../middleware/auth.js';
import { procedureLimiter } from '../middleware/rateLimit.js';
import { validate, schemas } from '../middleware/validation.js';
import { procedureService, ProcedureStep } from '../services/procedure.service.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);
router.use(procedureLimiter);

/**
 * GET /api/procedures/templates
 * List procedure templates
 */
router.get('/templates', async (req: Request, res: Response): Promise<void> => {
  try {
    const { search, tags, publicOnly } = req.query;

    const templates = await procedureService.listTemplates(req.session.userId!, {
      search: search as string,
      tags: tags ? (tags as string).split(',') : undefined,
      publicOnly: publicOnly === 'true',
    });

    res.json({ templates });
  } catch (error) {
    console.error('[Procedures] List templates error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/procedures/templates/:id
 * Get template by ID
 */
router.get('/templates/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const templateId = parseInt(req.params.id);

    if (isNaN(templateId)) {
      res.status(400).json({ error: 'Invalid template ID' });
      return;
    }

    const template = await procedureService.getTemplate(req.session.userId!, templateId);

    if (!template) {
      res.status(404).json({ error: 'Template not found' });
      return;
    }

    res.json({ template });
  } catch (error) {
    console.error('[Procedures] Get template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/templates
 * Create procedure template
 */
router.post('/templates', validate(schemas.procedureTemplate), async (req: Request, res: Response): Promise<void> => {
  try {
    const templateId = await procedureService.createTemplate(req.session.userId!, req.body);
    res.status(201).json({ id: templateId, message: 'Template created' });
  } catch (error) {
    console.error('[Procedures] Create template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/procedures/templates/:id
 * Update template
 */
router.put('/templates/:id', validate(schemas.procedureTemplate), async (req: Request, res: Response): Promise<void> => {
  try {
    const templateId = parseInt(req.params.id);

    if (isNaN(templateId)) {
      res.status(400).json({ error: 'Invalid template ID' });
      return;
    }

    const updated = await procedureService.updateTemplate(
      req.session.userId!,
      templateId,
      req.body
    );

    if (!updated) {
      res.status(404).json({ error: 'Template not found or not owned by you' });
      return;
    }

    res.json({ message: 'Template updated' });
  } catch (error) {
    console.error('[Procedures] Update template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/procedures/templates/:id
 * Delete template
 */
router.delete('/templates/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const templateId = parseInt(req.params.id);

    if (isNaN(templateId)) {
      res.status(400).json({ error: 'Invalid template ID' });
      return;
    }

    const deleted = await procedureService.deleteTemplate(req.session.userId!, templateId);

    if (!deleted) {
      res.status(404).json({ error: 'Template not found or not owned by you' });
      return;
    }

    res.json({ message: 'Template deleted' });
  } catch (error) {
    console.error('[Procedures] Delete template error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/dry-run
 * Preview procedure with resolved variables
 */
router.post('/dry-run', async (req: Request, res: Response): Promise<void> => {
  try {
    const { templateId, variables } = req.body;

    if (!templateId) {
      res.status(400).json({ error: 'Template ID is required' });
      return;
    }

    const steps = await procedureService.dryRun(
      req.session.userId!,
      templateId,
      variables || {}
    );

    res.json({ steps });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error.message.includes('Required variable')) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('[Procedures] Dry run error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/execute
 * Start procedure execution
 */
router.post('/execute', validate(schemas.procedureExecute), async (req: Request, res: Response): Promise<void> => {
  try {
    const { templateId, serverId, sessionId, variables, steps } = req.body;

    // Check server access
    const hasAccess = await checkAccess(req.session.userId!, serverId, req.session.userRole as 'admin' | 'operator');
    if (!hasAccess) {
      res.status(403).json({ error: 'Access denied to server' });
      return;
    }

    const executionId = await procedureService.startExecution(
      req.session.userId!,
      serverId,
      { templateId, sessionId, variables, steps }
    );

    res.status(201).json({ id: executionId, message: 'Execution started' });
  } catch (error: any) {
    if (error.message.includes('not found')) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error.message.includes('Required variable')) {
      res.status(400).json({ error: error.message });
      return;
    }
    console.error('[Procedures] Execute error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/procedures/executions
 * List executions
 */
router.get('/executions', async (req: Request, res: Response): Promise<void> => {
  try {
    const { serverId, status, limit } = req.query;

    const executions = await procedureService.listExecutions(req.session.userId!, {
      serverId: serverId ? parseInt(serverId as string) : undefined,
      status: status as any,
      limit: limit ? parseInt(limit as string) : undefined,
    });

    res.json({ executions });
  } catch (error) {
    console.error('[Procedures] List executions error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/procedures/executions/:id
 * Get execution by ID
 */
router.get('/executions/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const executionId = parseInt(req.params.id);

    if (isNaN(executionId)) {
      res.status(400).json({ error: 'Invalid execution ID' });
      return;
    }

    const execution = await procedureService.getExecution(req.session.userId!, executionId);

    if (!execution) {
      res.status(404).json({ error: 'Execution not found' });
      return;
    }

    res.json({ execution });
  } catch (error) {
    console.error('[Procedures] Get execution error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/executions/:id/step
 * Execute next step
 */
router.post('/executions/:id/step', async (req: Request, res: Response): Promise<void> => {
  try {
    const executionId = parseInt(req.params.id);
    const { confirm } = req.body;

    if (isNaN(executionId)) {
      res.status(400).json({ error: 'Invalid execution ID' });
      return;
    }

    const execution = await procedureService.getExecution(req.session.userId!, executionId);

    if (!execution) {
      res.status(404).json({ error: 'Execution not found' });
      return;
    }

    if (execution.status !== 'running' && execution.status !== 'pending') {
      res.status(400).json({ error: 'Execution is not in a runnable state' });
      return;
    }

    const currentStep = execution.steps[execution.currentStep];
    if (!currentStep) {
      res.status(400).json({ error: 'No more steps to execute' });
      return;
    }

    if (currentStep.requiresConfirmation && !confirm) {
      res.json({
        requiresConfirmation: true,
        step: currentStep,
        stepIndex: execution.currentStep,
      });
      return;
    }

    // Return the step to be executed by the client
    // The actual execution happens via WebSocket to the terminal
    res.json({
      step: currentStep,
      stepIndex: execution.currentStep,
      command: currentStep.command,
      execute: true,
    });
  } catch (error) {
    console.error('[Procedures] Execute step error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/executions/:id/result
 * Record step result
 */
router.post('/executions/:id/result', async (req: Request, res: Response): Promise<void> => {
  try {
    const executionId = parseInt(req.params.id);
    const { stepId, status, output, error: stepError, duration } = req.body;

    if (isNaN(executionId)) {
      res.status(400).json({ error: 'Invalid execution ID' });
      return;
    }

    const execution = await procedureService.getExecution(req.session.userId!, executionId);

    if (!execution) {
      res.status(404).json({ error: 'Execution not found' });
      return;
    }

    // Record step result
    await procedureService.recordStepResult(executionId, {
      stepId,
      status,
      output,
      error: stepError,
      executedAt: new Date(),
      duration,
    });

    // Update execution
    const nextStep = execution.currentStep + 1;
    const isComplete = nextStep >= execution.steps.length;
    const isFailed = status === 'failed' && execution.steps[execution.currentStep]?.onFailure === 'stop';

    await procedureService.updateExecution(executionId, {
      currentStep: nextStep,
      status: isComplete ? 'completed' : isFailed ? 'failed' : 'running',
      completedAt: isComplete || isFailed ? new Date() : undefined,
    });

    res.json({
      message: 'Result recorded',
      isComplete,
      isFailed,
      nextStep: isComplete || isFailed ? null : nextStep,
    });
  } catch (error) {
    console.error('[Procedures] Record result error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/procedures/executions/:id/cancel
 * Cancel execution
 */
router.post('/executions/:id/cancel', async (req: Request, res: Response): Promise<void> => {
  try {
    const executionId = parseInt(req.params.id);

    if (isNaN(executionId)) {
      res.status(400).json({ error: 'Invalid execution ID' });
      return;
    }

    const cancelled = await procedureService.cancelExecution(req.session.userId!, executionId);

    if (!cancelled) {
      res.status(404).json({ error: 'Execution not found or not cancellable' });
      return;
    }

    res.json({ message: 'Execution cancelled' });
  } catch (error) {
    console.error('[Procedures] Cancel error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
