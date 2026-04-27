/**
 * Shared Types for Virtual SSH Prompt
 */

// User roles for RBAC
export type UserRole = 'admin' | 'operator';

// User entity
export interface User {
  id: number;
  email: string;
  password_hash: string;
  role: UserRole;
  created_at: Date;
}

// User without sensitive data
export interface SafeUser {
  id: number;
  email: string;
  role: UserRole;
  created_at: Date;
}

// Server entity
export interface Server {
  id: number;
  name: string;
  host: string;
  port: number;
  username: string;
  tags: string[];
  note: string | null;
  base_directory: string | null; // SFTP chroot
  jump_host_id: number | null; // ProxyJump reference
  folder_id: number | null; // Session folder
  is_favorite: boolean;
  sort_order: number;
  last_connected_at: Date | null;
  created_by: number;
  created_at: Date;
}

// Server credential types
export type CredentialType = 'key' | 'password';

// Server credentials (encrypted)
export interface ServerCredential {
  id: number;
  server_id: number;
  type: CredentialType;
  encrypted_blob: string; // AES-256-GCM encrypted
  passphrase_blob: string | null; // Encrypted passphrase for key
  created_at: Date;
}

// Snippet scope
export type SnippetScope = 'global' | 'server';

// Snippet entity
export interface Snippet {
  id: number;
  name: string;
  command_template: string;
  scope: SnippetScope;
  server_id: number | null;
  created_by: number;
  created_at: Date;
}

// Session status
export type SessionStatus = 'active' | 'closed' | 'error' | 'timeout';

// SSH Session entity
export interface SSHSession {
  id: string; // UUID
  user_id: number;
  server_id: number;
  started_at: Date;
  ended_at: Date | null;
  status: SessionStatus;
  last_activity_at: Date;
}

// Audit command log
export interface AuditCommand {
  id: number;
  session_id: string;
  ts: Date;
  command_masked: string;
}

// User-Server assignment for RBAC
export interface UserServerAccess {
  id: number;
  user_id: number;
  server_id: number;
  created_at: Date;
}

// ===== API Request/Response Types =====

// Login request
export interface LoginRequest {
  email: string;
  password: string;
}

// Server create/update request
export interface ServerCreateRequest {
  name: string;
  host: string;
  port: number;
  username: string;
  tags?: string[];
  note?: string;
  base_directory?: string;
  jump_host_id?: number;
  credential_type: CredentialType;
  credential_value: string; // Plain key or password
  passphrase?: string; // For encrypted keys
}

export interface ServerUpdateRequest extends Partial<ServerCreateRequest> {
  id: number;
}

// Snippet create/update request
export interface SnippetCreateRequest {
  name: string;
  command_template: string;
  scope: SnippetScope;
  server_id?: number;
}

// SFTP Directory entry
export interface SFTPEntry {
  filename: string;
  longname: string;
  attrs: {
    mode: number;
    uid: number;
    gid: number;
    size: number;
    atime: number;
    mtime: number;
  };
  isDirectory: boolean;
  isFile: boolean;
  isSymlink: boolean;
}

// SFTP operations
export interface SFTPMkdirRequest {
  path: string;
  name: string;
}

export interface SFTPRenameRequest {
  oldPath: string;
  newPath: string;
}

export interface SFTPDeleteRequest {
  path: string;
  recursive?: boolean;
}

// WebSocket message types
export type WSMessageType =
  | 'connect'
  | 'disconnect'
  | 'input'
  | 'output'
  | 'resize'
  | 'error'
  | 'status'
  | 'ai_insert'
  | 'ai_inserted'
  | 'directory_changed'
  | 'sync_directory'
  | 'get_pwd';

export interface WSMessage {
  type: WSMessageType;
  sessionId?: string;
  serverId?: number;
  data?: string;
  cols?: number;
  rows?: number;
  error?: string;
  currentDirectory?: string;
}

// Session info for express-session
declare module 'express-session' {
  interface SessionData {
    userId?: number;
    userRole?: UserRole | string;
    mfaPending?: boolean;
    mfaUserId?: number;
    sessionIP?: string;
  }
}

// ===== Tunnel Types =====

export type TunnelType = 'local' | 'remote' | 'dynamic';
export type TunnelStatus = 'starting' | 'active' | 'error' | 'closed';

export interface Tunnel {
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

export interface TunnelInstance {
  id: number;
  tunnel_id: number;
  session_id: string | null;
  user_id: number;
  status: TunnelStatus;
  error_message: string | null;
  bytes_sent: number;
  bytes_received: number;
  connections_count: number;
  started_at: Date;
  last_activity_at: Date;
  ended_at: Date | null;
}

export interface TunnelCreateRequest {
  name: string;
  description?: string;
  server_id: number;
  tunnel_type: TunnelType;
  local_host?: string;
  local_port: number;
  remote_host?: string;
  remote_port?: number;
  auto_start?: boolean;
  auto_reconnect?: boolean;
  keep_alive?: boolean;
  tags?: string[];
  folder_id?: number;
}

// ===== Session Folder Types =====

export interface SessionFolder {
  id: number;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  parent_id: number | null;
  user_id: number;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
}

// ===== SSH Key Types =====

export type SSHKeyType = 'rsa' | 'ed25519' | 'ecdsa';

export interface SSHKey {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  key_type: SSHKeyType;
  key_bits: number | null;
  public_key: string;
  encrypted_private_key: string;
  has_passphrase: boolean;
  fingerprint_md5: string | null;
  fingerprint_sha256: string;
  tags: string[];
  expires_at: Date | null;
  last_used_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

// ===== Terminal Layout Types =====

export interface TerminalLayout {
  id: number;
  name: string;
  user_id: number;
  layout: LayoutNode;
  server_ids: number[];
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
}

export type LayoutNode =
  | { type: 'single'; serverId?: number }
  | { type: 'split-h'; children: LayoutNode[]; sizes?: number[] }
  | { type: 'split-v'; children: LayoutNode[]; sizes?: number[] };

// ===== WebSocket Tunnel Messages =====

export type WSTunnelMessageType =
  | 'tunnel_status'
  | 'tunnel_stats'
  | 'tunnel_error'
  | 'tunnel_connection';

export interface WSTunnelMessage {
  type: WSTunnelMessageType;
  tunnelId: number;
  status?: TunnelStatus;
  error?: string;
  bytesSent?: number;
  bytesReceived?: number;
  activeConnections?: number;
}

// Export AI types
export * from './ai.js';
