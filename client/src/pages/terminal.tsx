/**
 * Terminal Page
 * Professional terminal with toolbar, themes, and history search
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { serversApi, sessionsApi, workspaceApi } from '@/lib/api';
import { useTerminal } from '@/hooks/useTerminal';
import terminalWs from '@/lib/websocket';
import toast from 'react-hot-toast';
import {
  Server,
  X,
  Plus,
  Maximize2,
  Minimize2,
  FolderOpen,
  Sparkles,
  SplitSquareVertical,
  SplitSquareHorizontal,
  Columns,
  PlaySquare,
  History,
  ScrollText,
  Settings,
} from 'lucide-react';
import type { Server as ServerType, TerminalSession, WorkspaceState } from '@/types';
import FileManager from '@/components/terminal/FileManager';
import { AIAssistantPanel } from '@/components/ai';
import TerminalToolbar from '@/components/terminal/TerminalToolbar';
import HistorySearch from '@/components/terminal/HistorySearch';
import TerminalSearch from '@/components/terminal/TerminalSearch';
import RestoreSessionModal from '@/components/terminal/RestoreSessionModal';
import { MultiExecPanel } from '@/components/terminal/MultiExecPanel';
import { SessionHistoryPanel } from '@/components/terminal/SessionHistoryPanel';
import { AIProceduresPanel } from '@/components/terminal/AIProceduresPanel';
import {
  LayoutNode,
  LayoutRenderer,
  createSingleLayout,
  splitLayout,
  removeFromLayout,
} from '@/components/terminal/SplitPane';

interface TabData {
  id: string;
  serverId: number;
  serverName: string;
  serverHost: string;
  serverUsername: string;
  serverTags?: string[];
  status: TerminalSession['status'];
  currentDirectory?: string;
  sshSessionId?: string; // Real SSH session UUID
}

interface HistoryEntry {
  id: number;
  command: string;
  timestamp: Date;
  serverId?: number;
  serverName?: string;
}

export default function TerminalPage() {
  const { serverId: paramServerId } = useParams();
  const navigate = useNavigate();

  const [tabs, setTabs] = useState<TabData[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showServerSelect, setShowServerSelect] = useState(false);
  const [showFileManager, setShowFileManager] = useState(false);
  const [showAIPanel, setShowAIPanel] = useState(false);
  const [showMultiExec, setShowMultiExec] = useState(false);
  const [showSessionHistory, setShowSessionHistory] = useState(false);
  const [showAIProcedures, setShowAIProcedures] = useState(false);
  const [showHistorySearch, setShowHistorySearch] = useState(false);
  const [commandHistory, setCommandHistory] = useState<HistoryEntry[]>([]);

  // Split view state
  const [layout, setLayout] = useState<LayoutNode | null>(null);
  const [showSplitMenu, setShowSplitMenu] = useState(false);

  // Workspace persistence state
  const [showRestorePrompt, setShowRestorePrompt] = useState(false);
  const [savedWorkspace, setSavedWorkspace] = useState<WorkspaceState | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(false);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Reference to terminal instances for command insertion
  const terminalInstancesRef = useRef<Map<string, { writeCommand: (cmd: string) => void }>>(new Map());

  const { data: serversData, isLoading: serversLoading } = useQuery({
    queryKey: ['servers'],
    queryFn: () => serversApi.list(),
  });

  const servers = serversData?.servers || [];

  // Auto-open terminal for paramServerId
  useEffect(() => {
    if (paramServerId && servers.length > 0) {
      const server = servers.find((s: ServerType) => s.id === parseInt(paramServerId));
      if (server) {
        const existingTab = tabs.find((t) => t.serverId === server.id);
        if (!existingTab) {
          addTab(server);
        } else {
          setActiveTabId(existingTab.id);
        }
        // Clear the URL param
        navigate('/terminal', { replace: true });
      }
    }
  }, [paramServerId, servers]);

  const addTab = (server: ServerType, splitDirection?: 'horizontal' | 'vertical') => {
    const newTab: TabData = {
      id: `tab-${Date.now()}`,
      serverId: server.id,
      serverName: server.name,
      serverHost: server.host,
      serverUsername: server.username,
      serverTags: server.tags,
      status: 'disconnected',
    };
    setTabs((prev) => [...prev, newTab]);

    // Handle layout
    if (splitDirection && activeTabId && layout) {
      // Split the current active terminal
      const newLayout = splitLayout(layout, activeTabId, newTab.id, splitDirection);
      setLayout(newLayout);
    } else if (!layout) {
      // First terminal - create single layout
      setLayout(createSingleLayout(newTab.id));
    } else {
      // Add to tabs but use single layout with new tab
      setLayout(createSingleLayout(newTab.id));
    }

    setActiveTabId(newTab.id);
    setShowServerSelect(false);
    setShowSplitMenu(false);
  };

  // Handle split action
  const handleSplit = (direction: 'horizontal' | 'vertical') => {
    setShowServerSelect(true);
    setShowSplitMenu(false);
    // Store direction for when server is selected
    (window as any).__splitDirection = direction;
  };

  // Modified addTab to check for split direction
  const addTabWithSplit = (server: ServerType) => {
    const splitDirection = (window as any).__splitDirection as 'horizontal' | 'vertical' | undefined;
    delete (window as any).__splitDirection;
    addTab(server, splitDirection);
  };

  // Active tab helper (defined early for use in effects)
  const activeTab = tabs.find((t) => t.id === activeTabId);

  // Fetch command history
  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const response = await sessionsApi.getHistory({ limit: 500 });
        if (response.history) {
          setCommandHistory(
            response.history.map((h: any, idx: number) => ({
              id: idx,
              command: h.command,
              timestamp: new Date(h.timestamp),
              serverId: h.server_id,
              serverName: h.server_name,
            }))
          );
        }
      } catch (error) {
        console.error('Failed to fetch history:', error);
      }
    };
    fetchHistory();
  }, []);

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+R for history search
      if (e.ctrlKey && e.key === 'r' && activeTab) {
        e.preventDefault();
        setShowHistorySearch(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTab]);

  // Handle history command selection
  const handleHistorySelect = useCallback((command: string) => {
    if (activeTabId) {
      const instance = terminalInstancesRef.current.get(activeTabId);
      if (instance) {
        instance.writeCommand(command);
      }
    }
    setShowHistorySearch(false);
  }, [activeTabId]);

  // Update tab directory
  const updateTabDirectory = useCallback((tabId: string, directory: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, currentDirectory: directory } : t))
    );
  }, []);

  // Check for saved workspace on mount
  useEffect(() => {
    const checkSavedWorkspace = async () => {
      try {
        const { workspace } = await workspaceApi.get();
        if (workspace && workspace.tabs && workspace.tabs.length > 0) {
          setSavedWorkspace(workspace);
          setShowRestorePrompt(true);
        }
      } catch (error) {
        console.error('Failed to check saved workspace:', error);
      }
    };
    checkSavedWorkspace();
  }, []);

  // Auto-save workspace (debounced 2 seconds)
  useEffect(() => {
    if (tabs.length === 0 || isRestoringSession) return;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      const tabsToSave = tabs.map(t => ({
        id: t.id,
        serverId: t.serverId,
        serverName: t.serverName,
        serverHost: t.serverHost,
        serverUsername: t.serverUsername,
        serverTags: t.serverTags,
        currentDirectory: t.currentDirectory,
      }));

      workspaceApi.save({
        tabs: tabsToSave,
        layout: layout,
        activeTabId: activeTabId,
      }).catch(console.error);
    }, 2000);

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [tabs, layout, activeTabId, isRestoringSession]);

  // Handle restore workspace
  const handleRestoreWorkspace = useCallback(() => {
    if (!savedWorkspace) return;

    setIsRestoringSession(true);

    // Restore tabs as disconnected
    const restoredTabs: TabData[] = savedWorkspace.tabs.map(tab => ({
      id: tab.id,
      serverId: tab.serverId,
      serverName: tab.serverName,
      serverHost: tab.serverHost,
      serverUsername: tab.serverUsername,
      serverTags: tab.serverTags,
      currentDirectory: tab.currentDirectory,
      status: 'disconnected' as const,
      sshSessionId: undefined,
    }));

    setTabs(restoredTabs);
    setLayout(savedWorkspace.layout || (restoredTabs[0] ? createSingleLayout(restoredTabs[0].id) : null));
    setActiveTabId(savedWorkspace.active_tab_id || restoredTabs[0]?.id || null);
    setShowRestorePrompt(false);

    toast.success(`Ripristinate ${restoredTabs.length} sessioni`);

    // Allow auto-save after a short delay
    setTimeout(() => setIsRestoringSession(false), 1000);
  }, [savedWorkspace]);

  // Handle dismiss restore prompt
  const handleDismissRestore = useCallback(() => {
    workspaceApi.clear().catch(console.error);
    setShowRestorePrompt(false);
    setSavedWorkspace(null);
  }, []);

  const closeTab = (tabId: string) => {
    setTabs((prev) => {
      const newTabs = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId && newTabs.length > 0) {
        setActiveTabId(newTabs[newTabs.length - 1].id);
      } else if (newTabs.length === 0) {
        setActiveTabId(null);
      }
      return newTabs;
    });

    // Update layout
    if (layout) {
      const newLayout = removeFromLayout(layout, tabId);
      setLayout(newLayout);
    }
  };

  const updateTabStatus = (tabId: string, status: TerminalSession['status'], sshSessionId?: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? { ...t, status, ...(sshSessionId && { sshSessionId }) } : t))
    );
  };

  return (
    <div className={`h-full flex flex-col ${isFullscreen ? 'fixed inset-0 z-50 bg-gray-900' : ''}`}>
      {/* History Search Modal */}
      <HistorySearch
        isOpen={showHistorySearch}
        onClose={() => setShowHistorySearch(false)}
        onSelect={handleHistorySelect}
        history={commandHistory}
        currentServerId={activeTab?.serverId}
      />

      {/* Restore Session Modal */}
      {showRestorePrompt && savedWorkspace && (
        <RestoreSessionModal
          isOpen={showRestorePrompt}
          workspace={savedWorkspace}
          onRestore={handleRestoreWorkspace}
          onDismiss={handleDismissRestore}
        />
      )}

      {/* Tab Bar */}
      <div className="flex items-center gap-1 px-2 py-1.5 bg-gray-800 border-b border-gray-700">
        {/* Tabs - scrollable area */}
        <div className="flex items-center gap-1 flex-shrink overflow-x-auto">
          {tabs.map((tab) => (
            <TabButton
              key={tab.id}
              tab={tab}
              isActive={tab.id === activeTabId}
              onClick={() => setActiveTabId(tab.id)}
              onClose={() => closeTab(tab.id)}
            />
          ))}
        </div>

        {/* Add Tab Button */}
        <button
          onClick={() => setShowServerSelect(!showServerSelect)}
          className="flex-shrink-0 p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
          title="New Terminal"
        >
          <Plus className="w-4 h-4" />
        </button>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Actions */}
        {activeTab && (
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Split Menu */}
            <button
              onClick={() => setShowSplitMenu(!showSplitMenu)}
              className={`p-2 rounded transition-colors ${
                showSplitMenu
                  ? 'bg-cyan-600 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-gray-700'
              }`}
              title="Split Terminal"
            >
              <Columns className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowAIPanel(!showAIPanel)}
              className={`p-2 rounded transition-colors ${
                showAIPanel
                  ? 'bg-purple-600 text-white'
                  : 'text-gray-400 hover:text-purple-400 hover:bg-gray-700'
              }`}
              title="AI Assistant"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowMultiExec(!showMultiExec)}
              className={`p-2 rounded transition-colors ${
                showMultiExec
                  ? 'bg-orange-600 text-white'
                  : 'text-gray-400 hover:text-orange-400 hover:bg-gray-700'
              }`}
              title="Multi-Execution"
            >
              <PlaySquare className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowSessionHistory(!showSessionHistory)}
              className={`p-2 rounded transition-colors ${
                showSessionHistory
                  ? 'bg-green-600 text-white'
                  : 'text-gray-400 hover:text-green-400 hover:bg-gray-700'
              }`}
              title="Session History"
            >
              <History className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowAIProcedures(!showAIProcedures)}
              className={`p-2 rounded transition-colors ${
                showAIProcedures
                  ? 'bg-indigo-600 text-white'
                  : 'text-gray-400 hover:text-indigo-400 hover:bg-gray-700'
              }`}
              title="AI Procedures"
            >
              <ScrollText className="w-4 h-4" />
            </button>
            <button
              onClick={() => setShowFileManager(!showFileManager)}
              className={`p-2 rounded transition-colors ${
                showFileManager
                  ? 'bg-cyan-600 text-white'
                  : 'text-gray-400 hover:text-white hover:bg-gray-700'
              }`}
              title="File Manager"
            >
              <FolderOpen className="w-4 h-4" />
            </button>
            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="p-2 text-gray-400 hover:text-white hover:bg-gray-700 rounded transition-colors"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Server Select Dropdown - Fixed position, outside tab bar */}
      {showServerSelect && (
        <>
          <div
            className="fixed inset-0 z-[100]"
            onClick={() => setShowServerSelect(false)}
          />
          <div className="fixed left-16 top-24 z-[101] w-72 bg-gray-800 rounded-lg shadow-2xl border border-gray-600 max-h-96 overflow-y-auto">
            <div className="p-2 border-b border-gray-700 text-xs text-gray-400 font-medium">
              Seleziona Server
            </div>
            {serversLoading ? (
              <div className="p-4 text-center">
                <div className="animate-spin rounded-full h-6 w-6 border-t-2 border-b-2 border-cyan-500 mx-auto"></div>
              </div>
            ) : (
              <>
                {servers.length > 0 && (
                  <div className="py-1">
                    {servers.map((server: ServerType) => (
                      <div
                        key={server.id}
                        className="flex items-center gap-2 px-3 py-2 hover:bg-gray-700 transition-colors group"
                      >
                        <button
                          onClick={() => addTabWithSplit(server)}
                          className="flex-1 flex items-center gap-3 text-left min-w-0"
                        >
                          <Server className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm text-white truncate">{server.name}</p>
                            <p className="text-xs text-gray-400 truncate">
                              {server.username}@{server.host}
                            </p>
                          </div>
                        </button>
                        <Link
                          to={`/servers?edit=${server.id}`}
                          className="flex-shrink-0 p-1.5 rounded hover:bg-gray-600 text-gray-500 hover:text-white transition-colors"
                          title="Modifica server"
                        >
                          <Settings className="w-4 h-4" />
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
                <div className="border-t border-gray-700 p-2">
                  <Link
                    to="/servers"
                    className="flex items-center gap-3 px-3 py-2 rounded hover:bg-gray-700 transition-colors text-green-400"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="text-sm font-medium">Aggiungi nuovo server</span>
                  </Link>
                </div>
              </>
            )}
          </div>
        </>
      )}

      {/* Split Menu Dropdown */}
      {showSplitMenu && (
        <>
          <div
            className="fixed inset-0 z-[100]"
            onClick={() => setShowSplitMenu(false)}
          />
          <div className="fixed right-16 top-24 z-[101] w-48 bg-gray-800 rounded-lg shadow-2xl border border-gray-600">
            <div className="p-2 text-xs text-gray-400 border-b border-gray-700">
              Split Terminal
            </div>
            <div className="p-1">
              <button
                onClick={() => handleSplit('horizontal')}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 rounded"
              >
                <SplitSquareVertical className="w-4 h-4" />
                Split Right
              </button>
              <button
                onClick={() => handleSplit('vertical')}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 rounded"
              >
                <SplitSquareHorizontal className="w-4 h-4" />
                Split Down
              </button>
            </div>
          </div>
        </>
      )}

      {/* Content Area */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Terminal Area */}
        <div className={`flex-1 flex flex-col min-w-0 min-h-0 ${showFileManager || showAIPanel || showMultiExec || showSessionHistory || showAIProcedures ? 'border-r border-gray-700' : ''}`}>
          {tabs.length === 0 ? (
            <EmptyState onSelectServer={(server) => addTab(server)} servers={servers} />
          ) : layout && (layout.type === 'split-h' || layout.type === 'split-v') ? (
            // Render split layout
            <LayoutRenderer
              layout={layout}
              onLayoutChange={setLayout}
              renderTerminal={(tabId) => {
                const tab = tabs.find((t) => t.id === tabId);
                if (!tab) return null;
                return (
                  <div className="w-full h-full flex flex-col">
                    <TerminalInstance
                      serverId={tab.serverId}
                      serverName={tab.serverName}
                      serverHost={tab.serverHost}
                      serverUsername={tab.serverUsername}
                      serverTags={tab.serverTags}
                      currentDirectory={tab.currentDirectory}
                      onStatusChange={(status) => updateTabStatus(tab.id, status)}
                      onDirectoryChange={(dir) => updateTabDirectory(tab.id, dir)}
                      onHistoryClick={() => setShowHistorySearch(true)}
                      onSplitClick={() => setShowSplitMenu(true)}
                      onRegister={(writeCmd) => {
                        terminalInstancesRef.current.set(tab.id, { writeCommand: writeCmd });
                      }}
                    />
                  </div>
                );
              }}
            />
          ) : (
            // Render single terminal (tabs mode)
            tabs.map((tab) => (
              <div
                key={tab.id}
                className={`flex-1 min-h-0 ${tab.id === activeTabId ? 'flex' : 'hidden'}`}
              >
                <TerminalInstance
                  serverId={tab.serverId}
                  serverName={tab.serverName}
                  serverHost={tab.serverHost}
                  serverUsername={tab.serverUsername}
                  serverTags={tab.serverTags}
                  currentDirectory={tab.currentDirectory}
                  onStatusChange={(status) => updateTabStatus(tab.id, status)}
                  onDirectoryChange={(dir) => updateTabDirectory(tab.id, dir)}
                  onHistoryClick={() => setShowHistorySearch(true)}
                  onSplitClick={() => setShowSplitMenu(true)}
                  onRegister={(writeCmd) => {
                    terminalInstancesRef.current.set(tab.id, { writeCommand: writeCmd });
                  }}
                />
              </div>
            ))
          )}
        </div>

        {/* AI Assistant Panel */}
        {showAIPanel && activeTab && (
          <AIAssistantPanel
            serverId={activeTab.serverId}
            sessionId={activeTab.sshSessionId || undefined}
            serverName={activeTab.serverName}
            onClose={() => setShowAIPanel(false)}
            onInsertCommand={(command, autoExecute) => {
              const instance = terminalInstancesRef.current.get(activeTab.id);
              if (instance) {
                // If autoExecute, append \r to execute the command
                instance.writeCommand(autoExecute ? command + '\r' : command);
              }
            }}
          />
        )}

        {/* File Manager Panel */}
        {showFileManager && activeTab && (
          <FileManager
            sessionId={activeTab.id}
            onClose={() => setShowFileManager(false)}
          />
        )}

        {/* Multi-Exec Panel */}
        {showMultiExec && (
          <div className="w-96 flex-shrink-0 border-l border-gray-700">
            <MultiExecPanel
              onClose={() => setShowMultiExec(false)}
            />
          </div>
        )}

        {/* Session History Panel */}
        {showSessionHistory && (
          <div className="w-96 flex-shrink-0 border-l border-gray-700">
            <SessionHistoryPanel
              onClose={() => setShowSessionHistory(false)}
              onReconnect={(serverId) => {
                const server = servers.find(s => s.id === serverId);
                if (server) {
                  addTab(server);
                  setShowSessionHistory(false);
                }
              }}
            />
          </div>
        )}

        {/* AI Procedures Panel */}
        {showAIProcedures && (
          <div className="w-96 flex-shrink-0 border-l border-gray-700">
            <AIProceduresPanel
              onClose={() => setShowAIProcedures(false)}
              serverId={activeTab?.serverId}
              sessionId={activeTab?.sshSessionId}
              onInsertCommand={(command, autoExecute) => {
                if (activeTab) {
                  const instance = terminalInstancesRef.current.get(activeTab.id);
                  if (instance) {
                    instance.writeCommand(autoExecute ? command + '\r' : command);
                  }
                }
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

interface TabButtonProps {
  tab: TabData;
  isActive: boolean;
  onClick: () => void;
  onClose: () => void;
}

function TabButton({ tab, isActive, onClick, onClose }: TabButtonProps) {
  const statusColors = {
    connecting: 'bg-yellow-500',
    connected: 'bg-green-500',
    disconnected: 'bg-gray-500',
    error: 'bg-red-500',
  };

  return (
    <div
      className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
        isActive
          ? 'bg-gray-700 text-white'
          : 'text-gray-400 hover:bg-gray-700/50 hover:text-gray-200'
      }`}
      onClick={onClick}
    >
      <div className={`w-2 h-2 rounded-full ${statusColors[tab.status]}`} />
      <span className="text-sm truncate max-w-[120px]">{tab.serverName}</span>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        className="p-0.5 rounded hover:bg-gray-600 opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

interface TerminalInstanceProps {
  serverId: number;
  serverName: string;
  serverHost: string;
  serverUsername: string;
  serverTags?: string[];
  currentDirectory?: string;
  onStatusChange: (status: TerminalSession['status'], sshSessionId?: string) => void;
  onDirectoryChange?: (directory: string) => void;
  onHistoryClick?: () => void;
  onSplitClick?: () => void;
  onRegister?: (writeCommand: (cmd: string) => void) => void;
}

function TerminalInstance({
  serverId,
  serverName,
  serverHost,
  serverUsername,
  serverTags,
  currentDirectory,
  onStatusChange,
  onDirectoryChange,
  onHistoryClick,
  onSplitClick,
  onRegister,
}: TerminalInstanceProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const initRef = useRef(false);
  const [showSearch, setShowSearch] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 769);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const {
    sessionId,
    status,
    currentTheme,
    terminalRef,
    searchAddonRef,
    initTerminal,
    connect,
    fit,
    setTheme,
  } = useTerminal({
    serverId,
    serverName,
    onStatusChange: (newStatus, sshSessionId) => onStatusChange(newStatus, sshSessionId),
    onError: (error) => toast.error(error),
  });

  // Detect keyboard open/close on mobile (via viewport resize)
  useEffect(() => {
    if (!isMobile) return;

    const initialHeight = window.innerHeight;
    const handleResize = () => {
      const currentHeight = window.innerHeight;
      // If height decreased significantly, keyboard is likely open
      setIsKeyboardOpen(currentHeight < initialHeight - 150);
      // Refit terminal when keyboard opens/closes
      fit();
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isMobile, fit]);

  // Listen for directory changes from WebSocket
  useEffect(() => {
    if (!sessionId) return;

    const unsubscribe = terminalWs.onMessage((message: any) => {
      if (message.type === 'directory_changed' && message.sessionId === sessionId) {
        onDirectoryChange?.(message.currentDirectory);
      }
    });

    return unsubscribe;
  }, [sessionId, onDirectoryChange]);

  // Function to write command to terminal (for AI insertion)
  const writeCommand = useCallback((command: string) => {
    if (sessionId) {
      // Send to SSH session (will appear in terminal)
      terminalWs.sendInput(sessionId, command);
    }
  }, [sessionId]);

  // Handle hidden input for mobile keyboard
  const handleMobileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (sessionId && e.target.value) {
      terminalWs.sendInput(sessionId, e.target.value);
      e.target.value = ''; // Clear input after sending
    }
  }, [sessionId]);

  // Handle special keys from mobile keyboard
  const handleMobileKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!sessionId) return;

    const keyMap: Record<string, string> = {
      'Enter': '\r',
      'Backspace': '\x7f',
      'Tab': '\t',
      'Escape': '\x1b',
      'ArrowUp': '\x1b[A',
      'ArrowDown': '\x1b[B',
      'ArrowLeft': '\x1b[D',
      'ArrowRight': '\x1b[C',
    };

    if (keyMap[e.key]) {
      e.preventDefault();
      terminalWs.sendInput(sessionId, keyMap[e.key]);
    }
  }, [sessionId]);

  // Focus hidden input to open mobile keyboard
  const openMobileKeyboard = useCallback(() => {
    hiddenInputRef.current?.focus();
  }, []);

  // Register the writeCommand function with parent
  useEffect(() => {
    if (onRegister) {
      onRegister(writeCommand);
    }
  }, [onRegister, writeCommand]);

  // Initialize terminal once
  useEffect(() => {
    if (containerRef.current && !initRef.current) {
      initRef.current = true;
      const cleanup = initTerminal(containerRef.current);
      // Fit after a short delay to ensure container has proper dimensions
      setTimeout(() => fit(), 100);
      return cleanup;
    }
  }, []);

  // Auto-connect
  useEffect(() => {
    if (status === 'disconnected' && initRef.current) {
      connect();
    }
  }, [status, connect]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => fit();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [fit]);

  // Handle container resize with ResizeObserver (for AI panel open/close)
  useEffect(() => {
    if (!containerRef.current) return;

    const resizeObserver = new ResizeObserver(() => {
      // Debounce the fit call slightly to avoid excessive calls
      requestAnimationFrame(() => fit());
    });

    resizeObserver.observe(containerRef.current);
    return () => resizeObserver.disconnect();
  }, [fit]);

  // Handle Ctrl+F for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        setShowSearch(true);
      }
    };

    const container = containerRef.current;
    container?.addEventListener('keydown', handleKeyDown);
    return () => container?.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="terminal-wrapper w-full"
    >
      {/* Professional Terminal Toolbar */}
      <TerminalToolbar
        serverInfo={{
          id: serverId,
          name: serverName,
          host: serverHost,
          username: serverUsername,
          tags: serverTags,
        }}
        connectionStatus={status}
        sessionId={sessionId || undefined}
        currentDirectory={currentDirectory}
        onHistoryClick={onHistoryClick}
        onSearchClick={() => setShowSearch(true)}
        onSplitClick={onSplitClick}
        onReconnect={connect}
        onThemeChange={setTheme}
        currentTheme={currentTheme}
      />

      {/* Terminal Search Bar */}
      {showSearch && (
        <TerminalSearch
          terminal={terminalRef.current}
          searchAddon={searchAddonRef.current}
          sessionId={sessionId || ''}
          onClose={() => setShowSearch(false)}
        />
      )}

      {/* Terminal Container */}
      <div
        ref={containerRef}
        className="terminal-container flex-1"
        onClick={() => {
          if (isMobile) {
            openMobileKeyboard();
          } else {
            // Focus terminal on click for desktop
            terminalRef.current?.focus();
            // Also try helper textarea
            const textarea = containerRef.current?.querySelector('.xterm-helper-textarea') as HTMLTextAreaElement;
            if (textarea) {
              textarea.focus();
            }
          }
        }}
        style={{
          backgroundColor: currentTheme === 'dracula' ? '#282a36' :
                          currentTheme === 'nord' ? '#2e3440' :
                          currentTheme === 'gruvbox' ? '#282828' :
                          currentTheme === 'one-dark' ? '#282c34' :
                          currentTheme === 'monokai' ? '#272822' :
                          '#1a1b26'
        }}
      />

      {/* Hidden input for mobile keyboard */}
      {isMobile && (
        <>
          <input
            ref={hiddenInputRef}
            type="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className="mobile-keyboard-input"
            onChange={handleMobileInput}
            onKeyDown={handleMobileKeyDown}
            style={{
              position: 'absolute',
              opacity: 0,
              height: 0,
              width: 0,
              padding: 0,
              border: 'none',
              pointerEvents: 'none',
            }}
          />
          {/* Floating keyboard button */}
          {!isKeyboardOpen && (
            <button
              onClick={openMobileKeyboard}
              className="fixed right-4 z-40 bg-cyan-600 hover:bg-cyan-500 text-white p-3 rounded-full shadow-lg active:scale-95 transition-transform"
              style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="4" width="20" height="16" rx="2"/>
                <path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 16h8"/>
              </svg>
            </button>
          )}
        </>
      )}
    </div>
  );
}

interface EmptyStateProps {
  servers: ServerType[];
  onSelectServer: (server: ServerType) => void;
}

function EmptyState({ servers, onSelectServer }: EmptyStateProps) {
  return (
    <div className="h-full flex items-center justify-center bg-gray-900">
      <div className="text-center max-w-md px-4">
        <div className="w-16 h-16 bg-cyan-600/20 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Server className="w-8 h-8 text-cyan-400" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">
          Select a Server
        </h3>
        <p className="text-gray-400 mb-6">
          Choose a server from the list below to start a new terminal session
        </p>

        {servers.length === 0 ? (
          <p className="text-gray-500 text-sm">
            No servers configured. Add a server first.
          </p>
        ) : (
          <div className="grid gap-2 max-h-64 overflow-y-auto">
            {servers.map((server) => (
              <button
                key={server.id}
                onClick={() => onSelectServer(server)}
                className="flex items-center gap-3 p-3 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg transition-colors text-left"
              >
                <Server className="w-5 h-5 text-cyan-400 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-white font-medium truncate">{server.name}</p>
                  <p className="text-sm text-gray-400 truncate">
                    {server.username}@{server.host}:{server.port}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
