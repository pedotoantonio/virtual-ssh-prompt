/**
 * History Search Component
 * Ctrl+R style command history search
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, ArrowUp, ArrowDown, Clock, Terminal } from 'lucide-react';

interface HistoryEntry {
  id: number;
  command: string;
  timestamp: Date;
  serverId?: number;
  serverName?: string;
}

interface HistorySearchProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (command: string) => void;
  history: HistoryEntry[];
  currentServerId?: number;
}

export default function HistorySearch({
  isOpen,
  onClose,
  onSelect,
  history,
  currentServerId,
}: HistorySearchProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filterCurrentServer, setFilterCurrentServer] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Filter history based on query and server filter
  const filteredHistory = history.filter((entry) => {
    const matchesQuery = entry.command.toLowerCase().includes(query.toLowerCase());
    const matchesServer = !filterCurrentServer || entry.serverId === currentServerId;
    return matchesQuery && matchesServer;
  });

  // Reset selection when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query, filterCurrentServer]);

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Scroll selected item into view
  useEffect(() => {
    if (listRef.current && filteredHistory.length > 0) {
      const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
      if (selectedElement) {
        selectedElement.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [selectedIndex, filteredHistory.length]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          setSelectedIndex((prev) =>
            prev > 0 ? prev - 1 : filteredHistory.length - 1
          );
          break;
        case 'ArrowDown':
          e.preventDefault();
          setSelectedIndex((prev) =>
            prev < filteredHistory.length - 1 ? prev + 1 : 0
          );
          break;
        case 'Enter':
          e.preventDefault();
          if (filteredHistory[selectedIndex]) {
            onSelect(filteredHistory[selectedIndex].command);
            onClose();
          }
          break;
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
        case 'Tab':
          e.preventDefault();
          setFilterCurrentServer((prev) => !prev);
          break;
      }
    },
    [filteredHistory, selectedIndex, onSelect, onClose]
  );

  const formatTimestamp = (date: Date) => {
    const now = new Date();
    const diff = now.getTime() - new Date(date).getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return new Date(date).toLocaleDateString();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/50">
      <div
        className="w-full max-w-2xl bg-gray-900 border border-gray-700 rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-700 bg-gray-800">
          <Search className="w-5 h-5 text-cyan-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search command history... (Ctrl+R)"
            className="flex-1 bg-transparent text-white placeholder-gray-500 outline-none text-sm"
          />
          <div className="flex items-center gap-2">
            <button
              onClick={() => setFilterCurrentServer((prev) => !prev)}
              className={`px-2 py-1 text-xs rounded ${
                filterCurrentServer
                  ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/50'
                  : 'bg-gray-700 text-gray-400 hover:text-white'
              }`}
              title="Filter to current server (Tab)"
            >
              <Terminal className="w-3 h-3 inline mr-1" />
              This Server
            </button>
            <button
              onClick={onClose}
              className="p-1 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Results */}
        <div
          ref={listRef}
          className="max-h-96 overflow-y-auto"
        >
          {filteredHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-gray-500">
              <Clock className="w-12 h-12 mb-3 opacity-50" />
              <p className="text-sm">
                {query
                  ? 'No matching commands found'
                  : 'No command history yet'}
              </p>
            </div>
          ) : (
            filteredHistory.map((entry, index) => (
              <button
                key={entry.id}
                onClick={() => {
                  onSelect(entry.command);
                  onClose();
                }}
                className={`w-full flex items-center gap-3 px-4 py-2 text-left transition-colors ${
                  index === selectedIndex
                    ? 'bg-cyan-500/20 border-l-2 border-cyan-400'
                    : 'hover:bg-gray-800 border-l-2 border-transparent'
                }`}
              >
                <Terminal className="w-4 h-4 text-gray-500 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-sm text-white truncate">
                    {highlightMatch(entry.command, query)}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-500 mt-0.5">
                    <span>{formatTimestamp(entry.timestamp)}</span>
                    {entry.serverName && (
                      <>
                        <span>•</span>
                        <span>{entry.serverName}</span>
                      </>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-gray-700 bg-gray-800 text-xs text-gray-500">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1">
              <ArrowUp className="w-3 h-3" />
              <ArrowDown className="w-3 h-3" />
              Navigate
            </span>
            <span>Enter Select</span>
            <span>Tab Toggle Server</span>
            <span>Esc Close</span>
          </div>
          <span>
            {filteredHistory.length} of {history.length} commands
          </span>
        </div>
      </div>
    </div>
  );
}

// Highlight matching text in command
function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;

  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const index = lowerText.indexOf(lowerQuery);

  if (index === -1) return text;

  return (
    <>
      {text.slice(0, index)}
      <span className="bg-cyan-500/30 text-cyan-300">
        {text.slice(index, index + query.length)}
      </span>
      {text.slice(index + query.length)}
    </>
  );
}
