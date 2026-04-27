/**
 * Terminal Toolbar Component
 * Professional toolbar with server info, status, and quick actions
 */

import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Server,
  History,
  Search,
  Bookmark,
  SplitSquareVertical,
  Settings,
  RefreshCw,
  Wifi,
  WifiOff,
  Copy,
  Terminal,
  Palette,
} from 'lucide-react';

interface ServerInfo {
  id: number;
  name: string;
  host: string;
  username: string;
  tags?: string[];
}

type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'error';

interface TerminalToolbarProps {
  serverInfo: ServerInfo;
  connectionStatus: ConnectionStatus;
  sessionId?: string;
  currentDirectory?: string;
  onHistoryClick?: () => void;
  onSearchClick?: () => void;
  onBookmarkClick?: () => void;
  onSplitClick?: () => void;
  onReconnect?: () => void;
  onThemeChange?: (theme: string) => void;
  currentTheme?: string;
}

const STATUS_COLORS: Record<ConnectionStatus, string> = {
  connected: 'bg-green-500',
  connecting: 'bg-yellow-500 animate-pulse',
  disconnected: 'bg-gray-500',
  error: 'bg-red-500',
};

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connected: 'Connected',
  connecting: 'Connecting...',
  disconnected: 'Disconnected',
  error: 'Error',
};

const THEMES = [
  { id: 'tokyo-night', name: 'Tokyo Night', bg: '#1a1b26', fg: '#c0caf5' },
  { id: 'dracula', name: 'Dracula', bg: '#282a36', fg: '#f8f8f2' },
  { id: 'nord', name: 'Nord', bg: '#2e3440', fg: '#d8dee9' },
  { id: 'gruvbox', name: 'Gruvbox', bg: '#282828', fg: '#ebdbb2' },
  { id: 'one-dark', name: 'One Dark', bg: '#282c34', fg: '#abb2bf' },
  { id: 'monokai', name: 'Monokai', bg: '#272822', fg: '#f8f8f2' },
];

export default function TerminalToolbar({
  serverInfo,
  connectionStatus,
  sessionId: _sessionId,
  currentDirectory,
  onHistoryClick,
  onSearchClick,
  onBookmarkClick,
  onSplitClick,
  onReconnect,
  onThemeChange,
  currentTheme = 'tokyo-night',
}: TerminalToolbarProps) {
  // sessionId reserved for future use (e.g., session-specific actions)
  void _sessionId;
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyConnectionInfo = () => {
    const info = `${serverInfo.username}@${serverInfo.host}`;
    navigator.clipboard.writeText(info);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const StatusIcon = connectionStatus === 'connected' ? Wifi : WifiOff;

  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-gray-800 border-b border-gray-700">
      {/* Server Info */}
      <div className="flex items-center gap-2 flex-shrink-0">
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[connectionStatus]}`} />
          <StatusIcon className="w-4 h-4 text-gray-400" />
        </div>

        <div className="flex items-center gap-1">
          <Server className="w-4 h-4 text-cyan-400" />
          <span className="text-sm font-medium text-white">{serverInfo.name}</span>
        </div>

        <div className="flex items-center gap-1 text-xs text-gray-400">
          <span className="px-1.5 py-0.5 bg-gray-700 rounded">
            {serverInfo.username}@{serverInfo.host}
          </span>
          <button
            onClick={copyConnectionInfo}
            className="p-1 hover:text-white hover:bg-gray-700 rounded"
            title="Copy connection info"
          >
            <Copy className={`w-3 h-3 ${copied ? 'text-green-400' : ''}`} />
          </button>
        </div>

        {serverInfo.tags && serverInfo.tags.length > 0 && (
          <div className="flex items-center gap-1">
            {serverInfo.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="px-1.5 py-0.5 text-xs bg-cyan-500/20 text-cyan-400 rounded"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Current Directory */}
      {currentDirectory && (
        <div className="flex items-center gap-1 text-xs text-gray-500 truncate max-w-[200px]">
          <Terminal className="w-3 h-3" />
          <span className="truncate">{currentDirectory}</span>
        </div>
      )}

      <div className="flex-1" />

      {/* Status */}
      <span className="text-xs text-gray-500">{STATUS_TEXT[connectionStatus]}</span>

      {/* Quick Actions */}
      <div className="flex items-center gap-0.5">
        {connectionStatus === 'disconnected' && onReconnect && (
          <button
            onClick={onReconnect}
            className="p-1.5 text-cyan-400 hover:bg-gray-700 rounded"
            title="Reconnect"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        )}

        <button
          onClick={onHistoryClick}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Command History (Ctrl+R)"
        >
          <History className="w-4 h-4" />
        </button>

        <button
          onClick={onSearchClick}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Search Output (Ctrl+F)"
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          onClick={onBookmarkClick}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Bookmark Session"
        >
          <Bookmark className="w-4 h-4" />
        </button>

        <button
          onClick={onSplitClick}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Split Terminal"
        >
          <SplitSquareVertical className="w-4 h-4" />
        </button>

        {/* Theme Picker */}
        <div className="relative">
          <button
            onClick={() => setShowThemePicker(!showThemePicker)}
            className={`p-1.5 rounded ${
              showThemePicker
                ? 'text-cyan-400 bg-gray-700'
                : 'text-gray-400 hover:text-white hover:bg-gray-700'
            }`}
            title="Change Theme"
          >
            <Palette className="w-4 h-4" />
          </button>

          {showThemePicker && (
            <div className="absolute right-0 top-full mt-1 w-48 bg-gray-800 border border-gray-700 rounded-lg shadow-xl z-50">
              <div className="p-2 text-xs text-gray-400 border-b border-gray-700">
                Terminal Theme
              </div>
              <div className="p-1">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    onClick={() => {
                      onThemeChange?.(theme.id);
                      setShowThemePicker(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-sm ${
                      currentTheme === theme.id
                        ? 'bg-cyan-500/20 text-cyan-400'
                        : 'text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    <div
                      className="w-4 h-4 rounded border border-gray-600"
                      style={{ backgroundColor: theme.bg }}
                    />
                    <span>{theme.name}</span>
                    {currentTheme === theme.id && (
                      <span className="ml-auto text-xs text-cyan-400">Active</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <Link
          to={`/servers?edit=${serverInfo.id}`}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Configura Server"
        >
          <Settings className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
