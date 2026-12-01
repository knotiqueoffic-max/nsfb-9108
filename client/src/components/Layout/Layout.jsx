import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Sidebar from './Sidebar';
import { useAuthStore } from '../../store/auth';
import api from '../../api';
import { IconAlert, IconBell } from '../UI/Icons';

const pageTitles = {
  '/': 'Dashboard',
  '/products': 'Products',
  '/materials': 'Materials',
  '/production': 'Production',
  '/production-requests': 'Production Requests',
  '/orders': 'Orders',
  '/workers': 'Crocheters',
  '/users': 'User Management',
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

function getTrialCountdownPill(user) {
  if (!user || user.subscription_status !== 'trialing') return null;
  if (!user.trial_ends_at) return { label: 'Free Trial', urgent: false };
  const diffMs = new Date(user.trial_ends_at).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return { label: 'Free Trial', urgent: false };
  if (diffMs <= 0) return { label: 'Trial Expired', urgent: true };
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  return {
    label: `Trial · ${days}d left`,
    urgent: days <= 3,
  };
}

export default function Layout({ children }) {
  const { user, updateUser } = useAuthStore();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  const title = pageTitles[location.pathname] || 'Knotique';
  const isLocked = user?.subscription_status === 'locked';
  const isManager = ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role);

  const { data: meData } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => api.get('/auth/me').then((r) => r.data),
    enabled: !!user,
    staleTime: 30000,
  });

  useEffect(() => {
    if (meData && meData.id) {
      updateUser(meData);
    }
  }, [meData, updateUser]);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api.get('/notifications').then((r) => r.data),
    enabled: !!user,
    staleTime: 60000,
  });

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (bellRef.current && !bellRef.current.contains(e.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const alerts = notifData?.alerts || [];
  const unreadCount = notifData?.unread_count || alerts.length;
  const trialPill = getTrialCountdownPill(user);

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
        <header className="bg-white/95 backdrop-blur-sm border-b border-[#E9E5DB] px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-4 flex-shrink-0 relative z-30">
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
            {trialPill && isManager && (
              <Link
                to="/billing"
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  trialPill.urgent
                    ? 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/40 hover:bg-[#FAE4DC]'
                    : 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/30 hover:bg-[#F5E9D6]/60'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${trialPill.urgent ? 'bg-[#D97757]' : 'bg-[#C99558]'}`} />
                {trialPill.label}
              </Link>
            )}

            {/* Notifications Dropdown */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => setBellOpen((o) => !o)}
                aria-label="Notifications"
                className="relative p-2 rounded-xl border border-[#E9E5DB] bg-[#FAF9F5] text-[#26332F] hover:bg-[#EFECE3] transition-colors"
              >
                <IconBell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D97757] text-white text-[10px] font-semibold flex items-center justify-center">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E9E5DB] rounded-2xl shadow-xl overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-[#E9E5DB] flex items-center justify-between bg-[#FAF9F5]">
                    <span className="text-xs font-semibold text-[#26332F] uppercase tracking-wider">Workspace Alerts</span>
                    <span className="text-[11px] text-[#7A827D]">{unreadCount} active</span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#F1EFE8]">
                    {alerts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#7A827D]">
                        All caught up — no urgent operational alerts right now.
                      </div>
                    ) : (
                      alerts.map((alert) => (
                        <button
                          key={alert.id}
                          type="button"
                          onClick={() => {
                            setBellOpen(false);
                            if (alert.link) navigate(alert.link);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-[#F7F6F1] transition-colors flex items-start gap-3"
                        >
                          <span
                            className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                              alert.severity === 'critical'
                                ? 'bg-[#D97757]'
                                : alert.severity === 'warning'
                                  ? 'bg-[#C99558]'
                                  : 'bg-[#78947D]'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#26332F] truncate">{alert.title}</p>
                            <p className="text-xs text-[#7A827D] mt-0.5 line-clamp-2">{alert.message}</p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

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
