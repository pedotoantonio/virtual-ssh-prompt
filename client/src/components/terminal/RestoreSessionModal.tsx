/**
 * Restore Session Modal
 * Shows when user has a saved workspace and asks if they want to restore it
 */

import { Server, Clock, FolderOpen, X } from 'lucide-react';
import type { WorkspaceState } from '@/types';

interface RestoreSessionModalProps {
  isOpen: boolean;
  workspace: WorkspaceState;
  onRestore: () => void;
  onDismiss: () => void;
}

function formatTimeAgo(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Adesso';
  if (diffMins < 60) return `${diffMins} minut${diffMins === 1 ? 'o' : 'i'} fa`;
  if (diffHours < 24) return `${diffHours} or${diffHours === 1 ? 'a' : 'e'} fa`;
  if (diffDays === 1) return 'Ieri';
  return `${diffDays} giorni fa`;
}

export default function RestoreSessionModal({
  isOpen,
  workspace,
  onRestore,
  onDismiss,
}: RestoreSessionModalProps) {
  if (!isOpen) return null;

  const timeAgo = formatTimeAgo(workspace.updated_at);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-xl shadow-2xl max-w-md w-full border border-gray-700 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-cyan-600/20 rounded-lg flex items-center justify-center">
              <Clock className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Ripristina Sessione</h2>
              <p className="text-sm text-gray-400">Ultima sessione: {timeAgo}</p>
            </div>
          </div>
          <button
            onClick={onDismiss}
            className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5">
          <p className="text-gray-300 text-sm mb-4">
            Hai {workspace.tabs.length} terminale{workspace.tabs.length > 1 ? 'i' : ''} dalla sessione precedente:
          </p>

          {/* Tab List */}
          <div className="bg-gray-900/50 rounded-lg border border-gray-700 max-h-48 overflow-y-auto">
            {workspace.tabs.map((tab, index) => (
              <div
                key={tab.id}
                className={`flex items-center gap-3 px-4 py-3 ${
                  index !== workspace.tabs.length - 1 ? 'border-b border-gray-700/50' : ''
                }`}
              >
                <Server className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-white text-sm font-medium truncate">
                    {tab.serverName}
                  </p>
                  <p className="text-gray-500 text-xs truncate">
                    {tab.serverUsername}@{tab.serverHost}
                  </p>
                </div>
                {tab.currentDirectory && (
                  <div className="flex items-center gap-1 text-gray-500 text-xs flex-shrink-0">
                    <FolderOpen className="w-3 h-3" />
                    <span className="max-w-[100px] truncate">{tab.currentDirectory}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          <p className="text-gray-500 text-xs mt-3">
            Le connessioni SSH verranno ristabilite manualmente.
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-5 py-4 bg-gray-900/30 border-t border-gray-700">
          <button
            onClick={onDismiss}
            className="flex-1 px-4 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors font-medium"
          >
            Nuova Sessione
          </button>
          <button
            onClick={onRestore}
            className="flex-1 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors font-medium"
          >
            Ripristina ({workspace.tabs.length})
          </button>
        </div>
      </div>
    </div>
  );
}
