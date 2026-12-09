import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Compass,
  FileSearch,
  GitCompareArrows,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PlusCircle,
  ShieldAlert,
  Sparkles,
  UserCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from './BrandLogo';

interface AppShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ title, subtitle, actions, children }) => {
  const { profile, user, unreadNotifications, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/report/lost', label: 'Report Lost Item', icon: PlusCircle },
    { to: '/report/found', label: 'Report Found Item', icon: PackageCheck },
    { to: '/matches', label: 'AI Matching Center', icon: GitCompareArrows },
    { to: '/recovery', label: 'Recovery Center', icon: Handshake },
    { to: '/explore', label: 'Explore Public Reports', icon: Compass },
    { to: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { to: '/profile', label: 'Profile & Settings', icon: UserCircle },
    { to: '/demo', label: 'AI Demo Sandbox', icon: Sparkles },
  ];

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E8EBE7]">
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#E8EBE7]">
        <Link to="/" onClick={() => setSidebarOpen(false)}>
          <BrandLogo size="sm" />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#747B75] hover:bg-[#F8F8F4]"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            location.pathname === item.to ||
            (item.to === '/matches' && location.pathname.startsWith('/matches/')) ||
            (item.to === '/matches' && location.pathname.startsWith('/verify/'));

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                active
                  ? 'bg-[#DDF3E8] text-[#176B4D] font-semibold'
                  : 'text-[#59605A] hover:text-[#202522] hover:bg-[#F8F8F4]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#176B4D] text-white text-[11px] font-numeric font-bold">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        {profile?.role === 'admin' && (
          <div className="pt-3 mt-3 border-t border-[#E8EBE7]">
            <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#747B75]">
              Administration
            </div>
            <Link
              to="/admin"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                location.pathname.startsWith('/admin')
                  ? 'bg-[#176B4D] text-white font-semibold'
                  : 'text-[#202522] hover:bg-[#F8F8F4]'
              }`}
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Admin Control Center
            </Link>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-[#E8EBE7] bg-[#F8F8F4]/50">
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#202522] truncate">
                {profile?.full_name || user.email?.split('@')[0]}
              </p>
              <p className="text-xs text-[#747B75] truncate">{profile?.role === 'admin' ? 'Administrator' : 'Member'}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="p-2 rounded-xl text-[#747B75] hover:text-rose-600 hover:bg-white border border-transparent hover:border-[#E8EBE7] transition-all"
              title="Sign Out"
              aria-label="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <Link
            to="/auth"
            className="flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold hover:bg-[#11513A] transition-colors"
          >
            <FileSearch className="w-4 h-4" />
            Sign In / Register
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8F8F4] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#202522]/40 backdrop-blur-xs" onClick={() => setSidebarOpen(false)} />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-[#F8F8F4]/90 backdrop-blur-md border-b border-[#E8EBE7] px-4 sm:px-8 py-4">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-white border border-[#E8EBE7] text-[#202522]"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#202522]">{title}</h1>
                {subtitle && <p className="text-xs sm:text-sm text-[#747B75] mt-0.5">{subtitle}</p>}
              </div>
            </div>
            {actions && <div className="flex items-center gap-2.5">{actions}</div>}
          </div>
        </header>

        <main id="main-content" className="flex-1 px-4 sm:px-8 py-6 sm:py-8">
          <div className="max-w-6xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
};
