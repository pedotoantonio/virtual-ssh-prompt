/**
 * File Manager Component (SFTP) - Resizable
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { sftpApi } from '@/lib/api';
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
  Upload,
  Download,
  FolderPlus,
  Trash2,
  Edit2,
  RefreshCw,
  X,
  Home,
  ArrowUp,
  Link2,
  Link2Off,
  GripVertical,
} from 'lucide-react';
import { terminalWs } from '@/lib/websocket';
import type { SFTPEntry } from '@/types';

// Resize constants
const MIN_WIDTH = 250;
const MAX_WIDTH = 600;
const DEFAULT_WIDTH = 320;

interface FileManagerProps {
  sessionId: string;
  onClose: () => void;
  syncEnabled?: boolean;
  onSyncToggle?: (enabled: boolean) => void;
}

export default function FileManager({
  sessionId,
  onClose,
  syncEnabled = true,
  onSyncToggle,
}: FileManagerProps) {
  const [currentPath, setCurrentPath] = useState('/');
  const [entries, setEntries] = useState<SFTPEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<SFTPEntry | null>(null);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');
  const [isSynced, setIsSynced] = useState(syncEnabled);

  // Resize state
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Handle resize
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;

      const newWidth = window.innerWidth - e.clientX;
      setWidth(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, newWidth)));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    if (isResizing) {
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  // Load directory - defined first to be used in useEffect
  const loadDirectory = useCallback(async (path: string) => {
    setLoading(true);
    try {
      const response = await sftpApi.list(sessionId, path);
      setCurrentPath(response.path);
      setEntries(response.entries.sort((a, b) => {
        // Directories first, then by name
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.filename.localeCompare(b.filename);
      }));
      setSelectedEntry(null);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load directory');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  // Listen for directory changes from terminal
  useEffect(() => {
    if (!isSynced) return;

    const unsubscribe = terminalWs.onMessage((message: any) => {
      if (message.type === 'directory_changed' &&
          message.sessionId === sessionId &&
          message.currentDirectory) {
        // Expand ~ to home directory path
        let newPath = message.currentDirectory;
        if (newPath === '~') {
          newPath = '/home';
        } else if (newPath.startsWith('~/')) {
          newPath = '/home' + newPath.slice(1);
        }
        // Only load if path is different
        if (newPath !== currentPath) {
          loadDirectory(newPath);
        }
      }
    });

    return unsubscribe;
  }, [sessionId, isSynced, currentPath, loadDirectory]);

  // Toggle sync and notify parent
  const handleToggleSync = () => {
    const newValue = !isSynced;
    setIsSynced(newValue);
    onSyncToggle?.(newValue);
  };

  // Manual sync - request current directory from terminal
  const handleManualSync = () => {
    terminalWs.send({
      type: 'sync_directory',
      sessionId,
    });
  };

  // Initial load
  useEffect(() => {
    loadDirectory(currentPath);
  }, [sessionId]);

  const handleNavigate = (entry: SFTPEntry) => {
    if (entry.isDirectory) {
      const newPath = currentPath === '/'
        ? `/${entry.filename}`
        : `${currentPath}/${entry.filename}`;
      loadDirectory(newPath);
    }
  };

  const handleGoUp = () => {
    if (currentPath === '/') return;
    const parentPath = currentPath.split('/').slice(0, -1).join('/') || '/';
    loadDirectory(parentPath);
  };

  const handleGoHome = () => {
    loadDirectory('/');
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;

    try {
      await sftpApi.mkdir(sessionId, currentPath, newFolderName);
      toast.success('Folder created');
      setShowNewFolder(false);
      setNewFolderName('');
      loadDirectory(currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Failed to create folder');
    }
  };

  const handleRename = async (entry: SFTPEntry) => {
    if (!renameName.trim() || renameName === entry.filename) {
      setRenaming(null);
      return;
    }

    const oldPath = `${currentPath}/${entry.filename}`;
    const newPath = `${currentPath}/${renameName}`;

    try {
      await sftpApi.rename(sessionId, oldPath, newPath);
      toast.success('Renamed successfully');
      setRenaming(null);
      loadDirectory(currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Failed to rename');
    }
  };

  const handleDelete = async (entry: SFTPEntry) => {
    if (!confirm(`Delete ${entry.filename}?`)) return;

    const path = `${currentPath}/${entry.filename}`;

    try {
      await sftpApi.delete(sessionId, path, entry.isDirectory);
      toast.success('Deleted successfully');
      loadDirectory(currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete');
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const file = files[0];
    setUploadProgress(0);

    try {
      await sftpApi.upload(sessionId, currentPath, file, (progress) => {
        setUploadProgress(progress);
      });
      toast.success('Upload complete');
      loadDirectory(currentPath);
    } catch (error: any) {
      toast.error(error.message || 'Upload failed');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleDownload = (entry: SFTPEntry) => {
    if (entry.isDirectory) return;

    const path = `${currentPath}/${entry.filename}`;
    const url = sftpApi.downloadUrl(sessionId, path);

    const a = document.createElement('a');
    a.href = url;
    a.download = entry.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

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

  const formatSize = (bytes: number): string => {
    if (bytes === 0) return '-';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  return (
    <div
      ref={panelRef}
      className="h-full flex flex-col bg-gray-800 relative"
      style={{ width: `${width}px` }}
    >
      {/* Resize Handle */}
      <div
        className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-cyan-500/30 active:bg-cyan-500/50 flex items-center justify-center group z-10"
        onMouseDown={() => setIsResizing(true)}
      >
        <GripVertical
          size={12}
          className="text-gray-600 group-hover:text-cyan-400 transition-colors"
        />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700 ml-2">
        <h3 className="font-semibold text-white text-sm">File Manager</h3>
        <div className="flex items-center gap-1">
          {/* Sync Toggle */}
          <button
            onClick={handleToggleSync}
            className={`p-1 rounded transition-colors ${
              isSynced
                ? 'text-cyan-400 bg-cyan-400/20'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
            title={isSynced ? 'Auto-sync enabled (click to disable)' : 'Auto-sync disabled (click to enable)'}
          >
            {isSynced ? <Link2 className="w-4 h-4" /> : <Link2Off className="w-4 h-4" />}
          </button>

          {/* Manual Sync */}
          <button
            onClick={handleManualSync}
            className="p-1 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
            title="Sync with terminal directory"
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-gray-700 ml-2">
        <button
          onClick={handleGoHome}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Home"
        >
          <Home className="w-4 h-4" />
        </button>
        <button
          onClick={handleGoUp}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Go Up"
          disabled={currentPath === '/'}
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          onClick={() => loadDirectory(currentPath)}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Refresh"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        <div className="w-px h-4 bg-gray-700 mx-1" />

        <button
          onClick={() => setShowNewFolder(true)}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="New Folder"
        >
          <FolderPlus className="w-4 h-4" />
        </button>

        <label className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded cursor-pointer" title="Upload">
          <Upload className="w-4 h-4" />
          <input
            type="file"
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
        </label>
      </div>

      {/* Path Breadcrumb */}
      <div className="px-3 py-1.5 bg-gray-850 border-b border-gray-700 ml-2">
        <div className="flex items-center gap-1 text-xs text-gray-400 overflow-x-auto">
          {currentPath.split('/').filter(Boolean).map((part, index, arr) => (
            <span key={index} className="flex items-center gap-1 flex-shrink-0">
              {index > 0 && <ChevronRight className="w-3 h-3" />}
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
          {currentPath === '/' && <span>/</span>}
        </div>
      </div>

      {/* Upload Progress */}
      {uploadProgress !== null && (
        <div className="px-3 py-2 bg-cyan-500/10 border-b border-cyan-500/30 ml-2">
          <div className="flex items-center justify-between text-xs text-cyan-400 mb-1">
            <span>Uploading...</span>
            <span>{Math.round(uploadProgress)}%</span>
          </div>
          <div className="h-1 bg-gray-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-500 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* New Folder Input */}
      {showNewFolder && (
        <div className="px-3 py-2 bg-gray-850 border-b border-gray-700 ml-2">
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
            <button
              onClick={handleCreateFolder}
              className="text-xs text-cyan-400 hover:text-cyan-300"
            >
              Create
            </button>
            <button
              onClick={() => setShowNewFolder(false)}
              className="text-xs text-gray-400 hover:text-gray-300"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* File List */}
      <div className="flex-1 overflow-y-auto ml-2">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-cyan-500"></div>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-gray-500 text-sm">
            Empty directory
          </div>
        ) : (
          <div className="divide-y divide-gray-700/50">
            {entries.map((entry) => {
              const Icon = getFileIcon(entry);
              const isRenaming = renaming === entry.filename;

              return (
                <div
                  key={entry.filename}
                  className={`flex items-center gap-2 px-3 py-2 hover:bg-gray-700/50 cursor-pointer group ${
                    selectedEntry?.filename === entry.filename ? 'bg-gray-700/30' : ''
                  }`}
                  onClick={() => setSelectedEntry(entry)}
                  onDoubleClick={() => handleNavigate(entry)}
                >
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      entry.isDirectory ? 'text-cyan-400' : 'text-gray-400'
                    }`}
                  />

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
                      className="flex-1 bg-gray-800 text-white text-sm px-1 py-0.5 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500"
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span className="flex-1 text-sm text-gray-200 truncate">
                      {entry.filename}
                    </span>
                  )}

                  {!entry.isDirectory && (
                    <span className="text-xs text-gray-500 flex-shrink-0">
                      {formatSize(entry.attrs.size)}
                    </span>
                  )}

                  {/* Actions */}
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                    {!entry.isDirectory && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownload(entry);
                        }}
                        className="p-1 text-gray-400 hover:text-cyan-400 rounded"
                        title="Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenaming(entry.filename);
                        setRenameName(entry.filename);
                      }}
                      className="p-1 text-gray-400 hover:text-white rounded"
                      title="Rename"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(entry);
                      }}
                      className="p-1 text-gray-400 hover:text-red-400 rounded"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Status Bar */}
      <div className="px-3 py-1.5 border-t border-gray-700 text-xs text-gray-500 ml-2">
        {entries.filter((e) => e.isDirectory).length} folders,{' '}
        {entries.filter((e) => e.isFile).length} files
      </div>
    </div>
  );
}
