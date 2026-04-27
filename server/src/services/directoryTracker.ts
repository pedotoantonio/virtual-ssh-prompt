/**
 * Directory Tracker Service
 * Tracks current working directory in SSH sessions and syncs with SFTP
 */

import { EventEmitter } from 'events';

interface DirectoryState {
  currentPath: string;
  lastUpdated: Date;
  pendingPwdRequest: boolean;
  homeDirectory: string;
}

// Event emitter for directory changes
export const directoryEvents = new EventEmitter();

// Store directory states by session ID
const directoryStates = new Map<string, DirectoryState>();

// Command buffer for detecting cd commands
const commandBuffers = new Map<string, string>();

// Patterns to detect directory changes
const CD_PATTERNS = [
  /^cd\s+(.+)$/i,           // cd /path or cd path
  /^pushd\s+(.+)$/i,        // pushd /path
  /^popd$/i,                // popd
  /^z\s+(.+)$/i,            // z (zoxide) autojump
  /^j\s+(.+)$/i,            // j (autojump)
];

// Prompt patterns to extract current directory
const PROMPT_PATTERNS = [
  // [user@host path]$
  /\[([^\]@]+)@([^\]\s]+)\s+([^\]]+)\][\$#>]\s*$/,
  // user@host:path$
  /([^@\s]+)@([^:\s]+):([^$#>\s]+)[\$#>]\s*$/,
  // (venv) user@host:path$
  /\([^)]+\)\s*([^@\s]+)@([^:\s]+):([^$#>\s]+)[\$#>]\s*$/,
  // Just path in prompt: ~/projects$
  /^([~\/][^\s$#>]*)[\$#>]\s*$/,
  // PS1 with colors stripped - path followed by prompt char
  /(?:^|\s)([~\/][^\s\x1b]*)[\$#>]\s*$/,
];

// PWD output pattern (clean path on its own line)
const PWD_PATTERN = /^(\/[^\s]*)$/m;

/**
 * Initialize directory state for a new session
 */
export function initDirectoryState(sessionId: string, homeDirectory: string = '/home'): void {
  directoryStates.set(sessionId, {
    currentPath: homeDirectory,
    lastUpdated: new Date(),
    pendingPwdRequest: false,
    homeDirectory,
  });
  commandBuffers.set(sessionId, '');
}

/**
 * Get current directory for a session
 */
export function getCurrentDirectory(sessionId: string): string {
  return directoryStates.get(sessionId)?.currentPath || '/';
}

/**
 * Get home directory for a session
 */
export function getHomeDirectory(sessionId: string): string {
  return directoryStates.get(sessionId)?.homeDirectory || '/home';
}

/**
 * Process terminal input to detect cd commands
 */
export function processInput(sessionId: string, data: string): void {
  const state = directoryStates.get(sessionId);
  if (!state) return;

  let buffer = commandBuffers.get(sessionId) || '';

  // Append data to buffer
  for (const char of data) {
    if (char === '\r' || char === '\n') {
      // Command entered - check for cd
      const command = buffer.trim();
      if (command) {
        detectDirectoryChange(sessionId, command, state);
      }
      buffer = '';
    } else if (char === '\x7f' || char === '\b') {
      // Backspace
      buffer = buffer.slice(0, -1);
    } else if (char === '\x15') {
      // Ctrl+U - clear line
      buffer = '';
    } else if (char === '\x17') {
      // Ctrl+W - delete word
      buffer = buffer.replace(/\S+\s*$/, '');
    } else if (char >= ' ' || char === '\t') {
      // Printable character
      buffer += char;
    }
  }

  commandBuffers.set(sessionId, buffer);
}

/**
 * Detect if a command changes directory
 */
function detectDirectoryChange(sessionId: string, command: string, state: DirectoryState): void {
  // Check for cd commands
  for (const pattern of CD_PATTERNS) {
    const match = command.match(pattern);
    if (match) {
      // Mark as pending - we'll confirm with output
      state.pendingPwdRequest = true;
      state.lastUpdated = new Date();

      // Try to predict new path
      if (match[1]) {
        const newPath = resolvePath(match[1], state.currentPath, state.homeDirectory);
        if (newPath) {
          // Tentatively update, will be confirmed by output
          updateDirectory(sessionId, newPath, true);
        }
      }
      break;
    }
  }
}

/**
 * Process terminal output to extract directory info
 */
export function processOutput(sessionId: string, data: string): void {
  const state = directoryStates.get(sessionId);
  if (!state) return;

  // Clean ANSI escape codes for parsing
  const cleanOutput = stripAnsi(data);

  // Check for PWD output (more reliable)
  if (state.pendingPwdRequest) {
    const pwdMatch = cleanOutput.match(PWD_PATTERN);
    if (pwdMatch) {
      const path = pwdMatch[1].trim();
      if (path.startsWith('/')) {
        updateDirectory(sessionId, path, false);
        state.pendingPwdRequest = false;
        return;
      }
    }
  }

  // Try to extract from prompt
  const lines = cleanOutput.split('\n');
  for (const line of lines.reverse()) {
    // Skip empty lines
    if (!line.trim()) continue;

    for (const pattern of PROMPT_PATTERNS) {
      const match = line.match(pattern);
      if (match) {
        // Extract path from match (usually last capturing group)
        const pathGroup = match[match.length - 1] || match[3] || match[1];
        if (pathGroup) {
          const path = expandTilde(pathGroup.trim(), state.homeDirectory);
          if (path !== state.currentPath) {
            updateDirectory(sessionId, path, false);
          }
          return;
        }
      }
    }
  }
}

/**
 * Update directory and emit event
 */
function updateDirectory(sessionId: string, newPath: string, tentative: boolean): void {
  const state = directoryStates.get(sessionId);
  if (!state) return;

  // Normalize path
  const normalizedPath = normalizePath(newPath);

  if (normalizedPath === state.currentPath) return;

  state.currentPath = normalizedPath;
  state.lastUpdated = new Date();

  // Emit event for WebSocket to broadcast
  directoryEvents.emit('directory_changed', {
    sessionId,
    currentDirectory: normalizedPath,
    tentative,
  });
}

/**
 * Manually trigger directory sync (e.g., user clicked sync button)
 */
export function requestDirectorySync(sessionId: string): void {
  const state = directoryStates.get(sessionId);
  if (state) {
    state.pendingPwdRequest = true;
  }

  // Emit request to send pwd command
  directoryEvents.emit('request_pwd', { sessionId });
}

/**
 * Set directory explicitly (e.g., from initial connection)
 */
export function setDirectory(sessionId: string, path: string): void {
  const state = directoryStates.get(sessionId);
  if (state) {
    updateDirectory(sessionId, path, false);
  }
}

/**
 * Set home directory for a session
 */
export function setHomeDirectory(sessionId: string, homePath: string): void {
  const state = directoryStates.get(sessionId);
  if (state) {
    state.homeDirectory = homePath;
  }
}

/**
 * Cleanup directory state for a closed session
 */
export function cleanupDirectoryState(sessionId: string): void {
  directoryStates.delete(sessionId);
  commandBuffers.delete(sessionId);
}

/**
 * Resolve a path relative to current directory
 */
function resolvePath(targetPath: string, currentPath: string, homeDir: string): string {
  // Handle home directory
  if (targetPath === '~' || targetPath === '') {
    return homeDir;
  }
  if (targetPath.startsWith('~/')) {
    return homeDir + targetPath.slice(1);
  }

  // Handle special cases
  if (targetPath === '-') {
    return ''; // Can't know previous directory
  }
  if (targetPath === '.') {
    return currentPath;
  }
  if (targetPath === '..') {
    const parts = currentPath.split('/').filter(Boolean);
    parts.pop();
    return '/' + parts.join('/');
  }

  // Absolute path
  if (targetPath.startsWith('/')) {
    return targetPath;
  }

  // Relative path
  return normalizePath(currentPath + '/' + targetPath);
}

/**
 * Expand ~ to home directory
 */
function expandTilde(path: string, homeDir: string): string {
  if (path === '~') {
    return homeDir;
  }
  if (path.startsWith('~/')) {
    return homeDir + path.slice(1);
  }
  return path;
}

/**
 * Normalize a path (resolve . and ..)
 */
function normalizePath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  const result: string[] = [];

  for (const part of parts) {
    if (part === '.') {
      continue;
    } else if (part === '..') {
      result.pop();
    } else {
      result.push(part);
    }
  }

  return '/' + result.join('/');
}

/**
 * Strip ANSI escape codes from string
 */
function stripAnsi(str: string): string {
  // Remove all ANSI escape sequences
  return str.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')
            .replace(/\x1b\][^\x07]*\x07/g, '')  // OSC sequences
            .replace(/\x1b[PX^_][^\x1b]*\x1b\\/g, '')  // Other escape sequences
            .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');  // Control characters
}

/**
 * Get all active directory states (for debugging)
 */
export function getAllDirectoryStates(): Map<string, DirectoryState> {
  return new Map(directoryStates);
}
