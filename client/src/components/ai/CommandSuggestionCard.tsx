/**
 * Command Suggestion Card Component
 */

import { useState } from 'react';
import type { CommandSuggestion } from '@/types';
import RiskBadge from './RiskBadge';
import { Play, Copy, AlertTriangle, ChevronDown, ChevronUp, Eye, Zap } from 'lucide-react';
import toast from 'react-hot-toast';

interface CommandSuggestionCardProps {
  suggestion: CommandSuggestion;
  index: number;
  onInsert: (command: string, confirmed: boolean) => void;
  onExecute?: (command: string) => void;
  showExecuteButton?: boolean;
}

export default function CommandSuggestionCard({
  suggestion,
  index,
  onInsert,
  onExecute,
  showExecuteButton = false,
}: CommandSuggestionCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmType, setConfirmType] = useState<'insert' | 'execute'>('insert');

  const handleInsert = () => {
    if (suggestion.requiresConfirmation && !showConfirm) {
      setConfirmType('insert');
      setShowConfirm(true);
      return;
    }
    onInsert(suggestion.command, suggestion.requiresConfirmation);
    setShowConfirm(false);
  };

  const handleExecute = () => {
    if (!onExecute) return;

    if (suggestion.requiresConfirmation && !showConfirm) {
      setConfirmType('execute');
      setShowConfirm(true);
      return;
    }
    onExecute(suggestion.command);
    setShowConfirm(false);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(suggestion.command);
    toast.success('Copied to clipboard');
  };

  const handleDryRun = () => {
    if (suggestion.dryRunAlternative) {
      onInsert(suggestion.dryRunAlternative, false);
    }
  };

  const handleConfirm = () => {
    if (confirmType === 'insert') {
      onInsert(suggestion.command, true);
    } else if (onExecute) {
      onExecute(suggestion.command);
    }
    setShowConfirm(false);
  };

  return (
    <div className="bg-zinc-800 rounded-lg border border-zinc-700 overflow-hidden">
      {/* Header */}
      <div className="p-3 flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-zinc-500 text-sm">#{index + 1}</span>
            <RiskBadge level={suggestion.riskLevel} size="sm" />
          </div>
          <code className="block text-green-400 text-sm font-mono bg-zinc-900 px-2 py-1.5 rounded break-all whitespace-pre-wrap">
            {suggestion.command}
          </code>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={handleCopy}
            className="p-1.5 rounded hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
            title="Copy command"
          >
            <Copy size={16} />
          </button>
          {suggestion.dryRunAlternative && (
            <button
              onClick={handleDryRun}
              className="p-1.5 rounded hover:bg-zinc-700 text-zinc-400 hover:text-blue-400 transition-colors"
              title="Run dry-run alternative"
            >
              <Eye size={16} />
            </button>
          )}
          <button
            onClick={handleInsert}
            className={`p-1.5 rounded transition-colors ${
              suggestion.requiresConfirmation
                ? 'hover:bg-orange-500/20 text-orange-400 hover:text-orange-300'
                : 'hover:bg-green-500/20 text-green-400 hover:text-green-300'
            }`}
            title={suggestion.requiresConfirmation ? 'Insert (requires confirmation)' : 'Insert into terminal'}
          >
            <Play size={16} />
          </button>
          {showExecuteButton && onExecute && (
            <button
              onClick={handleExecute}
              className={`p-1.5 rounded transition-colors ${
                suggestion.requiresConfirmation
                  ? 'hover:bg-red-500/20 text-red-400 hover:text-red-300'
                  : 'hover:bg-yellow-500/20 text-yellow-400 hover:text-yellow-300'
              }`}
              title={suggestion.requiresConfirmation ? 'Execute (requires confirmation)' : 'Insert & Execute'}
            >
              <Zap size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Explanation */}
      <div className="px-3 pb-2">
        <p className="text-zinc-400 text-sm">{suggestion.explanation}</p>
      </div>

      {/* Warnings */}
      {suggestion.warnings && suggestion.warnings.length > 0 && (
        <div className="px-3 pb-2">
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 text-xs text-orange-400 hover:text-orange-300"
          >
            <AlertTriangle size={12} />
            {suggestion.warnings.length} warning(s)
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {expanded && (
            <ul className="mt-1 space-y-1">
              {suggestion.warnings.map((warning, i) => (
                <li key={i} className="text-xs text-orange-400/80 pl-4">
                  {warning}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Confirmation dialog */}
      {showConfirm && (
        <div className="px-3 py-2 bg-red-500/10 border-t border-red-500/30">
          <p className="text-sm text-red-400 mb-2">
            {confirmType === 'execute'
              ? 'This command will be executed immediately. Are you sure?'
              : 'This command is potentially dangerous. Are you sure?'}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setShowConfirm(false)}
              className="px-3 py-1 text-sm rounded bg-zinc-700 text-zinc-300 hover:bg-zinc-600"
            >
              Cancel
            </button>
            <button
              onClick={handleConfirm}
              className={`px-3 py-1 text-sm rounded text-white ${
                confirmType === 'execute'
                  ? 'bg-red-600 hover:bg-red-500'
                  : 'bg-orange-600 hover:bg-orange-500'
              }`}
            >
              {confirmType === 'execute' ? 'Confirm & Execute' : 'Confirm & Insert'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
