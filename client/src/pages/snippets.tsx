/**
 * Snippets Management Page
 */

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { snippetsApi, serversApi } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import toast from 'react-hot-toast';
import {
  FileCode,
  Plus,
  Search,
  Edit,
  Trash2,
  Copy,
  Play,
  Globe,
  Server,
  X,
  Code,
  Info,
} from 'lucide-react';
import type { Snippet, SnippetFormData } from '@/types';

export default function SnippetsPage() {
  useAuth(); // Ensure user is authenticated
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | 'global' | 'server'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingSnippet, setEditingSnippet] = useState<Snippet | null>(null);
  const [expandSnippet, setExpandSnippet] = useState<Snippet | null>(null);

  const { data: snippetsData, isLoading: snippetsLoading } = useQuery({
    queryKey: ['snippets'],
    queryFn: () => snippetsApi.list(),
  });

  const { data: serversData } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const snippets = snippetsData?.snippets || [];
  const servers = serversData?.servers || [];

  // Filter snippets
  const filteredSnippets = snippets.filter((snippet: Snippet) => {
    const matchesSearch =
      !searchQuery ||
      snippet.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      snippet.command_template.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesScope =
      filterScope === 'all' ||
      (filterScope === 'global' && snippet.scope === 'global') ||
      (filterScope === 'server' && snippet.scope === 'server');

    return matchesSearch && matchesScope;
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => snippetsApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['snippets'] });
      toast.success('Snippet deleted');
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to delete snippet');
    },
  });

  const handleDelete = (snippet: Snippet) => {
    if (confirm(`Delete snippet "${snippet.name}"?`)) {
      deleteMutation.mutate(snippet.id);
    }
  };

  const handleEdit = (snippet: Snippet) => {
    setEditingSnippet(snippet);
    setShowModal(true);
  };

  const handleCopy = (snippet: Snippet) => {
    navigator.clipboard.writeText(snippet.command_template);
    toast.success('Copied to clipboard');
  };

  const handleCloseModal = () => {
    setShowModal(false);
    setEditingSnippet(null);
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-white">Snippets</h2>
          <p className="text-gray-400 mt-1">
            Reusable command templates with variables
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg flex items-center gap-2 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>Add Snippet</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search snippets..."
            className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-700 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilterScope('all')}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
              filterScope === 'all'
                ? 'bg-cyan-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilterScope('global')}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors flex items-center gap-1.5 ${
              filterScope === 'global'
                ? 'bg-cyan-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            <Globe className="w-4 h-4" />
            Global
          </button>
          <button
            onClick={() => setFilterScope('server')}
            className={`px-3 py-1.5 text-sm rounded-lg transition-colors flex items-center gap-1.5 ${
              filterScope === 'server'
                ? 'bg-cyan-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            <Server className="w-4 h-4" />
            Server
          </button>
        </div>
      </div>

      {/* Info Box */}
      <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-4 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-blue-200">
          <p className="font-medium mb-1">Variable Syntax</p>
          <p className="text-blue-300">
            Use <code className="px-1 py-0.5 bg-blue-500/20 rounded">{'{{variable_name}}'}</code> for
            variables that will be prompted before execution. Example:{' '}
            <code className="px-1 py-0.5 bg-blue-500/20 rounded">{'docker logs {{container_name}} --tail 100'}</code>
          </p>
        </div>
      </div>

      {/* Snippets List */}
      {snippetsLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-cyan-500"></div>
        </div>
      ) : filteredSnippets.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-gray-500">
          <FileCode className="w-16 h-16 mb-4 opacity-50" />
          <p className="text-lg">No snippets found</p>
          <button
            onClick={() => setShowModal(true)}
            className="mt-4 text-cyan-400 hover:text-cyan-300"
          >
            Create your first snippet
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSnippets.map((snippet: Snippet) => (
            <SnippetCard
              key={snippet.id}
              snippet={snippet}
              onEdit={() => handleEdit(snippet)}
              onDelete={() => handleDelete(snippet)}
              onCopy={() => handleCopy(snippet)}
              onExpand={() => setExpandSnippet(snippet)}
            />
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <SnippetModal
          snippet={editingSnippet}
          servers={servers}
          onClose={handleCloseModal}
        />
      )}

      {/* Expand Modal */}
      {expandSnippet && (
        <ExpandSnippetModal
          snippet={expandSnippet}
          servers={servers}
          onClose={() => setExpandSnippet(null)}
        />
      )}
    </div>
  );
}

interface SnippetCardProps {
  snippet: Snippet;
  onEdit: () => void;
  onDelete: () => void;
  onCopy: () => void;
  onExpand: () => void;
}

function SnippetCard({ snippet, onEdit, onDelete, onCopy, onExpand }: SnippetCardProps) {
  // Extract variables from template
  const variables = snippet.command_template.match(/\{\{(\w+)\}\}/g) || [];
  const uniqueVars = [...new Set(variables.map((v) => v.replace(/[{}]/g, '')))];

  return (
    <div className="bg-gray-800 rounded-xl border border-gray-700 hover:border-gray-600 transition-colors">
      <div className="p-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${
              snippet.scope === 'global'
                ? 'bg-purple-500/10'
                : 'bg-cyan-500/10'
            }`}>
              {snippet.scope === 'global' ? (
                <Globe className={`w-5 h-5 text-purple-400`} />
              ) : (
                <Server className={`w-5 h-5 text-cyan-400`} />
              )}
            </div>
            <div>
              <h3 className="font-semibold text-white">{snippet.name}</h3>
              <p className="text-sm text-gray-400">
                {snippet.scope === 'global' ? 'Global' : snippet.server_name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {uniqueVars.length > 0 && (
              <button
                onClick={onExpand}
                className="p-1.5 text-gray-400 hover:text-green-400 hover:bg-gray-700 rounded transition-colors"
                title="Run with variables"
              >
                <Play className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onCopy}
              className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              title="Copy"
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              onClick={onEdit}
              className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              title="Edit"
            >
              <Edit className="w-4 h-4" />
            </button>
            <button
              onClick={onDelete}
              className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded transition-colors"
              title="Delete"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Command Template */}
        <div className="mt-3 p-3 bg-gray-900 rounded-lg">
          <code className="text-sm text-gray-300 font-mono break-all">
            {snippet.command_template}
          </code>
        </div>

        {/* Variables */}
        {uniqueVars.length > 0 && (
          <div className="mt-3 flex items-center gap-2 flex-wrap">
            <span className="text-xs text-gray-500">Variables:</span>
            {uniqueVars.map((v) => (
              <span
                key={v}
                className="px-2 py-0.5 bg-gray-700 text-cyan-400 text-xs rounded font-mono"
              >
                {v}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface SnippetModalProps {
  snippet: Snippet | null;
  servers: any[];
  onClose: () => void;
}

function SnippetModal({ snippet, servers, onClose }: SnippetModalProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<SnippetFormData>({
    name: snippet?.name || '',
    command_template: snippet?.command_template || '',
    scope: snippet?.scope || 'global',
    server_id: snippet?.server_id || null,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (snippet) {
        await snippetsApi.update(snippet.id, formData);
        toast.success('Snippet updated');
      } else {
        await snippetsApi.create(formData);
        toast.success('Snippet created');
      }
      queryClient.invalidateQueries({ queryKey: ['snippets'] });
      onClose();
    } catch (error: any) {
      toast.error(error.message || 'Failed to save snippet');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-lg bg-gray-800 rounded-xl shadow-2xl border border-gray-700">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h3 className="text-lg font-semibold text-white">
            {snippet ? 'Edit Snippet' : 'Add Snippet'}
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
              placeholder="Docker Logs"
            />
          </div>

          {/* Scope */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Scope
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  value="global"
                  checked={formData.scope === 'global'}
                  onChange={() => setFormData({ ...formData, scope: 'global', server_id: null })}
                  className="w-4 h-4 text-cyan-600 bg-gray-900 border-gray-600 focus:ring-cyan-500"
                />
                <Globe className="w-4 h-4 text-purple-400" />
                <span className="text-sm text-gray-300">Global</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  value="server"
                  checked={formData.scope === 'server'}
                  onChange={() => setFormData({ ...formData, scope: 'server' })}
                  className="w-4 h-4 text-cyan-600 bg-gray-900 border-gray-600 focus:ring-cyan-500"
                />
                <Server className="w-4 h-4 text-cyan-400" />
                <span className="text-sm text-gray-300">Server-specific</span>
              </label>
            </div>
          </div>

          {/* Server Selection */}
          {formData.scope === 'server' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Server *
              </label>
              <select
                value={formData.server_id || ''}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    server_id: e.target.value ? parseInt(e.target.value) : null,
                  })
                }
                required={formData.scope === 'server'}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="">Select a server</option>
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Command Template */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Command Template *
            </label>
            <textarea
              value={formData.command_template}
              onChange={(e) => setFormData({ ...formData, command_template: e.target.value })}
              required
              rows={4}
              className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono text-sm"
              placeholder="docker logs {{container_name}} --tail {{lines}}"
            />
            <p className="mt-1 text-xs text-gray-500">
              Use {'{{variable_name}}'} syntax for variables
            </p>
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
                <>{snippet ? 'Update' : 'Create'} Snippet</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ExpandSnippetModalProps {
  snippet: Snippet;
  servers: any[];
  onClose: () => void;
}

function ExpandSnippetModal({ snippet, servers, onClose }: ExpandSnippetModalProps) {
  // Extract variables
  const variables = snippet.command_template.match(/\{\{(\w+)\}\}/g) || [];
  const uniqueVars = [...new Set(variables.map((v) => v.replace(/[{}]/g, '')))];

  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(uniqueVars.map((v) => [v, '']))
  );
  const [serverId, setServerId] = useState<number | null>(
    snippet.scope === 'server' ? snippet.server_id : null
  );
  const [expandedCommand, setExpandedCommand] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleExpand = async () => {
    setIsLoading(true);
    try {
      const response = await snippetsApi.expand(snippet.id, serverId || undefined, values);
      setExpandedCommand(response.command);
    } catch (error: any) {
      toast.error(error.message || 'Failed to expand snippet');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (expandedCommand) {
      navigator.clipboard.writeText(expandedCommand);
      toast.success('Copied to clipboard');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-lg bg-gray-800 rounded-xl shadow-2xl border border-gray-700">
        <div className="flex items-center justify-between p-4 border-b border-gray-700">
          <h3 className="text-lg font-semibold text-white">
            Expand Snippet: {snippet.name}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Template */}
          <div>
            <label className="block text-sm font-medium text-gray-300 mb-1.5">
              Template
            </label>
            <div className="p-3 bg-gray-900 rounded-lg">
              <code className="text-sm text-gray-400 font-mono">
                {snippet.command_template}
              </code>
            </div>
          </div>

          {/* Server Selection (for global snippets) */}
          {snippet.scope === 'global' && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Target Server (optional)
              </label>
              <select
                value={serverId || ''}
                onChange={(e) =>
                  setServerId(e.target.value ? parseInt(e.target.value) : null)
                }
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                <option value="">None</option>
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Variable Inputs */}
          {uniqueVars.map((variable) => (
            <div key={variable}>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                {variable}
              </label>
              <input
                type="text"
                value={values[variable]}
                onChange={(e) => setValues({ ...values, [variable]: e.target.value })}
                className="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                placeholder={`Enter ${variable}...`}
              />
            </div>
          ))}

          {/* Expand Button */}
          <button
            onClick={handleExpand}
            disabled={isLoading}
            className="w-full px-4 py-2 bg-cyan-600 hover:bg-cyan-700 disabled:bg-cyan-800 text-white rounded-lg transition-colors flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Expanding...
              </>
            ) : (
              <>
                <Code className="w-4 h-4" />
                Expand Command
              </>
            )}
          </button>

          {/* Expanded Command */}
          {expandedCommand && (
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-1.5">
                Expanded Command
              </label>
              <div className="p-3 bg-gray-900 rounded-lg flex items-start gap-2">
                <code className="flex-1 text-sm text-green-400 font-mono break-all">
                  {expandedCommand}
                </code>
                <button
                  onClick={handleCopy}
                  className="p-1.5 text-gray-400 hover:text-white rounded transition-colors flex-shrink-0"
                  title="Copy"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
