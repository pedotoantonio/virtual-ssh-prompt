/**
 * Logs / Audit Page
 */

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { sessionsApi, serversApi } from '@/lib/api';
import {
  ScrollText,
  Calendar,
  User,
  Clock,
  Terminal,
  ChevronDown,
  ChevronUp,
  Filter,
  RefreshCw,
} from 'lucide-react';
import type { SSHSession, AuditCommand } from '@/types';

export default function LogsPage() {
  const [page, setPage] = useState(1);
  const [serverId, setServerId] = useState<number | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });
  const [expandedSession, setExpandedSession] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const { data: serversData } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const servers = serversData?.servers || [];

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['sessions', { page, serverId, status, ...dateRange }],
    queryFn: () =>
      sessionsApi.list({
        page,
        limit: 20,
        serverId,
        status,
        from: dateRange.from || undefined,
        to: dateRange.to || undefined,
      }),
  });

  const sessions = data?.sessions || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, total: 0 };

  const handleClearFilters = () => {
    setServerId(undefined);
    setStatus(undefined);
    setDateRange({ from: '', to: '' });
    setPage(1);
  };

  const hasActiveFilters = serverId || status || dateRange.from || dateRange.to;

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Audit Logs</h2>
          <p className="text-gray-400 mt-1">
            View session history and command logs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded-lg flex items-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`px-3 py-2 rounded-lg flex items-center gap-2 transition-colors ${
              showFilters || hasActiveFilters
                ? 'bg-cyan-600 text-white'
                : 'bg-gray-800 hover:bg-gray-700 text-gray-300'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filters
            {hasActiveFilters && (
              <span className="w-2 h-2 bg-white rounded-full" />
            )}
          </button>
        </div>
      </div>

      {/* Filters Panel */}
      {showFilters && (
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Server Filter */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">
                Server
              </label>
              <select
                value={serverId || ''}
                onChange={(e) => {
                  setServerId(e.target.value ? parseInt(e.target.value) : undefined);
                  setPage(1);
                }}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="">All Servers</option>
                {servers.map((s: any) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">
                Status
              </label>
              <select
                value={status || ''}
                onChange={(e) => {
                  setStatus(e.target.value || undefined);
                  setPage(1);
                }}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="">All Status</option>
                <option value="active">Active</option>
                <option value="closed">Closed</option>
                <option value="error">Error</option>
                <option value="timeout">Timeout</option>
              </select>
            </div>

            {/* From Date */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">
                From
              </label>
              <input
                type="datetime-local"
                value={dateRange.from}
                onChange={(e) => {
                  setDateRange({ ...dateRange, from: e.target.value });
                  setPage(1);
                }}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            {/* To Date */}
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1.5">
                To
              </label>
              <input
                type="datetime-local"
                value={dateRange.to}
                onChange={(e) => {
                  setDateRange({ ...dateRange, to: e.target.value });
                  setPage(1);
                }}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {hasActiveFilters && (
            <div className="mt-4 flex justify-end">
              <button
                onClick={handleClearFilters}
                className="text-sm text-cyan-400 hover:text-cyan-300"
              >
                Clear all filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stats Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gray-800 rounded-xl border border-gray-700 p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/10 rounded-lg">
              <ScrollText className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <p className="text-sm text-gray-400">Total Sessions</p>
              <p className="text-xl font-semibold text-white">{pagination.total}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Sessions List */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-500"></div>
        </div>
      ) : sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-gray-500">
          <ScrollText className="w-16 h-16 mb-4 opacity-50" />
          <p className="text-lg">No sessions found</p>
          {hasActiveFilters && (
            <button
              onClick={handleClearFilters}
              className="mt-4 text-cyan-400 hover:text-cyan-300"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((session: SSHSession) => (
            <SessionCard
              key={session.id}
              session={session}
              isExpanded={expandedSession === session.id}
              onToggle={() =>
                setExpandedSession(expandedSession === session.id ? null : session.id)
              }
            />
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-400">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed text-gray-300 rounded-lg transition-colors"
            >
              Previous
            </button>
            <button
              onClick={() => setPage(page + 1)}
              disabled={page >= pagination.totalPages}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed text-gray-300 rounded-lg transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface SessionCardProps {
  session: SSHSession;
  isExpanded: boolean;
  onToggle: () => void;
}

function SessionCard({ session, isExpanded, onToggle }: SessionCardProps) {
  const { data: detailData, isLoading } = useQuery({
    queryKey: ['session', session.id],
    queryFn: () => sessionsApi.get(session.id),
    enabled: isExpanded,
  });

  const commands = detailData?.commands || [];

  const statusColors = {
    active: 'bg-green-500/10 text-green-400 border-green-500/30',
    closed: 'bg-gray-500/10 text-gray-400 border-gray-500/30',
    error: 'bg-red-500/10 text-red-400 border-red-500/30',
    timeout: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30',
  };

  const startedAt = new Date(session.started_at);
  const endedAt = session.ended_at ? new Date(session.ended_at) : null;
  const duration = endedAt
    ? formatDuration(endedAt.getTime() - startedAt.getTime())
    : 'Active';

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700">
      {/* Session Header */}
      <button
        onClick={onToggle}
        className="w-full p-4 flex items-center gap-4 hover:bg-gray-700/50 transition-colors"
      >
        <div className="p-2 bg-gray-700 rounded-lg">
          <Terminal className="w-5 h-5 text-cyan-400" />
        </div>

        <div className="flex-1 min-w-0 text-left">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-white">
              {session.server_name || 'Unknown Server'}
            </span>
            <span
              className={`px-2 py-0.5 text-xs rounded border ${
                statusColors[session.status] || statusColors.closed
              }`}
            >
              {session.status}
            </span>
          </div>
          <div className="flex items-center gap-4 mt-1 text-sm text-gray-400">
            <span className="flex items-center gap-1">
              <User className="w-3.5 h-3.5" />
              {session.user_email}
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {duration}
            </span>
            <span className="flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              {startedAt.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500 font-mono truncate max-w-[100px]">
            {session.id.slice(0, 8)}
          </span>
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-gray-400" />
          ) : (
            <ChevronDown className="w-5 h-5 text-gray-400" />
          )}
        </div>
      </button>

      {/* Commands List */}
      {isExpanded && (
        <div className="border-t border-gray-700">
          {isLoading ? (
            <div className="p-8 text-center">
              <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-cyan-500 mx-auto"></div>
            </div>
          ) : commands.length === 0 ? (
            <div className="p-8 text-center text-gray-500 text-sm">
              No commands recorded
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full">
                <thead className="bg-gray-850 sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Time
                    </th>
                    <th className="px-4 py-2 text-left text-xs font-medium text-gray-400 uppercase tracking-wider">
                      Command
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-700/50">
                  {commands.map((cmd: AuditCommand) => (
                    <tr key={cmd.id} className="hover:bg-gray-700/30">
                      <td className="px-4 py-2 whitespace-nowrap text-sm text-gray-400">
                        {new Date(cmd.ts).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-2 text-sm">
                        <code className="text-cyan-300 font-mono break-all">
                          {cmd.command_masked}
                        </code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  }
  return `${seconds}s`;
}
