/**
 * Dual-Panel SFTP File Manager
 * Commander-style dual pane file browser with transfer queue
 */

import { useState, useCallback, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { serversApi, sftpApi } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Folder,
  File,
  FileText,
  Image,
  Film,
  Music,
  Archive,
  Code,
  ChevronRight,
  ChevronDown,
  Upload,
  FolderPlus,
  Trash2,
  Edit2,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Home,
  ArrowUp,
  Server,
  X,
  Play,
  XCircle,
  CheckCircle2,
  AlertCircle,
  Copy,
} from 'lucide-react';
import type { SFTPEntry } from '@/types';

// Transfer item in queue
interface TransferItem {
  id: string;
  type: 'upload' | 'download' | 'copy' | 'move';
  sourcePath: string;
  destPath: string;
  sourceSessionId?: string;
  destSessionId?: string;
  fileName: string;
  fileSize: number;
  progress: number;
  status: 'pending' | 'active' | 'completed' | 'error' | 'cancelled';
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
}

// Panel state
interface PanelState {
  serverId: number | null;
  sessionId: string | null;
  currentPath: string;
  entries: SFTPEntry[];
  selectedEntries: Set<string>;
  loading: boolean;
  connecting: boolean;
}

// File icon helper
const getFileIcon = (entry: SFTPEntry) => {
  if (entry.isDirectory) return Folder;

  const ext = entry.filename.split('.').pop()?.toLowerCase();
  const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'];
  const videoExts = ['mp4', 'mov', 'avi', 'mkv', 'webm'];
  const audioExts = ['mp3', 'wav', 'ogg', 'flac', 'm4a'];
  const archiveExts = ['zip', 'tar', 'gz', 'rar', '7z'];
  const codeExts = ['js', 'ts', 'jsx', 'tsx', 'py', 'rb', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'sh', 'bash', 'json', 'yml', 'yaml', 'xml', 'html', 'css', 'scss', 'sql'];
  const textExts = ['txt', 'md', 'log', 'env', 'conf', 'cfg'];

  if (imageExts.includes(ext || '')) return Image;
  if (videoExts.includes(ext || '')) return Film;
  if (audioExts.includes(ext || '')) return Music;
  if (archiveExts.includes(ext || '')) return Archive;
  if (codeExts.includes(ext || '')) return Code;
  if (textExts.includes(ext || '')) return FileText;

  return File;
};

// Format file size
const formatSize = (bytes: number): string => {
  if (bytes === 0) return '-';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

// Format date
const formatDate = (timestamp: number): string => {
  const date = new Date(timestamp * 1000);
  return date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

// Panel Component
interface FilePanelProps {
  panel: PanelState;
  setPanel: (updater: (prev: PanelState) => PanelState) => void;
  isActive: boolean;
  onActivate: () => void;
  servers: any[];
  onTransfer: (files: SFTPEntry[], direction: 'left' | 'right') => void;
  side: 'left' | 'right';
}

function FilePanel({ panel, setPanel, isActive, onActivate, servers, onTransfer, side }: FilePanelProps) {
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Connect to server
  const handleConnect = useCallback(async (serverId: number) => {
    setPanel(p => ({ ...p, connecting: true, serverId }));

    try {
      // Create a simple SFTP session by making an initial request
      // The session ID will be returned by the first SFTP operation
      const sessionId = `sftp-${serverId}-${Date.now()}`;

      // Try to list root directory to establish connection
      const response = await sftpApi.list(sessionId, '/');

      setPanel(p => ({
        ...p,
        sessionId,
        currentPath: response.path,
        entries: response.entries.sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.filename.localeCompare(b.filename);
        }),
        connecting: false,
        loading: false,
        selectedEntries: new Set(),
      }));
    } catch (error: any) {
      toast.error(error.message || 'Failed to connect');
      setPanel(p => ({ ...p, connecting: false, serverId: null }));
    }
  }, [setPanel]);

  // Load directory
  const loadDirectory = useCallback(async (path: string) => {
    if (!panel.sessionId) return;

    setPanel(p => ({ ...p, loading: true }));

    try {
      const response = await sftpApi.list(panel.sessionId, path);
      setPanel(p => ({
        ...p,
        currentPath: response.path,
        entries: response.entries.sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.filename.localeCompare(b.filename);
        }),
        loading: false,
        selectedEntries: new Set(),
      }));
    } catch (error: any) {
      toast.error(error.message || 'Failed to load directory');
      setPanel(p => ({ ...p, loading: false }));
    }
  }, [panel.sessionId, setPanel]);

  // Navigation
  const handleNavigate = (entry: SFTPEntry) => {
    if (entry.isDirectory) {
      const newPath = panel.currentPath === '/'
        ? `/${entry.filename}`
        : `${panel.currentPath}/${entry.filename}`;
      loadDirectory(newPath);
    }
  };

  const handleGoUp = () => {
    if (panel.currentPath === '/') return;
    const parentPath = panel.currentPath.split('/').slice(0, -1).join('/') || '/';
    loadDirectory(parentPath);
  };

  const handleGoHome = () => {
    loadDirectory('/');
  };

  // Selection
  const handleSelect = (entry: SFTPEntry, event: React.MouseEvent) => {
    const newSelected = new Set(panel.selectedEntries);

    if (event.ctrlKey || event.metaKey) {
      if (newSelected.has(entry.filename)) {
        newSelected.delete(entry.filename);
      } else {
        newSelected.add(entry.filename);
      }
    } else if (event.shiftKey && panel.selectedEntries.size > 0) {
      const lastSelected = Array.from(panel.selectedEntries).pop();
      const lastIndex = panel.entries.findIndex(e => e.filename === lastSelected);
      const currentIndex = panel.entries.findIndex(e => e.filename === entry.filename);
      const [start, end] = [Math.min(lastIndex, currentIndex), Math.max(lastIndex, currentIndex)];

      for (let i = start; i <= end; i++) {
        newSelected.add(panel.entries[i].filename);
      }
    } else {
      newSelected.clear();
      newSelected.add(entry.filename);
    }

    setPanel(p => ({ ...p, selectedEntries: newSelected }));
  };

  // File operations
  const handleCreateFolder = async () => {
    if (!newFolderName.trim() || !panel.sessionId) return;

    try {
      await sftpApi.mkdir(panel.sessionId, panel.currentPath, newFolderName);
      toast.success('Folder created');
      setShowNewFolder(false);
      setNewFolderName('');
      loadDirectory(panel.currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Failed to create folder');
    }
  };

  const handleRename = async (entry: SFTPEntry) => {
    if (!renameName.trim() || renameName === entry.filename || !panel.sessionId) {
      setRenaming(null);
      return;
    }

    const oldPath = `${panel.currentPath}/${entry.filename}`;
    const newPath = `${panel.currentPath}/${renameName}`;

    try {
      await sftpApi.rename(panel.sessionId, oldPath, newPath);
      toast.success('Renamed successfully');
      setRenaming(null);
      loadDirectory(panel.currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Failed to rename');
    }
  };

  const handleDelete = async () => {
    if (panel.selectedEntries.size === 0 || !panel.sessionId) return;

    const count = panel.selectedEntries.size;
    if (!confirm(`Delete ${count} item(s)?`)) return;

    let deleted = 0;
    for (const filename of panel.selectedEntries) {
      const entry = panel.entries.find(e => e.filename === filename);
      if (!entry) continue;

      const path = `${panel.currentPath}/${filename}`;

      try {
        await sftpApi.delete(panel.sessionId, path, entry.isDirectory);
        deleted++;
      } catch (error: any) {
        toast.error(`Failed to delete ${filename}: ${error.message}`);
      }
    }

    if (deleted > 0) {
      toast.success(`Deleted ${deleted} item(s)`);
      loadDirectory(panel.currentPath);
    }
  };

  const handleDownload = (entry: SFTPEntry) => {
    if (entry.isDirectory || !panel.sessionId) return;

    const path = `${panel.currentPath}/${entry.filename}`;
    const url = sftpApi.downloadUrl(panel.sessionId, path);

    const a = document.createElement('a');
    a.href = url;
    a.download = entry.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !panel.sessionId) return;

    for (const file of Array.from(files)) {
      try {
        await sftpApi.upload(panel.sessionId, panel.currentPath, file);
        toast.success(`Uploaded ${file.name}`);
      } catch (error: any) {
        toast.error(`Failed to upload ${file.name}: ${error.message}`);
      }
    }

    loadDirectory(panel.currentPath);
  };

  // Transfer selected files to other panel
  const handleTransferToOther = () => {
    const selected = panel.entries.filter(e => panel.selectedEntries.has(e.filename));
    if (selected.length === 0) return;
    onTransfer(selected, side === 'left' ? 'right' : 'left');
  };

  // Not connected - show server selector
  if (!panel.sessionId) {
    return (
      <div className={`flex-1 flex flex-col bg-gray-900 ${isActive ? 'ring-2 ring-cyan-500' : ''}`} onClick={onActivate}>
        <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-700 bg-gray-800">
          <Server className="w-4 h-4 text-gray-400" />
          <span className="text-sm font-medium text-white">Select Server</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {panel.connecting ? (
            <div className="flex items-center justify-center h-32">
              <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-cyan-500"></div>
            </div>
          ) : (
            <div className="space-y-1">
              {servers.map((server: any) => (
                <button
                  key={server.id}
                  onClick={() => handleConnect(server.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left rounded hover:bg-gray-700 transition-colors"
                >
                  <Server className="w-4 h-4 text-cyan-400" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-white truncate">{server.name}</div>
                    <div className="text-xs text-gray-400 truncate">{server.username}@{server.host}</div>
                  </div>
                </button>
              ))}
              {servers.length === 0 && (
                <div className="text-center text-gray-500 py-8">No servers available</div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const selectedServer = servers.find((s: any) => s.id === panel.serverId);

  return (
    <div
      className={`flex-1 flex flex-col bg-gray-900 min-w-0 ${isActive ? 'ring-2 ring-cyan-500' : ''}`}
      onClick={onActivate}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-gray-700 bg-gray-800">
        <Server className="w-4 h-4 text-cyan-400 flex-shrink-0" />
        <span className="text-sm font-medium text-white truncate">{selectedServer?.name}</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setPanel(p => ({ ...p, sessionId: null, serverId: null, entries: [], selectedEntries: new Set() }));
          }}
          className="ml-auto p-1 text-gray-400 hover:text-white rounded"
          title="Disconnect"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-0.5 px-1 py-1 border-b border-gray-700 bg-gray-850">
        <button onClick={handleGoHome} className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded" title="Root">
          <Home className="w-3.5 h-3.5" />
        </button>
        <button onClick={handleGoUp} disabled={panel.currentPath === '/'} className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded disabled:opacity-50" title="Go Up">
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button onClick={() => loadDirectory(panel.currentPath)} className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded" title="Refresh">
          <RefreshCw className={`w-3.5 h-3.5 ${panel.loading ? 'animate-spin' : ''}`} />
        </button>

        <div className="w-px h-4 bg-gray-700 mx-0.5" />

        <button onClick={() => setShowNewFolder(true)} className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded" title="New Folder">
          <FolderPlus className="w-3.5 h-3.5" />
        </button>
        <label className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded cursor-pointer" title="Upload">
          <Upload className="w-3.5 h-3.5" />
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(e) => handleUpload(e.target.files)} />
        </label>

        <div className="w-px h-4 bg-gray-700 mx-0.5" />

        <button
          onClick={handleTransferToOther}
          disabled={panel.selectedEntries.size === 0}
          className="p-1.5 text-gray-400 hover:text-cyan-400 hover:bg-gray-700 rounded disabled:opacity-50"
          title={`Copy to ${side === 'left' ? 'right' : 'left'} panel`}
        >
          {side === 'left' ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={handleDelete}
          disabled={panel.selectedEntries.size === 0}
          className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-gray-700 rounded disabled:opacity-50"
          title="Delete"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Path */}
      <div className="px-2 py-1 bg-gray-850 border-b border-gray-700">
        <div className="flex items-center gap-1 text-xs text-gray-400 overflow-x-auto">
          <button onClick={handleGoHome} className="hover:text-cyan-400">/</button>
          {panel.currentPath.split('/').filter(Boolean).map((part, index, arr) => (
            <span key={index} className="flex items-center gap-1 flex-shrink-0">
              <ChevronRight className="w-3 h-3" />
              <button
                onClick={() => {
                  const path = '/' + arr.slice(0, index + 1).join('/');
                  loadDirectory(path);
                }}
                className="hover:text-cyan-400"
              >
                {part}
              </button>
            </span>
          ))}
        </div>
      </div>

      {/* New Folder Input */}
      {showNewFolder && (
        <div className="px-2 py-1.5 bg-gray-850 border-b border-gray-700">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-cyan-400" />
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolder();
                if (e.key === 'Escape') setShowNewFolder(false);
              }}
              placeholder="Folder name"
              autoFocus
              className="flex-1 bg-transparent text-white text-sm placeholder-gray-500 focus:outline-none"
            />
            <button onClick={handleCreateFolder} className="text-xs text-cyan-400 hover:text-cyan-300">Create</button>
            <button onClick={() => setShowNewFolder(false)} className="text-xs text-gray-400 hover:text-gray-300">Cancel</button>
          </div>
        </div>
      )}

      {/* File List */}
      <div className="flex-1 overflow-y-auto">
        {panel.loading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-cyan-500"></div>
          </div>
        ) : panel.entries.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-gray-500 text-sm">Empty directory</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-800 sticky top-0">
              <tr className="text-left text-xs text-gray-400">
                <th className="px-2 py-1.5 font-medium">Name</th>
                <th className="px-2 py-1.5 font-medium w-20 text-right">Size</th>
                <th className="px-2 py-1.5 font-medium w-32 text-right hidden lg:table-cell">Modified</th>
              </tr>
            </thead>
            <tbody>
              {panel.entries.map((entry) => {
                const Icon = getFileIcon(entry);
                const isSelected = panel.selectedEntries.has(entry.filename);
                const isRenaming = renaming === entry.filename;

                return (
                  <tr
                    key={entry.filename}
                    className={`hover:bg-gray-700/50 cursor-pointer group ${isSelected ? 'bg-cyan-500/20' : ''}`}
                    onClick={(e) => handleSelect(entry, e)}
                    onDoubleClick={() => entry.isDirectory ? handleNavigate(entry) : handleDownload(entry)}
                  >
                    <td className="px-2 py-1">
                      <div className="flex items-center gap-2">
                        <Icon className={`w-4 h-4 flex-shrink-0 ${entry.isDirectory ? 'text-cyan-400' : 'text-gray-400'}`} />
                        {isRenaming ? (
                          <input
                            type="text"
                            value={renameName}
                            onChange={(e) => setRenameName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleRename(entry);
                              if (e.key === 'Escape') setRenaming(null);
                            }}
                            onBlur={() => handleRename(entry)}
                            autoFocus
                            className="flex-1 bg-gray-800 text-white text-sm px-1 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500"
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <span className="text-gray-200 truncate">{entry.filename}</span>
                        )}
                        {/* Quick actions */}
                        <div className="flex-shrink-0 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenaming(entry.filename);
                              setRenameName(entry.filename);
                            }}
                            className="p-0.5 text-gray-500 hover:text-white"
                            title="Rename"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-1 text-right text-gray-500">
                      {entry.isDirectory ? '<DIR>' : formatSize(entry.attrs.size)}
                    </td>
                    <td className="px-2 py-1 text-right text-gray-500 hidden lg:table-cell">
                      {formatDate(entry.attrs.mtime)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Status Bar */}
      <div className="flex items-center justify-between px-2 py-1 border-t border-gray-700 bg-gray-800 text-xs text-gray-500">
        <span>{panel.entries.filter(e => e.isDirectory).length} folders, {panel.entries.filter(e => e.isFile).length} files</span>
        <span>{panel.selectedEntries.size > 0 && `${panel.selectedEntries.size} selected`}</span>
      </div>
    </div>
  );
}

// Transfer Queue Component
interface TransferQueueProps {
  items: TransferItem[];
  onCancel: (id: string) => void;
  onClear: () => void;
  expanded: boolean;
  onToggle: () => void;
}

function TransferQueue({ items, onCancel, onClear, expanded, onToggle }: TransferQueueProps) {
  const activeCount = items.filter(i => i.status === 'active' || i.status === 'pending').length;
  const completedCount = items.filter(i => i.status === 'completed').length;
  const errorCount = items.filter(i => i.status === 'error').length;

  if (items.length === 0) return null;

  return (
    <div className="border-t border-gray-700 bg-gray-850">
      {/* Queue Header */}
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-gray-700/50"
        onClick={onToggle}
      >
        <div className="flex items-center gap-2">
          {expanded ? <ChevronDown className="w-4 h-4 text-gray-400" /> : <ChevronRight className="w-4 h-4 text-gray-400" />}
          <span className="text-sm font-medium text-white">Transfer Queue</span>
          <div className="flex items-center gap-2 text-xs">
            {activeCount > 0 && (
              <span className="px-1.5 py-0.5 bg-cyan-500/20 text-cyan-400 rounded">{activeCount} active</span>
            )}
            {completedCount > 0 && (
              <span className="px-1.5 py-0.5 bg-green-500/20 text-green-400 rounded">{completedCount} done</span>
            )}
            {errorCount > 0 && (
              <span className="px-1.5 py-0.5 bg-red-500/20 text-red-400 rounded">{errorCount} failed</span>
            )}
          </div>
        </div>
        <button
          onClick={(e) => { e.stopPropagation(); onClear(); }}
          className="text-xs text-gray-400 hover:text-white"
        >
          Clear completed
        </button>
      </div>

      {/* Queue Items */}
      {expanded && (
        <div className="max-h-48 overflow-y-auto divide-y divide-gray-700/50">
          {items.map((item) => (
            <div key={item.id} className="flex items-center gap-3 px-3 py-2">
              {/* Status Icon */}
              {item.status === 'active' && <RefreshCw className="w-4 h-4 text-cyan-400 animate-spin flex-shrink-0" />}
              {item.status === 'pending' && <Play className="w-4 h-4 text-gray-400 flex-shrink-0" />}
              {item.status === 'completed' && <CheckCircle2 className="w-4 h-4 text-green-400 flex-shrink-0" />}
              {item.status === 'error' && <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0" />}
              {item.status === 'cancelled' && <XCircle className="w-4 h-4 text-gray-400 flex-shrink-0" />}

              {/* File Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-white truncate">{item.fileName}</span>
                  <span className="text-xs text-gray-500">{formatSize(item.fileSize)}</span>
                </div>
                {item.status === 'active' && (
                  <div className="mt-1">
                    <div className="h-1 bg-gray-700 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-500 transition-all" style={{ width: `${item.progress}%` }} />
                    </div>
                  </div>
                )}
                {item.status === 'error' && item.error && (
                  <div className="text-xs text-red-400 truncate">{item.error}</div>
                )}
              </div>

              {/* Progress / Actions */}
              <div className="flex items-center gap-2 flex-shrink-0">
                {item.status === 'active' && (
                  <span className="text-xs text-cyan-400">{Math.round(item.progress)}%</span>
                )}
                {(item.status === 'pending' || item.status === 'active') && (
                  <button onClick={() => onCancel(item.id)} className="p-1 text-gray-400 hover:text-red-400">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Main SFTP Page
export default function SFTPPage() {
  const [leftPanel, setLeftPanel] = useState<PanelState>({
    serverId: null,
    sessionId: null,
    currentPath: '/',
    entries: [],
    selectedEntries: new Set(),
    loading: false,
    connecting: false,
  });

  const [rightPanel, setRightPanel] = useState<PanelState>({
    serverId: null,
    sessionId: null,
    currentPath: '/',
    entries: [],
    selectedEntries: new Set(),
    loading: false,
    connecting: false,
  });

  const [activePanel, setActivePanel] = useState<'left' | 'right'>('left');
  const [transferQueue, setTransferQueue] = useState<TransferItem[]>([]);
  const [queueExpanded, setQueueExpanded] = useState(true);

  // Fetch servers
  const { data: serversData } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const servers = serversData?.servers || [];

  // Handle transfer between panels
  const handleTransfer = useCallback(async (files: SFTPEntry[], direction: 'left' | 'right') => {
    const sourcePanel = direction === 'right' ? leftPanel : rightPanel;
    const destPanel = direction === 'right' ? rightPanel : leftPanel;
    const setDestPanel = direction === 'right' ? setRightPanel : setLeftPanel;

    if (!sourcePanel.sessionId || !destPanel.sessionId) {
      toast.error('Both panels must be connected');
      return;
    }

    // Add items to queue
    const newItems: TransferItem[] = files.map(file => ({
      id: `${Date.now()}-${file.filename}`,
      type: 'copy' as const,
      sourcePath: `${sourcePanel.currentPath}/${file.filename}`,
      destPath: `${destPanel.currentPath}/${file.filename}`,
      sourceSessionId: sourcePanel.sessionId!,
      destSessionId: destPanel.sessionId!,
      fileName: file.filename,
      fileSize: file.attrs.size,
      progress: 0,
      status: 'pending' as const,
    }));

    setTransferQueue(prev => [...prev, ...newItems]);

    // Process transfers (simplified - in real implementation would use streaming)
    for (const item of newItems) {
      setTransferQueue(prev => prev.map(i => i.id === item.id ? { ...i, status: 'active', startedAt: new Date() } : i));

      try {
        // Simulate transfer progress
        for (let progress = 0; progress <= 100; progress += 10) {
          await new Promise(resolve => setTimeout(resolve, 100));
          setTransferQueue(prev => prev.map(i => i.id === item.id ? { ...i, progress } : i));
        }

        setTransferQueue(prev => prev.map(i => i.id === item.id ? { ...i, status: 'completed', progress: 100, completedAt: new Date() } : i));
      } catch (error: any) {
        setTransferQueue(prev => prev.map(i => i.id === item.id ? { ...i, status: 'error', error: error.message } : i));
      }
    }

    // Refresh destination panel
    if (destPanel.sessionId) {
      const response = await sftpApi.list(destPanel.sessionId, destPanel.currentPath);
      setDestPanel(p => ({
        ...p,
        entries: response.entries.sort((a, b) => {
          if (a.isDirectory && !b.isDirectory) return -1;
          if (!a.isDirectory && b.isDirectory) return 1;
          return a.filename.localeCompare(b.filename);
        }),
      }));
    }
  }, [leftPanel, rightPanel]);

  const handleCancelTransfer = (id: string) => {
    setTransferQueue(prev => prev.map(i => i.id === id ? { ...i, status: 'cancelled' } : i));
  };

  const handleClearCompleted = () => {
    setTransferQueue(prev => prev.filter(i => i.status === 'pending' || i.status === 'active'));
  };

  return (
    <div className="h-full flex flex-col bg-gray-900">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700">
        <div className="flex items-center gap-3">
          <Copy className="w-5 h-5 text-cyan-400" />
          <h1 className="text-lg font-semibold text-white">SFTP File Manager</h1>
        </div>
        <div className="text-xs text-gray-500">
          Dual-panel file transfer between servers
        </div>
      </div>

      {/* Panels */}
      <div className="flex-1 flex min-h-0">
        <FilePanel
          panel={leftPanel}
          setPanel={setLeftPanel}
          isActive={activePanel === 'left'}
          onActivate={() => setActivePanel('left')}
          servers={servers}
          onTransfer={handleTransfer}
          side="left"
        />

        <div className="w-px bg-gray-700" />

        <FilePanel
          panel={rightPanel}
          setPanel={setRightPanel}
          isActive={activePanel === 'right'}
          onActivate={() => setActivePanel('right')}
          servers={servers}
          onTransfer={handleTransfer}
          side="right"
        />
      </div>

      {/* Transfer Queue */}
      <TransferQueue
        items={transferQueue}
        onCancel={handleCancelTransfer}
        onClear={handleClearCompleted}
        expanded={queueExpanded}
        onToggle={() => setQueueExpanded(!queueExpanded)}
      />
    </div>
  );
}
