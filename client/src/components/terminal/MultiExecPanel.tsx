/**
 * Multi-Execution Panel
 * Execute commands across multiple SSH sessions simultaneously
 */

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  Terminal,
  Server,
  History,
  ChevronDown,
  ChevronRight,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { multiExecApi, type MultiExecSession, type MultiExecResult, type MultiExecJob } from '../../lib/api';

interface MultiExecPanelProps {
  onClose: () => void;
}

export function MultiExecPanel({ onClose }: MultiExecPanelProps) {
  const [sessions, setSessions] = useState<MultiExecSession[]>([]);
  const [selectedSessions, setSelectedSessions] = useState<Set<string>>(new Set());
  const [command, setCommand] = useState('');
  const [jobName, setJobName] = useState('');
  const [timeout, setTimeout] = useState(30000);
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [results, setResults] = useState<MultiExecResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // History
  const [showHistory, setShowHistory] = useState(false);
  const [jobs, setJobs] = useState<MultiExecJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);

  // Expanded results
  const [expandedResults, setExpandedResults] = useState<Set<string>>(new Set());

  // Load active sessions
  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const { sessions } = await multiExecApi.getSessions();
      setSessions(sessions);
      // Pre-select all connected sessions
      setSelectedSessions(new Set(sessions.filter(s => s.connected).map(s => s.sessionId)));
    } catch (err) {
      setError('Failed to load sessions');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const { jobs } = await multiExecApi.listJobs({ limit: 20 });
      setJobs(jobs);
    } catch (err) {
      console.error('Failed to load jobs:', err);
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  const toggleSession = (sessionId: string) => {
    setSelectedSessions(prev => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedSessions(new Set(sessions.filter(s => s.connected).map(s => s.sessionId)));
  };

  const selectNone = () => {
    setSelectedSessions(new Set());
  };

  const executeCommand = async () => {
    if (selectedSessions.size === 0 || !command.trim()) {
      return;
    }

    setExecuting(true);
    setResults(null);
    setError(null);

    try {
      const response = await multiExecApi.execute({
        sessionIds: Array.from(selectedSessions),
        command: command.trim(),
        name: jobName.trim() || undefined,
        timeout,
      });

      setResults(response.results);
      // Expand all results by default
      setExpandedResults(new Set(response.results.map(r => r.sessionId)));
    } catch (err: any) {
      setError(err.message || 'Execution failed');
    } finally {
      setExecuting(false);
    }
  };

  const toggleResultExpand = (sessionId: string) => {
    setExpandedResults(prev => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  };

  const loadJobResults = async (job: MultiExecJob) => {
    try {
      const { results } = await multiExecApi.getJob(job.id);
      // Display in results panel
      setResults(results.map(r => ({
        sessionId: r.session_id,
        serverName: r.server_name,
        serverId: r.server_id,
        status: r.status as 'completed' | 'failed' | 'timeout',
        output: r.output || undefined,
        exitCode: r.exit_code,
        error: r.error_message || undefined,
      })));
      setExpandedResults(new Set(results.map(r => r.session_id)));
      setCommand(job.command);
      setShowHistory(false);
    } catch (err) {
      console.error('Failed to load job results:', err);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="w-4 h-4 text-green-500" />;
      case 'failed':
        return <XCircle className="w-4 h-4 text-red-500" />;
      case 'timeout':
        return <Clock className="w-4 h-4 text-yellow-500" />;
      default:
        return <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 text-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 bg-gray-800">
        <div className="flex items-center gap-2">
          <Terminal className="w-5 h-5 text-blue-400" />
          <h2 className="font-semibold">Multi-Execution</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setShowHistory(!showHistory);
              if (!showHistory && jobs.length === 0) {
                loadHistory();
              }
            }}
            className={`p-1.5 rounded hover:bg-gray-700 ${showHistory ? 'bg-gray-700' : ''}`}
            title="History"
          >
            <History className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-gray-700"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showHistory ? (
        // History Panel
        <div className="flex-1 overflow-y-auto p-4">
          <h3 className="text-sm font-medium text-gray-400 mb-3">Recent Jobs</h3>
          {loadingJobs ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
            </div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              No previous jobs
            </div>
          ) : (
            <div className="space-y-2">
              {jobs.map(job => (
                <button
                  key={job.id}
                  onClick={() => loadJobResults(job)}
                  className="w-full text-left p-3 rounded bg-gray-800 hover:bg-gray-700 transition-colors"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono text-sm text-blue-400 truncate flex-1 mr-2">
                      {job.command.length > 50 ? job.command.slice(0, 50) + '...' : job.command}
                    </span>
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      job.status === 'completed' ? 'bg-green-900 text-green-300' :
                      job.status === 'failed' ? 'bg-red-900 text-red-300' :
                      'bg-gray-700 text-gray-400'
                    }`}>
                      {job.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span>{job.session_ids.length} sessions</span>
                    <span>{new Date(job.created_at).toLocaleString()}</span>
                    {job.name && <span className="text-gray-400">{job.name}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Sessions Selection */}
          <div className="p-4 border-b border-gray-700">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-medium text-gray-400">Select Sessions</h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={selectAll}
                  className="text-xs text-blue-400 hover:text-blue-300"
                >
                  All
                </button>
                <span className="text-gray-600">|</span>
                <button
                  onClick={selectNone}
                  className="text-xs text-blue-400 hover:text-blue-300"
                >
                  None
                </button>
                <button
                  onClick={loadSessions}
                  className="text-xs text-gray-400 hover:text-gray-300 ml-2"
                  title="Refresh"
                >
                  Refresh
                </button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
              </div>
            ) : sessions.length === 0 ? (
              <div className="text-center py-4 text-gray-500">
                <Server className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No active sessions</p>
                <p className="text-xs mt-1">Connect to servers first</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                {sessions.map(session => (
                  <label
                    key={session.sessionId}
                    className={`flex items-center gap-2 p-2 rounded cursor-pointer transition-colors ${
                      selectedSessions.has(session.sessionId)
                        ? 'bg-blue-900/30 border border-blue-700'
                        : 'bg-gray-800 border border-transparent hover:bg-gray-750'
                    } ${!session.connected ? 'opacity-50' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedSessions.has(session.sessionId)}
                      onChange={() => toggleSession(session.sessionId)}
                      disabled={!session.connected}
                      className="form-checkbox h-4 w-4 rounded bg-gray-700 border-gray-600 text-blue-500"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate">{session.serverName}</div>
                      <div className="text-xs text-gray-500">
                        {session.connected ? 'Connected' : 'Disconnected'}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Command Input */}
          <div className="p-4 border-b border-gray-700">
            <div className="mb-3">
              <label className="block text-sm font-medium text-gray-400 mb-1">Command</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      executeCommand();
                    }
                  }}
                  placeholder="Enter command to execute..."
                  className="flex-1 bg-gray-800 border border-gray-600 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500 font-mono"
                />
                <button
                  onClick={executeCommand}
                  disabled={executing || selectedSessions.size === 0 || !command.trim()}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-500 rounded flex items-center gap-2 transition-colors"
                >
                  {executing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  Run
                </button>
              </div>
            </div>

            <div className="flex gap-3">
              <div className="flex-1">
                <label className="block text-xs text-gray-500 mb-1">Job Name (optional)</label>
                <input
                  type="text"
                  value={jobName}
                  onChange={(e) => setJobName(e.target.value)}
                  placeholder="e.g., Deploy update"
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="w-24">
                <label className="block text-xs text-gray-500 mb-1">Timeout</label>
                <select
                  value={timeout}
                  onChange={(e) => setTimeout(parseInt(e.target.value))}
                  className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value={10000}>10s</option>
                  <option value={30000}>30s</option>
                  <option value={60000}>60s</option>
                  <option value={120000}>2m</option>
                  <option value={300000}>5m</option>
                </select>
              </div>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="p-4 border-b border-gray-700 bg-red-900/20">
              <div className="flex items-center gap-2 text-red-400">
                <AlertCircle className="w-4 h-4" />
                <span className="text-sm">{error}</span>
              </div>
            </div>
          )}

          {/* Results */}
          <div className="flex-1 overflow-y-auto p-4">
            {results === null ? (
              <div className="text-center py-8 text-gray-500">
                <Terminal className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Select sessions and enter a command</p>
                <p className="text-xs mt-1">Results will appear here</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-sm text-gray-400 mb-2">
                  <span>Results ({results.length} sessions)</span>
                  <div className="flex items-center gap-3 text-xs">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 text-green-500" />
                      {results.filter(r => r.status === 'completed').length}
                    </span>
                    <span className="flex items-center gap-1">
                      <XCircle className="w-3 h-3 text-red-500" />
                      {results.filter(r => r.status === 'failed').length}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3 text-yellow-500" />
                      {results.filter(r => r.status === 'timeout').length}
                    </span>
                  </div>
                </div>

                {results.map(result => (
                  <div
                    key={result.sessionId}
                    className="bg-gray-800 rounded border border-gray-700 overflow-hidden"
                  >
                    <button
                      onClick={() => toggleResultExpand(result.sessionId)}
                      className="w-full flex items-center justify-between p-3 hover:bg-gray-750 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        {expandedResults.has(result.sessionId) ? (
                          <ChevronDown className="w-4 h-4 text-gray-500" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-gray-500" />
                        )}
                        {getStatusIcon(result.status)}
                        <span className="font-medium">{result.serverName}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        {result.exitCode !== null && result.exitCode !== undefined && (
                          <span className={result.exitCode === 0 ? 'text-green-500' : 'text-red-500'}>
                            exit: {result.exitCode}
                          </span>
                        )}
                      </div>
                    </button>

                    {expandedResults.has(result.sessionId) && (
                      <div className="border-t border-gray-700 p-3">
                        {result.error ? (
                          <div className="text-red-400 text-sm">{result.error}</div>
                        ) : result.output ? (
                          <pre className="text-sm text-gray-300 font-mono whitespace-pre-wrap break-all bg-gray-900 p-2 rounded max-h-48 overflow-y-auto">
                            {result.output}
                          </pre>
                        ) : (
                          <div className="text-gray-500 text-sm italic">No output</div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
