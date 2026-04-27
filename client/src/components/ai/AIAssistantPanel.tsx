/**
 * AI Assistant Panel Component - Resizable with Auto-Execute option
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { aiApi } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Sparkles,
  X,
  Send,
  Loader2,
  Settings,
  ChevronDown,
  GripVertical,
  Zap,
} from 'lucide-react';
import type { AIMode, AISuggestResponse } from '@/types';
import CommandSuggestionCard from './CommandSuggestionCard';

interface AIAssistantPanelProps {
  serverId: number;
  sessionId?: string; // SSH session UUID (optional - may not be connected yet)
  serverName: string;
  onClose: () => void;
  onInsertCommand: (command: string, autoExecute?: boolean) => void;
}

const modes: { value: AIMode; label: string; description: string }[] = [
  { value: 'suggest', label: 'Suggest', description: 'Get 1-5 command suggestions' },
  { value: 'safe-execute', label: 'Safe Execute', description: 'One command at a time with confirmation' },
  { value: 'draft', label: 'Draft Script', description: 'Generate multi-line scripts' },
];

const MIN_WIDTH = 350;
const MAX_WIDTH = 800;
const DEFAULT_WIDTH = 480;

export default function AIAssistantPanel({
  serverId,
  sessionId,
  serverName,
  onClose,
  onInsertCommand,
}: AIAssistantPanelProps) {
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState<AIMode>('suggest');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AISuggestResponse | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [shareTerminalOutput, setShareTerminalOutput] = useState(true);
  const [shareFileList, setShareFileList] = useState(false);
  const [autoExecute, setAutoExecute] = useState(false);
  const [autoExecuteLowRiskOnly, setAutoExecuteLowRiskOnly] = useState(true);

  // Resize state
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Handle resize
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      const newWidth = window.innerWidth - e.clientX;
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, newWidth)));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    if (isResizing) {
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || loading) return;

    setLoading(true);
    setResponse(null);

    try {
      const result = await aiApi.suggest({
        serverId,
        sessionId,
        goal: goal.trim(),
        mode,
        context: {
          shareTerminalOutput,
          shareFileList,
          terminalOutputLines: 50,
        },
      });
      setResponse(result);

      // Auto-execute if enabled
      if (autoExecute && result.suggestions.length > 0) {
        for (const suggestion of result.suggestions) {
          // Skip if autoExecuteLowRiskOnly and risk is not low
          if (autoExecuteLowRiskOnly && suggestion.riskLevel !== 'low') {
            toast.error(`Skipped "${suggestion.command}" - risk level: ${suggestion.riskLevel}`);
            continue;
          }

          // Skip if requires confirmation
          if (suggestion.requiresConfirmation) {
            toast.error(`Skipped "${suggestion.command}" - requires confirmation`);
            continue;
          }

          // Execute
          onInsertCommand(suggestion.command, true);

          // Record in audit
          const commandIndex = result.suggestions.indexOf(suggestion);
          try {
            await aiApi.insert(result.auditId, commandIndex, true);
          } catch (error) {
            console.error('Failed to record insertion:', error);
          }

          toast.success(`Auto-executed: ${suggestion.command}`);
        }
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to get suggestions');
    } finally {
      setLoading(false);
    }
  }, [goal, mode, serverId, sessionId, shareTerminalOutput, shareFileList, loading, autoExecute, autoExecuteLowRiskOnly, onInsertCommand]);

  const handleInsertCommand = useCallback(async (command: string, confirmed: boolean) => {
    if (response) {
      const commandIndex = response.suggestions.findIndex(s => s.command === command);
      if (commandIndex !== -1) {
        try {
          await aiApi.insert(response.auditId, commandIndex, confirmed);
        } catch (error) {
          console.error('Failed to record insertion:', error);
        }
      }
    }
    onInsertCommand(command, false);
    toast.success('Command inserted into terminal');
  }, [response, onInsertCommand]);

  const handleExecuteCommand = useCallback(async (command: string) => {
    if (response) {
      const commandIndex = response.suggestions.findIndex(s => s.command === command);
      if (commandIndex !== -1) {
        try {
          await aiApi.insert(response.auditId, commandIndex, true);
        } catch (error) {
          console.error('Failed to record execution:', error);
        }
      }
    }
    onInsertCommand(command, true);
    toast.success('Command executed');
  }, [response, onInsertCommand]);

  return (
    <div
      ref={panelRef}
      className="bg-zinc-900 border-l border-zinc-700 flex flex-col h-full relative"
      style={{ width: `${width}px` }}
    >
      {/* Resize Handle */}
      <div
        className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-purple-500/30 active:bg-purple-500/50 flex items-center justify-center group z-10"
        onMouseDown={() => setIsResizing(true)}
      >
        <GripVertical
          size={12}
          className="text-zinc-600 group-hover:text-purple-400 transition-colors"
        />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-700 ml-2">
        <div className="flex items-center gap-2">
          <Sparkles className="text-purple-400" size={20} />
          <span className="font-medium text-white">AI Assistant</span>
          {autoExecute && (
            <span className="flex items-center gap-1 text-xs bg-yellow-500/20 text-yellow-400 px-2 py-0.5 rounded">
              <Zap size={10} />
              Auto
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowSettings(!showSettings)}
            className={`p-1.5 rounded hover:bg-zinc-700 transition-colors ${
              showSettings ? 'text-purple-400' : 'text-zinc-400'
            }`}
            title="Settings"
          >
            <Settings size={18} />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
            title="Close"
          >
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Settings */}
      {showSettings && (
        <div className="px-4 py-3 border-b border-zinc-700 bg-zinc-800/50 space-y-3 ml-2">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Mode</label>
            <div className="relative">
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as AIMode)}
                className="w-full bg-zinc-800 border border-zinc-600 rounded px-3 py-2 text-sm text-white appearance-none"
              >
                {modes.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label} - {m.description}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-zinc-400 mb-1">Context Sharing</label>
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={shareTerminalOutput}
                onChange={(e) => setShareTerminalOutput(e.target.checked)}
                className="rounded bg-zinc-700 border-zinc-600 text-purple-500"
              />
              Share terminal output
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={shareFileList}
                onChange={(e) => setShareFileList(e.target.checked)}
                className="rounded bg-zinc-700 border-zinc-600 text-purple-500"
              />
              Share file list
            </label>
          </div>

          {/* Auto-Execute Section */}
          <div className="pt-2 border-t border-zinc-700 space-y-2">
            <label className="block text-xs text-zinc-400 mb-1">
              <Zap size={10} className="inline mr-1" />
              Automation
            </label>
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoExecute}
                onChange={(e) => setAutoExecute(e.target.checked)}
                className="rounded bg-zinc-700 border-zinc-600 text-yellow-500"
              />
              <span className="flex items-center gap-1">
                Auto-execute commands
                <span className="text-xs text-yellow-400">(caution)</span>
              </span>
            </label>
            {autoExecute && (
              <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer ml-5">
                <input
                  type="checkbox"
                  checked={autoExecuteLowRiskOnly}
                  onChange={(e) => setAutoExecuteLowRiskOnly(e.target.checked)}
                  className="rounded bg-zinc-700 border-zinc-600 text-green-500"
                />
                Low-risk commands only
              </label>
            )}
            {autoExecute && !autoExecuteLowRiskOnly && (
              <p className="text-xs text-red-400 ml-5">
                Warning: All commands will execute automatically!
              </p>
            )}
          </div>
        </div>
      )}

      {/* Server info */}
      <div className="px-4 py-2 border-b border-zinc-700 text-xs text-zinc-500 ml-2">
        Connected to: <span className="text-zinc-400">{serverName}</span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 ml-2">
        {/* Response */}
        {response && (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">{response.summary}</p>
            {response.suggestions.map((suggestion, index) => (
              <CommandSuggestionCard
                key={index}
                suggestion={suggestion}
                index={index}
                onInsert={handleInsertCommand}
                onExecute={handleExecuteCommand}
                showExecuteButton={true}
              />
            ))}
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="animate-spin text-purple-400" size={32} />
          </div>
        )}

        {/* Empty state */}
        {!loading && !response && (
          <div className="text-center py-8">
            <Sparkles className="mx-auto text-zinc-600 mb-3" size={48} />
            <p className="text-zinc-400 text-sm">
              Describe what you want to do and I'll suggest commands.
            </p>
            <p className="text-zinc-500 text-xs mt-2">
              Examples: "check disk space", "find large files", "restart nginx"
            </p>
          </div>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-4 border-t border-zinc-700 ml-2">
        <div className="flex gap-2">
          <input
            type="text"
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            placeholder="What do you want to do?"
            className="flex-1 bg-zinc-800 border border-zinc-600 rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={!goal.trim() || loading}
            className={`px-4 py-2 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
              autoExecute
                ? 'bg-yellow-600 hover:bg-yellow-500 text-white'
                : 'bg-purple-600 hover:bg-purple-500 text-white'
            }`}
            title={autoExecute ? 'Send & Auto-Execute' : 'Send'}
          >
            {loading ? (
              <Loader2 className="animate-spin" size={18} />
            ) : autoExecute ? (
              <Zap size={18} />
            ) : (
              <Send size={18} />
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
