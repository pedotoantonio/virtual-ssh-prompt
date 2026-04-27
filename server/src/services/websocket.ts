/**
 * WebSocket Service
 * Handles terminal streaming over WebSocket
 */

import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage } from 'http';
import { parse as parseCookie } from 'cookie';
import { query } from '../db/connection.js';
import {
  createSession,
  openShell,
  resizeTerminal,
  writeToSession,
  logCommand,
  closeSession,
  isSessionActive,
  getSession,
} from './ssh.js';
import { generateSessionId, maskSensitiveData } from '../utils/crypto.js';
import { validateWebSocketOrigin, checkSessionIPBinding } from '../middleware/security.js';
import { updateTerminalContext, clearTerminalContext } from '../routes/ai.js';
import {
  initDirectoryState,
  processInput,
  processOutput,
  getCurrentDirectory,
  requestDirectorySync,
  cleanupDirectoryState,
  directoryEvents,
  setHomeDirectory,
} from './directoryTracker.js';
import type { WSMessage, UserRole } from '../types/index.js';
import type { Server } from 'http';

// Set up directory events listener
directoryEvents.on('directory_changed', ({ sessionId, currentDirectory, tentative }) => {
  // Broadcast directory change to all connected clients for this session
  broadcastToSession(sessionId, {
    type: 'directory_changed',
    sessionId,
    currentDirectory,
    data: tentative ? 'tentative' : 'confirmed',
  });
});

directoryEvents.on('request_pwd', ({ sessionId }) => {
  // Send pwd command to get current directory
  if (isSessionActive(sessionId)) {
    // Send a hidden pwd command that outputs the path
    writeToSession(sessionId, ' pwd\r');
  }
});

// AI Context: Terminal output buffer per session
const terminalOutputBuffers = new Map<string, {
  lines: string[];
  currentDirectory: string;
  osInfo?: string;
}>();

const MAX_OUTPUT_LINES = 100;

// WebSocket connections map
const connections = new Map<string, WebSocket>();

// Session to WebSocket mapping
const sessionConnections = new Map<string, Set<WebSocket>>();

// Session to command buffer (for logging complete commands)
const commandBuffers = new Map<string, string>();

// WebSocket message rate limiting
const messageRateLimits = new Map<string, { count: number; resetTime: number }>();
const MAX_MESSAGES_PER_SECOND = 50; // Terminal can send many chars quickly

/**
 * Check if message rate limit is exceeded
 */
function checkMessageRateLimit(connectionId: string): boolean {
  const now = Date.now();
  const limit = messageRateLimits.get(connectionId);

  if (!limit || now - limit.resetTime >= 1000) {
    messageRateLimits.set(connectionId, { count: 1, resetTime: now });
    return true;
  }

  if (limit.count < MAX_MESSAGES_PER_SECOND) {
    limit.count++;
    return true;
  }

  return false; // Rate limited
}

/**
 * Get client IP from WebSocket request
 */
function getClientIPFromRequest(req: IncomingMessage): string {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const ips = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor).split(',');
    return ips[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

/**
 * Initialize WebSocket server
 */
export function initWebSocket(server: Server, sessionStore: any): WebSocketServer {
  const wss = new WebSocketServer({
    server,
    path: '/ws/terminal',
  });

  wss.on('connection', async (ws: WebSocket, req: IncomingMessage) => {
    console.log('[WS] New connection attempt');

    try {
      // Validate origin to prevent CSRF attacks
      const origin = req.headers.origin;
      if (!validateWebSocketOrigin(origin)) {
        console.log('[WS] Invalid origin rejected:', origin);
        ws.close(4003, 'Origin not allowed');
        return;
      }

      // Parse session from cookie
      const cookies = parseCookie(req.headers.cookie || '');
      const sessionId = cookies['connect.sid'];

      if (!sessionId) {
        ws.close(4001, 'Authentication required');
        return;
      }

      // Extract session ID from signed cookie
      const sid = decodeURIComponent(sessionId)
        .replace('s:', '')
        .split('.')[0];

      // Get session from store
      sessionStore.get(sid, async (err: Error, session: any) => {
        if (err || !session || !session.userId) {
          console.log('[WS] Invalid session');
          ws.close(4001, 'Authentication required');
          return;
        }

        // Check IP binding if enabled
        const clientIP = getClientIPFromRequest(req);
        if (!checkSessionIPBinding(session.clientIP, clientIP)) {
          console.log('[WS] Session IP mismatch:', session.clientIP, 'vs', clientIP);
          ws.close(4003, 'Session IP mismatch');
          return;
        }

        // Store client IP in session if not present (for future binding checks)
        if (!session.clientIP && process.env.SESSION_IP_BINDING === 'true') {
          session.clientIP = clientIP;
          sessionStore.set(sid, session, (setErr: Error) => {
            if (setErr) console.error('[WS] Failed to update session IP:', setErr);
          });
        }

        const userId = session.userId;
        const userRole = session.userRole as UserRole;

        console.log(`[WS] User ${userId} connected from ${clientIP}`);

        // Store connection
        const connectionId = generateSessionId();
        connections.set(connectionId, ws);

        // Handle messages with rate limiting
        ws.on('message', async (data: Buffer) => {
          try {
            // Check rate limit
            if (!checkMessageRateLimit(connectionId)) {
              ws.send(JSON.stringify({
                type: 'error',
                error: 'Rate limit exceeded, please slow down',
              }));
              return;
            }

            const message: WSMessage = JSON.parse(data.toString());
            await handleMessage(ws, message, userId, userRole, connectionId);
          } catch (error) {
            console.error('[WS] Error handling message:', error);
            ws.send(JSON.stringify({
              type: 'error',
              error: 'Invalid message format',
            }));
          }
        });

        // Handle close
        ws.on('close', () => {
          console.log(`[WS] User ${userId} disconnected`);
          connections.delete(connectionId);
          messageRateLimits.delete(connectionId);

          // Clean up session connections
          for (const [sessionId, sockets] of sessionConnections) {
            sockets.delete(ws);
            if (sockets.size === 0) {
              sessionConnections.delete(sessionId);
            }
          }
        });

        // Handle errors
        ws.on('error', (error) => {
          console.error('[WS] Error:', error);
        });

        // Send ready message
        ws.send(JSON.stringify({ type: 'status', data: 'connected' }));
      });
    } catch (error) {
      console.error('[WS] Connection error:', error);
      ws.close(4000, 'Connection error');
    }
  });

  console.log('[WS] WebSocket server initialized');
  return wss;
}

/**
 * Handle incoming WebSocket messages
 */
async function handleMessage(
  ws: WebSocket,
  message: WSMessage,
  userId: number,
  userRole: UserRole,
  connectionId: string
): Promise<void> {
  switch (message.type) {
    case 'connect':
      await handleConnect(ws, message, userId, userRole);
      break;

    case 'disconnect':
      await handleDisconnect(ws, message);
      break;

    case 'input':
      await handleInput(ws, message);
      break;

    case 'resize':
      await handleResize(ws, message);
      break;

    case 'ai_insert':
      await handleAIInsert(ws, message);
      break;

    case 'sync_directory':
      handleSyncDirectory(ws, message);
      break;

    case 'get_pwd':
      handleGetPwd(ws, message);
      break;

    default:
      ws.send(JSON.stringify({
        type: 'error',
        error: `Unknown message type: ${message.type}`,
      }));
  }
}

/**
 * Handle SSH connect request
 */
async function handleConnect(
  ws: WebSocket,
  message: WSMessage,
  userId: number,
  userRole: UserRole
): Promise<void> {
  const serverId = message.serverId;

  if (!serverId) {
    ws.send(JSON.stringify({
      type: 'error',
      error: 'Server ID is required',
    }));
    return;
  }

  // Check server access
  const accessResult = userRole === 'admin'
    ? await query('SELECT id FROM servers WHERE id = $1', [serverId])
    : await query(
        `SELECT s.id FROM servers s
         INNER JOIN user_server_access usa ON s.id = usa.server_id
         WHERE s.id = $1 AND usa.user_id = $2`,
        [serverId, userId]
      );

  if (accessResult.rows.length === 0) {
    ws.send(JSON.stringify({
      type: 'error',
      error: 'Server not found or access denied',
    }));
    return;
  }

  // Generate session ID
  const sessionId = generateSessionId();

  // Send status
  ws.send(JSON.stringify({
    type: 'status',
    sessionId,
    data: 'connecting',
  }));

  // Create SSH session
  const result = await createSession(userId, serverId, sessionId);

  if (!result.success) {
    ws.send(JSON.stringify({
      type: 'error',
      sessionId,
      error: result.error || 'Connection failed',
    }));
    return;
  }

  // Open shell
  const cols = message.cols || 80;
  const rows = message.rows || 24;
  const stream = await openShell(sessionId, cols, rows);

  if (!stream) {
    ws.send(JSON.stringify({
      type: 'error',
      sessionId,
      error: 'Failed to open shell',
    }));
    await closeSession(sessionId, 'error');
    return;
  }

  // Track connection for this session
  if (!sessionConnections.has(sessionId)) {
    sessionConnections.set(sessionId, new Set());
  }
  sessionConnections.get(sessionId)!.add(ws);

  // Initialize command buffer
  commandBuffers.set(sessionId, '');

  // Initialize AI output buffer
  terminalOutputBuffers.set(sessionId, {
    lines: [],
    currentDirectory: '~',
  });

  // Initialize directory tracker
  initDirectoryState(sessionId, '~');

  // Stream output to WebSocket
  stream.on('data', (data: Buffer) => {
    const outputText = data.toString('utf8');
    const sockets = sessionConnections.get(sessionId);

    // Capture output for AI context
    captureOutputForAI(sessionId, outputText);

    // Process output for directory tracking
    processOutput(sessionId, outputText);

    if (sockets) {
      const output: WSMessage = {
        type: 'output',
        sessionId,
        data: outputText,
      };
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(output));
        }
      }
    }
  });

  stream.on('close', () => {
    const sockets = sessionConnections.get(sessionId);
    if (sockets) {
      const closeMsg: WSMessage = {
        type: 'status',
        sessionId,
        data: 'closed',
      };
      for (const socket of sockets) {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify(closeMsg));
        }
      }
    }
    sessionConnections.delete(sessionId);
    commandBuffers.delete(sessionId);
    terminalOutputBuffers.delete(sessionId);
    clearTerminalContext(sessionId);
    cleanupDirectoryState(sessionId);
  });

  // Send connected status
  ws.send(JSON.stringify({
    type: 'status',
    sessionId,
    data: 'connected',
  }));

  console.log(`[WS] Session ${sessionId} connected to server ${serverId}`);
}

/**
 * Handle disconnect request
 */
async function handleDisconnect(ws: WebSocket, message: WSMessage): Promise<void> {
  const sessionId = message.sessionId;

  if (!sessionId) {
    return;
  }

  // Flush command buffer with sensitive data masked
  const buffer = commandBuffers.get(sessionId);
  if (buffer && buffer.trim()) {
    const maskedBuffer = maskSensitiveData(buffer);
    await logCommand(sessionId, maskedBuffer);
  }

  await closeSession(sessionId);

  ws.send(JSON.stringify({
    type: 'status',
    sessionId,
    data: 'disconnected',
  }));
}

/**
 * Handle input from terminal
 */
async function handleInput(ws: WebSocket, message: WSMessage): Promise<void> {
  const { sessionId, data } = message;

  console.log(`[WS] Input received: session=${sessionId?.substring(0, 8)}, data=${data?.length} bytes`);

  if (!sessionId || !data) {
    return;
  }

  if (!isSessionActive(sessionId)) {
    ws.send(JSON.stringify({
      type: 'error',
      sessionId,
      error: 'Session is not active',
    }));
    return;
  }

  // Update command buffer for logging
  let buffer = commandBuffers.get(sessionId) || '';

  for (const char of data) {
    if (char === '\r' || char === '\n') {
      // Command entered, log it with sensitive data masked
      if (buffer.trim()) {
        const maskedBuffer = maskSensitiveData(buffer);
        await logCommand(sessionId, maskedBuffer);
      }
      buffer = '';
    } else if (char === '\x7f' || char === '\b') {
      // Backspace
      buffer = buffer.slice(0, -1);
    } else if (char.charCodeAt(0) >= 32) {
      // Regular printable character
      buffer += char;
    }
  }

  commandBuffers.set(sessionId, buffer);

  // Process input for directory tracking
  processInput(sessionId, data);

  // Send to SSH
  writeToSession(sessionId, data);
}

/**
 * Handle terminal resize
 */
async function handleResize(ws: WebSocket, message: WSMessage): Promise<void> {
  const { sessionId, cols, rows } = message;

  if (!sessionId || !cols || !rows) {
    return;
  }

  resizeTerminal(sessionId, cols, rows);
}

/**
 * Send message to all connections for a session
 */
export function broadcastToSession(sessionId: string, message: WSMessage): void {
  const sockets = sessionConnections.get(sessionId);
  if (sockets) {
    const data = JSON.stringify(message);
    for (const socket of sockets) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(data);
      }
    }
  }
}

/**
 * Handle AI command insertion
 */
async function handleAIInsert(ws: WebSocket, message: WSMessage): Promise<void> {
  const { sessionId, data } = message;

  if (!sessionId || !data) {
    ws.send(JSON.stringify({
      type: 'error',
      error: 'Session ID and command are required',
    }));
    return;
  }

  if (!isSessionActive(sessionId)) {
    ws.send(JSON.stringify({
      type: 'error',
      sessionId,
      error: 'Session is not active',
    }));
    return;
  }

  // Insert command into terminal (without executing - user presses Enter)
  writeToSession(sessionId, data);

  // Update command buffer
  let buffer = commandBuffers.get(sessionId) || '';
  buffer += data;
  commandBuffers.set(sessionId, buffer);

  // Notify that command was inserted
  ws.send(JSON.stringify({
    type: 'ai_inserted',
    sessionId,
    data: data,
  }));
}

/**
 * Capture terminal output for AI context
 */
function captureOutputForAI(sessionId: string, output: string): void {
  const buffer = terminalOutputBuffers.get(sessionId);
  if (!buffer) return;

  // Split output into lines and append
  const newLines = output.split('\n');

  for (const line of newLines) {
    // Skip empty lines and control sequences
    const cleanLine = line.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim();
    if (cleanLine) {
      buffer.lines.push(cleanLine);
    }
  }

  // Keep only last N lines
  if (buffer.lines.length > MAX_OUTPUT_LINES) {
    buffer.lines = buffer.lines.slice(-MAX_OUTPUT_LINES);
  }

  // Try to detect current directory from prompt
  // Common patterns: user@host:~/dir$ or [user@host dir]$ or ~/dir $
  const lastLine = buffer.lines[buffer.lines.length - 1] || '';
  const dirMatch = lastLine.match(/[:]\s*(~?\/[^\s$#>]*)|(\[(.*?)\])/);
  if (dirMatch) {
    buffer.currentDirectory = dirMatch[1] || dirMatch[3] || buffer.currentDirectory;
  }

  // Try to detect OS info from output
  if (!buffer.osInfo && output.includes('Linux')) {
    const osMatch = output.match(/Linux\s+\S+/);
    if (osMatch) {
      buffer.osInfo = osMatch[0];
    }
  }

  // Update AI context cache
  updateTerminalContext(sessionId, {
    output: buffer.lines,
    currentDirectory: buffer.currentDirectory,
    osInfo: buffer.osInfo,
  });
}

/**
 * Get terminal context for a session (for API use)
 */
export function getTerminalContext(sessionId: string): {
  output: string[];
  currentDirectory: string;
  osInfo?: string;
} | null {
  const buffer = terminalOutputBuffers.get(sessionId);
  if (!buffer) return null;
  return {
    output: buffer.lines,
    currentDirectory: buffer.currentDirectory,
    osInfo: buffer.osInfo,
  };
}

/**
 * Handle sync directory request
 * Triggers a pwd command to get current directory
 */
function handleSyncDirectory(ws: WebSocket, message: WSMessage): void {
  const { sessionId } = message;

  if (!sessionId) {
    ws.send(JSON.stringify({
      type: 'error',
      error: 'Session ID is required',
    }));
    return;
  }

  if (!isSessionActive(sessionId)) {
    ws.send(JSON.stringify({
      type: 'error',
      sessionId,
      error: 'Session is not active',
    }));
    return;
  }

  // Request directory sync
  requestDirectorySync(sessionId);

  ws.send(JSON.stringify({
    type: 'status',
    sessionId,
    data: 'sync_requested',
  }));
}

/**
 * Handle get pwd request
 * Returns the currently tracked directory
 */
function handleGetPwd(ws: WebSocket, message: WSMessage): void {
  const { sessionId } = message;

  if (!sessionId) {
    ws.send(JSON.stringify({
      type: 'error',
      error: 'Session ID is required',
    }));
    return;
  }

  const currentDir = getCurrentDirectory(sessionId);

  ws.send(JSON.stringify({
    type: 'directory_changed',
    sessionId,
    currentDirectory: currentDir,
    data: 'current',
  }));
}

export default {
  initWebSocket,
  broadcastToSession,
  getTerminalContext,
};
