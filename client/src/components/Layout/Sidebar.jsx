import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/auth';
import { usePlan } from '../../hooks/usePlan';
import {
  KnotiqueMark,
  IconDashboard,
  IconRequests,
  IconProduction,
  IconProducts,
  IconMaterials,
  IconOrders,
  IconWorkers,
  IconUser,
  IconReports,
  IconPayments,
  IconExpenses,
  IconTodos,
  IconBilling,
  IconSettings,
  IconShield,
  IconTimer,
  IconTutorials,
  IconLogout,
  IconClose,
} from '../UI/Icons';

const navGroups = [
  {
    title: 'Overview',
    items: [
      { to: '/', icon: IconDashboard, label: 'Dashboard', adminOnly: false },
    ],
  },
  {
    title: 'Production & Catalog',
    items: [
      { to: '/production-requests', icon: IconRequests, label: 'Production Requests', adminOnly: false },
      { to: '/production', icon: IconProduction, label: 'Production', adminOnly: false },
      { to: '/products', icon: IconProducts, label: 'Products', adminOnly: false },
      { to: '/materials', icon: IconMaterials, label: 'Materials', adminOnly: true },
    ],
  },
  {
    title: 'Commerce & Team',
    items: [
      { to: '/orders', icon: IconOrders, label: 'Orders', adminOnly: true },
      { to: '/workers', icon: IconWorkers, label: 'Crocheters', managerOnly: true },
      { to: '/users', icon: IconUser, label: 'User', managerOnly: true },
    ],
  },
  {
    title: 'Finance & Operations',
    items: [
      { to: '/reports', icon: IconReports, label: 'Reports', adminOnly: true },
      { to: '/payments', icon: IconPayments, label: 'Payments', adminOnly: true },
      { to: '/expenses', icon: IconExpenses, label: 'Expenses', adminOnly: true },
      { to: '/todos', icon: IconTodos, label: 'To-Do List', adminOnly: true },
      { to: '/timer', icon: IconTimer, label: 'Focus Timer', adminOnly: false },
      { to: '/tutorials', icon: IconTutorials, label: 'Tutorials', adminOnly: false },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { to: '/profile', icon: IconUser, label: 'My Profile', adminOnly: false },
      { to: '/billing', icon: IconBilling, label: 'Billing & Plan', managerOnly: true },
      { to: '/settings', icon: IconSettings, label: 'Settings', adminOnly: true },
      { to: '/super-admin', icon: IconShield, label: 'Super Admin', superAdminOnly: true },
    ],
  },
];

export default function Sidebar({ onClose }) {
  const { user, logout } = useAuthStore();
  const { plan } = usePlan();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);
  const isManager = ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role);
  const isOwner = ['owner', 'super_admin'].includes(user?.role);
  const isSuperAdmin = user?.role === 'super_admin';

  const isItemVisible = (item) => {
    if (item.superAdminOnly) return isSuperAdmin;
    if (item.ownerOnly) return isOwner;
    if (item.managerOnly) return isManager;
    if (item.adminOnly) return isAdmin;
    return true;
  };

  const activePlanName = plan?.name || user?.plan_name || 'Starter';

  return (
    <aside className="flex flex-col h-full bg-[#142F28] text-white w-64 flex-shrink-0 border-r border-white/[0.08]">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-white/[0.08] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#193C32] border border-[#DCE8DC]/20 flex items-center justify-center text-[#DCE8DC] flex-shrink-0 shadow-sm">
            <KnotiqueMark className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1
              className="font-semibold text-white text-[15px] leading-tight truncate tracking-tight"
              title={user?.tenant_name || 'Knotique'}
            >
              {user?.tenant_name || 'Knotique'}
            </h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#78947D]" />
              <p className="text-[#A8BEA9] text-[11px] font-medium truncate">
                {activePlanName} Plan
              </p>
            </div>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="text-white/60 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors lg:hidden"
          >
            <IconClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 px-3 py-3.5 space-y-3.5 overflow-y-auto">
        {navGroups.map((group) => {
          const visibleGroupItems = group.items.filter(isItemVisible);
          if (visibleGroupItems.length === 0) return null;

          return (
            <div key={group.title} className="space-y-0.5">
              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-[#78947D]">
                {group.title}
              </p>
              {visibleGroupItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={onClose}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                  >
                    {({ isActive }) => (
                      <>
                        <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-[#DCE8DC]' : 'text-[#8FA894]'}`} />
                        <span className="truncate flex-1">{item.label}</span>
                        {isActive && <span className="w-1.5 h-1.5 rounded-full bg-[#C99558] shrink-0" />}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* User Profile & Logout */}
      <div className="px-3 py-4 border-t border-white/[0.08] bg-[#0F241F]/60 shrink-0 space-y-2">
        <div className="flex items-center gap-3 px-2.5 py-2 rounded-xl">
          <div className="w-9 h-9 rounded-full bg-[#193C32] border border-[#DCE8DC]/20 text-[#DCE8DC] flex items-center justify-center text-sm font-semibold shrink-0 overflow-hidden">
            {user?.google_profile_photo ? (
              <img src={user.google_profile_photo} alt={user?.name || 'User'} className="w-full h-full object-cover" />
            ) : (
              user?.name?.[0]?.toUpperCase() || '?'
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white text-[13px] font-medium truncate">{user?.name}</p>
            <p className="text-[#A8BEA9] text-[11px] capitalize truncate">
              {user?.role === 'worker' ? 'Crocheter' : user?.role?.replace('_', ' ')}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-[13px] font-medium text-[#EAB6A5] hover:text-white hover:bg-[#D97757]/20 transition-colors"
        >
          <IconLogout className="w-[17px] h-[17px] shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
