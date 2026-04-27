/**
 * API Client
 */

const API_BASE = '/ssh/api';

/**
 * API Error class
 */
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * Make API request
 */
async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(response.status, data.error || 'Request failed');
  }

  return response.json();
}

// ===== Auth API =====

export const authApi = {
  login: (email: string, password: string, mfaCode?: string) =>
    request<{ user?: any; mfaRequired?: boolean; mfaType?: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, mfaCode }),
    }),

  verifyMfa: (code: string) =>
    request<{ user: any }>('/auth/verify-mfa', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  resendOtp: () =>
    request<{ message: string }>('/auth/resend-otp', { method: 'POST' }),

  logout: () =>
    request<{ message: string }>('/auth/logout', { method: 'POST' }),

  me: () => request<{ user: any; mfa?: { enabled: boolean; type: string | null } }>('/auth/me'),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  // MFA - Email OTP
  enableMfa: (mfaType: 'email_otp' | 'totp') =>
    request<{ message: string; requiresVerification?: boolean }>('/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ mfaType }),
    }),

  confirmMfa: (code: string) =>
    request<{ message: string }>('/auth/mfa/confirm', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  disableMfa: (code: string) =>
    request<{ message: string }>('/auth/mfa/disable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  sendMfaCode: () =>
    request<{ message: string }>('/auth/mfa/send-code', { method: 'POST' }),

  // MFA - TOTP (Google Authenticator)
  setupTotp: () =>
    request<{ qrCode: string; manualEntryKey: string; message: string }>('/auth/mfa/totp/setup', {
      method: 'POST',
    }),

  verifyTotp: (code: string) =>
    request<{ message: string }>('/auth/mfa/totp/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  disableTotp: (code: string) =>
    request<{ message: string }>('/auth/mfa/totp/disable', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
};

// ===== Servers API =====

export interface ServerData {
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
  folder_name?: string;
  is_favorite: boolean;
  sort_order: number;
  last_connected_at: string | null;
  created_by: number;
  created_by_email?: string;
  created_at: string;
}

export interface FolderData {
  id: number;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  parent_id: number | null;
  sort_order: number;
}

export const serversApi = {
  list: () => request<{ servers: ServerData[] }>('/servers'),

  get: (id: number) => request<{ server: ServerData }>(`/servers/${id}`),

  create: (data: any) =>
    request<{ server: ServerData }>('/servers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: any) =>
    request<{ server: ServerData }>(`/servers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ message: string }>(`/servers/${id}`, { method: 'DELETE' }),

  grantAccess: (serverId: number, userId: number) =>
    request<{ message: string }>(`/servers/${serverId}/access`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  revokeAccess: (serverId: number, userId: number) =>
    request<{ message: string }>(`/servers/${serverId}/access/${userId}`, {
      method: 'DELETE',
    }),

  // Favorites
  toggleFavorite: (id: number) =>
    request<{ server: ServerData; is_favorite: boolean }>(`/servers/${id}/favorite`, {
      method: 'POST',
    }),

  // Folders
  moveToFolder: (id: number, folder_id: number | null) =>
    request<{ server: ServerData }>(`/servers/${id}/folder`, {
      method: 'PUT',
      body: JSON.stringify({ folder_id }),
    }),

  updateSortOrder: (id: number, sort_order: number) =>
    request<{ success: boolean }>(`/servers/${id}/sort`, {
      method: 'PUT',
      body: JSON.stringify({ sort_order }),
    }),

  markConnected: (id: number) =>
    request<{ success: boolean }>(`/servers/${id}/connected`, {
      method: 'POST',
    }),

  // Folder management
  listFolders: () => request<{ folders: FolderData[] }>('/servers/folders/list'),

  createFolder: (data: { name: string; description?: string; icon?: string; color?: string; parent_id?: number }) =>
    request<{ folder: FolderData }>('/servers/folders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateFolder: (id: number, data: Partial<FolderData>) =>
    request<{ folder: FolderData }>(`/servers/folders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteFolder: (id: number) =>
    request<{ success: boolean }>(`/servers/folders/${id}`, { method: 'DELETE' }),
};

// ===== Snippets API =====

export const snippetsApi = {
  list: (serverId?: number) =>
    request<{ snippets: any[] }>(
      `/snippets${serverId ? `?serverId=${serverId}` : ''}`
    ),

  get: (id: number) => request<{ snippet: any }>(`/snippets/${id}`),

  create: (data: any) =>
    request<{ snippet: any }>('/snippets', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: any) =>
    request<{ snippet: any }>(`/snippets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ message: string }>(`/snippets/${id}`, { method: 'DELETE' }),

  expand: (id: number, serverId?: number, variables?: Record<string, string>) =>
    request<{ command: string }>(`/snippets/${id}/expand`, {
      method: 'POST',
      body: JSON.stringify({ serverId, variables }),
    }),
};

// ===== SFTP API =====

export const sftpApi = {
  list: (sessionId: string, path: string = '/') =>
    request<{ path: string; entries: any[] }>(
      `/sftp/${sessionId}/list?path=${encodeURIComponent(path)}`
    ),

  stat: (sessionId: string, path: string) =>
    request<{ path: string; stats: any }>(
      `/sftp/${sessionId}/stat?path=${encodeURIComponent(path)}`
    ),

  mkdir: (sessionId: string, path: string, name: string) =>
    request<{ message: string; path: string }>(`/sftp/${sessionId}/mkdir`, {
      method: 'POST',
      body: JSON.stringify({ path, name }),
    }),

  rename: (sessionId: string, oldPath: string, newPath: string) =>
    request<{ message: string }>(`/sftp/${sessionId}/rename`, {
      method: 'POST',
      body: JSON.stringify({ oldPath, newPath }),
    }),

  delete: (sessionId: string, path: string, recursive: boolean = false) =>
    request<{ message: string }>(`/sftp/${sessionId}/delete`, {
      method: 'POST',
      body: JSON.stringify({ path, recursive }),
    }),

  upload: async (
    sessionId: string,
    path: string,
    file: File,
    onProgress?: (progress: number) => void
  ): Promise<{ message: string; path: string; size: number }> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('path', path);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress((event.loaded / event.total) * 100);
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(JSON.parse(xhr.responseText));
        } else {
          const error = JSON.parse(xhr.responseText);
          reject(new ApiError(xhr.status, error.error || 'Upload failed'));
        }
      });

      xhr.addEventListener('error', () => {
        reject(new ApiError(0, 'Network error'));
      });

      xhr.open('POST', `/ssh/api/sftp/${sessionId}/upload`);
      xhr.withCredentials = true;
      xhr.send(formData);
    });
  },

  downloadUrl: (sessionId: string, path: string) =>
    `/ssh/api/sftp/${sessionId}/download?path=${encodeURIComponent(path)}`,
};

// ===== Sessions API =====

export const sessionsApi = {
  list: (params?: {
    page?: number;
    limit?: number;
    serverId?: number;
    status?: string;
    from?: string;
    to?: string;
  }) => {
    const queryParams = new URLSearchParams();
    if (params?.page) queryParams.set('page', params.page.toString());
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    if (params?.serverId) queryParams.set('serverId', params.serverId.toString());
    if (params?.status) queryParams.set('status', params.status);
    if (params?.from) queryParams.set('from', params.from);
    if (params?.to) queryParams.set('to', params.to);

    return request<{
      sessions: any[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/sessions?${queryParams}`);
  },

  get: (id: string) =>
    request<{ session: any; commands: any[] }>(`/sessions/${id}`),

  stats: (from?: string) =>
    request<any>(`/sessions/stats/overview${from ? `?from=${from}` : ''}`),

  getHistory: (params?: { limit?: number; serverId?: number; search?: string }) => {
    const queryParams = new URLSearchParams();
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    if (params?.serverId) queryParams.set('serverId', params.serverId.toString());
    if (params?.search) queryParams.set('search', params.search);
    return request<{ history: any[] }>(`/sessions/history?${queryParams}`);
  },
};

// ===== Users API =====

export const usersApi = {
  list: () => request<{ users: any[] }>('/users'),

  get: (id: number) =>
    request<{ user: any; serverAccess: any[] }>(`/users/${id}`),

  create: (data: any) =>
    request<{ user: any }>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: any) =>
    request<{ user: any }>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ message: string }>(`/users/${id}`, { method: 'DELETE' }),

  updateServers: (id: number, serverIds: number[]) =>
    request<{ message: string }>(`/users/${id}/servers`, {
      method: 'PUT',
      body: JSON.stringify({ serverIds }),
    }),
};

// ===== AI API =====

import type { AISuggestRequest, AISuggestResponse, AIProvider } from '../types';

export const aiApi = {
  suggest: (data: AISuggestRequest) =>
    request<AISuggestResponse>('/ai/suggest', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  insert: (auditId: number, commandIndex: number, confirmed?: boolean) =>
    request<{ success: boolean }>('/ai/insert', {
      method: 'POST',
      body: JSON.stringify({ auditId, commandIndex, confirmed }),
    }),

  cancel: (auditId: number) =>
    request<{ success: boolean }>(`/ai/cancel/${auditId}`, {
      method: 'POST',
    }),

  history: (limit?: number, serverId?: number) => {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit.toString());
    if (serverId) params.set('serverId', serverId.toString());
    return request<{ history: any[] }>(`/ai/history?${params}`);
  },

  providers: () => request<{ providers: AIProvider[] }>('/ai/providers'),
};

// ===== Tunnels API =====

export interface TunnelData {
  id: number;
  name: string;
  description: string | null;
  server_id: number;
  server_name?: string;
  server_host?: string;
  tunnel_type: 'local' | 'remote' | 'dynamic';
  local_host: string;
  local_port: number;
  remote_host: string | null;
  remote_port: number | null;
  auto_start: boolean;
  auto_reconnect: boolean;
  keep_alive: boolean;
  tags: string[];
  folder_id: number | null;
  created_at: string;
  // Status fields
  running?: boolean;
  status?: 'starting' | 'active' | 'error' | 'closed';
  instanceId?: number;
  bytesSent?: number;
  bytesReceived?: number;
  activeConnections?: number;
}

export interface TunnelCreateData {
  name: string;
  description?: string;
  server_id: number;
  tunnel_type: 'local' | 'remote' | 'dynamic';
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

export interface SessionFolder {
  id: number;
  name: string;
  description: string | null;
  icon: string;
  color: string;
  parent_id: number | null;
  sort_order: number;
}

export const tunnelsApi = {
  list: () => request<TunnelData[]>('/tunnels'),

  listActive: () => request<TunnelData[]>('/tunnels/active'),

  get: (id: number) =>
    request<TunnelData & { history: any[] }>(`/tunnels/${id}`),

  create: (data: TunnelCreateData) =>
    request<TunnelData>('/tunnels', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: Partial<TunnelCreateData>) =>
    request<TunnelData>(`/tunnels/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ success: boolean }>(`/tunnels/${id}`, { method: 'DELETE' }),

  start: (id: number) =>
    request<{ success: boolean; instanceId: number }>(`/tunnels/${id}/start`, {
      method: 'POST',
    }),

  stop: (id: number) =>
    request<{ success: boolean }>(`/tunnels/${id}/stop`, {
      method: 'POST',
    }),

  status: (id: number) =>
    request<{
      running: boolean;
      status?: string;
      bytesSent?: number;
      bytesReceived?: number;
      activeConnections?: number;
    }>(`/tunnels/${id}/status`),

  audit: (id: number, limit?: number, offset?: number) => {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit.toString());
    if (offset) params.set('offset', offset.toString());
    return request<{ logs: any[]; total: number }>(`/tunnels/${id}/audit?${params}`);
  },

  // Folders
  listFolders: () => request<SessionFolder[]>('/tunnels/folders/list'),

  createFolder: (data: { name: string; description?: string; icon?: string; color?: string; parent_id?: number }) =>
    request<SessionFolder>('/tunnels/folders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateFolder: (id: number, data: Partial<SessionFolder>) =>
    request<SessionFolder>(`/tunnels/folders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteFolder: (id: number) =>
    request<{ success: boolean }>(`/tunnels/folders/${id}`, { method: 'DELETE' }),
};

// ===== SSH Keys API =====

export interface SSHKeyData {
  id: number;
  name: string;
  description: string | null;
  key_type: 'rsa' | 'ed25519' | 'ecdsa';
  key_bits: number | null;
  public_key: string;
  fingerprint_sha256: string;
  has_passphrase: boolean;
  tags: string[];
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SSHKeyGenerateData {
  name: string;
  description?: string;
  keyType?: 'rsa' | 'ed25519' | 'ecdsa';
  keyBits?: number;
  passphrase?: string;
  comment?: string;
  tags?: string[];
  expiresAt?: string;
}

export const sshkeysApi = {
  list: () => request<{ keys: SSHKeyData[] }>('/sshkeys'),

  get: (id: number) =>
    request<{ key: SSHKeyData; servers: { id: number; name: string; host: string }[] }>(`/sshkeys/${id}`),

  generate: (data: SSHKeyGenerateData) =>
    request<{ key: SSHKeyData; privateKey: string; message: string }>('/sshkeys/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  import: (data: { name: string; description?: string; privateKey: string; passphrase?: string; tags?: string[] }) =>
    request<{ key: SSHKeyData; message: string }>('/sshkeys/import', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: Partial<{ name: string; description: string; tags: string[]; expiresAt: string }>) =>
    request<{ key: SSHKeyData }>(`/sshkeys/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ success: boolean; message: string }>(`/sshkeys/${id}`, { method: 'DELETE' }),

  assign: (id: number, serverIds: number[]) =>
    request<{ success: boolean; message: string }>(`/sshkeys/${id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ serverIds }),
    }),

  downloadUrl: (id: number) => `${API_BASE}/sshkeys/${id}/download`,
};

// ===== Folders API =====

export const foldersApi = {
  list: () => request<{ folders: SessionFolder[] }>('/folders'),

  create: (data: { name: string; description?: string; icon?: string; color?: string; parent_id?: number; sort_order?: number }) =>
    request<{ folder: SessionFolder }>('/folders', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  update: (id: number, data: Partial<{ name: string; description: string; icon: string; color: string; parent_id: number | null; sort_order: number }>) =>
    request<{ folder: SessionFolder }>(`/folders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  delete: (id: number) =>
    request<{ success: boolean }>(`/folders/${id}`, { method: 'DELETE' }),
};

// ===== Workspace API =====

import type { WorkspaceState } from '../types';

export const workspaceApi = {
  get: () => request<{ workspace: WorkspaceState | null }>('/workspace'),

  save: (data: { tabs: any[]; layout: any; activeTabId: string | null }) =>
    request<{ success: boolean }>('/workspace', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  clear: () => request<{ success: boolean }>('/workspace', { method: 'DELETE' }),
};

// ===== Multi-Exec API =====

export interface MultiExecSession {
  sessionId: string;
  serverId: number;
  serverName: string;
  connected: boolean;
}

export interface MultiExecResult {
  sessionId: string;
  serverName: string;
  serverId: number;
  status: 'completed' | 'failed' | 'timeout';
  output?: string;
  exitCode?: number | null;
  error?: string;
}

export interface MultiExecJob {
  id: number;
  user_id: number;
  name: string | null;
  command: string;
  session_ids: string[];
  server_ids: number[];
  status: string;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  timeout_ms: number;
}

export interface MultiExecJobResult {
  id: number;
  job_id: number;
  session_id: string;
  server_id: number;
  server_name: string;
  output: string | null;
  exit_code: number | null;
  status: string;
  started_at: string | null;
  completed_at: string | null;
  error_message: string | null;
}

export const multiExecApi = {
  // Get active sessions for selection
  getSessions: () =>
    request<{ sessions: MultiExecSession[] }>('/multiexec/sessions'),

  // Execute command on multiple sessions
  execute: (data: { sessionIds: string[]; command: string; name?: string; timeout?: number }) =>
    request<{
      jobId: number;
      command: string;
      sessionsCount: number;
      results: MultiExecResult[];
    }>('/multiexec/execute', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // List previous jobs
  listJobs: (params?: { limit?: number; offset?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    if (params?.offset) queryParams.set('offset', params.offset.toString());
    return request<{ jobs: MultiExecJob[]; total: number }>(`/multiexec/jobs?${queryParams}`);
  },

  // Get specific job with results
  getJob: (id: number) =>
    request<{ job: MultiExecJob; results: MultiExecJobResult[] }>(`/multiexec/jobs/${id}`),
};

// ===== Procedures API =====

export interface ProcedureStep {
  id: string;
  name: string;
  command: string;
  description?: string;
  requiresConfirmation?: boolean;
  onFailure?: 'stop' | 'continue' | 'skip';
  timeout?: number;
  variables?: string[];
}

export interface ProcedureTemplate {
  id: number;
  user_id: number;
  name: string;
  description: string | null;
  category: string | null;
  tags: string[];
  steps: ProcedureStep[];
  variables: Array<{ name: string; description?: string; default?: string; required?: boolean }>;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProcedureExecution {
  id: number;
  template_id: number | null;
  template_name?: string;
  user_id: number;
  server_id: number;
  server_name?: string;
  session_id: string | null;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
  steps: ProcedureStep[];
  variables: Record<string, string>;
  currentStep: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export const proceduresApi = {
  // Templates
  listTemplates: (params?: { search?: string; tags?: string; publicOnly?: boolean }) => {
    const queryParams = new URLSearchParams();
    if (params?.search) queryParams.set('search', params.search);
    if (params?.tags) queryParams.set('tags', params.tags);
    if (params?.publicOnly) queryParams.set('publicOnly', 'true');
    return request<{ templates: ProcedureTemplate[] }>(`/procedures/templates?${queryParams}`);
  },

  getTemplate: (id: number) =>
    request<{ template: ProcedureTemplate }>(`/procedures/templates/${id}`),

  createTemplate: (data: {
    name: string;
    description?: string;
    category?: string;
    tags?: string[];
    steps: ProcedureStep[];
    variables?: Array<{ name: string; description?: string; default?: string; required?: boolean }>;
    is_public?: boolean;
  }) =>
    request<{ id: number; message: string }>('/procedures/templates', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTemplate: (id: number, data: Partial<{
    name: string;
    description: string;
    category: string;
    tags: string[];
    steps: ProcedureStep[];
    variables: Array<{ name: string; description?: string; default?: string; required?: boolean }>;
    is_public: boolean;
  }>) =>
    request<{ message: string }>(`/procedures/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteTemplate: (id: number) =>
    request<{ message: string }>(`/procedures/templates/${id}`, { method: 'DELETE' }),

  // Dry run
  dryRun: (templateId: number, variables?: Record<string, string>) =>
    request<{ steps: ProcedureStep[] }>('/procedures/dry-run', {
      method: 'POST',
      body: JSON.stringify({ templateId, variables }),
    }),

  // Executions
  execute: (data: {
    templateId?: number;
    serverId: number;
    sessionId?: string;
    variables?: Record<string, string>;
    steps?: ProcedureStep[];
  }) =>
    request<{ id: number; message: string }>('/procedures/execute', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listExecutions: (params?: { serverId?: number; status?: string; limit?: number }) => {
    const queryParams = new URLSearchParams();
    if (params?.serverId) queryParams.set('serverId', params.serverId.toString());
    if (params?.status) queryParams.set('status', params.status);
    if (params?.limit) queryParams.set('limit', params.limit.toString());
    return request<{ executions: ProcedureExecution[] }>(`/procedures/executions?${queryParams}`);
  },

  getExecution: (id: number) =>
    request<{ execution: ProcedureExecution }>(`/procedures/executions/${id}`),

  executeStep: (executionId: number, confirm?: boolean) =>
    request<{
      requiresConfirmation?: boolean;
      step?: ProcedureStep;
      stepIndex?: number;
      command?: string;
      execute?: boolean;
    }>(`/procedures/executions/${executionId}/step`, {
      method: 'POST',
      body: JSON.stringify({ confirm }),
    }),

  recordResult: (executionId: number, data: {
    stepId: string;
    status: 'completed' | 'failed' | 'skipped';
    output?: string;
    error?: string;
    duration?: number;
  }) =>
    request<{ message: string; isComplete: boolean; isFailed: boolean; nextStep: number | null }>(
      `/procedures/executions/${executionId}/result`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    ),

  cancelExecution: (id: number) =>
    request<{ message: string }>(`/procedures/executions/${id}/cancel`, { method: 'POST' }),
};
