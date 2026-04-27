/**
 * Terminal Hook - Simplified version for debugging
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { Terminal, ITheme } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import { WebLinksAddon } from 'xterm-addon-web-links';
import { SearchAddon } from '@xterm/addon-search';
import terminalWs from '@/lib/websocket';
import type { TerminalSession, WSMessage } from '@/types';

// Terminal theme definitions
export const TERMINAL_THEMES: Record<string, ITheme> = {
  'tokyo-night': {
    background: '#1a1b26',
    foreground: '#a9b1d6',
    cursor: '#c0caf5',
    selectionBackground: '#33467c',
    black: '#32344a',
    red: '#f7768e',
    green: '#9ece6a',
    yellow: '#e0af68',
    blue: '#7aa2f7',
    magenta: '#ad8ee6',
    cyan: '#449dab',
    white: '#787c99',
    brightBlack: '#444b6a',
    brightRed: '#ff7a93',
    brightGreen: '#b9f27c',
    brightYellow: '#ff9e64',
    brightBlue: '#7da6ff',
    brightMagenta: '#bb9af7',
    brightCyan: '#0db9d7',
    brightWhite: '#acb0d0',
  },
  'dracula': {
    background: '#282a36',
    foreground: '#f8f8f2',
    cursor: '#f8f8f2',
    selectionBackground: '#44475a',
    black: '#21222c',
    red: '#ff5555',
    green: '#50fa7b',
    yellow: '#f1fa8c',
    blue: '#bd93f9',
    magenta: '#ff79c6',
    cyan: '#8be9fd',
    white: '#f8f8f2',
    brightBlack: '#6272a4',
    brightRed: '#ff6e6e',
    brightGreen: '#69ff94',
    brightYellow: '#ffffa5',
    brightBlue: '#d6acff',
    brightMagenta: '#ff92df',
    brightCyan: '#a4ffff',
    brightWhite: '#ffffff',
  },
  'nord': {
    background: '#2e3440',
    foreground: '#d8dee9',
    cursor: '#d8dee9',
    selectionBackground: '#434c5e',
    black: '#3b4252',
    red: '#bf616a',
    green: '#a3be8c',
    yellow: '#ebcb8b',
    blue: '#81a1c1',
    magenta: '#b48ead',
    cyan: '#88c0d0',
    white: '#e5e9f0',
    brightBlack: '#4c566a',
    brightRed: '#bf616a',
    brightGreen: '#a3be8c',
    brightYellow: '#ebcb8b',
    brightBlue: '#81a1c1',
    brightMagenta: '#b48ead',
    brightCyan: '#8fbcbb',
    brightWhite: '#eceff4',
  },
  'gruvbox': {
    background: '#282828',
    foreground: '#ebdbb2',
    cursor: '#ebdbb2',
    selectionBackground: '#504945',
    black: '#282828',
    red: '#cc241d',
    green: '#98971a',
    yellow: '#d79921',
    blue: '#458588',
    magenta: '#b16286',
    cyan: '#689d6a',
    white: '#a89984',
    brightBlack: '#928374',
    brightRed: '#fb4934',
    brightGreen: '#b8bb26',
    brightYellow: '#fabd2f',
    brightBlue: '#83a598',
    brightMagenta: '#d3869b',
    brightCyan: '#8ec07c',
    brightWhite: '#ebdbb2',
  },
  'one-dark': {
    background: '#282c34',
    foreground: '#abb2bf',
    cursor: '#528bff',
    selectionBackground: '#3e4451',
    black: '#282c34',
    red: '#e06c75',
    green: '#98c379',
    yellow: '#e5c07b',
    blue: '#61afef',
    magenta: '#c678dd',
    cyan: '#56b6c2',
    white: '#abb2bf',
    brightBlack: '#5c6370',
    brightRed: '#e06c75',
    brightGreen: '#98c379',
    brightYellow: '#e5c07b',
    brightBlue: '#61afef',
    brightMagenta: '#c678dd',
    brightCyan: '#56b6c2',
    brightWhite: '#ffffff',
  },
  'monokai': {
    background: '#272822',
    foreground: '#f8f8f2',
    cursor: '#f8f8f0',
    selectionBackground: '#49483e',
    black: '#272822',
    red: '#f92672',
    green: '#a6e22e',
    yellow: '#f4bf75',
    blue: '#66d9ef',
    magenta: '#ae81ff',
    cyan: '#a1efe4',
    white: '#f8f8f2',
    brightBlack: '#75715e',
    brightRed: '#f92672',
    brightGreen: '#a6e22e',
    brightYellow: '#f4bf75',
    brightBlue: '#66d9ef',
    brightMagenta: '#ae81ff',
    brightCyan: '#a1efe4',
    brightWhite: '#f9f8f5',
  },
};

interface UseTerminalOptions {
  serverId: number;
  serverName: string;
  theme?: string;
  onStatusChange?: (status: TerminalSession['status'], sessionId?: string) => void;
  onError?: (error: string) => void;
}

export function useTerminal(options: UseTerminalOptions) {
  const { serverId, theme = 'tokyo-night', onStatusChange, onError } = options;
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [status, setStatus] = useState<TerminalSession['status']>('disconnected');
  const [currentTheme, setCurrentTheme] = useState<string>(theme);

  const terminalRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const inputHandlerRef = useRef<{ dispose: () => void } | null>(null);
  const isConnectedRef = useRef(false);

  // Refs for callbacks to avoid useEffect re-runs
  const onStatusChangeRef = useRef(onStatusChange);
  const onErrorRef = useRef(onError);

  // Keep refs updated
  useEffect(() => {
    onStatusChangeRef.current = onStatusChange;
    onErrorRef.current = onError;
  });

  // Set terminal theme
  const setTheme = useCallback((themeId: string) => {
    const newTheme = TERMINAL_THEMES[themeId] || TERMINAL_THEMES['tokyo-night'];
    if (terminalRef.current) {
      terminalRef.current.options.theme = newTheme;
    }
    setCurrentTheme(themeId);
    localStorage.setItem('terminal-theme', themeId);
  }, []);

  // Initialize terminal
  const initTerminal = useCallback((container: HTMLDivElement) => {
    // Dispose existing terminal
    if (terminalRef.current) {
      terminalRef.current.dispose();
      terminalRef.current = null;
    }

    containerRef.current = container;

    const savedTheme = localStorage.getItem('terminal-theme') || 'tokyo-night';
    const terminalTheme = TERMINAL_THEMES[savedTheme] || TERMINAL_THEMES['tokyo-night'];
    const isMobile = window.innerWidth < 769;

    const terminal = new Terminal({
      fontFamily: 'JetBrains Mono, Fira Code, Consolas, monospace',
      fontSize: isMobile ? 12 : 14,
      lineHeight: 1.2,
      cursorBlink: true,
      cursorStyle: 'block',
      theme: terminalTheme,
      scrollback: 10000,
      convertEol: true,
      // Prevent focus stealing during initialization
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();
    const searchAddon = new SearchAddon();

    terminal.loadAddon(fitAddon);
    terminal.loadAddon(webLinksAddon);
    terminal.loadAddon(searchAddon);

    terminal.open(container);

    terminalRef.current = terminal;
    fitAddonRef.current = fitAddon;
    searchAddonRef.current = searchAddon;

    // Fit terminal to container
    setTimeout(() => {
      try {
        fitAddon.fit();
      } catch (e) {
        // Ignore fit errors during initialization
      }
    }, 100);

    return () => {
      if (inputHandlerRef.current) {
        inputHandlerRef.current.dispose();
        inputHandlerRef.current = null;
      }
      terminal.dispose();
    };
  }, []);

  // Connect to server
  const connect = useCallback(async () => {
    if (!terminalRef.current || !fitAddonRef.current) {
      onErrorRef.current?.('Terminal not initialized');
      return;
    }

    if (isConnectedRef.current) {
      return; // Already connecting/connected
    }

    setStatus('connecting');
    onStatusChangeRef.current?.('connecting');

    try {
      fitAddonRef.current.fit();

      if (!terminalWs.isConnected()) {
        await terminalWs.connect();
      }

      terminalWs.connectToServer(
        serverId,
        terminalRef.current.cols,
        terminalRef.current.rows
      );
    } catch (error) {
      setStatus('error');
      onStatusChangeRef.current?.('error');
      onErrorRef.current?.((error as Error).message);
    }
  }, [serverId]);

  // Disconnect from server
  const disconnect = useCallback(() => {
    if (sessionIdRef.current) {
      terminalWs.disconnectSession(sessionIdRef.current);
    }
    sessionIdRef.current = null;
    isConnectedRef.current = false;
    setSessionId(null);
    setStatus('disconnected');
    onStatusChangeRef.current?.('disconnected');
  }, []);

  // Clear terminal
  const clear = useCallback(() => {
    terminalRef.current?.clear();
  }, []);

  // Copy selection to clipboard
  const copySelection = useCallback(() => {
    const selection = terminalRef.current?.getSelection();
    if (selection) {
      navigator.clipboard.writeText(selection);
      return true;
    }
    return false;
  }, []);

  // Handle WebSocket messages - SINGLE handler that stays mounted
  useEffect(() => {
    const handleMessage = (message: WSMessage) => {
      // Filter messages: only skip if BOTH sessionIds are set AND they don't match
      // This allows initial 'connected' message to set our sessionId
      if (message.sessionId && sessionIdRef.current && message.sessionId !== sessionIdRef.current) {
        return;
      }

      switch (message.type) {
        case 'status':
          if (message.data === 'connecting') {
            setStatus('connecting');
            onStatusChangeRef.current?.('connecting');
          } else if (message.data === 'connected' && message.sessionId) {
            sessionIdRef.current = message.sessionId;
            isConnectedRef.current = true;
            setSessionId(message.sessionId);
            setStatus('connected');
            onStatusChangeRef.current?.('connected', message.sessionId);

            // Setup input handler ONCE
            if (terminalRef.current && !inputHandlerRef.current) {
              inputHandlerRef.current = terminalRef.current.onData((data) => {
                if (sessionIdRef.current && terminalWs.isConnected()) {
                  terminalWs.sendInput(sessionIdRef.current, data);
                }
              });

              // Focus terminal
              terminalRef.current.focus();
              // Also try to focus the internal textarea
              const textarea = containerRef.current?.querySelector('.xterm-helper-textarea') as HTMLTextAreaElement;
              if (textarea) {
                textarea.focus();
              }

              // Send resize
              if (fitAddonRef.current) {
                fitAddonRef.current.fit();
                terminalWs.resize(
                  message.sessionId,
                  terminalRef.current.cols,
                  terminalRef.current.rows
                );
              }
            }
          } else if (message.data === 'closed' || message.data === 'disconnected') {
            sessionIdRef.current = null;
            isConnectedRef.current = false;
            setSessionId(null);
            setStatus('disconnected');
            onStatusChangeRef.current?.('disconnected');
            terminalRef.current?.writeln('\r\n\x1b[33m[Connection closed]\x1b[0m');
          }
          break;

        case 'output':
          if (message.data && terminalRef.current) {
            terminalRef.current.write(message.data);
          }
          break;

        case 'error':
          setStatus('error');
          onStatusChangeRef.current?.('error');
          onErrorRef.current?.(message.error || 'Unknown error');
          terminalRef.current?.writeln(`\r\n\x1b[31m[Error: ${message.error}]\x1b[0m`);
          break;
      }
    };

    const unsubscribe = terminalWs.onMessage(handleMessage);

    return () => {
      unsubscribe();
      if (inputHandlerRef.current) {
        inputHandlerRef.current.dispose();
        inputHandlerRef.current = null;
      }
    };
  }, []); // Empty deps - callbacks accessed via refs to prevent re-subscription

  // Fit terminal
  const fit = useCallback(() => {
    if (!fitAddonRef.current || !containerRef.current || !terminalRef.current) return;

    const { offsetWidth, offsetHeight } = containerRef.current;
    if (offsetWidth > 50 && offsetHeight > 50) {
      try {
        fitAddonRef.current.fit();
        if (sessionIdRef.current && terminalWs.isConnected()) {
          terminalWs.resize(sessionIdRef.current, terminalRef.current.cols, terminalRef.current.rows);
        }
      } catch (e) {
        // Ignore fit errors
      }
    }
  }, []);

  // Write to terminal
  const write = useCallback((data: string) => {
    terminalRef.current?.write(data);
  }, []);

  // Send command
  const sendCommand = useCallback((command: string) => {
    if (sessionIdRef.current && terminalWs.isConnected()) {
      terminalWs.sendInput(sessionIdRef.current, command + '\r');
    }
  }, []);

  // Get terminal buffer content
  const getBufferContent = useCallback(() => {
    if (!terminalRef.current) return '';

    const buffer = terminalRef.current.buffer.active;
    const lines: string[] = [];

    for (let i = 0; i < buffer.length; i++) {
      const line = buffer.getLine(i);
      if (line) {
        lines.push(line.translateToString(true));
      }
    }

    return lines.join('\n');
  }, []);

  return {
    sessionId,
    status,
    currentTheme,
    terminalRef,
    searchAddonRef,
    initTerminal,
    connect,
    disconnect,
    clear,
    copySelection,
    fit,
    write,
    sendCommand,
    setTheme,
    getBufferContent,
    isConnected: status === 'connected',
  };
}

export default useTerminal;
