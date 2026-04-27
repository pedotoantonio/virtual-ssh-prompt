/**
 * Safety Service - Command risk analysis and validation
 */

import type { RiskLevel, DangerousPattern, CommandSuggestion } from '../../types/ai.js';

// Dangerous command patterns with risk levels
const DANGEROUS_PATTERNS: DangerousPattern[] = [
  // CRITICAL - Potential system destruction
  {
    pattern: /rm\s+(-[rf]+\s+)*[\/]\s*$/i,
    riskLevel: 'critical',
    description: 'Removing root filesystem',
  },
  {
    pattern: /rm\s+(-[rf]+\s+)*\/\*/i,
    riskLevel: 'critical',
    description: 'Removing all files from root',
  },
  {
    pattern: /mkfs\./i,
    riskLevel: 'critical',
    description: 'Filesystem formatting - will destroy all data',
  },
  {
    pattern: /dd\s+if=.*of=\/dev\/(sd|hd|nvme|vd)/i,
    riskLevel: 'critical',
    description: 'Direct disk write - potential data destruction',
  },
  {
    pattern: />\s*\/dev\/(sd|hd|nvme|vd)/i,
    riskLevel: 'critical',
    description: 'Direct disk overwrite',
  },
  {
    pattern: /:(){ :\|:& };:/,
    riskLevel: 'critical',
    description: 'Fork bomb - will crash the system',
  },

  // HIGH - System configuration / data loss risk
  {
    pattern: /rm\s+(-[rf]+\s+)/i,
    riskLevel: 'high',
    description: 'Recursive/forced file deletion',
    dryRunPrefix: 'ls -la',
  },
  {
    pattern: /curl\s+.*\|\s*(ba)?sh/i,
    riskLevel: 'high',
    description: 'Remote code execution via curl pipe',
  },
  {
    pattern: /wget\s+.*\|\s*(ba)?sh/i,
    riskLevel: 'high',
    description: 'Remote code execution via wget pipe',
  },
  {
    pattern: /iptables\s+-F/i,
    riskLevel: 'high',
    description: 'Flushing all firewall rules',
  },
  {
    pattern: /ufw\s+disable/i,
    riskLevel: 'high',
    description: 'Disabling firewall',
  },
  {
    pattern: /shutdown|poweroff|halt|init\s+0/i,
    riskLevel: 'high',
    description: 'System shutdown',
  },
  {
    pattern: /reboot|init\s+6/i,
    riskLevel: 'high',
    description: 'System reboot',
  },
  {
    pattern: /chmod\s+(-R\s+)?777/i,
    riskLevel: 'high',
    description: 'Setting world-writable permissions',
  },
  {
    pattern: /chown\s+-R/i,
    riskLevel: 'medium',
    description: 'Recursive ownership change',
  },
  {
    pattern: /systemctl\s+(stop|disable|mask)/i,
    riskLevel: 'high',
    description: 'Stopping/disabling system service',
  },
  {
    pattern: /kill\s+-9\s+1\b/i,
    riskLevel: 'critical',
    description: 'Killing init process',
  },
  {
    pattern: /pkill\s+-9/i,
    riskLevel: 'high',
    description: 'Force killing processes',
  },

  // MEDIUM - Modifications with some risk
  {
    pattern: /apt(-get)?\s+(remove|purge)/i,
    riskLevel: 'medium',
    description: 'Removing packages',
  },
  {
    pattern: /npm\s+(uninstall|remove)/i,
    riskLevel: 'medium',
    description: 'Removing npm packages',
  },
  {
    pattern: /pip\s+uninstall/i,
    riskLevel: 'medium',
    description: 'Removing Python packages',
  },
  {
    pattern: /docker\s+(rm|rmi|system\s+prune)/i,
    riskLevel: 'medium',
    description: 'Removing Docker resources',
  },
  {
    pattern: /git\s+(reset|clean)\s+--hard/i,
    riskLevel: 'medium',
    description: 'Destructive git operation',
  },
  {
    pattern: /DROP\s+(TABLE|DATABASE)/i,
    riskLevel: 'high',
    description: 'Dropping database objects',
  },
  {
    pattern: /TRUNCATE\s+TABLE/i,
    riskLevel: 'high',
    description: 'Truncating database table',
  },
  {
    pattern: /DELETE\s+FROM\s+\w+\s*;?\s*$/i,
    riskLevel: 'high',
    description: 'Deleting all rows from table (no WHERE clause)',
  },

  // Additional patterns for sudo, find, xargs, etc.
  {
    pattern: /sudo\s+rm\s+(-[rf]+\s+)*[\/]\s*$/i,
    riskLevel: 'critical',
    description: 'Sudo removing root filesystem',
  },
  {
    pattern: /sudo\s+rm\s+(-[rf]+\s+)*\/\*/i,
    riskLevel: 'critical',
    description: 'Sudo removing all files from root',
  },
  {
    pattern: /find\s+.*-exec\s+(rm|del)/i,
    riskLevel: 'high',
    description: 'Find with exec delete - bulk file removal',
    dryRunPrefix: 'find',
  },
  {
    pattern: /find\s+.*-delete/i,
    riskLevel: 'high',
    description: 'Find with delete flag - bulk file removal',
    dryRunPrefix: 'find',
  },
  {
    pattern: /xargs\s+(rm|del)/i,
    riskLevel: 'high',
    description: 'Piped deletion via xargs',
  },
  {
    pattern: /truncate\s+--size\s+0/i,
    riskLevel: 'high',
    description: 'Truncating file to zero size',
  },
  {
    pattern: /cat\s+\/dev\/(zero|urandom)\s*>\s*\//i,
    riskLevel: 'critical',
    description: 'Overwriting files with random/zero data',
  },
  {
    pattern: /visudo|passwd\s+root/i,
    riskLevel: 'high',
    description: 'Modifying sudo/root access',
  },
  {
    pattern: /usermod\s+.*-aG\s+sudo/i,
    riskLevel: 'high',
    description: 'Adding user to sudo group',
  },
  {
    pattern: /crontab\s+-r/i,
    riskLevel: 'medium',
    description: 'Removing all cron jobs',
  },
];

// Secrets patterns to mask
const SECRET_PATTERNS = [
  /password\s*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /api[_-]?key\s*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /secret\s*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /token\s*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /auth\s*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  /bearer\s+[a-zA-Z0-9._-]+/gi,
  /sk-[a-zA-Z0-9]+/g, // OpenAI keys
  /ghp_[a-zA-Z0-9]+/g, // GitHub tokens
  /aws[_-]?(access|secret)[^=]*[=:]\s*['"]?[^'"\s]+['"]?/gi,
  // Database connection strings with credentials
  /(postgresql|postgres|mysql|mongodb|redis):\/\/[^:]+:[^@]+@/gi,
  // URLs with embedded credentials
  /https?:\/\/[^:]+:[^@]+@[^\s]+/gi,
  // Private keys
  /-----BEGIN\s+(RSA\s+)?PRIVATE\s+KEY-----/gi,
  // SSH private keys
  /-----BEGIN\s+OPENSSH\s+PRIVATE\s+KEY-----/gi,
];

export class SafetyService {
  /**
   * Analyze a command for potential risks
   */
  analyzeCommand(command: string): {
    riskLevel: RiskLevel;
    warnings: string[];
    requiresConfirmation: boolean;
    dryRunAlternative?: string;
  } {
    const warnings: string[] = [];
    let highestRisk: RiskLevel = 'low';
    let dryRunAlternative: string | undefined;

    for (const pattern of DANGEROUS_PATTERNS) {
      if (pattern.pattern.test(command)) {
        warnings.push(pattern.description);

        if (this.compareRisk(pattern.riskLevel, highestRisk) > 0) {
          highestRisk = pattern.riskLevel;
        }

        if (pattern.dryRunPrefix && !dryRunAlternative) {
          dryRunAlternative = `${pattern.dryRunPrefix} ${this.extractTargetPath(command)}`;
        }
      }
    }

    return {
      riskLevel: highestRisk,
      warnings,
      requiresConfirmation: highestRisk === 'high' || highestRisk === 'critical',
      dryRunAlternative,
    };
  }

  /**
   * Validate and enhance suggestions with safety info
   */
  validateSuggestions(suggestions: CommandSuggestion[]): CommandSuggestion[] {
    return suggestions.map(suggestion => {
      const analysis = this.analyzeCommand(suggestion.command);

      // Use the higher risk level between AI assessment and our analysis
      const finalRisk = this.compareRisk(analysis.riskLevel, suggestion.riskLevel) > 0
        ? analysis.riskLevel
        : suggestion.riskLevel;

      // Merge warnings
      const allWarnings = [
        ...(suggestion.warnings || []),
        ...analysis.warnings.filter(w => !suggestion.warnings?.includes(w)),
      ];

      return {
        ...suggestion,
        riskLevel: finalRisk,
        warnings: allWarnings.length > 0 ? allWarnings : undefined,
        requiresConfirmation: finalRisk === 'high' || finalRisk === 'critical',
        dryRunAlternative: suggestion.dryRunAlternative || analysis.dryRunAlternative,
      };
    });
  }

  /**
   * Mask secrets in text before sending to AI
   */
  maskSecrets(text: string): string {
    let masked = text;

    for (const pattern of SECRET_PATTERNS) {
      masked = masked.replace(pattern, (match) => {
        const parts = match.split(/[=:]/);
        if (parts.length > 1) {
          return `${parts[0]}=[REDACTED]`;
        }
        return '[REDACTED]';
      });
    }

    return masked;
  }

  /**
   * Check if a command is blocked (too dangerous to even suggest)
   */
  isBlocked(command: string): boolean {
    const blockedPatterns = [
      /rm\s+(-[rf]+\s+)*[\/]\s*$/i,
      /rm\s+(-[rf]+\s+)*\/\*/i,
      /sudo\s+rm\s+(-[rf]+\s+)*[\/]\s*$/i,
      /sudo\s+rm\s+(-[rf]+\s+)*\/\*/i,
      /:(){ :\|:& };:/,
      />\s*\/dev\/sd[a-z]\b/i,
      /dd\s+if=.*of=\/dev\/(sd|hd|nvme)/i,
      /mkfs\.\w+\s+\/dev\/(sd|hd|nvme)/i,
      /cat\s+\/dev\/(zero|urandom)\s*>\s*\//i,
    ];

    return blockedPatterns.some(pattern => pattern.test(command));
  }

  /**
   * Compare two risk levels
   * Returns: positive if a > b, negative if a < b, 0 if equal
   */
  private compareRisk(a: RiskLevel, b: RiskLevel): number {
    const order: Record<RiskLevel, number> = {
      low: 0,
      medium: 1,
      high: 2,
      critical: 3,
    };
    return order[a] - order[b];
  }

  /**
   * Extract target path from a command for dry-run suggestion
   */
  private extractTargetPath(command: string): string {
    // Simple extraction - get last argument that looks like a path
    const parts = command.split(/\s+/);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i].startsWith('/') || parts[i].startsWith('.') || parts[i].includes('/')) {
        return parts[i];
      }
    }
    return '.';
  }
}

// Singleton instance
let safetyService: SafetyService | null = null;

export function getSafetyService(): SafetyService {
  if (!safetyService) {
    safetyService = new SafetyService();
  }
  return safetyService;
}
