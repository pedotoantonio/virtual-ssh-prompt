/**
 * OpenAI AI Provider
 */

import type { AIProvider, AIContext, AIMode, CommandSuggestion, RiskLevel } from '../../types/ai.js';
import { getSystemPrompt } from '../prompts/system.js';

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface OpenAIChoice {
  message: {
    content: string;
  };
  finish_reason: string;
}

interface OpenAIResponse {
  id: string;
  choices: OpenAIChoice[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface ParsedSuggestion {
  command: string;
  explanation: string;
  risk: string;
  warnings?: string[];
  dryRun?: string;
}

export class OpenAIProvider implements AIProvider {
  name: 'openai' = 'openai';
  private apiKey: string;
  private model: string;
  private baseUrl: string;

  constructor() {
    this.apiKey = process.env.OPENAI_API_KEY || '';
    this.model = process.env.OPENAI_MODEL || 'gpt-4-turbo-preview';
    this.baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  }

  isAvailable(): boolean {
    return !!this.apiKey && this.apiKey.startsWith('sk-');
  }

  async generateSuggestions(
    goal: string,
    mode: AIMode,
    context: AIContext
  ): Promise<{
    suggestions: CommandSuggestion[];
    summary: string;
    tokensUsed: number;
  }> {
    if (!this.isAvailable()) {
      throw new Error('OpenAI API key not configured');
    }

    const systemPrompt = getSystemPrompt(mode, context);
    const userPrompt = this.buildUserPrompt(goal, context);

    const messages: OpenAIMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`OpenAI API error: ${response.status} - ${error}`);
    }

    const data = await response.json() as OpenAIResponse;
    const content = data.choices[0]?.message?.content || '{}';

    try {
      const parsed = JSON.parse(content) as {
        suggestions?: ParsedSuggestion[];
        summary?: string;
      };
      const suggestions = this.parseSuggestions(parsed.suggestions || [], mode);

      return {
        suggestions,
        summary: parsed.summary || `Generated ${suggestions.length} suggestion(s) for: "${goal}"`,
        tokensUsed: data.usage?.total_tokens || 0,
      };
    } catch (parseError) {
      console.error('Failed to parse OpenAI response:', content);
      throw new Error('Failed to parse AI response');
    }
  }

  private buildUserPrompt(goal: string, context: AIContext): string {
    const parts: string[] = [
      `Goal: ${goal}`,
      '',
      `Server: ${context.serverName} (${context.serverHost})`,
    ];

    if (context.serverTags.length > 0) {
      parts.push(`Tags: ${context.serverTags.join(', ')}`);
    }

    if (context.serverNote) {
      parts.push(`Note: ${context.serverNote}`);
    }

    if (context.osInfo) {
      parts.push(`OS: ${context.osInfo}`);
    }

    if (context.currentDirectory) {
      parts.push(`Current directory: ${context.currentDirectory}`);
    }

    if (context.terminalOutput && context.terminalOutput.length > 0) {
      parts.push('');
      parts.push('Recent terminal output:');
      parts.push('```');
      parts.push(context.terminalOutput.join('\n'));
      parts.push('```');
    }

    if (context.fileList && context.fileList.length > 0) {
      parts.push('');
      parts.push('Files in current directory:');
      parts.push(context.fileList.slice(0, 50).join(', '));
      if (context.fileList.length > 50) {
        parts.push(`... and ${context.fileList.length - 50} more files`);
      }
    }

    if (context.availableSnippets && context.availableSnippets.length > 0) {
      parts.push('');
      parts.push('Available command snippets:');
      context.availableSnippets.slice(0, 10).forEach(s => {
        parts.push(`- ${s.name}: ${s.command}`);
      });
    }

    return parts.join('\n');
  }

  private parseSuggestions(raw: ParsedSuggestion[], mode: AIMode): CommandSuggestion[] {
    const maxSuggestions = mode === 'safe-execute' ? 1 : 5;

    return raw.slice(0, maxSuggestions).map(s => {
      const riskLevel = this.normalizeRiskLevel(s.risk);
      return {
        command: s.command,
        explanation: s.explanation,
        riskLevel,
        requiresConfirmation: riskLevel === 'high' || riskLevel === 'critical',
        warnings: s.warnings,
        dryRunAlternative: s.dryRun,
      };
    });
  }

  private normalizeRiskLevel(risk: string): RiskLevel {
    const normalized = risk?.toLowerCase() || 'low';
    if (['low', 'medium', 'high', 'critical'].includes(normalized)) {
      return normalized as RiskLevel;
    }
    return 'medium';
  }
}
