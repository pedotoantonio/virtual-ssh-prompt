/**
 * Dashboard Page
 */

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { serversApi, sessionsApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import {
  Server,
  Terminal,
  Clock,
  Activity,
  ArrowRight,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Server as ServerType, SSHSession } from '@/types';

export default function DashboardPage() {
  const { user } = useAuth();

  const { data: serversData, isLoading: serversLoading } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const { data: sessionsData, isLoading: sessionsLoading } = useQuery({
    queryKey: ['sessions', 'recent'],
    queryFn: () => sessionsApi.list({ limit: 5 }),
  });

  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ['sessions', 'stats'],
    queryFn: () => sessionsApi.stats(),
  });

  const servers = serversData?.servers || [];
  const sessions = sessionsData?.sessions || [];
  const stats = statsData || {};

  return (
    <div className="p-6 space-y-6">
      {/* Welcome Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">
            Welcome back, {user?.email?.split('@')[0]}
          </h2>
          <p className="text-gray-400 mt-1">
            Here's an overview of your SSH infrastructure
          </p>
        </div>
        <Link
          to="/terminal"
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg flex items-center gap-2 transition-colors"
        >
          <Terminal className="w-5 h-5" />
          <span>New Terminal</span>
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          icon={Server}
          label="Total Servers"
          value={servers.length}
          loading={serversLoading}
          color="cyan"
        />
        <StatsCard
          icon={Activity}
          label="Active Sessions"
          value={stats.activeSessions || 0}
          loading={statsLoading}
          color="green"
        />
        <StatsCard
          icon={Clock}
          label="Sessions Today"
          value={stats.sessionsToday || 0}
          loading={statsLoading}
          color="blue"
        />
        <StatsCard
          icon={Terminal}
          label="Commands Today"
          value={stats.commandsToday || 0}
          loading={statsLoading}
          color="purple"
        />
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Servers List */}
        <div className="bg-gray-800 rounded-xl border border-gray-700">
          <div className="p-4 border-b border-gray-700 flex items-center justify-between">
            <h3 className="font-semibold text-white">Your Servers</h3>
            <Link
              to="/servers"
              className="text-sm text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="divide-y divide-gray-700">
            {serversLoading ? (
              <div className="p-8 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-cyan-500 mx-auto"></div>
              </div>
            ) : servers.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <Server className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No servers configured</p>
                <Link
                  to="/servers"
                  className="text-cyan-400 hover:text-cyan-300 text-sm mt-2 inline-block"
                >
                  Add your first server
                </Link>
              </div>
            ) : (
              servers.slice(0, 5).map((server: ServerType) => (
                <ServerRow key={server.id} server={server} />
              ))
            )}
          </div>
        </div>

        {/* Recent Sessions */}
        <div className="bg-gray-800 rounded-xl border border-gray-700">
          <div className="p-4 border-b border-gray-700 flex items-center justify-between">
            <h3 className="font-semibold text-white">Recent Sessions</h3>
            <Link
              to="/logs"
              className="text-sm text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              View all <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="divide-y divide-gray-700">
            {sessionsLoading ? (
              <div className="p-8 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-cyan-500 mx-auto"></div>
              </div>
            ) : sessions.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                <Clock className="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No recent sessions</p>
              </div>
            ) : (
              sessions.map((session: SSHSession) => (
                <SessionRow key={session.id} session={session} />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface StatsCardProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  loading: boolean;
  color: 'cyan' | 'green' | 'blue' | 'purple';
}

function StatsCard({ icon: Icon, label, value, loading, color }: StatsCardProps) {
  const colors = {
    cyan: 'bg-cyan-500/10 text-cyan-400',
    green: 'bg-green-500/10 text-green-400',
    blue: 'bg-blue-500/10 text-blue-400',
    purple: 'bg-purple-500/10 text-purple-400',
  };

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 p-5">
      <div className="flex items-center gap-4">
        <div className={`p-3 rounded-lg ${colors[color]}`}>
          <Icon className="w-6 h-6" />
        </div>
        <div>
          <p className="text-gray-400 text-sm">{label}</p>
          {loading ? (
            <div className="h-8 w-16 bg-gray-700 rounded animate-pulse mt-1"></div>
          ) : (
            <p className="text-2xl font-bold text-white">{value}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function ServerRow({ server }: { server: ServerType }) {
  return (
    <Link
      to={`/terminal/${server.id}`}
      className="flex items-center gap-4 p-4 hover:bg-gray-700/50 transition-colors"
    >
      <div className="p-2 bg-gray-700 rounded-lg">
        <Server className="w-5 h-5 text-cyan-400" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-white truncate">{server.name}</p>
        <p className="text-sm text-gray-400 truncate">
          {server.username}@{server.host}:{server.port}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {server.tags?.slice(0, 2).map((tag) => (
          <span
            key={tag}
            className="px-2 py-0.5 bg-gray-700 text-gray-300 text-xs rounded"
          >
            {tag}
          </span>
        ))}
      </div>
    </Link>
  );
}

function SessionRow({ session }: { session: SSHSession }) {
  const isActive = session.status === 'active';
  const startedAt = new Date(session.started_at);
  const timeAgo = getTimeAgo(startedAt);

  return (
    <div className="flex items-center gap-4 p-4">
      <div className={`p-2 rounded-lg ${isActive ? 'bg-green-500/10' : 'bg-gray-700'}`}>
        {isActive ? (
          <Wifi className="w-5 h-5 text-green-400" />
        ) : (
          <WifiOff className="w-5 h-5 text-gray-400" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-white truncate">
          {session.server_name || 'Unknown Server'}
        </p>
        <p className="text-sm text-gray-400">
          {session.user_email} • {timeAgo}
        </p>
      </div>
      <span
        className={`px-2 py-0.5 text-xs rounded ${
          isActive
            ? 'bg-green-500/10 text-green-400'
            : session.status === 'error'
            ? 'bg-red-500/10 text-red-400'
            : 'bg-gray-700 text-gray-400'
        }`}
      >
        {session.status}
      </span>
    </div>
  );
}

function getTimeAgo(date: Date): string {
  const seconds = Math.floor((new Date().getTime() - date.getTime()) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
