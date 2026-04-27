/**
 * Tunnels Page - SSH Port Forwarding Management
 */

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  ArrowLeftRight,
  ArrowRight,
  Globe,
  Play,
  Square,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  Activity,
  Server,
  X,
  Loader2,
  AlertCircle,
  CheckCircle,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { tunnelsApi, serversApi, TunnelData, TunnelCreateData } from '@/lib/api';

// Tunnel type icons and labels
const tunnelTypeInfo = {
  local: {
    icon: ArrowRight,
    label: 'Local Forward',
    description: 'Forward local port to remote host (-L)',
    color: 'text-blue-400',
    bg: 'bg-blue-500/20',
  },
  remote: {
    icon: ArrowLeftRight,
    label: 'Remote Forward',
    description: 'Forward remote port to local host (-R)',
    color: 'text-purple-400',
    bg: 'bg-purple-500/20',
  },
  dynamic: {
    icon: Globe,
    label: 'Dynamic SOCKS',
    description: 'SOCKS5 proxy (-D)',
    color: 'text-green-400',
    bg: 'bg-green-500/20',
  },
};

// Status badge component
function StatusBadge({ status, running }: { status?: string; running?: boolean }) {
  if (!running) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-gray-700 text-gray-300">
        <WifiOff className="w-3 h-3" />
        Stopped
      </span>
    );
  }

  const statusConfig: Record<string, { icon: React.ElementType; color: string; bg: string }> = {
    starting: { icon: Loader2, color: 'text-yellow-400', bg: 'bg-yellow-500/20' },
    active: { icon: CheckCircle, color: 'text-green-400', bg: 'bg-green-500/20' },
    error: { icon: AlertCircle, color: 'text-red-400', bg: 'bg-red-500/20' },
    closed: { icon: WifiOff, color: 'text-gray-400', bg: 'bg-gray-500/20' },
  };

  const config = statusConfig[status || 'closed'] || statusConfig.closed;
  const Icon = config.icon;

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${config.bg} ${config.color}`}>
      <Icon className={`w-3 h-3 ${status === 'starting' ? 'animate-spin' : ''}`} />
      {status === 'starting' ? 'Starting...' : status === 'active' ? 'Active' : status === 'error' ? 'Error' : 'Closed'}
    </span>
  );
}

// Format bytes
function formatBytes(bytes?: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let value = bytes;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(1)} ${units[i]}`;
}

// Tunnel card component
function TunnelCard({
  tunnel,
  onEdit,
  onDelete,
  onStart,
  onStop,
  isStarting,
  isStopping,
}: {
  tunnel: TunnelData;
  onEdit: () => void;
  onDelete: () => void;
  onStart: () => void;
  onStop: () => void;
  isStarting: boolean;
  isStopping: boolean;
}) {
  const typeInfo = tunnelTypeInfo[tunnel.tunnel_type];
  const TypeIcon = typeInfo.icon;

  return (
    <div className="bg-gray-800 border border-gray-700 rounded-lg p-4 hover:border-gray-600 transition-colors">
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${typeInfo.bg}`}>
            <TypeIcon className={`w-5 h-5 ${typeInfo.color}`} />
          </div>
          <div>
            <h3 className="font-medium text-white">{tunnel.name}</h3>
            <p className="text-sm text-gray-400">{typeInfo.label}</p>
          </div>
        </div>
        <StatusBadge status={tunnel.status} running={tunnel.running} />
      </div>

      {/* Connection details */}
      <div className="bg-gray-900/50 rounded-lg p-3 mb-3 font-mono text-sm">
        {tunnel.tunnel_type === 'local' && (
          <div className="flex items-center gap-2 text-gray-300">
            <span className="text-cyan-400">{tunnel.local_host}:{tunnel.local_port}</span>
            <ArrowRight className="w-4 h-4 text-gray-500" />
            <span className="text-green-400">{tunnel.remote_host}:{tunnel.remote_port}</span>
          </div>
        )}
        {tunnel.tunnel_type === 'remote' && (
          <div className="flex items-center gap-2 text-gray-300">
            <span className="text-purple-400">remote:{tunnel.remote_port}</span>
            <ArrowRight className="w-4 h-4 text-gray-500" />
            <span className="text-cyan-400">{tunnel.local_host}:{tunnel.local_port}</span>
          </div>
        )}
        {tunnel.tunnel_type === 'dynamic' && (
          <div className="text-green-400">
            SOCKS5 @ {tunnel.local_host}:{tunnel.local_port}
          </div>
        )}
      </div>

      {/* Server info */}
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
        <Server className="w-4 h-4" />
        <span>{tunnel.server_name || 'Unknown'}</span>
        <span className="text-gray-600">({tunnel.server_host})</span>
      </div>

      {/* Stats (when running) */}
      {tunnel.running && tunnel.status === 'active' && (
        <div className="flex items-center gap-4 text-xs text-gray-500 mb-3">
          <div className="flex items-center gap-1">
            <Activity className="w-3 h-3" />
            <span>{tunnel.activeConnections || 0} connections</span>
          </div>
          <div>
            <span className="text-green-500">{formatBytes(tunnel.bytesSent)}</span>
            <span className="mx-1">/</span>
            <span className="text-blue-500">{formatBytes(tunnel.bytesReceived)}</span>
          </div>
        </div>
      )}

      {/* Tags */}
      {tunnel.tags && tunnel.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {tunnel.tags.map((tag) => (
            <span key={tag} className="px-2 py-0.5 bg-gray-700 text-gray-300 text-xs rounded">
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between pt-3 border-t border-gray-700">
        <div className="flex items-center gap-2">
          {tunnel.running ? (
            <button
              onClick={onStop}
              disabled={isStopping}
              className="flex items-center gap-1 px-3 py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-400 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              {isStopping ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Square className="w-4 h-4" />
              )}
              Stop
            </button>
          ) : (
            <button
              onClick={onStart}
              disabled={isStarting}
              className="flex items-center gap-1 px-3 py-1.5 bg-green-600/20 hover:bg-green-600/30 text-green-400 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
            >
              {isStarting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              Start
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onEdit}
            disabled={tunnel.running}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            title={tunnel.running ? 'Stop tunnel to edit' : 'Edit tunnel'}
          >
            <Pencil className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            disabled={tunnel.running}
            className="p-2 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            title={tunnel.running ? 'Stop tunnel to delete' : 'Delete tunnel'}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// Tunnel form modal
function TunnelFormModal({
  tunnel,
  servers,
  onSave,
  onClose,
  isSaving,
}: {
  tunnel?: TunnelData;
  servers: any[];
  onSave: (data: TunnelCreateData) => void;
  onClose: () => void;
  isSaving: boolean;
}) {
  const [formData, setFormData] = useState<TunnelCreateData>({
    name: tunnel?.name || '',
    description: tunnel?.description || '',
    server_id: tunnel?.server_id || (servers[0]?.id || 0),
    tunnel_type: tunnel?.tunnel_type || 'local',
    local_host: tunnel?.local_host || '127.0.0.1',
    local_port: tunnel?.local_port || 8080,
    remote_host: tunnel?.remote_host || '',
    remote_port: tunnel?.remote_port || 80,
    auto_start: tunnel?.auto_start || false,
    auto_reconnect: tunnel?.auto_reconnect ?? true,
    keep_alive: tunnel?.keep_alive ?? true,
    tags: tunnel?.tags || [],
  });

  const [tagInput, setTagInput] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  const addTag = () => {
    if (tagInput.trim() && !formData.tags?.includes(tagInput.trim())) {
      setFormData({ ...formData, tags: [...(formData.tags || []), tagInput.trim()] });
      setTagInput('');
    }
  };

  const removeTag = (tag: string) => {
    setFormData({ ...formData, tags: formData.tags?.filter((t) => t !== tag) });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-xl border border-gray-700 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h2 className="text-lg font-semibold text-white">
            {tunnel ? 'Edit Tunnel' : 'Create Tunnel'}
          </h2>
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              placeholder="My Tunnel"
              required
            />
          </div>

          {/* Server */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Server</label>
            <select
              value={formData.server_id}
              onChange={(e) => setFormData({ ...formData, server_id: parseInt(e.target.value) })}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
              required
            >
              {servers.map((server) => (
                <option key={server.id} value={server.id}>
                  {server.name} ({server.host})
                </option>
              ))}
            </select>
          </div>

          {/* Tunnel Type */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Type</label>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(tunnelTypeInfo).map(([type, info]) => {
                const Icon = info.icon;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setFormData({ ...formData, tunnel_type: type as any })}
                    className={`p-3 rounded-lg border ${
                      formData.tunnel_type === type
                        ? 'border-cyan-500 bg-cyan-500/10'
                        : 'border-gray-700 hover:border-gray-600'
                    } transition-colors`}
                  >
                    <Icon className={`w-5 h-5 mx-auto mb-1 ${info.color}`} />
                    <div className="text-xs text-gray-300">{info.label}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Local Port */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Local Host</label>
              <input
                type="text"
                value={formData.local_host}
                onChange={(e) => setFormData({ ...formData, local_host: e.target.value })}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                placeholder="127.0.0.1"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Local Port</label>
              <input
                type="number"
                value={formData.local_port}
                onChange={(e) => setFormData({ ...formData, local_port: parseInt(e.target.value) })}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                min={1}
                max={65535}
                required
              />
            </div>
          </div>

          {/* Remote (for local and remote forwards) */}
          {formData.tunnel_type !== 'dynamic' && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">
                  {formData.tunnel_type === 'local' ? 'Remote Host' : 'Bind Address'}
                </label>
                <input
                  type="text"
                  value={formData.remote_host || ''}
                  onChange={(e) => setFormData({ ...formData, remote_host: e.target.value })}
                  className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                  placeholder={formData.tunnel_type === 'local' ? 'localhost' : '0.0.0.0'}
                  required={formData.tunnel_type === 'local'}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-1">Remote Port</label>
                <input
                  type="number"
                  value={formData.remote_port || ''}
                  onChange={(e) => setFormData({ ...formData, remote_port: parseInt(e.target.value) })}
                  className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                  min={1}
                  max={65535}
                  required
                />
              </div>
            </div>
          )}

          {/* Options */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.auto_start}
                onChange={(e) => setFormData({ ...formData, auto_start: e.target.checked })}
                className="w-4 h-4 rounded border-gray-700 bg-gray-900 text-cyan-500 focus:ring-cyan-500"
              />
              <span className="text-sm text-gray-300">Auto-start with session</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.auto_reconnect}
                onChange={(e) => setFormData({ ...formData, auto_reconnect: e.target.checked })}
                className="w-4 h-4 rounded border-gray-700 bg-gray-900 text-cyan-500 focus:ring-cyan-500"
              />
              <span className="text-sm text-gray-300">Auto-reconnect on disconnect</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.keep_alive}
                onChange={(e) => setFormData({ ...formData, keep_alive: e.target.checked })}
                className="w-4 h-4 rounded border-gray-700 bg-gray-900 text-cyan-500 focus:ring-cyan-500"
              />
              <span className="text-sm text-gray-300">Keep alive</span>
            </label>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Tags</label>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                className="flex-1 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500"
                placeholder="Add tag..."
              />
              <button
                type="button"
                onClick={addTag}
                className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {formData.tags?.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-gray-700 text-gray-300 text-sm rounded"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="text-gray-500 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1">Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg text-white focus:outline-none focus:border-cyan-500 resize-none"
              rows={2}
              placeholder="Optional description..."
            />
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors disabled:opacity-50"
            >
              {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              {tunnel ? 'Update' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Main Tunnels Page
export default function TunnelsPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingTunnel, setEditingTunnel] = useState<TunnelData | undefined>();
  const [startingTunnels, setStartingTunnels] = useState<Set<number>>(new Set());
  const [stoppingTunnels, setStoppingTunnels] = useState<Set<number>>(new Set());

  // Fetch tunnels
  const { data: tunnels = [], isLoading, refetch } = useQuery({
    queryKey: ['tunnels'],
    queryFn: tunnelsApi.list,
    refetchInterval: 5000, // Auto-refresh every 5 seconds
  });

  // Fetch servers for form
  const { data: serversData } = useQuery({
    queryKey: ['servers'],
    queryFn: serversApi.list,
  });
  const servers = serversData?.servers || [];

  // Create tunnel mutation
  const createMutation = useMutation({
    mutationFn: tunnelsApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tunnels'] });
      toast.success('Tunnel created');
      setShowForm(false);
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to create tunnel');
    },
  });

  // Update tunnel mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<TunnelCreateData> }) =>
      tunnelsApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tunnels'] });
      toast.success('Tunnel updated');
      setShowForm(false);
      setEditingTunnel(undefined);
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update tunnel');
    },
  });

  // Delete tunnel mutation
  const deleteMutation = useMutation({
    mutationFn: tunnelsApi.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tunnels'] });
      toast.success('Tunnel deleted');
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to delete tunnel');
    },
  });

  // Start tunnel
  const handleStart = async (tunnelId: number) => {
    setStartingTunnels((prev) => new Set([...prev, tunnelId]));
    try {
      await tunnelsApi.start(tunnelId);
      toast.success('Tunnel started');
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to start tunnel');
    } finally {
      setStartingTunnels((prev) => {
        const next = new Set(prev);
        next.delete(tunnelId);
        return next;
      });
    }
  };

  // Stop tunnel
  const handleStop = async (tunnelId: number) => {
    setStoppingTunnels((prev) => new Set([...prev, tunnelId]));
    try {
      await tunnelsApi.stop(tunnelId);
      toast.success('Tunnel stopped');
      refetch();
    } catch (err: any) {
      toast.error(err.message || 'Failed to stop tunnel');
    } finally {
      setStoppingTunnels((prev) => {
        const next = new Set(prev);
        next.delete(tunnelId);
        return next;
      });
    }
  };

  // Handle save
  const handleSave = (data: TunnelCreateData) => {
    if (editingTunnel) {
      updateMutation.mutate({ id: editingTunnel.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  // Handle delete
  const handleDelete = (tunnel: TunnelData) => {
    if (confirm(`Delete tunnel "${tunnel.name}"?`)) {
      deleteMutation.mutate(tunnel.id);
    }
  };

  // Stats
  const activeTunnels = tunnels.filter((t) => t.running);
  const totalBytes = tunnels.reduce((acc, t) => acc + (t.bytesSent || 0) + (t.bytesReceived || 0), 0);

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">SSH Tunnels</h1>
          <p className="text-gray-400">Manage port forwarding and SOCKS proxies</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => refetch()}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              setEditingTunnel(undefined);
              setShowForm(true);
            }}
            className="flex items-center gap-2 px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
          >
            <Plus className="w-5 h-5" />
            New Tunnel
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/20 rounded-lg">
              <Wifi className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{tunnels.length}</p>
              <p className="text-sm text-gray-400">Total Tunnels</p>
            </div>
          </div>
        </div>
        <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-500/20 rounded-lg">
              <Activity className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{activeTunnels.length}</p>
              <p className="text-sm text-gray-400">Active</p>
            </div>
          </div>
        </div>
        <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-purple-500/20 rounded-lg">
              <ArrowLeftRight className="w-5 h-5 text-purple-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">
                {activeTunnels.reduce((acc, t) => acc + (t.activeConnections || 0), 0)}
              </p>
              <p className="text-sm text-gray-400">Connections</p>
            </div>
          </div>
        </div>
        <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-cyan-500/20 rounded-lg">
              <Globe className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{formatBytes(totalBytes)}</p>
              <p className="text-sm text-gray-400">Total Traffic</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tunnels Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />
        </div>
      ) : tunnels.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 bg-gray-800 border border-gray-700 rounded-lg">
          <Wifi className="w-12 h-12 text-gray-600 mb-4" />
          <p className="text-gray-400 mb-2">No tunnels configured</p>
          <button
            onClick={() => setShowForm(true)}
            className="flex items-center gap-2 px-4 py-2 text-cyan-400 hover:text-cyan-300"
          >
            <Plus className="w-4 h-4" />
            Create your first tunnel
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {tunnels.map((tunnel) => (
            <TunnelCard
              key={tunnel.id}
              tunnel={tunnel}
              onEdit={() => {
                setEditingTunnel(tunnel);
                setShowForm(true);
              }}
              onDelete={() => handleDelete(tunnel)}
              onStart={() => handleStart(tunnel.id)}
              onStop={() => handleStop(tunnel.id)}
              isStarting={startingTunnels.has(tunnel.id)}
              isStopping={stoppingTunnels.has(tunnel.id)}
            />
          ))}
        </div>
      )}

      {/* Form Modal */}
      {showForm && (
        <TunnelFormModal
          tunnel={editingTunnel}
          servers={servers}
          onSave={handleSave}
          onClose={() => {
            setShowForm(false);
            setEditingTunnel(undefined);
          }}
          isSaving={createMutation.isPending || updateMutation.isPending}
        />
      )}
    </div>
  );
}
