/**
 * Terminal Buffer Search Component
 * Search and highlight text in terminal buffer with navigation
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { Terminal } from 'xterm';
import { SearchAddon } from '@xterm/addon-search';
import {
  Search,
  X,
  ChevronUp,
  ChevronDown,
  Download,
  CaseSensitive,
  Regex,
} from 'lucide-react';

interface TerminalSearchProps {
  terminal: Terminal | null;
  searchAddon: SearchAddon | null;
  sessionId: string;
  onClose: () => void;
}

interface SearchOptions {
  caseSensitive: boolean;
  regex: boolean;
  wholeWord: boolean;
}

export default function TerminalSearch({
  terminal,
  searchAddon,
  sessionId,
  onClose,
}: TerminalSearchProps) {
  const [query, setQuery] = useState('');
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const [currentMatch, setCurrentMatch] = useState<number>(0);
  const [options, setOptions] = useState<SearchOptions>({
    caseSensitive: false,
    regex: false,
    wholeWord: false,
  });
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Search function
  const search = useCallback((direction: 'next' | 'prev' = 'next') => {
    if (!searchAddon || !query) return;

    const searchOptions = {
      caseSensitive: options.caseSensitive,
      regex: options.regex,
      wholeWord: options.wholeWord,
      incremental: false,
    };

    let found: boolean;
    if (direction === 'next') {
      found = searchAddon.findNext(query, searchOptions);
    } else {
      found = searchAddon.findPrevious(query, searchOptions);
    }

    if (found) {
      setCurrentMatch(prev => direction === 'next' ? prev + 1 : Math.max(0, prev - 1));
    }
  }, [searchAddon, query, options]);

  // Incremental search on query change
  useEffect(() => {
    if (!searchAddon || !query) {
      setMatchCount(null);
      setCurrentMatch(0);
      return;
    }

    const found = searchAddon.findNext(query, {
      caseSensitive: options.caseSensitive,
      regex: options.regex,
      wholeWord: options.wholeWord,
      incremental: true,
    });

    if (found) {
      setCurrentMatch(1);
      // Note: xterm search addon doesn't provide total match count
      // We would need to count manually by iterating, but that's expensive
      setMatchCount(null);
    } else {
      setMatchCount(0);
      setCurrentMatch(0);
    }
  }, [searchAddon, query, options]);

  // Handle keyboard shortcuts
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      search(e.shiftKey ? 'prev' : 'next');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      handleClose();
    } else if (e.key === 'F3') {
      e.preventDefault();
      search(e.shiftKey ? 'prev' : 'next');
    }
  };

  // Close and clear search
  const handleClose = () => {
    if (searchAddon) {
      searchAddon.clearDecorations();
    }
    onClose();
  };

  // Download terminal log
  const handleDownloadLog = () => {
    if (!terminal) return;

    // Get all buffer content
    const buffer = terminal.buffer.active;
    const lines: string[] = [];

    for (let i = 0; i < buffer.length; i++) {
      const line = buffer.getLine(i);
      if (line) {
        lines.push(line.translateToString(true));
      }
    }

    const content = lines.join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `terminal-log-${sessionId}-${timestamp}.txt`;

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Toggle option
  const toggleOption = (option: keyof SearchOptions) => {
    setOptions(prev => ({ ...prev, [option]: !prev[option] }));
  };

  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-gray-850 border-b border-gray-700">
      {/* Search Icon */}
      <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />

      {/* Search Input */}
      <div className="relative flex-1 max-w-md">
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search terminal output..."
          className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-cyan-500"
        />
        {query && (
          <div className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-500">
            {matchCount === 0 ? (
              <span className="text-red-400">No results</span>
            ) : matchCount !== null ? (
              <span>{currentMatch} / {matchCount}</span>
            ) : currentMatch > 0 ? (
              <span>Match {currentMatch}</span>
            ) : null}
          </div>
        )}
      </div>

      {/* Navigation */}
      <div className="flex items-center gap-0.5">
        <button
          onClick={() => search('prev')}
          disabled={!query}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded disabled:opacity-50"
          title="Previous (Shift+Enter)"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        <button
          onClick={() => search('next')}
          disabled={!query}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded disabled:opacity-50"
          title="Next (Enter)"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Search Options */}
      <div className="flex items-center gap-0.5 border-l border-gray-700 pl-2">
        <button
          onClick={() => toggleOption('caseSensitive')}
          className={`p-1.5 rounded ${
            options.caseSensitive
              ? 'text-cyan-400 bg-cyan-500/20'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
          title="Case Sensitive"
        >
          <CaseSensitive className="w-4 h-4" />
        </button>
        <button
          onClick={() => toggleOption('regex')}
          className={`p-1.5 rounded ${
            options.regex
              ? 'text-cyan-400 bg-cyan-500/20'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
          title="Regular Expression"
        >
          <Regex className="w-4 h-4" />
        </button>
      </div>

      {/* Download Log */}
      <div className="border-l border-gray-700 pl-2">
        <button
          onClick={handleDownloadLog}
          className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
          title="Download Terminal Log"
        >
          <Download className="w-4 h-4" />
        </button>
      </div>

      {/* Close */}
      <button
        onClick={handleClose}
        className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-700 rounded"
        title="Close (Esc)"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
