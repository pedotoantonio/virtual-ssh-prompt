/**
 * Context Service - Gather and prepare context for AI
 */

import type { AIContext } from '../../types/ai.js';
import { getSafetyService } from './safety.service.js';
import { pool, query } from '../../db/connection.js';

interface ServerInfo {
  id: number;
  name: string;
  host: string;
  tags: string[];
  note: string | null;
}

interface TerminalContext {
  output: string[];
  currentDirectory: string;
  osInfo?: string;
}

export class ContextService {
  private safetyService = getSafetyService();

  /**
   * Build AI context from server and terminal information
   */
  async buildContext(
    serverId: number,
    sessionId: string | undefined,
    options: {
      shareTerminalOutput: boolean;
      shareFileList: boolean;
      terminalOutputLines?: number;
    },
    terminalContext?: TerminalContext
  ): Promise<AIContext> {
    // Get server info from database
    const serverInfo = await this.getServerInfo(serverId);

    // Get available snippets for this server
    const snippets = await this.getSnippets(serverId);

    const context: AIContext = {
      serverName: serverInfo.name,
      serverHost: serverInfo.host,
      serverTags: serverInfo.tags || [],
      serverNote: serverInfo.note,
      availableSnippets: snippets,
    };

    // Add terminal context if available and allowed
    if (terminalContext) {
      if (options.shareTerminalOutput && terminalContext.output) {
        const maxLines = options.terminalOutputLines || 50;
        const lines = terminalContext.output.slice(-maxLines);
        // Mask any secrets in terminal output
        context.terminalOutput = lines.map(line => this.safetyService.maskSecrets(line));
      }

      if (terminalContext.currentDirectory) {
        context.currentDirectory = terminalContext.currentDirectory;
      }

      if (terminalContext.osInfo) {
        context.osInfo = terminalContext.osInfo;
      }
    }

    return context;
  }

  /**
   * Get server information from database
   */
  private async getServerInfo(serverId: number): Promise<ServerInfo> {
    const result = await pool.query<ServerInfo>(
      'SELECT id, name, host, tags, note FROM servers WHERE id = $1',
      [serverId]
    );

    if (result.rows.length === 0) {
      throw new Error('Server not found');
    }

    return result.rows[0];
  }

  /**
   * Get available snippets for server (global + server-specific)
   */
  private async getSnippets(serverId: number): Promise<Array<{ name: string; command: string }>> {
    const result = await pool.query<{ name: string; command_template: string }>(
      `SELECT name, command_template FROM snippets
       WHERE scope = 'global' OR (scope = 'server' AND server_id = $1)
       ORDER BY name LIMIT 20`,
      [serverId]
    );

    return result.rows.map(row => ({
      name: row.name,
      command: row.command_template,
    }));
  }

  /**
   * Create a summary of context for audit logging
   */
  summarizeContext(context: AIContext): string {
    const parts: string[] = [
      `Server: ${context.serverName}`,
    ];

    if (context.osInfo) {
      parts.push(`OS: ${context.osInfo}`);
    }

    if (context.currentDirectory) {
      parts.push(`Dir: ${context.currentDirectory}`);
    }

    if (context.terminalOutput && context.terminalOutput.length > 0) {
      parts.push(`Terminal: ${context.terminalOutput.length} lines`);
    }

    if (context.fileList && context.fileList.length > 0) {
      parts.push(`Files: ${context.fileList.length} items`);
    }

    return parts.join(' | ');
  }
}

// Singleton instance
let contextService: ContextService | null = null;

export function getContextService(): ContextService {
  if (!contextService) {
    contextService = new ContextService();
  }
  return contextService;
}
