/**
 * SFTP Routes
 * File management over SSH
 */

import { Router, Request, Response } from 'express';
import multer from 'multer';
import path from 'path';
import { requireAuth } from '../middleware/auth.js';
import { isSessionActive, getSession } from '../services/ssh.js';
import {
  listDirectory,
  stat,
  mkdir,
  rename,
  deleteFile,
  deleteDirectory,
  createReadStream,
  uploadFile,
  normalizePath,
} from '../services/sftp.js';
import type { SFTPMkdirRequest, SFTPRenameRequest, SFTPDeleteRequest } from '../types/index.js';

const router = Router();

// Configure multer for file uploads (memory storage for streaming)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: parseInt(process.env.MAX_UPLOAD_SIZE || '104857600'), // 100MB default
  },
});

/**
 * Middleware to validate session ownership
 */
async function validateSession(req: Request, res: Response, next: Function): Promise<void> {
  const sessionId = req.params.sessionId;
  const userId = req.session.userId;

  if (!sessionId) {
    res.status(400).json({ error: 'Session ID is required' });
    return;
  }

  if (!isSessionActive(sessionId)) {
    res.status(404).json({ error: 'Session not found or inactive' });
    return;
  }

  const session = getSession(sessionId);
  if (!session || session.userId !== userId) {
    res.status(403).json({ error: 'Access denied to this session' });
    return;
  }

  next();
}

/**
 * GET /api/sftp/:sessionId/list
 * List directory contents
 */
router.get('/:sessionId/list', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const dirPath = (req.query.path as string) || '/';

    const result = await listDirectory(sessionId, dirPath);

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({
      path: normalizePath(dirPath),
      entries: result.entries,
    });
  } catch (error) {
    console.error('[SFTP] List error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/sftp/:sessionId/stat
 * Get file/directory stats
 */
router.get('/:sessionId/stat', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const filePath = req.query.path as string;

    if (!filePath) {
      res.status(400).json({ error: 'Path is required' });
      return;
    }

    const result = await stat(sessionId, filePath);

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ path: filePath, stats: result.stats });
  } catch (error) {
    console.error('[SFTP] Stat error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/sftp/:sessionId/mkdir
 * Create directory
 */
router.post('/:sessionId/mkdir', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const { path: dirPath, name }: SFTPMkdirRequest = req.body;

    if (!dirPath || !name) {
      res.status(400).json({ error: 'Path and name are required' });
      return;
    }

    const result = await mkdir(sessionId, dirPath, name);

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: 'Directory created', path: path.posix.join(dirPath, name) });
  } catch (error) {
    console.error('[SFTP] Mkdir error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/sftp/:sessionId/rename
 * Rename file or directory
 */
router.post('/:sessionId/rename', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const { oldPath, newPath }: SFTPRenameRequest = req.body;

    if (!oldPath || !newPath) {
      res.status(400).json({ error: 'Old path and new path are required' });
      return;
    }

    const result = await rename(sessionId, oldPath, newPath);

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: 'Renamed successfully' });
  } catch (error) {
    console.error('[SFTP] Rename error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/sftp/:sessionId/delete
 * Delete file or directory
 */
router.post('/:sessionId/delete', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const { path: filePath, recursive }: SFTPDeleteRequest = req.body;

    if (!filePath) {
      res.status(400).json({ error: 'Path is required' });
      return;
    }

    // Prevent deleting root or critical paths
    const normalizedPath = normalizePath(filePath);
    const dangerousPaths = ['/', '/etc', '/var', '/usr', '/bin', '/sbin', '/root', '/home'];
    if (dangerousPaths.includes(normalizedPath)) {
      res.status(400).json({ error: 'Cannot delete this path' });
      return;
    }

    // Get stats to determine if it's a file or directory
    const statResult = await stat(sessionId, filePath);

    if (!statResult.success) {
      res.status(400).json({ error: statResult.error });
      return;
    }

    let result;
    if (statResult.stats && (statResult.stats.mode & 0o40000) !== 0) {
      // It's a directory
      result = await deleteDirectory(sessionId, filePath, recursive);
    } else {
      // It's a file
      result = await deleteFile(sessionId, filePath);
    }

    if (!result.success) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json({ message: 'Deleted successfully' });
  } catch (error) {
    console.error('[SFTP] Delete error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * POST /api/sftp/:sessionId/upload
 * Upload file
 */
router.post(
  '/:sessionId/upload',
  requireAuth,
  validateSession,
  upload.single('file'),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const { sessionId } = req.params;
      const destPath = req.body.path as string;

      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }

      if (!destPath) {
        res.status(400).json({ error: 'Destination path is required' });
        return;
      }

      // Create readable stream from buffer
      const { Readable } = await import('stream');
      const fileStream = Readable.from(req.file.buffer);
      const fileName = req.file.originalname;
      const fullPath = path.posix.join(destPath, fileName);

      const result = await uploadFile(
        sessionId,
        fullPath,
        fileStream,
        req.file.size
      );

      if (!result.success) {
        res.status(400).json({ error: result.error });
        return;
      }

      res.json({
        message: 'File uploaded',
        path: fullPath,
        size: req.file.size,
      });
    } catch (error) {
      console.error('[SFTP] Upload error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  }
);

/**
 * GET /api/sftp/:sessionId/download
 * Download file
 */
router.get('/:sessionId/download', requireAuth, validateSession, async (req: Request, res: Response): Promise<void> => {
  try {
    const { sessionId } = req.params;
    const filePath = req.query.path as string;

    if (!filePath) {
      res.status(400).json({ error: 'Path is required' });
      return;
    }

    const result = await createReadStream(sessionId, filePath);

    if (!result.success || !result.stream) {
      res.status(400).json({ error: result.error });
      return;
    }

    // Set headers for download
    const fileName = path.basename(filePath);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    if (result.size !== undefined) {
      res.setHeader('Content-Length', result.size);
    }

    // Pipe the stream to response
    result.stream.pipe(res);

    result.stream.on('error', (err) => {
      console.error('[SFTP] Download stream error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Download failed' });
      }
    });
  } catch (error) {
    console.error('[SFTP] Download error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
