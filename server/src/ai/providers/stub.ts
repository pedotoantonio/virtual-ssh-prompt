/**
 * Stub AI Provider for testing/fallback
 */

import type { AIProvider, AIContext, AIMode, CommandSuggestion } from '../../types/ai.js';

export class StubProvider implements AIProvider {
  name: 'stub' = 'stub';

  isAvailable(): boolean {
    return true;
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
    const suggestions: CommandSuggestion[] = [];
    const goalLower = goal.toLowerCase();

    // Disk space related
    if (goalLower.includes('disk') || goalLower.includes('space') || goalLower.includes('storage')) {
      suggestions.push({
        command: 'df -h',
        explanation: 'Shows disk space usage in human-readable format',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'du -sh /* 2>/dev/null | sort -h',
        explanation: 'Shows size of each directory at root level, sorted by size',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Memory related
    if (goalLower.includes('memory') || goalLower.includes('ram') || goalLower.includes('mem')) {
      suggestions.push({
        command: 'free -h',
        explanation: 'Shows memory usage in human-readable format',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'cat /proc/meminfo | head -5',
        explanation: 'Shows detailed memory information from kernel',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Process/CPU related
    if (goalLower.includes('process') || goalLower.includes('cpu') || goalLower.includes('top')) {
      suggestions.push({
        command: 'top -bn1 | head -20',
        explanation: 'Shows top processes by CPU usage (single snapshot)',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'ps aux --sort=-%cpu | head -10',
        explanation: 'Lists top 10 processes by CPU usage',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Network related
    if (goalLower.includes('network') || goalLower.includes('port') || goalLower.includes('connection')) {
      suggestions.push({
        command: 'ss -tulpn',
        explanation: 'Shows all listening TCP/UDP ports with process names',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'ip addr show',
        explanation: 'Shows all network interfaces and their IP addresses',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Service/systemd related
    if (goalLower.includes('service') || goalLower.includes('systemd') || goalLower.includes('status')) {
      suggestions.push({
        command: 'systemctl list-units --type=service --state=running',
        explanation: 'Lists all running services',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Log related
    if (goalLower.includes('log') || goalLower.includes('error') || goalLower.includes('journal')) {
      suggestions.push({
        command: 'journalctl -p err -n 20 --no-pager',
        explanation: 'Shows last 20 error-level log entries',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'tail -n 50 /var/log/syslog 2>/dev/null || journalctl -n 50',
        explanation: 'Shows last 50 lines of system log',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // File operations
    if (goalLower.includes('find') || goalLower.includes('search') || goalLower.includes('file')) {
      suggestions.push({
        command: `find . -type f -name "*" -mtime -1 2>/dev/null | head -20`,
        explanation: 'Find files modified in the last 24 hours',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
    }

    // Delete related - show with warning
    if (goalLower.includes('delete') || goalLower.includes('remove') || goalLower.includes('clean')) {
      suggestions.push({
        command: 'ls -la',
        explanation: 'First, list files to see what would be deleted',
        riskLevel: 'low',
        requiresConfirmation: false,
        dryRunAlternative: 'ls -la',
      });
      suggestions.push({
        command: '# rm -i <filename>',
        explanation: 'Use rm -i for interactive deletion (asks before each file)',
        riskLevel: 'medium',
        requiresConfirmation: true,
        warnings: ['This is a template - replace <filename> with actual file names'],
      });
    }

    // Restart related
    if (goalLower.includes('restart') || goalLower.includes('reload')) {
      suggestions.push({
        command: '# systemctl restart <service-name>',
        explanation: 'Restart a service (replace <service-name> with actual service)',
        riskLevel: 'medium',
        requiresConfirmation: true,
        warnings: ['Service restart may cause brief downtime'],
      });
    }

    // Default if no matches
    if (suggestions.length === 0) {
      suggestions.push({
        command: 'uname -a',
        explanation: 'Shows system information',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: 'pwd && ls -la',
        explanation: 'Shows current directory and its contents',
        riskLevel: 'low',
        requiresConfirmation: false,
      });
      suggestions.push({
        command: `echo "Goal: ${goal.substring(0, 50)}"`,
        explanation: 'Stub response - configure OpenAI for intelligent suggestions',
        riskLevel: 'low',
        requiresConfirmation: false,
        warnings: ['AI Provider is set to stub mode. Configure OPENAI_API_KEY for real AI suggestions.'],
      });
    }

    // Limit suggestions based on mode
    const maxSuggestions = mode === 'safe-execute' ? 1 : 5;
    const limitedSuggestions = suggestions.slice(0, maxSuggestions);

    return {
      suggestions: limitedSuggestions,
      summary: `[Stub Provider] Generated ${limitedSuggestions.length} suggestion(s) for: "${goal}"`,
      tokensUsed: 0,
    };
  }
}
