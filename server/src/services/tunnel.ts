/**
 * SSH Tunnel Service
 * Manages SSH port forwarding: Local (-L), Remote (-R), Dynamic SOCKS (-D)
 */

import { Client, ClientChannel } from 'ssh2';
import net from 'net';
import { query } from '../db/connection.js';
import { decrypt } from '../utils/crypto.js';
import type { Server, ServerCredential } from '../types/index.js';

// Tunnel types
export type TunnelType = 'local' | 'remote' | 'dynamic';

export type TunnelStatus = 'starting' | 'active' | 'error' | 'closed';

// Tunnel configuration
export interface TunnelConfig {
  id: number;
  name: string;
  description: string | null;
  server_id: number;
  created_by: number;
  tunnel_type: TunnelType;
  local_host: string;
  local_port: number;
  remote_host: string | null;
  remote_port: number | null;
  auto_start: boolean;
  auto_reconnect: boolean;
  keep_alive: boolean;
  tags: string[];
  folder_id: number | null;
  created_at: Date;
  updated_at: Date;
}

// Active tunnel instance
interface ActiveTunnel {
  instanceId: number;
  tunnelId: number;
  userId: number;
  serverId: number;
  config: TunnelConfig;
  client: Client;
  server: net.Server | null;
  status: TunnelStatus;
  connections: Map<string, net.Socket>;
  bytesSent: number;
  bytesReceived: number;
  connectionsCount: number;
  startedAt: Date;
  lastActivity: Date;
  reconnectAttempts: number;
  reconnectTimer: NodeJS.Timeout | null;
}

// Store active tunnels
const activeTunnels = new Map<number, ActiveTunnel>();

// Configuration
const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_DELAY = 5000; // 5 seconds
const CONNECT_TIMEOUT = parseInt(process.env.SSH_CONNECT_TIMEOUT || '30000');
const KEEPALIVE_INTERVAL = parseInt(process.env.SSH_KEEPALIVE_INTERVAL || '10000');

/**
 * Get server with credentials
 */
async function getServerWithCredentials(serverId: number): Promise<{
  server: Server;
  credential: ServerCredential;
} | null> {
  const serverResult = await query<Server>(
    'SELECT * FROM servers WHERE id = $1',
    [serverId]
  );

  if (serverResult.rows.length === 0) return null;

  const credentialResult = await query<ServerCredential>(
    'SELECT * FROM server_credentials WHERE server_id = $1',
    [serverId]
  );

  if (credentialResult.rows.length === 0) return null;

  return {
    server: serverResult.rows[0],
    credential: credentialResult.rows[0],
  };
}

/**
 * Build SSH connection config
 */
function buildSSHConfig(server: Server, credential: ServerCredential) {
  const config: any = {
    host: server.host,
    port: server.port,
    username: server.username,
    readyTimeout: CONNECT_TIMEOUT,
    keepaliveInterval: KEEPALIVE_INTERVAL,
    keepaliveCountMax: 3,
    agentForward: false,
  };

  const decryptedCredential = decrypt(credential.encrypted_blob);

  if (credential.type === 'key') {
    config.privateKey = decryptedCredential;
    if (credential.passphrase_blob) {
      config.passphrase = decrypt(credential.passphrase_blob);
    }
  } else {
    config.password = decryptedCredential;
  }

  return config;
}

/**
 * Log tunnel action to audit
 */
async function logTunnelAudit(
  tunnelId: number,
  instanceId: number | null,
  userId: number,
  action: string,
  details: object = {},
  ipAddress?: string
) {
  try {
    await query(
      `INSERT INTO tunnel_audit (tunnel_id, instance_id, user_id, action, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [tunnelId, instanceId, userId, action, JSON.stringify(details), ipAddress]
    );
  } catch (error) {
    console.error('[Tunnel] Audit log error:', error);
  }
}

/**
 * Update tunnel instance stats
 */
async function updateInstanceStats(instanceId: number, tunnel: ActiveTunnel) {
  try {
    await query(
      `UPDATE tunnel_instances
       SET bytes_sent = $1, bytes_received = $2, connections_count = $3, last_activity_at = NOW()
       WHERE id = $4`,
      [tunnel.bytesSent, tunnel.bytesReceived, tunnel.connectionsCount, instanceId]
    );
  } catch (error) {
    console.error('[Tunnel] Update stats error:', error);
  }
}

/**
 * Start a Local Port Forward (-L)
 * Listens on local_port and forwards to remote_host:remote_port through SSH
 */
async function startLocalForward(tunnel: ActiveTunnel): Promise<void> {
  const { config, client } = tunnel;

  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      const connId = `${socket.remoteAddress}:${socket.remotePort}`;
      tunnel.connections.set(connId, socket);
      tunnel.connectionsCount++;
      tunnel.lastActivity = new Date();

      console.log(`[Tunnel:${config.id}] New connection from ${connId}`);

      client.forwardOut(
        config.local_host,
        config.local_port,
        config.remote_host!,
        config.remote_port!,
        (err, stream) => {
          if (err) {
            console.error(`[Tunnel:${config.id}] Forward error:`, err.message);
            socket.end();
            tunnel.connections.delete(connId);
            return;
          }

          // Bidirectional pipe
          socket.pipe(stream);
          stream.pipe(socket);

          // Track bytes
          socket.on('data', (data: Buffer) => {
            tunnel.bytesSent += data.length;
            tunnel.lastActivity = new Date();
          });

          stream.on('data', (data: Buffer) => {
            tunnel.bytesReceived += data.length;
            tunnel.lastActivity = new Date();
          });

          // Cleanup on close
          const cleanup = () => {
            tunnel.connections.delete(connId);
            logTunnelAudit(config.id, tunnel.instanceId, tunnel.userId, 'connection_closed', { connId });
          };

          socket.on('close', cleanup);
          socket.on('error', cleanup);
          stream.on('close', cleanup);
          stream.on('error', cleanup);

          logTunnelAudit(config.id, tunnel.instanceId, tunnel.userId, 'connection_opened', { connId });
        }
      );
    });

    server.on('error', (err) => {
      console.error(`[Tunnel:${config.id}] Server error:`, err.message);
      reject(err);
    });

    server.listen(config.local_port, config.local_host, () => {
      console.log(`[Tunnel:${config.id}] Local forward listening on ${config.local_host}:${config.local_port}`);
      tunnel.server = server;
      resolve();
    });
  });
}

/**
 * Start a Remote Port Forward (-R)
 * Opens port on remote server and forwards to local_host:local_port
 */
async function startRemoteForward(tunnel: ActiveTunnel): Promise<void> {
  const { config, client } = tunnel;

  return new Promise((resolve, reject) => {
    client.forwardIn(
      config.remote_host || '0.0.0.0',
      config.remote_port!,
      (err) => {
        if (err) {
          console.error(`[Tunnel:${config.id}] Remote forward error:`, err.message);
          reject(err);
          return;
        }

        console.log(`[Tunnel:${config.id}] Remote forward active on ${config.remote_host}:${config.remote_port}`);
        resolve();
      }
    );

    // Handle incoming connections from remote
    client.on('tcp connection', (info, accept, _reject) => {
      const connId = `${info.srcIP}:${info.srcPort}`;
      tunnel.connectionsCount++;
      tunnel.lastActivity = new Date();

      console.log(`[Tunnel:${config.id}] Remote connection from ${connId}`);

      const stream = accept();
      const socket = net.connect(config.local_port, config.local_host, () => {
        tunnel.connections.set(connId, socket);

        // Bidirectional pipe
        stream.pipe(socket);
        socket.pipe(stream);

        // Track bytes
        stream.on('data', (data: Buffer) => {
          tunnel.bytesReceived += data.length;
          tunnel.lastActivity = new Date();
        });

        socket.on('data', (data: Buffer) => {
          tunnel.bytesSent += data.length;
          tunnel.lastActivity = new Date();
        });

        logTunnelAudit(config.id, tunnel.instanceId, tunnel.userId, 'connection_opened', { connId, direction: 'remote' });
      });

      const cleanup = () => {
        tunnel.connections.delete(connId);
        logTunnelAudit(config.id, tunnel.instanceId, tunnel.userId, 'connection_closed', { connId });
      };

      socket.on('close', cleanup);
      socket.on('error', cleanup);
      stream.on('close', cleanup);
      stream.on('error', cleanup);
    });
  });
}

/**
 * Start a Dynamic SOCKS Proxy (-D)
 * Creates a SOCKS5 proxy on local_port
 */
async function startDynamicProxy(tunnel: ActiveTunnel): Promise<void> {
  const { config, client } = tunnel;

  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      const connId = `${socket.remoteAddress}:${socket.remotePort}`;
      tunnel.connections.set(connId, socket);
      tunnel.connectionsCount++;
      tunnel.lastActivity = new Date();

      let stage = 0;
      let destHost = '';
      let destPort = 0;

      socket.once('data', (data) => {
        // SOCKS5 greeting
        if (data[0] !== 0x05) {
          socket.end();
          return;
        }

        // No authentication required
        socket.write(Buffer.from([0x05, 0x00]));
        stage = 1;
      });

      socket.on('data', (data) => {
        if (stage !== 1) return;

        // SOCKS5 request
        if (data[0] !== 0x05 || data[1] !== 0x01) {
          socket.write(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          socket.end();
          return;
        }

        const addrType = data[3];
        let offset = 4;

        if (addrType === 0x01) {
          // IPv4
          destHost = `${data[4]}.${data[5]}.${data[6]}.${data[7]}`;
          offset = 8;
        } else if (addrType === 0x03) {
          // Domain name
          const domainLen = data[4];
          destHost = data.slice(5, 5 + domainLen).toString();
          offset = 5 + domainLen;
        } else if (addrType === 0x04) {
          // IPv6
          destHost = data.slice(4, 20).toString('hex').match(/.{4}/g)!.join(':');
          offset = 20;
        } else {
          socket.write(Buffer.from([0x05, 0x08, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          socket.end();
          return;
        }

        destPort = data.readUInt16BE(offset);
        stage = 2;

        // Forward through SSH
        client.forwardOut(
          config.local_host,
          config.local_port,
          destHost,
          destPort,
          (err, stream) => {
            if (err) {
              console.error(`[Tunnel:${config.id}] SOCKS forward error to ${destHost}:${destPort}:`, err.message);
              socket.write(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
              socket.end();
              return;
            }

            // Success response
            socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));

            // Bidirectional pipe
            socket.pipe(stream);
            stream.pipe(socket);

            // Track bytes
            socket.on('data', (d: Buffer) => {
              tunnel.bytesSent += d.length;
              tunnel.lastActivity = new Date();
            });

            stream.on('data', (d: Buffer) => {
              tunnel.bytesReceived += d.length;
              tunnel.lastActivity = new Date();
            });

            logTunnelAudit(config.id, tunnel.instanceId, tunnel.userId, 'socks_connection', {
              connId,
              destHost,
              destPort,
            });
          }
        );
      });

      const cleanup = () => {
        tunnel.connections.delete(connId);
      };

      socket.on('close', cleanup);
      socket.on('error', cleanup);
    });

    server.on('error', (err) => {
      console.error(`[Tunnel:${config.id}] SOCKS server error:`, err.message);
      reject(err);
    });

    server.listen(config.local_port, config.local_host, () => {
      console.log(`[Tunnel:${config.id}] SOCKS proxy listening on ${config.local_host}:${config.local_port}`);
      tunnel.server = server;
      resolve();
    });
  });
}

/**
 * Start a tunnel
 */
export async function startTunnel(
  tunnelId: number,
  userId: number,
  ipAddress?: string
): Promise<{ success: boolean; instanceId?: number; error?: string }> {
  try {
    // Check if already running
    if (activeTunnels.has(tunnelId)) {
      return { success: false, error: 'Tunnel already running' };
    }

    // Get tunnel config
    const configResult = await query<TunnelConfig>(
      'SELECT * FROM tunnels WHERE id = $1',
      [tunnelId]
    );

    if (configResult.rows.length === 0) {
      return { success: false, error: 'Tunnel not found' };
    }

    const config = configResult.rows[0];

    // Check access
    if (config.created_by !== userId) {
      // Check admin or server access
      const accessResult = await query(
        `SELECT 1 FROM users WHERE id = $1 AND role = 'admin'
         UNION
         SELECT 1 FROM user_server_access WHERE user_id = $1 AND server_id = $2`,
        [userId, config.server_id]
      );

      if (accessResult.rows.length === 0) {
        return { success: false, error: 'Access denied' };
      }
    }

    // Get server credentials
    const serverData = await getServerWithCredentials(config.server_id);
    if (!serverData) {
      return { success: false, error: 'Server or credentials not found' };
    }

    // Create instance record
    const instanceResult = await query<{ id: number }>(
      `INSERT INTO tunnel_instances (tunnel_id, user_id, status)
       VALUES ($1, $2, 'starting')
       RETURNING id`,
      [tunnelId, userId]
    );

    const instanceId = instanceResult.rows[0].id;

    // Create SSH client
    const client = new Client();
    const sshConfig = buildSSHConfig(serverData.server, serverData.credential);

    // Create active tunnel object
    const tunnel: ActiveTunnel = {
      instanceId,
      tunnelId,
      userId,
      serverId: config.server_id,
      config,
      client,
      server: null,
      status: 'starting',
      connections: new Map(),
      bytesSent: 0,
      bytesReceived: 0,
      connectionsCount: 0,
      startedAt: new Date(),
      lastActivity: new Date(),
      reconnectAttempts: 0,
      reconnectTimer: null,
    };

    activeTunnels.set(tunnelId, tunnel);

    return new Promise((resolve) => {
      const timeoutId = setTimeout(() => {
        client.end();
        activeTunnels.delete(tunnelId);
        resolve({ success: false, error: 'Connection timeout' });
      }, CONNECT_TIMEOUT);

      client.on('ready', async () => {
        clearTimeout(timeoutId);

        try {
          // Start appropriate tunnel type
          switch (config.tunnel_type) {
            case 'local':
              await startLocalForward(tunnel);
              break;
            case 'remote':
              await startRemoteForward(tunnel);
              break;
            case 'dynamic':
              await startDynamicProxy(tunnel);
              break;
          }

          tunnel.status = 'active';

          // Update instance status
          await query(
            `UPDATE tunnel_instances SET status = 'active' WHERE id = $1`,
            [instanceId]
          );

          // Log audit
          await logTunnelAudit(tunnelId, instanceId, userId, 'started', {
            type: config.tunnel_type,
            localPort: config.local_port,
            remoteHost: config.remote_host,
            remotePort: config.remote_port,
          }, ipAddress);

          console.log(`[Tunnel:${tunnelId}] Started successfully`);
          resolve({ success: true, instanceId });
        } catch (error) {
          tunnel.status = 'error';
          await query(
            `UPDATE tunnel_instances SET status = 'error', error_message = $1 WHERE id = $2`,
            [(error as Error).message, instanceId]
          );
          activeTunnels.delete(tunnelId);
          resolve({ success: false, error: (error as Error).message });
        }
      });

      client.on('error', async (err) => {
        clearTimeout(timeoutId);
        tunnel.status = 'error';

        await query(
          `UPDATE tunnel_instances SET status = 'error', error_message = $1 WHERE id = $2`,
          [err.message, instanceId]
        );

        // Try reconnect if enabled
        if (config.auto_reconnect && tunnel.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          tunnel.reconnectAttempts++;
          console.log(`[Tunnel:${tunnelId}] Reconnecting (attempt ${tunnel.reconnectAttempts})...`);

          tunnel.reconnectTimer = setTimeout(() => {
            activeTunnels.delete(tunnelId);
            startTunnel(tunnelId, userId, ipAddress);
          }, RECONNECT_DELAY);
        } else {
          activeTunnels.delete(tunnelId);
        }

        resolve({ success: false, error: err.message });
      });

      client.on('close', () => {
        if (tunnel.status === 'active' && config.auto_reconnect && tunnel.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
          tunnel.reconnectAttempts++;
          console.log(`[Tunnel:${tunnelId}] Connection closed, reconnecting...`);

          tunnel.reconnectTimer = setTimeout(() => {
            activeTunnels.delete(tunnelId);
            startTunnel(tunnelId, userId, ipAddress);
          }, RECONNECT_DELAY);
        }
      });

      client.connect(sshConfig);
    });
  } catch (error) {
    console.error(`[Tunnel:${tunnelId}] Start error:`, error);
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Stop a tunnel
 */
export async function stopTunnel(
  tunnelId: number,
  userId: number,
  ipAddress?: string
): Promise<{ success: boolean; error?: string }> {
  const tunnel = activeTunnels.get(tunnelId);

  if (!tunnel) {
    return { success: false, error: 'Tunnel not running' };
  }

  try {
    // Clear reconnect timer
    if (tunnel.reconnectTimer) {
      clearTimeout(tunnel.reconnectTimer);
    }

    // Close all connections
    for (const socket of tunnel.connections.values()) {
      socket.end();
    }

    // Close local server if exists
    if (tunnel.server) {
      tunnel.server.close();
    }

    // Close SSH client
    tunnel.client.end();

    // Update instance
    await updateInstanceStats(tunnel.instanceId, tunnel);
    await query(
      `UPDATE tunnel_instances SET status = 'closed', ended_at = NOW() WHERE id = $1`,
      [tunnel.instanceId]
    );

    // Log audit
    await logTunnelAudit(tunnelId, tunnel.instanceId, userId, 'stopped', {
      bytesSent: tunnel.bytesSent,
      bytesReceived: tunnel.bytesReceived,
      connectionsCount: tunnel.connectionsCount,
    }, ipAddress);

    activeTunnels.delete(tunnelId);

    console.log(`[Tunnel:${tunnelId}] Stopped`);
    return { success: true };
  } catch (error) {
    console.error(`[Tunnel:${tunnelId}] Stop error:`, error);
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Get tunnel status
 */
export function getTunnelStatus(tunnelId: number): {
  running: boolean;
  status?: TunnelStatus;
  instanceId?: number;
  bytesSent?: number;
  bytesReceived?: number;
  connectionsCount?: number;
  activeConnections?: number;
  startedAt?: Date;
  lastActivity?: Date;
} {
  const tunnel = activeTunnels.get(tunnelId);

  if (!tunnel) {
    return { running: false };
  }

  return {
    running: true,
    status: tunnel.status,
    instanceId: tunnel.instanceId,
    bytesSent: tunnel.bytesSent,
    bytesReceived: tunnel.bytesReceived,
    connectionsCount: tunnel.connectionsCount,
    activeConnections: tunnel.connections.size,
    startedAt: tunnel.startedAt,
    lastActivity: tunnel.lastActivity,
  };
}

/**
 * Get all active tunnels for a user
 */
export function getUserTunnels(userId: number): number[] {
  const tunnels: number[] = [];
  for (const [tunnelId, tunnel] of activeTunnels) {
    if (tunnel.userId === userId) {
      tunnels.push(tunnelId);
    }
  }
  return tunnels;
}

/**
 * Stop all tunnels for a user
 */
export async function stopUserTunnels(userId: number): Promise<void> {
  const tunnelIds = getUserTunnels(userId);
  for (const tunnelId of tunnelIds) {
    await stopTunnel(tunnelId, userId);
  }
}

/**
 * Get all active tunnels
 */
export function getAllActiveTunnels(): Array<{
  tunnelId: number;
  userId: number;
  serverId: number;
  type: TunnelType;
  status: TunnelStatus;
  localPort: number;
  activeConnections: number;
}> {
  const result = [];
  for (const [tunnelId, tunnel] of activeTunnels) {
    result.push({
      tunnelId,
      userId: tunnel.userId,
      serverId: tunnel.serverId,
      type: tunnel.config.tunnel_type,
      status: tunnel.status,
      localPort: tunnel.config.local_port,
      activeConnections: tunnel.connections.size,
    });
  }
  return result;
}

export default {
  startTunnel,
  stopTunnel,
  getTunnelStatus,
  getUserTunnels,
  stopUserTunnels,
  getAllActiveTunnels,
};
