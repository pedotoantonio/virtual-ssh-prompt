/**
 * Client-side Types
 */

// User roles
export type UserRole = 'admin' | 'operator';

// User
export interface User {
  id: number;
  email: string;
  role: UserRole;
  created_at: string;
}

// Server
export interface Server {
  id: number;
  name: string;
  host: string;
  port: number;
  username: string;
  tags: string[];
  note: string | null;
  base_directory: string | null;
  jump_host_id: number | null;
  folder_id: number | null;
  is_favorite: boolean;
  sort_order: number;
  last_connected_at: string | null;
  created_by: number;
  created_at: string;
  credential_type?: 'key' | 'password';
  jump_host_name?: string;
  created_by_email?: string;
  folder_name?: string;
}

// Snippet
export interface Snippet {
  id: number;
  name: string;
  command_template: string;
  scope: 'global' | 'server';
  server_id: number | null;
  created_by: number;
  created_at: string;
  server_name?: string;
  created_by_email?: string;
}

// SSH Session
export interface SSHSession {
  id: string;
  user_id: number;
  server_id: number;
  started_at: string;
  ended_at: string | null;
  status: 'active' | 'closed' | 'error' | 'timeout';
  last_activity_at: string;
  user_email?: string;
  server_name?: string;
  server_host?: string;
}

// Audit Command
export interface AuditCommand {
  id: number;
  session_id: string;
  ts: string;
  command_masked: string;
  user_email?: string;
  server_name?: string;
}

// SFTP Entry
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
  | 'sync_directory'
  | 'directory_changed'
  | 'get_pwd';

// AI Types
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type AIMode = 'suggest' | 'draft' | 'safe-execute';

export interface CommandSuggestion {
  command: string;
  explanation: string;
  riskLevel: RiskLevel;
  dryRunAlternative?: string;
  requiresConfirmation: boolean;
  warnings?: string[];
}

export interface AISuggestRequest {
  serverId: number;
  sessionId?: string;
  goal: string;
  mode: AIMode;
  context: {
    shareTerminalOutput: boolean;
    shareFileList: boolean;
    terminalOutputLines?: number;
  };
}

export interface AISuggestResponse {
  suggestions: CommandSuggestion[];
  summary: string;
  auditId: number;
}

export interface AIProvider {
  name: string;
  available: boolean;
}

export interface WSMessage {
  type: WSMessageType;
  sessionId?: string;
  serverId?: number;
  data?: string;
  cols?: number;
  rows?: number;
  error?: string;
}

// Terminal session state
export interface TerminalSession {
  sessionId: string;
  serverId: number;
  serverName: string;
  status: 'connecting' | 'connected' | 'disconnected' | 'error';
}

// API Response types
export interface ApiResponse<T> {
  data?: T;
  error?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// Form types
export interface ServerFormData {
  name: string;
  host: string;
  port: number;
  username: string;
  tags: string[];
  note: string;
  base_directory: string;
  jump_host_id: number | null;
  credential_type: 'key' | 'password';
  credential_value: string;
  passphrase: string;
}

export interface SnippetFormData {
  name: string;
  command_template: string;
  scope: 'global' | 'server';
  server_id: number | null;
}

export interface UserFormData {
  email: string;
  password: string;
  role: UserRole;
}

// Workspace persistence
export interface WorkspaceState {
  tabs: WorkspaceTab[];
  layout: any; // LayoutNode from SplitPane
  active_tab_id: string | null;
  updated_at: string;
}

export interface WorkspaceTab {
  id: string;
  serverId: number;
  serverName: string;
  serverHost: string;
  serverUsername: string;
  serverTags?: string[];
  currentDirectory?: string;
}
