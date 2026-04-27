/**
 * Servers Management Page
 */

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { serversApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import toast from 'react-hot-toast';
import {
  Server,
  Plus,
  Search,
  Terminal,
  Edit,
  Trash2,
  Tag,
  Key,
  Lock,
  ExternalLink,
  MoreVertical,
  X,
  Eye,
  EyeOff,
  Star,
} from 'lucide-react';
import type { Server as ServerType, ServerFormData } from '@/types';

export default function ServersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingServer, setEditingServer] = useState<ServerType | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const servers = data?.servers || [];

  // Handle edit parameter from URL
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (editId && servers.length > 0) {
      const serverToEdit = servers.find((s: ServerType) => s.id === parseInt(editId));
      if (serverToEdit) {
        setEditingServer(serverToEdit);
        setShowModal(true);
        // Clear the URL parameter
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, servers, setSearchParams]);

  // Extract unique tags
  const allTags = Array.from(
    new Set(servers.flatMap((s: ServerType) => s.tags || []))
  ).sort();

  // Filter servers
  const filteredServers = servers.filter((server: ServerType) => {
    const matchesSearch =
      !searchQuery ||
      server.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      server.host.toLowerCase().includes(searchQuery.toLowerCase()) ||
      server.username.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTag = !selectedTag || server.tags?.includes(selectedTag);
    const matchesFavorite = !showFavoritesOnly || server.is_favorite;

    return matchesSearch && matchesTag && matchesFavorite;
  });

  // Favorite toggle mutation
  const favoriteMutation = useMutation({
    mutationFn: (id: number) => serversApi.toggleFavorite(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to update favorite');
    },
  });

  const handleToggleFavorite = (serverId: number) => {
    favoriteMutation.mutate(serverId);
  };

  const deleteMutation = useMutation({
    mutationFn: (id: number) => serversApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['servers'] });
      toast.success('Server deleted');
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to delete server');
    },
  });

  const handleDelete = (server: ServerType) => {
    if (confirm(`Delete server "${server.name}"?`)) {
      deleteMutation.mutate(server.id);
    }
  };

  const handleEdit = (server: ServerType) => {
    setEditingServer(server);
    setShowModal(true);
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingServer(null);
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Servers</h2>
          <p className="text-gray-400 mt-1">
            Manage your SSH server connections
          </p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg flex items-center gap-2 transition-colors"
          >
            <Plus className="w-5 h-5" />
            <span>Add Server</span>
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search servers..."
            className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
          />
        </div>

        {/* Favorites Filter */}
        <button
          onClick={() => setShowFavoritesOnly(!showFavoritesOnly)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${
            showFavoritesOnly
              ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
              : 'bg-gray-800 text-gray-400 hover:bg-gray-700 border border-transparent'
          }`}
        >
          <Star className={`w-4 h-4 ${showFavoritesOnly ? 'fill-current' : ''}`} />
          <span className="text-sm">Favorites</span>
        </button>

        {allTags.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <Tag className="w-4 h-4 text-gray-400" />
            {allTags.map((tag) => (
              <button
                key={tag}
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={`px-3 py-1 text-sm rounded-full transition-colors ${
                  selectedTag === tag
                    ? 'bg-cyan-600 text-white'
                    : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Servers Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-500"></div>
        </div>
      ) : filteredServers.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-gray-500">
          <Server className="w-16 h-16 mb-4 opacity-50" />
          <p className="text-lg">No servers found</p>
          {user?.role === 'admin' && (
            <button
              onClick={() => setShowModal(true)}
              className="mt-4 text-cyan-400 hover:text-cyan-300"
            >
              Add your first server
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredServers.map((server: ServerType) => (
            <ServerCard
              key={server.id}
              server={server}
              isAdmin={user?.role === 'admin'}
              onEdit={() => handleEdit(server)}
              onDelete={() => handleDelete(server)}
              onToggleFavorite={() => handleToggleFavorite(server.id)}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <ServerModal
          server={editingServer}
          servers={servers}
          onClose={handleCloseModal}
        />
      )}
    </div>
  );
}

interface ServerCardProps {
  server: ServerType;
  isAdmin: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onToggleFavorite: () => void;
}

function ServerCard({ server, isAdmin, onEdit, onDelete, onToggleFavorite }: ServerCardProps) {
  const [showMenu, setShowMenu] = useState(false);

  return (
    <div className={`bg-gray-800 rounded-xl border transition-colors ${
      server.is_favorite
        ? 'border-yellow-500/30 hover:border-yellow-500/50'
        : 'border-gray-700 hover:border-gray-600'
    }`}>
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${
              server.is_favorite ? 'bg-yellow-500/10' : 'bg-cyan-500/10'
            }`}>
              <Server className={`w-6 h-6 ${
                server.is_favorite ? 'text-yellow-400' : 'text-cyan-400'
              }`} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-white">{server.name}</h3>
                {server.is_favorite && (
                  <Star className="w-4 h-4 text-yellow-400 fill-current" />
                )}
              </div>
              <p className="text-sm text-gray-400">
                {server.username}@{server.host}:{server.port}
              </p>
            </div>
          </div>

          {isAdmin && (
            <div className="relative">
              <button
                onClick={() => setShowMenu(!showMenu)}
                className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {showMenu && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setShowMenu(false)}
                  />
                  <div className="absolute right-0 mt-1 w-40 bg-gray-800 rounded-lg shadow-xl border border-gray-700 z-20">
                    <button
                      onClick={() => {
                        setShowMenu(false);
                        onToggleFavorite();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-yellow-400 hover:bg-gray-700 transition-colors"
                    >
                      <Star className={`w-4 h-4 ${server.is_favorite ? 'fill-current' : ''}`} />
                      {server.is_favorite ? 'Remove Favorite' : 'Add Favorite'}
                    </button>
                    <button
                      onClick={() => {
                        setShowMenu(false);
                        onEdit();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 transition-colors"
                    >
                      <Edit className="w-4 h-4" />
                      Edit
                    </button>
                    <button
                      onClick={() => {
                        setShowMenu(false);
                        onDelete();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-gray-700 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Tags */}
        {server.tags && server.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {server.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 bg-gray-700 text-gray-300 text-xs rounded"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Info */}
        <div className="flex items-center gap-4 mt-4 text-xs text-gray-500">
          <div className="flex items-center gap-1">
            {server.credential_type === 'key' ? (
              <>
                <Key className="w-3.5 h-3.5" />
                <span>SSH Key</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Password</span>
              </>
            )}
          </div>
          {server.jump_host_name && (
            <div className="flex items-center gap-1">
              <ExternalLink className="w-3.5 h-3.5" />
              <span>via {server.jump_host_name}</span>
            </div>
          )}
        </div>

        {/* Note */}
        {server.note && (
          <p className="mt-3 text-sm text-gray-400 line-clamp-2">{server.note}</p>
        )}
      </div>

      {/* Actions */}
      <div className="px-5 py-3 border-t border-gray-700 flex justify-end">
        <Link
          to={`/terminal/${server.id}`}
          className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white text-sm rounded-lg flex items-center gap-1.5 transition-colors"
        >
          <Terminal className="w-4 h-4" />
          Connect
        </Link>
      </div>
    </div>
  );
}

interface ServerModalProps {
  server: ServerType | null;
  servers: ServerType[];
  onClose: () => void;
}

function ServerModal({ server, servers, onClose }: ServerModalProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<ServerFormData>({
    name: server?.name || '',
    host: server?.host || '',
    port: server?.port || 22,
    username: server?.username || '',
    tags: server?.tags || [],
    note: server?.note || '',
    base_directory: server?.base_directory || '',
    jump_host_id: server?.jump_host_id || null,
    credential_type: server?.credential_type || 'key',
    credential_value: '',
    passphrase: '',
  });
  const [tagInput, setTagInput] = useState('');
  const [showCredential, setShowCredential] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Update form data when server changes
  useEffect(() => {
    if (server) {
      setFormData({
        name: server.name || '',
        host: server.host || '',
        port: server.port || 22,
        username: server.username || '',
        tags: server.tags || [],
        note: server.note || '',
        base_directory: server.base_directory || '',
        jump_host_id: server.jump_host_id || null,
        credential_type: server.credential_type || 'key',
        credential_value: '',
        passphrase: '',
      });
    }
  }, [server]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (server) {
        await serversApi.update(server.id, formData);
        toast.success('Server updated');
      } else {
        await serversApi.create(formData);
        toast.success('Server created');
      }
      queryClient.invalidateQueries({ queryKey: ['servers'] });
      onClose();
    } catch (error: any) {
      toast.error(error.message || 'Failed to save server');
    } finally {
      setIsSubmitting(false);
    }
  };

  const addTag = () => {
    const tag = tagInput.trim();
    if (tag && !formData.tags.includes(tag)) {
      setFormData({ ...formData, tags: [...formData.tags, tag] });
      setTagInput('');
    }
  };

  const removeTag = (tag: string) => {
    setFormData({ ...formData, tags: formData.tags.filter((t) => t !== tag) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-lg bg-gray-800 rounded-xl shadow-2xl border border-gray-700 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h3 className="text-lg font-semibold text-white">
            {server ? 'Edit Server' : 'Add Server'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Name */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Name *
            </label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Production Server"
            />
          </div>

          {/* Host & Port */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Host *
              </label>
              <input
                type="text"
                value={formData.host}
                onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                required
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                placeholder="192.168.1.100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Port
              </label>
              <input
                type="number"
                value={formData.port}
                onChange={(e) => setFormData({ ...formData, port: parseInt(e.target.value) || 22 })}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          {/* Username */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Username *
            </label>
            <input
              type="text"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              required
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="root"
            />
          </div>

          {/* Credential Type */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Authentication
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="credential_type"
                  value="key"
                  checked={formData.credential_type === 'key'}
                  onChange={() => setFormData({ ...formData, credential_type: 'key' })}
                  className="w-4 h-4 text-cyan-600 bg-gray-900 border-gray-600 focus:ring-cyan-500"
                />
                <Key className="w-4 h-4 text-gray-400" />
                <span className="text-sm text-gray-300">SSH Key</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="credential_type"
                  value="password"
                  checked={formData.credential_type === 'password'}
                  onChange={() => setFormData({ ...formData, credential_type: 'password' })}
                  className="w-4 h-4 text-cyan-600 bg-gray-900 border-gray-600 focus:ring-cyan-500"
                />
                <Lock className="w-4 h-4 text-gray-400" />
                <span className="text-sm text-gray-300">Password</span>
              </label>
            </div>
          </div>

          {/* Credential Value */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              {formData.credential_type === 'key' ? 'Private Key' : 'Password'}
              {!server && ' *'}
            </label>
            <div className="relative">
              {formData.credential_type === 'key' ? (
                <textarea
                  value={formData.credential_value}
                  onChange={(e) => setFormData({ ...formData, credential_value: e.target.value })}
                  required={!server}
                  rows={4}
                  className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono text-sm"
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                />
              ) : (
                <div className="relative">
                  <input
                    type={showCredential ? 'text' : 'password'}
                    value={formData.credential_value}
                    onChange={(e) => setFormData({ ...formData, credential_value: e.target.value })}
                    required={!server}
                    className="w-full px-3 py-2 pr-10 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCredential(!showCredential)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-300"
                  >
                    {showCredential ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              )}
            </div>
            {server && (
              <p className="mt-1 text-xs text-gray-500">
                Leave empty to keep existing credential
              </p>
            )}
          </div>

          {/* Passphrase (for key) */}
          {formData.credential_type === 'key' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Passphrase (optional)
              </label>
              <input
                type="password"
                value={formData.passphrase}
                onChange={(e) => setFormData({ ...formData, passphrase: e.target.value })}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                placeholder="Key passphrase"
              />
            </div>
          )}

          {/* Jump Host */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Jump Host (optional)
            </label>
            <select
              value={formData.jump_host_id || ''}
              onChange={(e) =>
                setFormData({
                  ...formData,
                  jump_host_id: e.target.value ? parseInt(e.target.value) : null,
                })
              }
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            >
              <option value="">None (direct connection)</option>
              {servers
                .filter((s) => s.id !== server?.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.host})
                  </option>
                ))}
            </select>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Tags
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {formData.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 bg-gray-700 text-gray-300 text-xs rounded flex items-center gap-1"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="text-gray-400 hover:text-white"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
                className="flex-1 px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                placeholder="Add tag..."
              />
              <button
                type="button"
                onClick={addTag}
                className="px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
              >
                Add
              </button>
            </div>
          </div>

          {/* Base Directory */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Base Directory (optional)
            </label>
            <input
              type="text"
              value={formData.base_directory}
              onChange={(e) => setFormData({ ...formData, base_directory: e.target.value })}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="/home/user"
            />
            <p className="mt-1 text-xs text-gray-500">
              Restrict SFTP access to this directory
            </p>
          </div>

          {/* Note */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Note (optional)
            </label>
            <textarea
              value={formData.note}
              onChange={(e) => setFormData({ ...formData, note: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              placeholder="Server notes..."
            />
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-4 border-t border-gray-700">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-300 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-800 disabled:cursor-not-allowed text-white rounded-lg transition-colors flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Saving...
                </>
              ) : (
                <>{server ? 'Update' : 'Create'} Server</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
