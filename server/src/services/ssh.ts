/**
 * SSH Connection Service
 * Manages SSH connections using ssh2 library
 */

import { Client, ClientChannel, ConnectConfig, SFTPWrapper } from 'ssh2';
import { query } from '../db/connection.js';
import { decrypt, maskSensitiveData } from '../utils/crypto.js';
import type { Server, ServerCredential, SSHSession, SessionStatus } from '../types/index.js';

// Configuration
const CONNECT_TIMEOUT = parseInt(process.env.SSH_CONNECT_TIMEOUT || '30000');
const KEEPALIVE_INTERVAL = parseInt(process.env.SSH_KEEPALIVE_INTERVAL || '10000');
const IDLE_TIMEOUT = parseInt(process.env.SSH_IDLE_TIMEOUT || '600000'); // 10 minutes

// Active session storage
interface ActiveSession {
  sessionId: string;
  userId: number;
  serverId: number;
  serverName: string;
  client: Client;
  stream: ClientChannel | null;
  sftp: SFTPWrapper | null;
  lastActivity: Date;
  idleTimer: NodeJS.Timeout | null;
  cols: number;
  rows: number;
}

const activeSessions = new Map<string, ActiveSession>();

/**
 * Get server by ID with credentials
 */
async function getServerWithCredentials(serverId: number): Promise<{
  server: Server;
  credential: ServerCredential;
} | null> {
  const serverResult = await query<Server>(
    'SELECT * FROM servers WHERE id = $1',
    [serverId]
  );

  if (serverResult.rows.length === 0) {
    return null;
  }

  const credentialResult = await query<ServerCredential>(
    'SELECT * FROM server_credentials WHERE server_id = $1',
    [serverId]
  );

  if (credentialResult.rows.length === 0) {
    return null;
  }

  return {
    server: serverResult.rows[0],
    credential: credentialResult.rows[0],
  };
}

/**
 * Build SSH connection config
 */
function buildConnectConfig(
  server: Server,
  credential: ServerCredential
): ConnectConfig {
  const config: ConnectConfig = {
    host: server.host,
    port: server.port,
    username: server.username,
    readyTimeout: CONNECT_TIMEOUT,
    keepaliveInterval: KEEPALIVE_INTERVAL,
    keepaliveCountMax: 3,
    // Security: disable agent forwarding
    agentForward: false,
  };

  // Decrypt credential
  const decryptedCredential = decrypt(credential.encrypted_blob);

  if (credential.type === 'key') {
    config.privateKey = decryptedCredential;

    // Handle passphrase if present
    if (credential.passphrase_blob) {
      config.passphrase = decrypt(credential.passphrase_blob);
    }
  } else {
    config.password = decryptedCredential;
  }

  return config;
}

/**
 * Create a new SSH session
 */
export async function createSession(
  userId: number,
  serverId: number,
  sessionId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    // Get server info
    const data = await getServerWithCredentials(serverId);
    if (!data) {
      return { success: false, error: 'Server not found or credentials missing' };
    }

    const { server, credential } = data;

    // Check for jump host (ProxyJump)
    let jumpClient: Client | null = null;
    let jumpStream: ClientChannel | null = null;

    if (server.jump_host_id) {
      const jumpData = await getServerWithCredentials(server.jump_host_id);
      if (!jumpData) {
        return { success: false, error: 'Jump host not found' };
      }

      jumpClient = new Client();
      const jumpConfig = buildConnectConfig(jumpData.server, jumpData.credential);

      await new Promise<void>((resolve, reject) => {
        jumpClient!.on('ready', () => {
          jumpClient!.forwardOut(
            '127.0.0.1',
            0,
            server.host,
            server.port,
            (err, stream) => {
              if (err) {
                reject(err);
                return;
              }
              jumpStream = stream;
              resolve();
            }
          );
        });

        jumpClient!.on('error', reject);
        jumpClient!.connect(jumpConfig);
      });
    }

    // Create main SSH client
    const client = new Client();
    const config = buildConnectConfig(server, credential);

    // If using jump host, connect through it
    if (jumpStream) {
      config.sock = jumpStream;
    }

    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        client.end();
        resolve({ success: false, error: 'Connection timeout' });
      }, CONNECT_TIMEOUT);

      client.on('ready', async () => {
        clearTimeout(timeoutId);

        // Create session record in database
        await query(
          `INSERT INTO sessions (id, user_id, server_id, status, last_activity_at)
           VALUES ($1, $2, $3, 'active', NOW())`,
          [sessionId, userId, serverId]
        );

        // Store active session
        const activeSession: ActiveSession = {
          sessionId,
          userId,
          serverId,
          serverName: server.name,
          client,
          stream: null,
          sftp: null,
          lastActivity: new Date(),
          idleTimer: null,
          cols: 80,
          rows: 24,
        };

        // Set idle timeout
        activeSession.idleTimer = setInterval(() => {
          const idleTime = Date.now() - activeSession.lastActivity.getTime();
          if (idleTime > IDLE_TIMEOUT) {
            console.log(`[SSH] Session ${sessionId} idle timeout`);
            closeSession(sessionId, 'timeout');
          }
        }, 60000); // Check every minute

        activeSessions.set(sessionId, activeSession);

        console.log(`[SSH] Session ${sessionId} connected to ${server.host}`);
        resolve({ success: true });
      });

      client.on('error', (err) => {
        clearTimeout(timeoutId);
        console.error(`[SSH] Connection error for session ${sessionId}:`, err.message);
        resolve({ success: false, error: err.message });
      });

      client.on('end', () => {
        console.log(`[SSH] Session ${sessionId} ended`);
        closeSession(sessionId, 'closed');
      });

      client.on('close', () => {
        console.log(`[SSH] Session ${sessionId} closed`);
        closeSession(sessionId, 'closed');
      });

      client.connect(config);
    });
  } catch (error) {
    console.error(`[SSH] Error creating session ${sessionId}:`, error);
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Open a shell stream for the session
 */
export async function openShell(
  sessionId: string,
  cols: number = 80,
  rows: number = 24
): Promise<ClientChannel | null> {
  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[SSH] Session ${sessionId} not found`);
    return null;
  }

  return new Promise((resolve) => {
    session.client.shell(
      {
        cols,
        rows,
        term: 'xterm-256color',
      },
      (err, stream) => {
        if (err) {
          console.error(`[SSH] Error opening shell for ${sessionId}:`, err);
          resolve(null);
          return;
        }

        session.stream = stream;
        session.cols = cols;
        session.rows = rows;
        resolve(stream);
      }
    );
  });
}

/**
 * Resize the terminal
 */
export function resizeTerminal(sessionId: string, cols: number, rows: number): boolean {
  const session = activeSessions.get(sessionId);
  if (!session || !session.stream) {
    return false;
  }

  session.stream.setWindow(rows, cols, 0, 0);
  session.cols = cols;
  session.rows = rows;
  return true;
}

/**
 * Write data to the SSH stream
 */
export function writeToSession(sessionId: string, data: string): boolean {
  const session = activeSessions.get(sessionId);
  if (!session || !session.stream) {
    return false;
  }

  session.lastActivity = new Date();
  session.stream.write(data);

  // Update last activity in database (throttled)
  query(
    'UPDATE sessions SET last_activity_at = NOW() WHERE id = $1',
    [sessionId]
  ).catch(console.error);

  return true;
}

/**
 * Log a command to audit log
 */
export async function logCommand(sessionId: string, command: string): Promise<void> {
  const maskedCommand = maskSensitiveData(command.trim());

  if (maskedCommand.length > 0 && maskedCommand !== '\r' && maskedCommand !== '\n') {
    await query(
      'INSERT INTO audit_commands (session_id, command_masked) VALUES ($1, $2)',
      [sessionId, maskedCommand]
    ).catch(console.error);
  }
}

/**
 * Get SFTP wrapper for session
 */
export async function getSFTP(sessionId: string): Promise<SFTPWrapper | null> {
  const session = activeSessions.get(sessionId);
  if (!session) {
    console.error(`[SFTP] Session ${sessionId} not found`);
    return null;
  }

  // Return existing SFTP if available
  if (session.sftp) {
    return session.sftp;
  }

  return new Promise((resolve) => {
    session.client.sftp((err, sftp) => {
      if (err) {
        console.error(`[SFTP] Error opening SFTP for ${sessionId}:`, err);
        resolve(null);
        return;
      }

      session.sftp = sftp;
      resolve(sftp);
    });
  });
}

/**
 * Get active session
 */
export function getSession(sessionId: string): ActiveSession | undefined {
  return activeSessions.get(sessionId);
}

/**
 * Get all active sessions (for multi-exec)
 */
export function getActiveSessions(): Array<{
  sessionId: string;
  userId: number;
  serverId: number;
  serverName?: string;
  stream: any;
}> {
  const sessions: Array<{
    sessionId: string;
    userId: number;
    serverId: number;
    serverName?: string;
    stream: any;
  }> = [];

  for (const [sessionId, session] of activeSessions) {
    sessions.push({
      sessionId,
      userId: session.userId,
      serverId: session.serverId,
      serverName: (session as any).serverName,
      stream: session.stream,
    });
  }

  return sessions;
}

/**
 * Update session activity
 */
export function updateActivity(sessionId: string): void {
  const session = activeSessions.get(sessionId);
  if (session) {
    session.lastActivity = new Date();
  }
}

/**
 * Close an SSH session
 */
export async function closeSession(
  sessionId: string,
  status: SessionStatus = 'closed'
): Promise<void> {
  const session = activeSessions.get(sessionId);
  if (!session) {
    return;
  }

  // Clear idle timer
  if (session.idleTimer) {
    clearInterval(session.idleTimer);
  }

  // Close SFTP
  if (session.sftp) {
    session.sftp.end();
  }

  // Close stream
  if (session.stream) {
    session.stream.end();
  }

  // Close client
  session.client.end();

  // Update database
  await query(
    `UPDATE sessions SET ended_at = NOW(), status = $1 WHERE id = $2`,
    [status, sessionId]
  ).catch(console.error);

  // Remove from active sessions
  activeSessions.delete(sessionId);

  console.log(`[SSH] Session ${sessionId} closed with status: ${status}`);
}

/**
 * Close all sessions for a user
 */
export async function closeUserSessions(userId: number): Promise<void> {
  for (const [sessionId, session] of activeSessions) {
    if (session.userId === userId) {
      await closeSession(sessionId);
    }
  }
}

/**
 * Get all active session IDs for a user
 */
export function getUserSessions(userId: number): string[] {
  const sessions: string[] = [];
  for (const [sessionId, session] of activeSessions) {
    if (session.userId === userId) {
      sessions.push(sessionId);
    }
  }
  return sessions;
}

/**
 * Check if session is active
 */
export function isSessionActive(sessionId: string): boolean {
  return activeSessions.has(sessionId);
}

/**
 * Get base directory for server (SFTP chroot)
 */
export async function getServerBaseDirectory(sessionId: string): Promise<string | null> {
  const session = activeSessions.get(sessionId);
  if (!session) {
    return null;
  }

  const result = await query<Server>(
    'SELECT base_directory FROM servers WHERE id = $1',
    [session.serverId]
  );

  return result.rows[0]?.base_directory || null;
}

export default {
  createSession,
  openShell,
  resizeTerminal,
  writeToSession,
  logCommand,
  getSFTP,
  getSession,
  updateActivity,
  closeSession,
  closeUserSessions,
  getUserSessions,
  isSessionActive,
  getServerBaseDirectory,
};
