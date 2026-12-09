import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, LayoutDashboard, Menu, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BrandLogo } from './BrandLogo';

export const Navbar: React.FC = () => {
  const { user, profile, unreadNotifications } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const isLanding = location.pathname === '/';

  return (
    <header className="sticky top-0 z-40 bg-[#F8F8F4]/90 backdrop-blur-md border-b border-[#E8EBE7]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#176B4D] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="shrink-0">
          <BrandLogo size="md" />
        </Link>

        {/* Desktop Links */}
        <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#59605A]">
          {isLanding ? (
            <>
              <a href="#how-it-works" className="hover:text-[#202522] transition-colors">
                How It Works
              </a>
              <a href="#intelligence" className="hover:text-[#202522] transition-colors">
                AI Intelligence
              </a>
            </>
          ) : (
            <>
              <Link to="/#how-it-works" className="hover:text-[#202522] transition-colors">
                How It Works
              </Link>
              <Link to="/#intelligence" className="hover:text-[#202522] transition-colors">
                AI Intelligence
              </Link>
            </>
          )}
          <Link
            to="/explore"
            className={`hover:text-[#202522] transition-colors ${
              location.pathname === '/explore' ? 'text-[#176B4D] font-semibold' : ''
            }`}
          >
            Explore Reports
          </Link>
          <Link
            to="/demo"
            className={`inline-flex items-center gap-1.5 hover:text-[#176B4D] transition-colors ${
              location.pathname === '/demo' ? 'text-[#176B4D] font-semibold' : ''
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#176B4D]" />
            Live Demo
          </Link>
        </nav>

        {/* Desktop Actions */}
        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <Link
                to="/notifications"
                className="relative p-2 rounded-xl border border-[#E8EBE7] bg-white text-[#202522] hover:border-[#176B4D]/40 transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#176B4D] text-white text-[10px] font-numeric font-bold flex items-center justify-center">
                    {unreadNotifications}
                  </span>
                )}
              </Link>
              {profile?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#DDF3E8] text-[#176B4D] hover:bg-[#cbead9] transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin
                </Link>
              )}
              <Link
                to="/dashboard"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-[#176B4D] text-white hover:bg-[#11513A] transition-colors shadow-subtle"
              >
                <LayoutDashboard className="w-4 h-4" />
                Dashboard
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/auth"
                className="px-4 py-2 rounded-xl text-sm font-medium text-[#202522] hover:bg-white border border-transparent hover:border-[#E8EBE7] transition-all"
              >
                Sign In
              </Link>
              <Link
                to="/auth?mode=register"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#176B4D] text-white hover:bg-[#11513A] transition-colors shadow-subtle"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className="md:hidden p-2 rounded-xl border border-[#E8EBE7] bg-white text-[#202522]"
          aria-label="Toggle Menu"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[#E8EBE7] bg-white px-4 py-4 space-y-3">
          <Link
            to="/explore"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-[#202522]"
          >
            Explore Reports
          </Link>
          <Link
            to="/demo"
            onClick={() => setMobileOpen(false)}
            className="block py-2 text-sm font-medium text-[#176B4D]"
          >
            Live AI Matching Demo
          </Link>
          {user ? (
            <>
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="block w-full text-center py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold"
              >
                Go to Dashboard
              </Link>
              {profile?.role === 'admin' && (
                <Link
                  to="/admin"
                  onClick={() => setMobileOpen(false)}
                  className="block w-full text-center py-2.5 rounded-xl bg-[#DDF3E8] text-[#176B4D] text-sm font-semibold"
                >
                  Admin Dashboard
                </Link>
              )}
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Link
                to="/auth"
                onClick={() => setMobileOpen(false)}
                className="text-center py-2.5 rounded-xl border border-[#E8EBE7] text-sm font-semibold text-[#202522]"
              >
                Sign In
              </Link>
              <Link
                to="/auth?mode=register"
                onClick={() => setMobileOpen(false)}
                className="text-center py-2.5 rounded-xl bg-[#176B4D] text-white text-sm font-semibold"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};
