import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import { useAuthStore } from '../../store/auth';
import { IconAlert } from '../UI/Icons';

const pageTitles = {
  '/': 'Dashboard',
  '/products': 'Products',
  '/materials': 'Materials',
  '/production': 'Production',
  '/production-requests': 'Production Requests',
  '/orders': 'Orders',
  '/workers': 'Crocheters',
  '/reports': 'Reports',
  '/payments': 'Payments',
  '/expenses': 'Expenses',
  '/todos': 'To-Do List',
  '/settings': 'Settings',
  '/billing': 'Billing & Plan',
  '/super-admin': 'Super Admin',
  '/profile': 'Profile',
  '/timer': 'Focus Timer',
  '/tutorials': 'Tutorials',
};

export default function Layout({ children }) {
  const { user } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const title = pageTitles[location.pathname] || 'Knotique';
  const isLocked = user?.subscription_status === 'locked';

  return (
    <div className="flex h-screen overflow-hidden bg-[#F7F6F1]">
      {/* Desktop sidebar */}
      <div className="hidden lg:flex">
        <Sidebar />
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="absolute inset-0 bg-[#142F28]/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 animate-slide-in h-full">
            <Sidebar onClose={() => setSidebarOpen(false)} />
          </div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <header className="bg-white/95 backdrop-blur-sm border-b border-[#E9E5DB] px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-4 flex-shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 -ml-1 rounded-xl text-[#7A827D] hover:text-[#26332F] hover:bg-[#F7F6F1] transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <span className="hidden sm:inline-block text-xs font-medium text-[#7A827D]">Knotique</span>
            <span className="hidden sm:inline-block text-[#D5D0C4]">/</span>
            <h2 className="font-semibold text-[#26332F] text-[15px] truncate">{title}</h2>
          </div>

          <div className="ml-auto flex items-center gap-3">
            {user?.subscription_status === 'trialing' && (
              <Link
                to="/billing"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/30 hover:bg-[#F5E9D6]/60 transition-colors"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#C99558]" />
                Free Trial
              </Link>
            )}
            <span className="text-xs font-medium text-[#7A827D] bg-[#F7F6F1] border border-[#E9E5DB] px-2.5 py-1 rounded-full">
              v1.0
            </span>
          </div>
        </header>

        {isLocked && (
          <div className="bg-[#FDF4F0] text-[#9E4A30] border-b border-[#F2CFC2] px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3 text-sm shrink-0">
            <div className="flex items-center gap-2.5">
              <IconAlert className="w-4 h-4 text-[#D97757] shrink-0" />
              <span className="text-xs sm:text-sm">
                <strong className="font-semibold">Workspace Locked:</strong> Your trial has expired or payment failed. Database write operations are locked.
              </span>
            </div>
            <Link
              to="/billing"
              className="bg-[#D97757] hover:bg-[#C46041] text-white font-medium px-3.5 py-1.5 rounded-lg text-xs transition-colors shrink-0"
            >
              Subscribe & Unlock
            </Link>
          </div>
        )}

        {/* Page content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="max-w-[1440px] mx-auto animate-fade-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
