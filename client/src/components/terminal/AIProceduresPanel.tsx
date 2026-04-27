/**
 * AI History & Procedures Panel
 * View AI interaction history and manage saved procedures
 */

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  History,
  BookOpen,
  Plus,
  Play,
  Trash2,
  Clock,
  ChevronDown,
  ChevronRight,
  Loader2,
  Search,
  Save,
  Terminal,
  Sparkles,
  Copy,
} from 'lucide-react';
import { aiApi, proceduresApi, type ProcedureTemplate, type ProcedureStep } from '../../lib/api';
import toast from 'react-hot-toast';

interface AIHistoryEntry {
  id: number;
  user_id: number;
  server_id: number;
  session_id: string | null;
  goal: string;
  mode: string;
  suggestions: string;
  provider: string;
  model: string;
  status: string;
  created_at: string;
  server_name?: string;
}

interface AIProceduresPanelProps {
  onClose: () => void;
  serverId?: number;
  sessionId?: string;
  onInsertCommand?: (command: string, autoExecute?: boolean) => void;
}

type TabType = 'history' | 'procedures';

export function AIProceduresPanel({
  onClose,
  serverId,
  sessionId: _sessionId,
  onInsertCommand,
}: AIProceduresPanelProps) {
  const [activeTab, setActiveTab] = useState<TabType>('history');

  // History state
  const [history, setHistory] = useState<AIHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [expandedHistory, setExpandedHistory] = useState<Set<number>>(new Set());

  // Procedures state
  const [procedures, setProcedures] = useState<ProcedureTemplate[]>([]);
  const [loadingProcedures, setLoadingProcedures] = useState(true);
  const [expandedProcedure, setExpandedProcedure] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Create procedure modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProcedure, setNewProcedure] = useState<{
    name: string;
    description: string;
    category: string;
    steps: ProcedureStep[];
  }>({
    name: '',
    description: '',
    category: '',
    steps: [],
  });
  const [savingProcedure, setSavingProcedure] = useState(false);

  // Load AI history
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const { history } = await aiApi.history(50, serverId);
      setHistory(history || []);
    } catch (err) {
      console.error('Failed to load AI history:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, [serverId]);

  // Load procedures
  const loadProcedures = useCallback(async () => {
    setLoadingProcedures(true);
    try {
      const { templates } = await proceduresApi.listTemplates({
        search: searchQuery || undefined,
      });
      setProcedures(templates || []);
    } catch (err) {
      console.error('Failed to load procedures:', err);
    } finally {
      setLoadingProcedures(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistory();
    } else {
      loadProcedures();
    }
  }, [activeTab, loadHistory, loadProcedures]);

  const toggleHistoryExpand = (id: number) => {
    setExpandedHistory(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const parseSuggestions = (suggestionsJson: string): string[] => {
    try {
      const parsed = JSON.parse(suggestionsJson);
      if (Array.isArray(parsed)) {
        return parsed.map(s => typeof s === 'string' ? s : s.command || s.suggestion || JSON.stringify(s));
      }
      return [];
    } catch {
      return [suggestionsJson];
    }
  };

  const saveAsProccedure = (entry: AIHistoryEntry) => {
    const suggestions = parseSuggestions(entry.suggestions);
    setNewProcedure({
      name: `AI: ${entry.goal.slice(0, 50)}${entry.goal.length > 50 ? '...' : ''}`,
      description: entry.goal,
      category: 'AI Generated',
      steps: suggestions.map((cmd, idx) => ({
        id: `step-${idx + 1}`,
        name: `Step ${idx + 1}`,
        command: cmd,
        requiresConfirmation: true,
        onFailure: 'stop' as const,
      })),
    });
    setShowCreateModal(true);
  };

  const createProcedure = async () => {
    if (!newProcedure.name.trim() || newProcedure.steps.length === 0) {
      toast.error('Name and at least one step are required');
      return;
    }

    setSavingProcedure(true);
    try {
      await proceduresApi.createTemplate({
        name: newProcedure.name,
        description: newProcedure.description || undefined,
        category: newProcedure.category || undefined,
        steps: newProcedure.steps,
        is_public: false,
      });
      toast.success('Procedure saved');
      setShowCreateModal(false);
      setNewProcedure({ name: '', description: '', category: '', steps: [] });
      loadProcedures();
    } catch (err) {
      toast.error('Failed to save procedure');
    } finally {
      setSavingProcedure(false);
    }
  };

  const deleteProcedure = async (id: number) => {
    if (!confirm('Delete this procedure?')) return;

    try {
      await proceduresApi.deleteTemplate(id);
      toast.success('Procedure deleted');
      loadProcedures();
    } catch (err) {
      toast.error('Failed to delete procedure');
    }
  };

  const runProcedure = async (procedure: ProcedureTemplate) => {
    if (!serverId) {
      toast.error('No active server connection');
      return;
    }

    // For now, just insert the first command
    // Full procedure execution would require more complex state management
    if (procedure.steps.length > 0 && onInsertCommand) {
      onInsertCommand(procedure.steps[0].command, false);
      toast.success('First step inserted. Review and execute.');
    }
  };

  const formatDateTime = (date: string) => {
    return new Date(date).toLocaleString();
  };

  const filteredProcedures = procedures.filter(p =>
    !searchQuery ||
    p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    p.description?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-gray-900 text-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 bg-gray-800">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-purple-400" />
          <h2 className="font-semibold">AI & Procedures</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded hover:bg-gray-700"
          title="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-700">
        <button
          onClick={() => setActiveTab('history')}
          className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'history'
              ? 'text-purple-400 border-b-2 border-purple-400 bg-gray-800'
              : 'text-gray-400 hover:text-white hover:bg-gray-800'
          }`}
        >
          <div className="flex items-center justify-center gap-2">
            <History className="w-4 h-4" />
            History
          </div>
        </button>
        <button
          onClick={() => setActiveTab('procedures')}
          className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === 'procedures'
              ? 'text-purple-400 border-b-2 border-purple-400 bg-gray-800'
              : 'text-gray-400 hover:text-white hover:bg-gray-800'
          }`}
        >
          <div className="flex items-center justify-center gap-2">
            <BookOpen className="w-4 h-4" />
            Procedures
          </div>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'history' ? (
          // AI History
          loadingHistory ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Sparkles className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p className="text-sm">No AI history yet</p>
              <p className="text-xs mt-1">Use the AI assistant to get started</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-800">
              {history.map(entry => (
                <div key={entry.id} className="bg-gray-900">
                  <button
                    onClick={() => toggleHistoryExpand(entry.id)}
                    className="w-full text-left p-3 hover:bg-gray-800 transition-colors"
                  >
                    <div className="flex items-start gap-2">
                      {expandedHistory.has(entry.id) ? (
                        <ChevronDown className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{entry.goal}</div>
                        <div className="flex items-center gap-3 text-xs text-gray-500 mt-1">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDateTime(entry.created_at)}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-xs ${
                            entry.status === 'completed' ? 'bg-green-900 text-green-300' :
                            entry.status === 'cancelled' ? 'bg-gray-700 text-gray-400' :
                            'bg-blue-900 text-blue-300'
                          }`}>
                            {entry.status}
                          </span>
                          {entry.server_name && (
                            <span className="text-gray-600">{entry.server_name}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>

                  {expandedHistory.has(entry.id) && (
                    <div className="border-t border-gray-800 bg-gray-850 p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-gray-500">Suggestions</span>
                        <button
                          onClick={() => saveAsProccedure(entry)}
                          className="text-xs px-2 py-1 bg-purple-600 hover:bg-purple-700 rounded flex items-center gap-1"
                        >
                          <Save className="w-3 h-3" />
                          Save as Procedure
                        </button>
                      </div>
                      <div className="space-y-2">
                        {parseSuggestions(entry.suggestions).map((cmd, idx) => (
                          <div
                            key={idx}
                            className="flex items-center gap-2 bg-gray-900 rounded p-2 group"
                          >
                            <code className="text-xs text-green-400 flex-1 font-mono break-all">
                              {cmd}
                            </code>
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(cmd);
                                  toast.success('Copied');
                                }}
                                className="p-1 hover:bg-gray-700 rounded"
                                title="Copy"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                              {onInsertCommand && (
                                <button
                                  onClick={() => onInsertCommand(cmd, false)}
                                  className="p-1 hover:bg-gray-700 rounded"
                                  title="Insert"
                                >
                                  <Terminal className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )
        ) : (
          // Procedures
          <div>
            {/* Search and Create */}
            <div className="p-3 border-b border-gray-700">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search procedures..."
                    className="w-full bg-gray-800 border border-gray-700 rounded pl-8 pr-3 py-1.5 text-sm focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  onClick={() => {
                    setNewProcedure({ name: '', description: '', category: '', steps: [] });
                    setShowCreateModal(true);
                  }}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 rounded flex items-center gap-1 text-sm"
                >
                  <Plus className="w-4 h-4" />
                  New
                </button>
              </div>
            </div>

            {loadingProcedures ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
              </div>
            ) : filteredProcedures.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">No procedures found</p>
                <p className="text-xs mt-1">Create one or save from AI history</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-800">
                {filteredProcedures.map(procedure => (
                  <div key={procedure.id} className="bg-gray-900">
                    <button
                      onClick={() => setExpandedProcedure(
                        expandedProcedure === procedure.id ? null : procedure.id
                      )}
                      className="w-full text-left p-3 hover:bg-gray-800 transition-colors"
                    >
                      <div className="flex items-start gap-2">
                        {expandedProcedure === procedure.id ? (
                          <ChevronDown className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0 mt-0.5" />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate">{procedure.name}</span>
                            {procedure.category && (
                              <span className="text-xs px-1.5 py-0.5 bg-gray-700 rounded">
                                {procedure.category}
                              </span>
                            )}
                          </div>
                          {procedure.description && (
                            <p className="text-xs text-gray-500 mt-1 truncate">
                              {procedure.description}
                            </p>
                          )}
                          <div className="flex items-center gap-2 text-xs text-gray-600 mt-1">
                            <span>{procedure.steps.length} steps</span>
                            {procedure.tags?.length > 0 && (
                              <span>{procedure.tags.join(', ')}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </button>

                    {expandedProcedure === procedure.id && (
                      <div className="border-t border-gray-800 bg-gray-850 p-3">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs text-gray-500">Steps</span>
                          <div className="flex items-center gap-2">
                            {serverId && onInsertCommand && (
                              <button
                                onClick={() => runProcedure(procedure)}
                                className="text-xs px-2 py-1 bg-green-600 hover:bg-green-700 rounded flex items-center gap-1"
                              >
                                <Play className="w-3 h-3" />
                                Run
                              </button>
                            )}
                            <button
                              onClick={() => deleteProcedure(procedure.id)}
                              className="text-xs px-2 py-1 bg-red-600 hover:bg-red-700 rounded flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              Delete
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          {procedure.steps.map((step, idx) => (
                            <div
                              key={step.id || idx}
                              className="bg-gray-900 rounded p-2"
                            >
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs text-gray-400">
                                  {idx + 1}. {step.name}
                                </span>
                                {step.requiresConfirmation && (
                                  <span className="text-xs text-yellow-500">
                                    Requires confirmation
                                  </span>
                                )}
                              </div>
                              <code className="text-xs text-green-400 font-mono block">
                                {step.command}
                              </code>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create/Edit Procedure Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg shadow-xl w-full max-w-lg mx-4 max-h-[80vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
              <h3 className="font-semibold">Create Procedure</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="p-1 hover:bg-gray-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name *</label>
                <input
                  type="text"
                  value={newProcedure.name}
                  onChange={(e) => setNewProcedure(p => ({ ...p, name: e.target.value }))}
                  className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                  placeholder="e.g., Deploy Application"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <textarea
                  value={newProcedure.description}
                  onChange={(e) => setNewProcedure(p => ({ ...p, description: e.target.value }))}
                  className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 h-20"
                  placeholder="What does this procedure do?"
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Category</label>
                <input
                  type="text"
                  value={newProcedure.category}
                  onChange={(e) => setNewProcedure(p => ({ ...p, category: e.target.value }))}
                  className="w-full bg-gray-900 border border-gray-700 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
                  placeholder="e.g., Deployment, Maintenance"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm text-gray-400">Steps ({newProcedure.steps.length})</label>
                  <button
                    onClick={() => setNewProcedure(p => ({
                      ...p,
                      steps: [...p.steps, {
                        id: `step-${Date.now()}`,
                        name: `Step ${p.steps.length + 1}`,
                        command: '',
                        requiresConfirmation: true,
                        onFailure: 'stop',
                      }],
                    }))}
                    className="text-xs px-2 py-1 bg-gray-700 hover:bg-gray-600 rounded flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Add Step
                  </button>
                </div>

                <div className="space-y-2">
                  {newProcedure.steps.map((step, idx) => (
                    <div key={step.id} className="bg-gray-900 rounded p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <input
                          type="text"
                          value={step.name}
                          onChange={(e) => {
                            const steps = [...newProcedure.steps];
                            steps[idx] = { ...steps[idx], name: e.target.value };
                            setNewProcedure(p => ({ ...p, steps }));
                          }}
                          className="flex-1 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500"
                          placeholder="Step name"
                        />
                        <button
                          onClick={() => {
                            const steps = newProcedure.steps.filter((_, i) => i !== idx);
                            setNewProcedure(p => ({ ...p, steps }));
                          }}
                          className="p-1 text-red-400 hover:bg-gray-800 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={step.command}
                        onChange={(e) => {
                          const steps = [...newProcedure.steps];
                          steps[idx] = { ...steps[idx], command: e.target.value };
                          setNewProcedure(p => ({ ...p, steps }));
                        }}
                        className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm font-mono focus:outline-none focus:border-blue-500"
                        placeholder="Command to execute"
                      />
                    </div>
                  ))}

                  {newProcedure.steps.length === 0 && (
                    <div className="text-center py-4 text-gray-500 text-sm">
                      No steps yet. Add your first step.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-700">
              <button
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 text-gray-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={createProcedure}
                disabled={savingProcedure || !newProcedure.name.trim() || newProcedure.steps.length === 0}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-700 disabled:text-gray-500 rounded flex items-center gap-2"
              >
                {savingProcedure ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Procedure
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
