/**
 * Session History Panel
 * View past SSH sessions and their command history
 */

import { useState, useEffect, useCallback } from 'react';
import {
  X,
  History,
  Server,
  Clock,
  Calendar,
  Terminal,
  ChevronDown,
  ChevronRight,
  Loader2,
  Search,
  Filter,
  ExternalLink,
} from 'lucide-react';
import { sessionsApi, serversApi, type ServerData } from '../../lib/api';

interface SessionData {
  id: string;
  user_id: number;
  server_id: number;
  status: string;
  started_at: string;
  ended_at: string | null;
  last_activity_at: string | null;
  user_email: string;
  server_name: string;
  server_host: string;
}

interface SessionCommand {
  id: number;
  session_id: string;
  command_masked: string;
  ts: string;
}

interface SessionHistoryPanelProps {
  onClose: () => void;
  onReconnect?: (serverId: number) => void;
}

export function SessionHistoryPanel({ onClose, onReconnect }: SessionHistoryPanelProps) {
  const [sessions, setSessions] = useState<SessionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  // Filters
  const [serverId, setServerId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [showFilters, setShowFilters] = useState(false);
  const [servers, setServers] = useState<ServerData[]>([]);

  // Session details
  const [selectedSession, setSelectedSession] = useState<SessionData | null>(null);
  const [sessionCommands, setSessionCommands] = useState<SessionCommand[]>([]);
  const [loadingCommands, setLoadingCommands] = useState(false);

  // Search
  const [searchQuery, setSearchQuery] = useState('');

  // Load servers for filter
  useEffect(() => {
    serversApi.list().then(({ servers }) => {
      setServers(servers);
    }).catch(console.error);
  }, []);

  // Load sessions
  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, limit: 20 };
      if (serverId) params.serverId = serverId;
      if (statusFilter) params.status = statusFilter;

      const response = await sessionsApi.list(params);
      setSessions(response.sessions);
      setTotalPages(response.pagination.totalPages);
      setTotal(response.pagination.total);
    } catch (err) {
      console.error('Failed to load sessions:', err);
    } finally {
      setLoading(false);
    }
  }, [page, serverId, statusFilter]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // Load session details
  const loadSessionDetails = async (session: SessionData) => {
    if (selectedSession?.id === session.id) {
      setSelectedSession(null);
      setSessionCommands([]);
      return;
    }

    setSelectedSession(session);
    setLoadingCommands(true);
    try {
      const response = await sessionsApi.get(session.id);
      setSessionCommands(response.commands || []);
    } catch (err) {
      console.error('Failed to load session details:', err);
      setSessionCommands([]);
    } finally {
      setLoadingCommands(false);
    }
  };

  const formatDuration = (start: string, end: string | null) => {
    if (!end) return 'Active';
    const startDate = new Date(start);
    const endDate = new Date(end);
    const diffMs = endDate.getTime() - startDate.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours > 0) {
      return `${diffHours}h ${diffMins % 60}m`;
    }
    return `${diffMins}m`;
  };

  const formatDateTime = (date: string) => {
    return new Date(date).toLocaleString();
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-900 text-green-300';
      case 'closed':
        return 'bg-gray-700 text-gray-400';
      case 'timeout':
        return 'bg-yellow-900 text-yellow-300';
      case 'error':
        return 'bg-red-900 text-red-300';
      default:
        return 'bg-gray-700 text-gray-400';
    }
  };

  const filteredCommands = sessionCommands.filter(cmd =>
    !searchQuery || cmd.command_masked.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-gray-900 text-white">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700 bg-gray-800">
        <div className="flex items-center gap-2">
          <History className="w-5 h-5 text-green-400" />
          <h2 className="font-semibold">Session History</h2>
          {total > 0 && (
            <span className="text-xs text-gray-500">({total} sessions)</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`p-1.5 rounded hover:bg-gray-700 ${showFilters ? 'bg-gray-700' : ''}`}
            title="Filters"
          >
            <Filter className="w-4 h-4" />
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

      {/* Filters */}
      {showFilters && (
        <div className="p-3 border-b border-gray-700 bg-gray-850">
          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-xs text-gray-500 mb-1">Server</label>
              <select
                value={serverId || ''}
                onChange={(e) => {
                  setServerId(e.target.value ? parseInt(e.target.value) : null);
                  setPage(1);
                }}
                className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">All Servers</option>
                {servers.map(server => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-32">
              <label className="block text-xs text-gray-500 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500"
              >
                <option value="">All</option>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
                <option value="timeout">Timeout</option>
                <option value="error">Error</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Sessions List */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-gray-500" />
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-8 text-gray-500">
            <History className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="text-sm">No sessions found</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-800">
            {sessions.map(session => (
              <div key={session.id} className="bg-gray-900">
                {/* Session Header */}
                <button
                  onClick={() => loadSessionDetails(session)}
                  className="w-full text-left p-3 hover:bg-gray-800 transition-colors"
                >
                  <div className="flex items-center gap-2 mb-1">
                    {selectedSession?.id === session.id ? (
                      <ChevronDown className="w-4 h-4 text-gray-500 flex-shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-gray-500 flex-shrink-0" />
                    )}
                    <Server className="w-4 h-4 text-blue-400 flex-shrink-0" />
                    <span className="font-medium truncate">{session.server_name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded ${getStatusColor(session.status)}`}>
                      {session.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-gray-500 ml-6">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDateTime(session.started_at)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDuration(session.started_at, session.ended_at)}
                    </span>
                    <span className="text-gray-600">{session.server_host}</span>
                  </div>
                </button>

                {/* Session Details */}
                {selectedSession?.id === session.id && (
                  <div className="border-t border-gray-800 bg-gray-850 p-3">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-gray-400" />
                        <span className="text-sm text-gray-400">
                          Commands ({filteredCommands.length})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {onReconnect && session.status !== 'active' && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onReconnect(session.server_id);
                            }}
                            className="text-xs px-2 py-1 bg-blue-600 hover:bg-blue-700 rounded flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Reconnect
                          </button>
                        )}
                        <div className="relative">
                          <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-gray-500" />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filter commands..."
                            className="w-40 bg-gray-800 border border-gray-700 rounded pl-7 pr-2 py-1 text-xs focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>
                    </div>

                    {loadingCommands ? (
                      <div className="flex items-center justify-center py-4">
                        <Loader2 className="w-4 h-4 animate-spin text-gray-500" />
                      </div>
                    ) : filteredCommands.length === 0 ? (
                      <div className="text-center py-4 text-gray-500 text-sm">
                        {sessionCommands.length === 0 ? 'No commands recorded' : 'No matching commands'}
                      </div>
                    ) : (
                      <div className="max-h-60 overflow-y-auto space-y-1">
                        {filteredCommands.map((cmd, idx) => (
                          <div
                            key={cmd.id || idx}
                            className="flex items-start gap-2 text-xs font-mono bg-gray-900 rounded p-2 hover:bg-gray-800"
                          >
                            <span className="text-gray-600 flex-shrink-0">
                              {new Date(cmd.ts).toLocaleTimeString()}
                            </span>
                            <span className="text-green-400 flex-1 break-all">
                              {cmd.command_masked}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-700 bg-gray-800">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="text-xs px-3 py-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed rounded"
          >
            Previous
          </button>
          <span className="text-xs text-gray-500">
            Page {page} of {totalPages}
          </span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="text-xs px-3 py-1 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed rounded"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
