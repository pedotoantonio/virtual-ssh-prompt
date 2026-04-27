/**
 * Input Validation Middleware
 * Uses Zod for schema validation
 */

import { Request, Response, NextFunction } from 'express';
import { z, ZodSchema, ZodError } from 'zod';

/**
 * Common password patterns to reject
 */
const COMMON_PASSWORDS = [
  'password123', 'admin123', 'qwerty123', '12345678', 'password1',
  'letmein', 'welcome1', 'monkey123', 'dragon123', 'master123',
  'password!', 'changeme', 'trustno1', 'abc12345', 'iloveyou1',
];

/**
 * Password strength validation
 */
export const passwordSchema = z.string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password must be at most 128 characters')
  .refine(
    (pwd) => /[A-Z]/.test(pwd),
    'Password must contain at least one uppercase letter'
  )
  .refine(
    (pwd) => /[a-z]/.test(pwd),
    'Password must contain at least one lowercase letter'
  )
  .refine(
    (pwd) => /\d/.test(pwd),
    'Password must contain at least one number'
  )
  .refine(
    (pwd) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd),
    'Password must contain at least one special character'
  )
  .refine(
    (pwd) => !COMMON_PASSWORDS.includes(pwd.toLowerCase()),
    'Password is too common'
  );

/**
 * Email validation
 * Accepts standard emails and localhost domains for development
 */
export const emailSchema = z.string()
  .min(1, 'Email is required')
  .max(255, 'Email must be at most 255 characters')
  .refine(
    (email) => /^[^\s@]+@[^\s@]+(\.[^\s@]+)*$/.test(email),
    'Invalid email address'
  )
  .transform(email => email.toLowerCase().trim());

/**
 * Validation schemas for different endpoints
 */
export const schemas = {
  // Auth schemas
  login: z.object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required').max(128),
    mfaCode: z.string().length(6, 'MFA code must be 6 digits').regex(/^\d+$/, 'MFA code must be numeric').optional(),
  }),

  register: z.object({
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(['admin', 'operator']).optional().default('operator'),
  }),

  changePassword: z.object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordSchema,
  }),

  // MFA schemas
  mfaSetup: z.object({
    mfaType: z.enum(['email_otp', 'totp']),
  }),

  mfaVerify: z.object({
    code: z.string().length(6, 'Code must be 6 digits').regex(/^\d+$/, 'Code must be numeric'),
    purpose: z.enum(['login', 'mfa_setup']).optional().default('login'),
  }),

  // Server schemas
  serverCreate: z.object({
    name: z.string()
      .min(1, 'Server name is required')
      .max(100, 'Server name must be at most 100 characters')
      .regex(/^[a-zA-Z0-9\s\-_\.]+$/, 'Server name contains invalid characters'),
    host: z.string()
      .min(1, 'Host is required')
      .max(255, 'Host must be at most 255 characters'),
    port: z.number()
      .int('Port must be an integer')
      .min(1, 'Port must be at least 1')
      .max(65535, 'Port must be at most 65535')
      .default(22),
    username: z.string()
      .min(1, 'Username is required')
      .max(100, 'Username must be at most 100 characters'),
    tags: z.array(z.string().max(50)).max(10).optional().default([]),
    note: z.string().max(1000).optional(),
    base_directory: z.string().max(512).optional(),
    jump_host_id: z.number().int().positive().optional().nullable(),
    credential_type: z.enum(['key', 'password']),
    credential_value: z.string().min(1).max(10000),
    passphrase: z.string().max(256).optional(),
  }),

  serverUpdate: z.object({
    name: z.string()
      .min(1)
      .max(100)
      .regex(/^[a-zA-Z0-9\s\-_\.]+$/)
      .optional(),
    host: z.string().min(1).max(255).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    username: z.string().min(1).max(100).optional(),
    tags: z.array(z.string().max(50)).max(10).optional(),
    note: z.string().max(1000).optional().nullable(),
    base_directory: z.string().max(512).optional().nullable(),
    jump_host_id: z.number().int().positive().optional().nullable(),
    credential_type: z.enum(['key', 'password']).optional(),
    credential_value: z.string().min(1).max(10000).optional(),
    passphrase: z.string().max(256).optional().nullable(),
  }),

  // Snippet schemas
  snippetCreate: z.object({
    name: z.string()
      .min(1, 'Snippet name is required')
      .max(100, 'Snippet name must be at most 100 characters'),
    command_template: z.string()
      .min(1, 'Command template is required')
      .max(5000, 'Command template is too long'),
    scope: z.enum(['global', 'server']).default('global'),
    server_id: z.number().int().positive().optional().nullable(),
  }),

  // Vault schemas
  vaultEntry: z.object({
    title: z.string()
      .min(1, 'Title is required')
      .max(255, 'Title must be at most 255 characters'),
    username: z.string().max(255).optional(),
    password: z.string().max(1000).optional(),
    url: z.string().url().max(512).optional().or(z.literal('')),
    notes: z.string().max(10000).optional(),
    customFields: z.record(z.string(), z.string().max(1000)).optional(),
    tags: z.array(z.string().max(50)).max(20).optional().default(() => []),
    favorite: z.boolean().optional().default(false),
    categoryId: z.number().int().positive().optional().nullable(),
    expiresAt: z.string().datetime().optional().nullable(),
  }),

  vaultCategory: z.object({
    name: z.string()
      .min(1, 'Category name is required')
      .max(100, 'Category name must be at most 100 characters'),
    icon: z.string().max(50).optional().default('folder'),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid color format').optional().default('#6366f1'),
    parentId: z.number().int().positive().optional().nullable(),
  }),

  // Procedure schemas
  procedureTemplate: z.object({
    name: z.string()
      .min(1, 'Procedure name is required')
      .max(100, 'Procedure name must be at most 100 characters'),
    description: z.string().max(2000).optional(),
    steps: z.array(z.object({
      id: z.string().max(50),
      type: z.enum(['command', 'snippet', 'condition', 'wait', 'prompt']),
      command: z.string().max(5000).optional(),
      snippetId: z.number().int().positive().optional(),
      description: z.string().max(500).optional(),
      requiresConfirmation: z.boolean().default(false),
      onFailure: z.enum(['stop', 'continue', 'ask']).default('ask'),
      timeout: z.number().int().min(1).max(3600).optional(),
      expectedOutput: z.string().max(500).optional(),
      variables: z.record(z.string(), z.string()).optional(),
    })).min(1, 'At least one step is required').max(50),
    variables: z.record(z.string(), z.object({
      default: z.string().optional(),
      description: z.string().max(200).optional(),
      required: z.boolean().default(false),
    })).optional().default(() => ({})),
    tags: z.array(z.string().max(50)).max(10).optional().default(() => []),
    isPublic: z.boolean().optional().default(false),
  }),

  procedureExecute: z.object({
    templateId: z.number().int().positive().optional(),
    serverId: z.number().int().positive(),
    sessionId: z.string().uuid().optional(),
    variables: z.record(z.string(), z.string()).optional().default(() => ({})),
    steps: z.array(z.any()).optional(), // For ad-hoc execution
  }),

  // AI schemas
  aiSuggest: z.object({
    serverId: z.number().int().positive(),
    sessionId: z.string().uuid().optional(),
    goal: z.string()
      .min(1, 'Goal is required')
      .max(2000, 'Goal is too long'),
    mode: z.enum(['suggest', 'draft', 'safe-execute']).default('suggest'),
    context: z.object({
      shareTerminalOutput: z.boolean().default(true),
      shareFileList: z.boolean().default(false),
      terminalOutputLines: z.number().int().min(1).max(200).default(50),
    }).optional().default(() => ({ shareTerminalOutput: true, shareFileList: false, terminalOutputLines: 50 })),
  }),

  // Terminal preferences
  terminalPreferences: z.object({
    theme: z.string().max(50).optional(),
    fontSize: z.number().int().min(8).max(32).optional(),
    cursorStyle: z.enum(['block', 'underline', 'bar']).optional(),
    fileManagerSyncEnabled: z.boolean().optional(),
  }),

  // Session bookmark
  sessionBookmark: z.object({
    serverId: z.number().int().positive(),
    name: z.string()
      .min(1, 'Bookmark name is required')
      .max(100, 'Bookmark name must be at most 100 characters'),
    description: z.string().max(500).optional(),
    initialCommands: z.array(z.string().max(1000)).max(20).optional().default(() => []),
    workingDirectory: z.string().max(512).optional(),
    environment: z.record(z.string(), z.string().max(1000)).optional().default(() => ({})),
  }),
};

/**
 * Validation middleware factory
 * Returns middleware that validates request body against schema
 */
export function validate<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const result = schema.safeParse(req.body);

      if (!result.success) {
        res.status(400).json({
          error: 'Validation failed',
          details: formatZodErrors(result.error),
        });
        return;
      }

      // Replace body with validated and transformed data
      req.body = result.data;
      next();
    } catch (error) {
      console.error('[Validation] Unexpected error:', error);
      res.status(500).json({ error: 'Validation error' });
    }
  };
}

/**
 * Validate query parameters
 */
export function validateQuery<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const result = schema.safeParse(req.query);

      if (!result.success) {
        res.status(400).json({
          error: 'Invalid query parameters',
          details: formatZodErrors(result.error),
        });
        return;
      }

      req.query = result.data as any;
      next();
    } catch (error) {
      console.error('[Validation] Unexpected error:', error);
      res.status(500).json({ error: 'Validation error' });
    }
  };
}

/**
 * Validate path parameters
 */
export function validateParams<T>(schema: ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      const result = schema.safeParse(req.params);

      if (!result.success) {
        res.status(400).json({
          error: 'Invalid path parameters',
          details: formatZodErrors(result.error),
        });
        return;
      }

      req.params = result.data as any;
      next();
    } catch (error) {
      console.error('[Validation] Unexpected error:', error);
      res.status(500).json({ error: 'Validation error' });
    }
  };
}

/**
 * Format Zod errors into a user-friendly format
 */
function formatZodErrors(error: ZodError): Array<{ field: string; message: string }> {
  return error.issues.map(issue => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

/**
 * Password strength calculator
 * Returns a score from 0-100
 */
export function calculatePasswordStrength(password: string): {
  score: number;
  level: 'weak' | 'fair' | 'strong' | 'excellent';
  feedback: string[];
} {
  let score = 0;
  const feedback: string[] = [];

  // Length scoring
  if (password.length >= 8) score += 10;
  if (password.length >= 12) score += 15;
  if (password.length >= 16) score += 15;
  if (password.length >= 20) score += 10;

  // Character variety
  if (/[a-z]/.test(password)) score += 10;
  if (/[A-Z]/.test(password)) score += 10;
  if (/\d/.test(password)) score += 10;
  if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) score += 15;

  // Mixed case bonus
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 5;

  // Penalties
  if (/(.)\1{2,}/.test(password)) {
    score -= 10;
    feedback.push('Avoid repeated characters');
  }
  if (/^[a-zA-Z]+$/.test(password)) {
    score -= 10;
    feedback.push('Add numbers or symbols');
  }
  if (/^[0-9]+$/.test(password)) {
    score -= 20;
    feedback.push('Add letters and symbols');
  }
  if (COMMON_PASSWORDS.includes(password.toLowerCase())) {
    score = 0;
    feedback.push('This password is too common');
  }

  // Ensure score is within bounds
  score = Math.max(0, Math.min(100, score));

  // Determine level
  let level: 'weak' | 'fair' | 'strong' | 'excellent';
  if (score < 30) level = 'weak';
  else if (score < 50) level = 'fair';
  else if (score < 80) level = 'strong';
  else level = 'excellent';

  return { score, level, feedback };
}

/**
 * Sanitize string input
 * Removes potential XSS vectors while preserving legitimate content
 */
export function sanitizeString(input: string): string {
  return input
    .replace(/[<>]/g, '') // Remove angle brackets
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+=/gi, '') // Remove event handlers
    .trim();
}
