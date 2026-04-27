/**
 * AI Assistant Types
 */

// Risk levels for commands
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

// AI Provider types
export type AIProviderType = 'openai' | 'stub';

// AI operation modes
export type AIMode = 'suggest' | 'draft' | 'safe-execute';

// Command suggestion from AI
export interface CommandSuggestion {
  command: string;
  explanation: string;
  riskLevel: RiskLevel;
  dryRunAlternative?: string;
  requiresConfirmation: boolean;
  warnings?: string[];
}

// Context provided to AI
export interface AIContext {
  serverName: string;
  serverHost: string;
  serverTags: string[];
  serverNote: string | null;
  osInfo?: string;
  currentDirectory?: string;
  terminalOutput?: string[];
  fileList?: string[];
  availableSnippets?: Array<{ name: string; command: string }>;
}

// AI Request from client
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

// AI Response to client
export interface AISuggestResponse {
  suggestions: CommandSuggestion[];
  summary: string;
  auditId: number;
}

// Insert command request
export interface AIInsertRequest {
  sessionId: string;
  auditId: number;
  commandIndex: number;
  confirmed?: boolean;
}

// Provider interface
export interface AIProvider {
  name: AIProviderType;
  isAvailable(): boolean;
  generateSuggestions(
    goal: string,
    mode: AIMode,
    context: AIContext
  ): Promise<{
    suggestions: CommandSuggestion[];
    summary: string;
    tokensUsed: number;
  }>;
}

// Dangerous command patterns
export interface DangerousPattern {
  pattern: RegExp;
  riskLevel: RiskLevel;
  description: string;
  dryRunPrefix?: string;
}

// AI Audit record from database
export interface AIAuditRecord {
  id: number;
  user_id: number;
  server_id: number;
  session_id: string | null;
  ts: Date;
  goal_text: string;
  context_summary: string | null;
  provider: string;
  model: string | null;
  commands_proposed: CommandSuggestion[];
  risk_levels: RiskLevel[];
  commands_executed: number[];
  execution_status: 'pending' | 'partial' | 'completed' | 'cancelled';
  tokens_used: number | null;
  response_time_ms: number | null;
  error_message: string | null;
}

// AI Configuration
export interface AIConfig {
  provider: AIProviderType;
  openaiApiKey?: string;
  openaiModel?: string;
  openaiBaseUrl?: string;
  maxTerminalLines: number;
  maxContextChars: number;
  rateLimitWindow: number;
  rateLimitMax: number;
}
