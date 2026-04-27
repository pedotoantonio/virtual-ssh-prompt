/**
 * SFTP Service
 * Handles file operations over SFTP
 */

import path from 'path';
import { Readable, Writable } from 'stream';
import { getSFTP, getSession, updateActivity, getServerBaseDirectory } from './ssh.js';
import type { SFTPEntry } from '../types/index.js';
import type { FileEntry, Stats } from 'ssh2';

// Configuration
const MAX_FILE_SIZE = parseInt(process.env.MAX_UPLOAD_SIZE || '104857600'); // 100MB default

/**
 * Validate that a resolved path is within the base directory
 * Prevents symlink-based path traversal attacks
 */
async function validateResolvedPath(
  sftp: any,
  normalizedPath: string,
  baseDirectory: string | null
): Promise<{ valid: boolean; resolvedPath?: string; error?: string }> {
  if (!baseDirectory) {
    // No base directory restriction
    return { valid: true, resolvedPath: normalizedPath };
  }

  return new Promise((resolve) => {
    sftp.realpath(normalizedPath, (err: Error | null, absPath: string) => {
      if (err) {
        // Path doesn't exist yet (OK for mkdir/upload) or other error
        // For non-existent paths, validate the parent directory instead
        const parentPath = path.posix.dirname(normalizedPath);
        if (parentPath === normalizedPath) {
          // Root path
          resolve({ valid: true, resolvedPath: normalizedPath });
          return;
        }

        sftp.realpath(parentPath, (parentErr: Error | null, parentAbsPath: string) => {
          if (parentErr) {
            // Parent also doesn't exist, fall back to normalizePath validation
            resolve({ valid: true, resolvedPath: normalizedPath });
            return;
          }

          // Check if parent is within base directory
          const normalizedBase = path.posix.normalize(baseDirectory);
          if (parentAbsPath.startsWith(normalizedBase) || parentAbsPath === normalizedBase.replace(/\/$/, '')) {
            resolve({ valid: true, resolvedPath: normalizedPath });
          } else {
            resolve({
              valid: false,
              error: 'Path traversal attempt detected via symlink',
            });
          }
        });
        return;
      }

      // Check if resolved path is within base directory
      const normalizedBase = path.posix.normalize(baseDirectory);
      if (absPath.startsWith(normalizedBase) || absPath === normalizedBase.replace(/\/$/, '')) {
        resolve({ valid: true, resolvedPath: absPath });
      } else {
        resolve({
          valid: false,
          error: 'Path traversal attempt detected via symlink',
        });
      }
    });
  });
}

/**
 * Normalize and validate path
 * Prevents path traversal attacks
 */
export function normalizePath(inputPath: string, baseDirectory?: string | null): string {
  // Normalize the path
  let normalized = path.posix.normalize(inputPath);

  // Ensure it starts with /
  if (!normalized.startsWith('/')) {
    normalized = '/' + normalized;
  }

  // Remove any .. components
  const parts = normalized.split('/').filter(p => p !== '..' && p !== '.');
  normalized = '/' + parts.filter(Boolean).join('/');

  // If base directory is set, ensure path is within it
  if (baseDirectory) {
    const normalizedBase = path.posix.normalize(baseDirectory);

    // Check if path is within base directory
    if (!normalized.startsWith(normalizedBase)) {
      // Return base directory if trying to escape
      return normalizedBase;
    }
  }

  return normalized || '/';
}

/**
 * Convert ssh2 FileEntry to SFTPEntry
 */
function toSFTPEntry(entry: FileEntry): SFTPEntry {
  const mode = entry.attrs.mode || 0;

  return {
    filename: entry.filename,
    longname: entry.longname,
    attrs: {
      mode: mode,
      uid: entry.attrs.uid || 0,
      gid: entry.attrs.gid || 0,
      size: entry.attrs.size || 0,
      atime: entry.attrs.atime || 0,
      mtime: entry.attrs.mtime || 0,
    },
    isDirectory: (mode & 0o40000) !== 0,
    isFile: (mode & 0o100000) !== 0,
    isSymlink: (mode & 0o120000) !== 0,
  };
}

/**
 * List directory contents
 */
export async function listDirectory(
  sessionId: string,
  dirPath: string
): Promise<{ success: boolean; entries?: SFTPEntry[]; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(dirPath, baseDir);

    // Validate resolved path to prevent symlink-based traversal
    const validation = await validateResolvedPath(sftp, normalizedPath, baseDir);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.readdir(validation.resolvedPath || normalizedPath, (err, list) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }

        const entries = list.map(toSFTPEntry);

        // Sort: directories first, then alphabetically
        entries.sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.filename.localeCompare(b.filename);
        });

        resolve({ success: true, entries });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Get file/directory stats
 */
export async function stat(
  sessionId: string,
  filePath: string
): Promise<{ success: boolean; stats?: Stats; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(filePath, baseDir);

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.stat(normalizedPath, (err, stats) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }
        resolve({ success: true, stats });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Create directory
 */
export async function mkdir(
  sessionId: string,
  dirPath: string,
  name: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    // Validate name
    if (!name || name.includes('/') || name === '.' || name === '..') {
      return { success: false, error: 'Invalid directory name' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const fullPath = normalizePath(path.posix.join(dirPath, name), baseDir);

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.mkdir(fullPath, (err) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }
        resolve({ success: true });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Rename file/directory
 */
export async function rename(
  sessionId: string,
  oldPath: string,
  newPath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedOld = normalizePath(oldPath, baseDir);
    const normalizedNew = normalizePath(newPath, baseDir);

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.rename(normalizedOld, normalizedNew, (err) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }
        resolve({ success: true });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Delete file
 */
export async function deleteFile(
  sessionId: string,
  filePath: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(filePath, baseDir);

    // Validate resolved path to prevent symlink-based traversal
    const validation = await validateResolvedPath(sftp, normalizedPath, baseDir);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.unlink(validation.resolvedPath || normalizedPath, (err) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }
        resolve({ success: true });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Delete directory (recursive)
 */
export async function deleteDirectory(
  sessionId: string,
  dirPath: string,
  recursive: boolean = false
): Promise<{ success: boolean; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(dirPath, baseDir);

    updateActivity(sessionId);

    if (recursive) {
      // Recursive delete
      return await recursiveDelete(sftp, normalizedPath);
    } else {
      // Simple rmdir (only empty directories)
      return new Promise((resolve) => {
        sftp.rmdir(normalizedPath, (err) => {
          if (err) {
            resolve({ success: false, error: err.message });
            return;
          }
          resolve({ success: true });
        });
      });
    }
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Recursively delete directory contents
 */
async function recursiveDelete(
  sftp: any,
  dirPath: string
): Promise<{ success: boolean; error?: string }> {
  return new Promise((resolve) => {
    sftp.readdir(dirPath, async (err: Error | undefined, list: FileEntry[]) => {
      if (err) {
        resolve({ success: false, error: err.message });
        return;
      }

      try {
        for (const entry of list) {
          const fullPath = path.posix.join(dirPath, entry.filename);
          const mode = entry.attrs.mode || 0;
          const isDir = (mode & 0o40000) !== 0;

          if (isDir) {
            const result = await recursiveDelete(sftp, fullPath);
            if (!result.success) {
              resolve(result);
              return;
            }
          } else {
            await new Promise<void>((res, rej) => {
              sftp.unlink(fullPath, (e: Error) => e ? rej(e) : res());
            });
          }
        }

        // Delete the directory itself
        await new Promise<void>((res, rej) => {
          sftp.rmdir(dirPath, (e: Error) => e ? rej(e) : res());
        });

        resolve({ success: true });
      } catch (error) {
        resolve({ success: false, error: (error as Error).message });
      }
    });
  });
}

/**
 * Create a read stream for downloading files
 */
export async function createReadStream(
  sessionId: string,
  filePath: string
): Promise<{ success: boolean; stream?: Readable; size?: number; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(filePath, baseDir);

    // Validate resolved path to prevent symlink-based traversal
    const validation = await validateResolvedPath(sftp, normalizedPath, baseDir);
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const resolvedPath = validation.resolvedPath || normalizedPath;
    updateActivity(sessionId);

    // Get file stats first
    const stats = await new Promise<Stats>((resolve, reject) => {
      sftp.stat(resolvedPath, (err, stats) => {
        if (err) reject(err);
        else resolve(stats);
      });
    });

    const stream = sftp.createReadStream(resolvedPath);

    return {
      success: true,
      stream,
      size: stats.size,
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Create a write stream for uploading files
 */
export async function createWriteStream(
  sessionId: string,
  filePath: string
): Promise<{ success: boolean; stream?: Writable; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(filePath, baseDir);

    updateActivity(sessionId);

    const stream = sftp.createWriteStream(normalizedPath);

    return { success: true, stream };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Upload file with progress tracking
 */
export async function uploadFile(
  sessionId: string,
  destPath: string,
  fileStream: Readable,
  fileSize: number,
  onProgress?: (transferred: number, total: number) => void
): Promise<{ success: boolean; error?: string }> {
  try {
    // Check file size limit
    if (fileSize > MAX_FILE_SIZE) {
      return {
        success: false,
        error: `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      };
    }

    const result = await createWriteStream(sessionId, destPath);
    if (!result.success || !result.stream) {
      return { success: false, error: result.error };
    }

    const writeStream = result.stream;

    return new Promise((resolve) => {
      let transferred = 0;

      fileStream.on('data', (chunk: Buffer) => {
        transferred += chunk.length;
        if (onProgress) {
          onProgress(transferred, fileSize);
        }
      });

      fileStream.pipe(writeStream);

      writeStream.on('finish', () => {
        resolve({ success: true });
      });

      writeStream.on('error', (err: Error) => {
        resolve({ success: false, error: err.message });
      });

      fileStream.on('error', (err) => {
        resolve({ success: false, error: err.message });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Get real path (resolve symlinks)
 */
export async function realpath(
  sessionId: string,
  filePath: string
): Promise<{ success: boolean; path?: string; error?: string }> {
  try {
    const sftp = await getSFTP(sessionId);
    if (!sftp) {
      return { success: false, error: 'SFTP session not available' };
    }

    const baseDir = await getServerBaseDirectory(sessionId);
    const normalizedPath = normalizePath(filePath, baseDir);

    updateActivity(sessionId);

    return new Promise((resolve) => {
      sftp.realpath(normalizedPath, (err, absPath) => {
        if (err) {
          resolve({ success: false, error: err.message });
          return;
        }
        resolve({ success: true, path: absPath });
      });
    });
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export default {
  normalizePath,
  listDirectory,
  stat,
  mkdir,
  rename,
  deleteFile,
  deleteDirectory,
  createReadStream,
  createWriteStream,
  uploadFile,
  realpath,
};
