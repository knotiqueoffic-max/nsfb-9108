import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import api from '../api/index.js';
import { useAuthStore } from '../store/auth';
import OnboardingChecklist from '../components/OnboardingChecklist';
import { formatCurrency, formatDate, today, daysAgo } from '../utils/index.js';
import { Spinner, PageHeader } from '../components/UI/Primitives';
import {
  IconOrders,
  IconPayments,
  IconReports,
  IconProduction,
  IconExpenses,
  IconAlert,
  IconCheck,
  IconTodos,
} from '../components/UI/Icons';

const PLATFORM_COLORS = {
  flipkart: '#C99558',
  meesho: '#B86B6B',
  myntra: '#D97757',
  etsy: '#8F6230',
  amazon: '#4E7469',
  manual: '#7A827D',
};

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E9E5DB',
  borderRadius: '12px',
  boxShadow: '0 8px 24px -6px rgba(20, 47, 40, 0.12)',
  fontSize: '12px',
  color: '#26332F',
};

function KpiCard({ label, value, sub, icon: Icon, tone = 'forest' }) {
  const toneMap = {
    forest: 'bg-[#DCE8DC]/55 text-[#193C32] border-[#DCE8DC]',
    sage: 'bg-[#F3F7F3] text-[#475E4B] border-[#DCE8DC]',
    gold: 'bg-[#FBF6EF] text-[#8F6230] border-[#F5E9D6]',
    terracotta: 'bg-[#FDF4F0] text-[#9E4A30] border-[#FAE4DC]',
  };

  return (
    <div className="stat-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="stat-label truncate">{label}</p>
          <p className="stat-value mt-2 truncate">{value}</p>
        </div>
        <span className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${toneMap[tone] || toneMap.forest}`}>
          <Icon className="w-[18px] h-[18px]" />
        </span>
      </div>
      {sub && <p className="text-xs text-[#7A827D] mt-2 truncate">{sub}</p>}
    </div>
  );
}

function WorkerDashboard({ user }) {
  const { data, isLoading } = useQuery({
    queryKey: ['production', 'mine', user?.id],
    queryFn: () => api.get('/production', { params: { worker_id: user?.id, limit: 30 } }).then(r => r.data),
  });

  const { data: payouts, isLoading: payoutsLoading } = useQuery({
    queryKey: ['payouts', 'mine', user?.id],
    queryFn: () => api.get('/payouts/mine').then(r => r.data),
  });

  return (
    <div className="space-y-6">
      <div className="card p-6 bg-white border-[#E9E5DB] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#193C32] bg-[#DCE8DC]/60 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-[#193C32]" />
            Artisan Workspace
          </span>
          <p className="text-[#26332F] font-semibold text-lg mt-2">Welcome back, {user?.name}</p>
          <p className="text-[#7A827D] text-sm mt-0.5">Log and track your daily production under the Production section.</p>
        </div>
        <Link to="/production" className="btn-primary btn-sm shrink-0 self-start sm:self-center">
          Open Production Log
        </Link>
      </div>

      {/* Earnings / Payouts Section */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title flex items-center gap-2">
              <IconPayments className="w-4 h-4 text-[#193C32]" />
              My Earnings & Payouts
            </h2>
            <p className="text-xs text-[#7A827D] mt-0.5">Summary of generated payout periods and disbursement statuses</p>
          </div>
        </div>
        {payoutsLoading ? <Spinner /> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr><th>Period</th><th>Pieces</th><th>Hours</th><th>Days</th><th>Amount</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(!payouts || payouts.length === 0)
                  ? <tr><td colSpan={6} className="text-center text-[#7A827D] py-10">No payouts generated yet.</td></tr>
                  : payouts.map(p => (
                    <tr key={p.id}>
                      <td className="font-medium text-[#26332F] whitespace-nowrap">
                        {formatDate(p.period_start)} – {formatDate(p.period_end)}
                      </td>
                      <td className="tabular-nums">{p.pieces || 0}</td>
                      <td className="tabular-nums">{p.hours || 0}</td>
                      <td className="tabular-nums">{p.days || 0}</td>
                      <td className="font-semibold text-[#193C32] tabular-nums">{formatCurrency(p.amount)}</td>
                      <td>
                        <span className={`badge ${
                          p.status === 'paid' ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30' :
                          p.status === 'ordered' ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35' :
                          'bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/30'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            p.status === 'paid' ? 'bg-[#193C32]' :
                            p.status === 'ordered' ? 'bg-[#C99558]' :
                            'bg-[#78947D]'
                          }`} />
                          {p.status === 'paid' ? 'Paid' :
                           p.status === 'ordered' ? 'Pending' :
                           'Received'}
                        </span>
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">My Recent Production</h2>
            <p className="text-xs text-[#7A827D] mt-0.5">Latest logged craft entries and piece counts</p>
          </div>
        </div>
        {isLoading ? <Spinner /> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr><th>Date</th><th>Product</th><th>Qty</th><th>Defects</th><th>Notes</th></tr>
              </thead>
              <tbody>
                {(!data?.entries || data.entries.length === 0)
                  ? <tr><td colSpan={5} className="text-center text-[#7A827D] py-10">No production entries logged yet.</td></tr>
                  : data.entries.map(e => (
                    <tr key={e.id}>
                      <td className="font-medium whitespace-nowrap">{formatDate(e.production_date)}</td>
                      <td className="font-medium text-[#26332F]">{e.product_name}</td>
                      <td className="font-semibold tabular-nums">{e.quantity}</td>
                      <td>
                        {e.defect_count
                          ? <span className="badge bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/30 tabular-nums">{e.defect_count}</span>
                          : <span className="text-[#969D98]">—</span>}
                      </td>
                      <td className="text-[#7A827D] text-xs">{e.notes || '—'}</td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function AdminDashboard() {
  const [searchParams] = useSearchParams();
  const [startDate, setStartDate] = useState(() => searchParams.get('start_date') || daysAgo(30));
  const [endDate, setEndDate] = useState(() => searchParams.get('end_date') || today());

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard', startDate, endDate],
    queryFn: () => api.get('/reports/dashboard', { params: { start_date: startDate, end_date: endDate } }).then(r => r.data),
  });

  const { data: lowStockMaterials = [] } = useQuery({
    queryKey: ['materials', 'low-stock'],
    queryFn: () => api.get('/materials/low-stock').then(r => r.data),
  });

  const { data: lowStockGoods = [] } = useQuery({
    queryKey: ['stock', 'finished-goods', 'low-stock'],
    queryFn: () => api.get('/stock/finished-goods', { params: { low_stock: 'true' } }).then(r => r.data),
  });

  if (isLoading) return <Spinner label="Loading dashboard metrics..." />;
  if (isError) return (
    <div className="card text-center py-12 border-[#F2CFC2] bg-[#FDF4F0] text-[#9E4A30] font-medium">
      Failed to load dashboard data. Please refresh the page.
    </div>
  );

  const {
    order_stats = {},
    revenue_stats = {},
    production_stats = {},
    low_stock_materials = 0,
    low_stock_goods = 0,
    pending_payouts = 0,
    production_trend = [],
    revenue_by_platform = [],
    top_products = [],
  } = data ?? {};

  const totalLowStock = (low_stock_materials || 0) + (low_stock_goods || 0);

  const platformChartData = (revenue_by_platform || []).map(p => ({
    name: p.platform.charAt(0).toUpperCase() + p.platform.slice(1),
    value: parseFloat(p.revenue || 0),
    fill: PLATFORM_COLORS[p.platform] ?? '#7A827D',
  }));

  const trendData = (production_trend || []).map(t => ({
    date: t.production_date ? t.production_date.slice(5) : '—',
    pieces: parseInt(t.quantity || 0),
  }));

  const presets = [
    { label: '7 Days', days: 7 },
    { label: '30 Days', days: 30 },
    { label: '90 Days', days: 90 },
  ];

  return (
    <div className="space-y-6">
      {/* Date Selection Filter Bar */}
      <div className="card p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-[#7A827D]">Reporting Period</span>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F7F6F1] border border-[#E9E5DB]">
            {presets.map((preset) => {
              const active = startDate === daysAgo(preset.days) && endDate === today();
              return (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => { setStartDate(daysAgo(preset.days)); setEndDate(today()); }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                    active
                      ? 'bg-[#193C32] text-white shadow-sm'
                      : 'text-[#7A827D] hover:text-[#26332F] hover:bg-white/60'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#7A827D] font-medium">From</span>
            <input
              type="date"
              className="input input-sm w-36"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#7A827D] font-medium">To</span>
            <input
              type="date"
              className="input input-sm w-36"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
        <KpiCard
          label="Total Orders"
          value={order_stats.total_orders || 0}
          sub={`${order_stats.pending || 0} pending`}
          icon={IconOrders}
          tone="forest"
        />
        <KpiCard
          label="Revenue"
          value={formatCurrency(revenue_stats.revenue_30d || 0)}
          sub={`${revenue_stats.orders_30d || 0} orders`}
          icon={IconPayments}
          tone="sage"
        />
        <KpiCard
          label="Profit"
          value={formatCurrency(revenue_stats.profit_30d || 0)}
          sub={revenue_stats.revenue_30d > 0 ? `${((revenue_stats.profit_30d / revenue_stats.revenue_30d) * 100).toFixed(1)}% margin` : '0% margin'}
          icon={IconReports}
          tone="forest"
        />
        <KpiCard
          label="Production"
          value={`${production_stats.pieces_7d || 0} pcs`}
          sub="during period"
          icon={IconProduction}
          tone="sage"
        />
        <KpiCard
          label="Pending Payouts"
          value={formatCurrency(pending_payouts || 0)}
          sub="unpaid balance"
          icon={IconExpenses}
          tone="gold"
        />
        <KpiCard
          label="Low Stock Alerts"
          value={totalLowStock}
          sub={`${low_stock_materials} mat / ${low_stock_goods} goods`}
          icon={IconAlert}
          tone={totalLowStock > 0 ? 'terracotta' : 'sage'}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="section-title">Revenue by Platform</h2>
              <p className="text-xs text-[#7A827D] mt-0.5">Channel distribution for the selected period</p>
            </div>
          </div>
          {platformChartData.length === 0 ? (
            <div className="text-center text-[#7A827D] py-16 text-sm">No platform revenue data yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <PieChart>
                <Pie
                  data={platformChartData}
                  cx="50%"
                  cy="48%"
                  innerRadius={56}
                  outerRadius={90}
                  paddingAngle={2}
                  dataKey="value"
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  labelLine={false}
                >
                  {platformChartData.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} stroke="#FFFFFF" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(v) => formatCurrency(v)} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#26332F' }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="section-title">Production Trend (30 days)</h2>
              <p className="text-xs text-[#7A827D] mt-0.5">Daily completed unit output across your workshop</p>
            </div>
          </div>
          {trendData.length === 0 ? (
            <div className="text-center text-[#7A827D] py-16 text-sm">No production data yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE3" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: '#F7F6F1' }} />
                <Bar dataKey="pieces" fill="#193C32" radius={[6, 6, 0, 0]} name="Pieces" maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Top Products & Low Stock Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="section-title">Top 5 Selling Products</h2>
              <p className="text-xs text-[#7A827D] mt-0.5">Ranked by revenue in the selected range</p>
            </div>
            <Link to="/products" className="text-xs font-medium text-[#193C32] hover:underline">
              View Catalog →
            </Link>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr><th>#</th><th>Product</th><th>SKU</th><th>Units Sold</th><th className="text-right">Revenue</th></tr>
              </thead>
              <tbody>
                {(!top_products || top_products.length === 0) ? (
                  <tr><td colSpan={5} className="text-center text-[#7A827D] py-8">No data available.</td></tr>
                ) : (
                  top_products.slice(0, 5).map((p, i) => (
                    <tr key={p.sku || i}>
                      <td>
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums ${
                          i === 0 ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/40' :
                          i === 1 ? 'bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]' :
                          i === 2 ? 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/30' :
                          'bg-[#FAF9F5] text-[#7A827D]'
                        }`}>{i + 1}</span>
                      </td>
                      <td className="font-medium text-[#26332F]">{p.name}</td>
                      <td className="font-mono text-xs text-[#7A827D]">{p.sku}</td>
                      <td className="font-semibold tabular-nums">{p.total_sold}</td>
                      <td className="font-semibold text-[#193C32] text-right tabular-nums">{formatCurrency(p.revenue)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card flex flex-col">
          <div className="card-header">
            <div>
              <h2 className="section-title flex items-center gap-2">
                <IconAlert className="w-4 h-4 text-[#D97757]" />
                Low Stock Alerts
              </h2>
              <p className="text-xs text-[#7A827D] mt-0.5">Materials and finished goods at or below threshold</p>
            </div>
            <span className={`badge ${
              totalLowStock > 0
                ? 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/30'
                : 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30'
            }`}>
              {totalLowStock} items
            </span>
          </div>
          {totalLowStock === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <div className="w-10 h-10 rounded-full bg-[#DCE8DC]/70 text-[#193C32] flex items-center justify-center mb-3">
                <IconCheck className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-[#26332F]">All stock levels are healthy</p>
              <p className="text-xs text-[#7A827D] mt-1">No raw materials or finished products require reordering.</p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {lowStockMaterials.map((m) => (
                <div key={`m-${m.id}`} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FBF6EF] border border-[#C99558]/30">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#26332F] truncate">{m.name}</p>
                    <p className="text-xs text-[#7A827D] mt-0.5 tabular-nums">
                      Raw Material · Stock: <span className="font-semibold text-[#8F6230]">{m.stock_quantity} {m.unit}</span> / Reorder: {m.reorder_threshold} {m.unit}
                    </p>
                  </div>
                  <span className="badge bg-white text-[#8F6230] border border-[#C99558]/40 shrink-0">Low Material</span>
                </div>
              ))}
              {lowStockGoods.map((g) => (
                <div key={`g-${g.id}`} className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FDF4F0] border border-[#D97757]/30">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#26332F] truncate">{g.product_name}</p>
                    <p className="text-xs text-[#7A827D] mt-0.5 tabular-nums">
                      Finished Good · Stock: <span className="font-semibold text-[#9E4A30]">{g.quantity} units</span> / Reorder: {g.reorder_threshold} units
                    </p>
                  </div>
                  <span className="badge bg-white text-[#9E4A30] border border-[#D97757]/40 shrink-0">Low Product</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick To-Do Widget */}
      <QuickTodoWidget />
    </div>
  );
}

function QuickTodoWidget() {
  const { data: todos = [], refetch, isLoading } = useQuery({
    queryKey: ['todos', 'quick'],
    queryFn: () => api.get('/todos').then(r => r.data),
  });

  const activeTodos = todos.filter(t => t.status !== 'completed').slice(0, 4);
  const pendingCount = todos.filter(t => t.status !== 'completed').length;

  const toggleTodo = async (todo) => {
    try {
      await api.patch(`/todos/${todo.id}`, { status: todo.status === 'completed' ? 'pending' : 'completed' });
      refetch();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title flex items-center gap-2">
            <IconTodos className="w-4 h-4 text-[#193C32]" />
            Admin Tasks & To-Dos
          </h2>
          <p className="text-xs text-[#7A827D] mt-0.5">Quick operational tasks awaiting completion</p>
        </div>
        <Link to="/todos" className="text-xs font-medium text-[#193C32] hover:underline">
          View All ({pendingCount}) →
        </Link>
      </div>
      {isLoading ? (
        <div className="py-6 text-center text-[#7A827D] text-xs">Loading tasks...</div>
      ) : activeTodos.length === 0 ? (
        <div className="text-center py-8 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB]">
          <p className="text-sm font-medium text-[#26332F]">No pending admin tasks</p>
          <p className="text-xs text-[#7A827D] mt-1">All administrative tasks are caught up.</p>
          <Link to="/todos" className="inline-block mt-3 text-xs font-semibold text-[#193C32] hover:underline">
            + Create a task
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activeTodos.map((t) => (
            <label
              key={t.id}
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF9F5] border border-[#E9E5DB] hover:bg-white hover:border-[#78947D]/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="checkbox"
                  checked={t.status === 'completed'}
                  onChange={() => toggleTodo(t)}
                  className="w-4 h-4 accent-[#193C32] rounded border-[#E9E5DB] cursor-pointer shrink-0"
                />
                <span className="text-sm font-medium text-[#26332F] truncate">{t.title}</span>
              </div>
              {t.priority === 'high' && (
                <span className="badge bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/30 text-[11px] shrink-0">
                  High
                </span>
              )}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuthStore();
  const todayStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  const trialEnds = user?.trial_ends_at ? new Date(user.trial_ends_at) : null;
  const trialDaysRemaining = trialEnds ? Math.ceil((trialEnds - new Date()) / (1000 * 60 * 60 * 24)) : 0;

  const showTrialBanner = user?.subscription_status === 'trialing' && trialDaysRemaining > 0 && user?.role !== 'worker';
  const showOnboarding = !user?.onboarding_dismissed && user?.role !== 'worker';

  return (
    <div className="space-y-6">
      {showTrialBanner && (
        <div className="bg-[#FBF6EF] border border-[#C99558]/40 text-[#8F6230] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <p className="text-sm font-semibold text-[#26332F]">Free Trial Active</p>
            <p className="text-xs text-[#8F6230] mt-0.5">
              Your trial ends in <span className="font-semibold tabular-nums">{trialDaysRemaining}</span> days. Upgrade to Growth or Business to prevent lockout.
            </p>
          </div>
          <Link to="/billing" className="btn-primary btn-sm shrink-0">
            Upgrade Plan
          </Link>
        </div>
      )}

      <PageHeader
        title="Dashboard"
        subtitle={todayStr}
      />

      {showOnboarding && <OnboardingChecklist />}

      {user?.role === 'worker' ? <WorkerDashboard user={user} /> : <AdminDashboard />}
    </div>
  );
}
