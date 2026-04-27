/**
 * Password Vault Routes
 * Secure password management endpoints
 */

import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { vaultLimiter } from '../middleware/rateLimit.js';
import { validate, schemas } from '../middleware/validation.js';
import { vaultService } from '../services/vault.service.js';

const router = Router();

// All routes require authentication
router.use(requireAuth);
router.use(vaultLimiter);

// Extend Express Request type for vault key
declare global {
  namespace Express {
    interface Request {
      vaultKey?: string;
    }
  }
}

/**
 * Middleware to extract vault key from header
 */
function requireVaultUnlock(req: Request, res: Response, next: Function): void {
  const vaultKey = req.headers['x-vault-key'] as string;

  if (!vaultKey) {
    res.status(401).json({ error: 'Vault is locked. Please provide master password.' });
    return;
  }

  req.vaultKey = vaultKey;
  next();
}

/**
 * POST /api/vault/verify
 * Verify master password
 */
router.post('/verify', async (req: Request, res: Response): Promise<void> => {
  try {
    const { masterPassword } = req.body;

    if (!masterPassword) {
      res.status(400).json({ error: 'Master password is required' });
      return;
    }

    const valid = await vaultService.verifyMasterPassword(
      req.session.userId!,
      masterPassword
    );

    if (!valid) {
      res.status(401).json({ error: 'Invalid master password' });
      return;
    }

    res.json({ valid: true });
  } catch (error) {
    console.error('[Vault] Verify error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/vault/entries
 * List entries (metadata only)
 */
router.get('/entries', async (req: Request, res: Response): Promise<void> => {
  try {
    const { categoryId, favorite, search, limit, offset } = req.query;

    const result = await vaultService.listEntries(req.session.userId!, {
      categoryId: categoryId ? parseInt(categoryId as string) : undefined,
      favorite: favorite === 'true' ? true : favorite === 'false' ? false : undefined,
      search: search as string,
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
    });

    res.json(result);
  } catch (error) {
    console.error('[Vault] List entries error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/vault/entries/:id
 * Get entry with decrypted password
 */
router.get('/entries/:id', requireVaultUnlock, async (req: Request, res: Response): Promise<void> => {
  try {
    const entryId = parseInt(req.params.id);

    if (isNaN(entryId)) {
      res.status(400).json({ error: 'Invalid entry ID' });
      return;
    }

    const entry = await vaultService.getEntry(
      req.session.userId!,
      entryId,
      req.vaultKey!
    );

    if (!entry) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    res.json({ entry });
  } catch (error: any) {
    if (error.message === 'Invalid master password') {
      res.status(401).json({ error: 'Invalid master password' });
      return;
    }
    console.error('[Vault] Get entry error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/vault/entries
 * Create entry
 */
router.post('/entries', requireVaultUnlock, validate(schemas.vaultEntry), async (req: Request, res: Response): Promise<void> => {
  try {
    const entryId = await vaultService.createEntry(
      req.session.userId!,
      req.body,
      req.vaultKey!
    );

    res.status(201).json({ id: entryId, message: 'Entry created' });
  } catch (error) {
    console.error('[Vault] Create entry error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * PUT /api/vault/entries/:id
 * Update entry
 */
router.put('/entries/:id', requireVaultUnlock, validate(schemas.vaultEntry), async (req: Request, res: Response): Promise<void> => {
  try {
    const entryId = parseInt(req.params.id);

    if (isNaN(entryId)) {
      res.status(400).json({ error: 'Invalid entry ID' });
      return;
    }

    const updated = await vaultService.updateEntry(
      req.session.userId!,
      entryId,
      req.body,
      req.vaultKey!
    );

    if (!updated) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    res.json({ message: 'Entry updated' });
  } catch (error) {
    console.error('[Vault] Update entry error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/vault/entries/:id
 * Delete entry
 */
router.delete('/entries/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const entryId = parseInt(req.params.id);

    if (isNaN(entryId)) {
      res.status(400).json({ error: 'Invalid entry ID' });
      return;
    }

    const deleted = await vaultService.deleteEntry(req.session.userId!, entryId);

    if (!deleted) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    res.json({ message: 'Entry deleted' });
  } catch (error) {
    console.error('[Vault] Delete entry error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/vault/entries/:id/favorite
 * Toggle favorite
 */
router.post('/entries/:id/favorite', async (req: Request, res: Response): Promise<void> => {
  try {
    const entryId = parseInt(req.params.id);
    const { favorite } = req.body;

    if (isNaN(entryId) || typeof favorite !== 'boolean') {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }

    // Update favorite without needing vault key
    const result = await vaultService.updateEntry(
      req.session.userId!,
      entryId,
      { favorite },
      '' // Empty master password since we're not touching encrypted fields
    );

    if (!result) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    res.json({ message: 'Favorite updated' });
  } catch (error) {
    console.error('[Vault] Toggle favorite error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/vault/categories
 * List categories
 */
router.get('/categories', async (req: Request, res: Response): Promise<void> => {
  try {
    const categories = await vaultService.listCategories(req.session.userId!);
    res.json({ categories });
  } catch (error) {
    console.error('[Vault] List categories error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/vault/categories
 * Create category
 */
router.post('/categories', validate(schemas.vaultCategory), async (req: Request, res: Response): Promise<void> => {
  try {
    const categoryId = await vaultService.createCategory(req.session.userId!, req.body);
    res.status(201).json({ id: categoryId, message: 'Category created' });
  } catch (error) {
    console.error('[Vault] Create category error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * DELETE /api/vault/categories/:id
 * Delete category
 */
router.delete('/categories/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const categoryId = parseInt(req.params.id);

    if (isNaN(categoryId)) {
      res.status(400).json({ error: 'Invalid category ID' });
      return;
    }

    const deleted = await vaultService.deleteCategory(req.session.userId!, categoryId);

    if (!deleted) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }

    res.json({ message: 'Category deleted' });
  } catch (error) {
    console.error('[Vault] Delete category error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/vault/generate
 * Generate password
 */
router.post('/generate', (req: Request, res: Response): void => {
  try {
    const password = vaultService.generatePassword(req.body);
    res.json({ password });
  } catch (error) {
    console.error('[Vault] Generate password error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/vault/export
 * Export vault
 */
router.post('/export', requireVaultUnlock, async (req: Request, res: Response): Promise<void> => {
  try {
    const { exportPassword } = req.body;

    if (!exportPassword) {
      res.status(400).json({ error: 'Export password is required' });
      return;
    }

    const exportData = await vaultService.exportVault(
      req.session.userId!,
      exportPassword
    );

    res.json({ data: exportData });
  } catch (error) {
    console.error('[Vault] Export error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
