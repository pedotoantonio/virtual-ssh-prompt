/**
 * Main Layout Component - Responsive for Desktop & Mobile
 */

import { useState, useEffect } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  LayoutDashboard,
  Terminal,
  Server,
  FileCode,
  ScrollText,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  ChevronDown,
  ArrowLeftRight,
  Copy,
  Key,
  MoreHorizontal,
} from 'lucide-react';

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/terminal', label: 'Terminal', icon: Terminal },
  { path: '/servers', label: 'Servers', icon: Server },
  { path: '/sftp', label: 'SFTP', icon: Copy },
  { path: '/tunnels', label: 'Tunnels', icon: ArrowLeftRight },
  { path: '/sshkeys', label: 'SSH Keys', icon: Key },
  { path: '/snippets', label: 'Snippets', icon: FileCode },
  { path: '/logs', label: 'Logs', icon: ScrollText },
];

const adminNavItems = [
  { path: '/users', label: 'Users', icon: Users },
];

// Mobile bottom nav items (limited to 5 for space)
const mobileNavItems = [
  { path: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { path: '/terminal', label: 'Terminal', icon: Terminal },
  { path: '/servers', label: 'Servers', icon: Server },
  { path: '/sftp', label: 'SFTP', icon: Copy },
  { path: '/more', label: 'More', icon: MoreHorizontal },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Detect mobile
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 769);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Close sidebar on mobile by default
  useEffect(() => {
    if (isMobile) {
      setSidebarOpen(false);
    }
  }, [isMobile]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isActive = (path: string) => {
    if (path === '/terminal') {
      return location.pathname.startsWith('/terminal');
    }
    if (path === '/more') {
      return ['/tunnels', '/sshkeys', '/snippets', '/logs', '/settings', '/users'].some(p =>
        location.pathname.startsWith(p)
      );
    }
    return location.pathname === path;
  };

  // Mobile Layout
  if (isMobile) {
    return (
      <div className="h-screen bg-gray-900 text-gray-100 flex flex-col">
        {/* Mobile Header */}
        <header className="mobile-header">
          <Link to="/dashboard" className="flex items-center gap-2">
            <Terminal className="w-6 h-6 text-cyan-500" />
            <span className="font-bold">SSH Prompt</span>
          </Link>

          <button
            onClick={() => setUserMenuOpen(!userMenuOpen)}
            className="flex items-center gap-2 p-2 rounded-lg"
          >
            <div className="w-8 h-8 bg-cyan-600 rounded-full flex items-center justify-center">
              <span className="text-sm font-medium">
                {user?.email?.charAt(0).toUpperCase()}
              </span>
            </div>
          </button>

          {/* User Menu Dropdown */}
          {userMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setUserMenuOpen(false)}
              />
              <div className="absolute right-4 top-14 w-48 bg-gray-800 rounded-lg shadow-lg border border-gray-700 z-50">
                <div className="p-3 border-b border-gray-700">
                  <div className="text-sm font-medium truncate">{user?.email}</div>
                  <div className="text-xs text-cyan-400 capitalize">{user?.role}</div>
                </div>
                <div className="p-2">
                  <Link
                    to="/settings"
                    onClick={() => setUserMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-gray-300 hover:bg-gray-700 rounded-lg"
                  >
                    <Settings className="w-4 h-4" />
                    Settings
                  </Link>
                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-gray-700 rounded-lg"
                  >
                    <LogOut className="w-4 h-4" />
                    Logout
                  </button>
                </div>
              </div>
            </>
          )}
        </header>

        {/* Main Content */}
        <main className={`mobile-content flex-1 ${
          location.pathname.startsWith('/terminal')
            ? 'terminal-page overflow-hidden'
            : 'overflow-auto'
        }`}>
          <Outlet />
        </main>

        {/* Mobile Bottom Navigation */}
        <nav className="mobile-nav">
          <div className="mobile-nav-items">
            {mobileNavItems.map((item) => {
              const Icon = item.icon;

              if (item.path === '/more') {
                return (
                  <button
                    key={item.path}
                    onClick={() => setMoreMenuOpen(!moreMenuOpen)}
                    className={`mobile-nav-item ${isActive(item.path) ? 'active' : ''}`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </button>
                );
              }

              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`mobile-nav-item ${isActive(item.path) ? 'active' : ''}`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* More Menu Modal */}
        {moreMenuOpen && (
          <>
            <div
              className="fixed inset-0 bg-black/50 z-40"
              onClick={() => setMoreMenuOpen(false)}
            />
            <div className="fixed bottom-20 left-4 right-4 bg-gray-800 rounded-xl border border-gray-700 z-50 overflow-hidden">
              <div className="p-2">
                <div className="swipe-indicator" />
              </div>
              <div className="grid grid-cols-3 gap-2 p-4">
                {[...navItems.slice(4), { path: '/settings', label: 'Settings', icon: Settings }].map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMoreMenuOpen(false)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-lg transition-colors ${
                        location.pathname === item.path
                          ? 'bg-cyan-600/20 text-cyan-400'
                          : 'text-gray-400 hover:bg-gray-700'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                      <span className="text-xs">{item.label}</span>
                    </Link>
                  );
                })}
                {user?.role === 'admin' && adminNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMoreMenuOpen(false)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-lg transition-colors ${
                        location.pathname === item.path
                          ? 'bg-cyan-600/20 text-cyan-400'
                          : 'text-gray-400 hover:bg-gray-700'
                      }`}
                    >
                      <Icon className="w-6 h-6" />
                      <span className="text-xs">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  // Desktop Layout
  return (
    <div className="h-screen bg-gray-900 text-gray-100 flex overflow-hidden">
      {/* Sidebar */}
      <aside
        className={`desktop-sidebar ${
          sidebarOpen ? 'w-64' : 'w-20'
        } bg-gray-800 border-r border-gray-700 transition-all duration-300 flex flex-col`}
      >
        {/* Logo */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-gray-700">
          {sidebarOpen && (
            <Link to="/dashboard" className="flex items-center gap-2">
              <Terminal className="w-8 h-8 text-cyan-500" />
              <span className="font-bold text-lg">SSH Prompt</span>
            </Link>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 rounded-lg hover:bg-gray-700 transition-colors"
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                  isActive(item.path)
                    ? 'bg-cyan-600 text-white'
                    : 'text-gray-400 hover:bg-gray-700 hover:text-gray-100'
                }`}
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                {sidebarOpen && <span>{item.label}</span>}
              </Link>
            );
          })}

          {user?.role === 'admin' && (
            <>
              <div className="pt-4 pb-2">
                {sidebarOpen && (
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    Admin
                  </span>
                )}
              </div>
              {adminNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
                      isActive(item.path)
                        ? 'bg-cyan-600 text-white'
                        : 'text-gray-400 hover:bg-gray-700 hover:text-gray-100'
                    }`}
                  >
                    <Icon className="w-5 h-5 flex-shrink-0" />
                    {sidebarOpen && <span>{item.label}</span>}
                  </Link>
                );
              })}
            </>
          )}
        </nav>

        {/* Settings */}
        <div className="p-4 border-t border-gray-700">
          <Link
            to="/settings"
            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg transition-colors ${
              isActive('/settings')
                ? 'bg-cyan-600 text-white'
                : 'text-gray-400 hover:bg-gray-700 hover:text-gray-100'
            }`}
          >
            <Settings className="w-5 h-5 flex-shrink-0" />
            {sidebarOpen && <span>Settings</span>}
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-16 bg-gray-800 border-b border-gray-700 flex items-center justify-between px-6">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-semibold capitalize">
              {location.pathname.split('/')[1] || 'Dashboard'}
            </h1>
          </div>

          {/* User Menu */}
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-gray-700 transition-colors"
            >
              <div className="w-8 h-8 bg-cyan-600 rounded-full flex items-center justify-center">
                <span className="text-sm font-medium">
                  {user?.email?.charAt(0).toUpperCase()}
                </span>
              </div>
              <span className="text-sm">{user?.email}</span>
              <ChevronDown className="w-4 h-4" />
            </button>

            {userMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setUserMenuOpen(false)}
                />
                <div className="absolute right-0 mt-2 w-48 bg-gray-800 rounded-lg shadow-lg border border-gray-700 z-20">
                  <div className="p-2">
                    <div className="px-3 py-2 text-xs text-gray-500">
                      Signed in as
                    </div>
                    <div className="px-3 py-1 text-sm font-medium truncate">
                      {user?.email}
                    </div>
                    <div className="px-3 py-1 text-xs text-cyan-400 capitalize">
                      {user?.role}
                    </div>
                  </div>
                  <div className="border-t border-gray-700">
                    <button
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-400 hover:bg-gray-700 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
