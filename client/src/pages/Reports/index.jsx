import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell,
} from 'recharts';
import { format, subDays } from 'date-fns';
import toast from 'react-hot-toast';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { usePlan } from '../../hooks/usePlan';
import UpgradePrompt from '../../components/UpgradePrompt';
import { PageHeader, Spinner, EmptyState } from '../../components/UI/Primitives';
import { IconDownload, IconLock } from '../../components/UI/Icons';

const formatINR = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v ?? 0);
const pct = (v) => `${(v ?? 0).toFixed(1)}%`;

const PLATFORM_COLORS = {
  flipkart: '#C99558', meesho: '#B86B6B', myntra: '#D97757',
  etsy: '#8F6230', amazon: '#4E7469', manual: '#7A827D',
};

const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  border: '1px solid #E9E5DB',
  borderRadius: '12px',
  boxShadow: '0 8px 24px -6px rgba(20, 47, 40, 0.12)',
  fontSize: '12px',
  color: '#26332F',
};

const TABS = ['overview', 'margins', 'bestsellers', 'materials', 'workers'];

function TabButton({ active, label, onClick }) {
  return (
    <button onClick={onClick} className={`tab-btn ${active ? 'active' : ''}`}>
      {label}
    </button>
  );
}

function ExportButton({ type, start, end }) {
  const handleExport = async () => {
    try {
      const res = await api.get(`/reports/export/${type}`, {
        params: { start, end },
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `knotique-${type}-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Export downloaded!');
    } catch {
      toast.error('Export failed.');
    }
  };
  return (
    <button onClick={handleExport} className="btn-secondary btn-sm ml-auto">
      <IconDownload className="w-3.5 h-3.5" />
      Export to Excel
    </button>
  );
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────
function OverviewTab({ start, end }) {
  const { data, isLoading } = useQuery({
    queryKey: ['salesByPlatform', start, end],
    queryFn: () => api.get('/reports/sales-by-platform', { params: { start, end } }).then(r => r.data),
  });

  const chartData = (data?.by_platform ?? data ?? []).map(p => ({
    name: p.platform?.charAt(0).toUpperCase() + p.platform?.slice(1),
    Revenue: p.revenue,
    Orders: p.orders,
    fill: PLATFORM_COLORS[p.platform] ?? '#7A827D',
  }));

  return isLoading ? <Spinner /> : (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {chartData.map(p => (
          <div key={p.name} className="stat-card p-5">
            <p className="stat-label">{p.name}</p>
            <p className="stat-value mt-1">{formatINR(p.Revenue)}</p>
            <p className="text-xs text-[#7A827D] tabular-nums">{p.Orders} orders</p>
          </div>
        ))}
      </div>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="section-title">Revenue by Platform</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">Channel breakdown across the selected date range</p>
          </div>
          <ExportButton type="sales" start={start} end={end} />
        </div>
        {chartData.length === 0
          ? <p className="text-center text-[#7A827D] py-12 text-sm">No sales data for this period.</p>
          : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData} margin={{ top: 8, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#7A827D' }} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(v) => formatINR(v)} cursor={{ fill: '#F7F6F1' }} />
                <Bar dataKey="Revenue" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {chartData.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
      </div>
    </div>
  );
}

// ─── Profit Margins Tab ───────────────────────────────────────────────────────
function MarginsTab({ start, end }) {
  const { data, isLoading } = useQuery({
    queryKey: ['profitMargins'],
    queryFn: () => api.get('/reports/profit-margins').then(r => r.data),
  });

  const products = data?.products ?? data ?? [];

  const marginClass = (v) =>
    v >= 25 ? 'text-[#193C32] font-semibold' :
    v >= 10 ? 'text-[#8F6230] font-semibold' :
    'text-[#9E4A30] font-semibold';

  const marginBg = (v) =>
    v >= 25 ? 'bg-[#F3F7F3]' : v >= 10 ? 'bg-[#FBF6EF]' : 'bg-[#FDF4F0]';

  return isLoading ? <Spinner /> : (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="section-title">Profit Margins by Product & Platform</h3>
          <p className="text-xs text-[#7A827D] mt-0.5">COGS, marketplace commissions, and net margins</p>
        </div>
        <ExportButton type="margins" start={start} end={end} />
      </div>
      <div className="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Material Cost</th>
              <th>Labor Cost</th>
              <th>Total COGS</th>
              <th>Platform</th>
              <th>Price</th>
              <th>Commission</th>
              <th>Profit</th>
              <th className="text-right">Margin</th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? (
              <tr><td colSpan={9} className="text-center text-[#7A827D] py-12">No data.</td></tr>
            ) : products.flatMap(p =>
              (p.platform_margins ?? []).length > 0
                ? p.platform_margins.map((pm, pi) => (
                  <tr key={`${p.product_id}-${pm.platform}`}>
                    {pi === 0 ? (
                      <>
                        <td rowSpan={p.platform_margins.length} className="font-medium text-[#26332F] border-r border-[#F1EFE8] align-top py-4">
                          {p.name}
                        </td>
                        <td rowSpan={p.platform_margins.length} className="border-r border-[#F1EFE8] align-top py-4 tabular-nums">{formatINR(p.material_cost)}</td>
                        <td rowSpan={p.platform_margins.length} className="border-r border-[#F1EFE8] align-top py-4 tabular-nums">{formatINR(p.labor_cost)}</td>
                        <td rowSpan={p.platform_margins.length} className="font-semibold border-r border-[#F1EFE8] align-top py-4 tabular-nums">{formatINR(p.total_cogs)}</td>
                      </>
                    ) : null}
                    <td><span className={`badge platform-${pm.platform}`}>{pm.platform}</span></td>
                    <td className="tabular-nums">{formatINR(pm.price)}</td>
                    <td className="text-xs text-[#7A827D] tabular-nums">{pm.commission_pct}% ({formatINR(pm.commission_amt)})</td>
                    <td className="tabular-nums font-medium">{formatINR(pm.profit)}</td>
                    <td className={`text-right tabular-nums ${marginClass(pm.margin_pct)} ${marginBg(pm.margin_pct)}`}>
                      {pct(pm.margin_pct)}
                    </td>
                  </tr>
                ))
                : [<tr key={p.product_id}>
                    <td className="font-medium text-[#26332F]">{p.name}</td>
                    <td className="tabular-nums">{formatINR(p.material_cost)}</td>
                    <td className="tabular-nums">{formatINR(p.labor_cost)}</td>
                    <td className="font-semibold tabular-nums">{formatINR(p.total_cogs)}</td>
                    <td colSpan={5} className="text-[#7A827D] text-center">No platform prices set</td>
                  </tr>]
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 mt-4 text-xs text-[#7A827D]">
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded bg-[#DCE8DC] border border-[#78947D]/40" /> ≥25% Healthy margin</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded bg-[#F5E9D6] border border-[#C99558]/40" /> 10–24% Moderate</span>
        <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-3 rounded bg-[#FAE4DC] border border-[#D97757]/40" /> &lt;10% Low margin</span>
      </div>
    </div>
  );
}

// ─── Best Sellers Tab ─────────────────────────────────────────────────────────
function BestSellersTab({ start, end }) {
  const { data, isLoading } = useQuery({
    queryKey: ['bestSellers', start, end],
    queryFn: () => api.get('/reports/best-sellers', { params: { start, end } }).then(r => r.data),
  });

  const products = (data?.products ?? data ?? []).slice(0, 10);

  return isLoading ? <Spinner /> : (
    <div className="space-y-6">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="section-title">Top Products by Units Sold</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">Highest volume SKUs during the selected period</p>
          </div>
          <ExportButton type="bestsellers" start={start} end={end} />
        </div>
        {products.length === 0
          ? <p className="text-center text-[#7A827D] py-12 text-sm">No sales data for this period.</p>
          : (
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={products} layout="vertical" margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE3" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#26332F' }} width={130} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={(v, n) => n === 'Revenue' ? formatINR(v) : v} cursor={{ fill: '#F7F6F1' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="units_sold" name="Units Sold" fill="#193C32" radius={[0, 6, 6, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          )}
      </div>
      <div className="card">
        <h3 className="section-title mb-4">Revenue Breakdown</h3>
        <div className="table-wrapper">
          <table>
            <thead>
              <tr><th>#</th><th>Product</th><th className="text-right">Units Sold</th><th className="text-right">Revenue</th></tr>
            </thead>
            <tbody>
              {products.map((p, i) => (
                <tr key={p.product_id ?? i}>
                  <td>
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums
                      ${i === 0 ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/40' : i === 1 ? 'bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]' : 'bg-[#FAF9F5] text-[#7A827D]'}`}>
                      {i + 1}
                    </span>
                  </td>
                  <td className="font-medium text-[#26332F]">{p.name}</td>
                  <td className="text-right tabular-nums">{p.units_sold}</td>
                  <td className="font-semibold text-[#193C32] text-right tabular-nums">{formatINR(p.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Material Usage Tab ───────────────────────────────────────────────────────
function MaterialUsageTab({ start, end }) {
  const { data, isLoading } = useQuery({
    queryKey: ['materialUsage', start, end],
    queryFn: () => api.get('/reports/material-usage', { params: { start, end } }).then(r => r.data),
  });
  const items = data?.materials ?? data ?? [];
  return isLoading ? <Spinner /> : (
    <div className="card">
      <div className="card-header">
        <div>
          <h3 className="section-title">Material Usage Report</h3>
          <p className="text-xs text-[#7A827D] mt-0.5">Consumed raw materials and associated cost</p>
        </div>
        <ExportButton type="material-usage" start={start} end={end} />
      </div>
      <div className="table-wrapper">
        <table>
          <thead>
            <tr><th>Material</th><th>Category</th><th className="text-right">Total Used</th><th>Unit</th><th className="text-right">Total Cost</th></tr>
          </thead>
          <tbody>
            {items.length === 0
              ? <tr><td colSpan={5} className="text-center text-[#7A827D] py-12">No usage data for this period.</td></tr>
              : items.map((m, i) => (
                <tr key={m.material_id ?? i}>
                  <td className="font-medium text-[#26332F]">{m.name}</td>
                  <td><span className="badge bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]">{m.category}</span></td>
                  <td className="font-semibold text-right tabular-nums">{m.total_used?.toFixed(2)}</td>
                  <td className="text-[#7A827D]">{m.unit}</td>
                  <td className="font-semibold text-[#193C32] text-right tabular-nums">{formatINR(m.total_cost)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Worker Productivity Tab ──────────────────────────────────────────────────
function WorkerProductivityTab({ start, end }) {
  const { data, isLoading } = useQuery({
    queryKey: ['workerProductivity', start, end],
    queryFn: () => api.get('/reports/worker-productivity', { params: { start, end } }).then(r => r.data),
  });
  const workers = data?.workers ?? data ?? [];
  return isLoading ? <Spinner /> : (
    <div className="space-y-6">
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="section-title">Worker Productivity</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">Pieces completed and defect rates by crocheter</p>
          </div>
          <ExportButton type="worker-productivity" start={start} end={end} />
        </div>
        {workers.length === 0
          ? <p className="text-center text-[#7A827D] py-12 text-sm">No productivity data.</p>
          : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={workers} margin={{ top: 8, right: 20, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EFECE3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} cursor={{ fill: '#F7F6F1' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="pieces" name="Pieces" fill="#193C32" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          )}
      </div>
      <div className="card">
        <div className="table-wrapper">
          <table>
            <thead>
              <tr><th>Worker</th><th className="text-right">Pieces</th><th className="text-right">Defects</th><th className="text-right">Defect Rate</th><th className="text-right">Labor Cost</th><th className="text-right">Avg/Piece</th></tr>
            </thead>
            <tbody>
              {workers.length === 0
                ? <tr><td colSpan={6} className="text-center text-[#7A827D] py-10">No data.</td></tr>
                : workers.map(w => {
                  const defectRate = w.pieces > 0 ? (w.defects / w.pieces * 100).toFixed(1) : 0;
                  const avgCost = w.pieces > 0 ? w.labor_cost / w.pieces : 0;
                  return (
                    <tr key={w.worker_id ?? w.name}>
                      <td className="font-medium text-[#26332F]">{w.name}</td>
                      <td className="text-right tabular-nums">{w.pieces}</td>
                      <td className={`text-right tabular-nums ${w.defects > 0 ? 'text-[#9E4A30] font-semibold' : 'text-[#7A827D]'}`}>{w.defects ?? 0}</td>
                      <td className={`text-right tabular-nums ${defectRate > 5 ? 'text-[#9E4A30] font-semibold' : 'text-[#7A827D]'}`}>{defectRate}%</td>
                      <td className="font-semibold text-[#193C32] text-right tabular-nums">{formatINR(w.labor_cost)}</td>
                      <td className="text-[#7A827D] text-right tabular-nums">{formatINR(avgCost)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ReportsPage() {
  const { user } = useAuthStore();
  const [tab, setTab] = useState('overview');
  const [start, setStart] = useState(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [end, setEnd] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { hasFeature } = usePlan();

  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);
  if (!isAdmin) {
    return (
      <EmptyState
        icon={<IconLock className="w-5 h-5" />}
        title="Admin access required"
        description="Only workspace administrators can access analytics and financial reports."
      />
    );
  }

  const TAB_LABELS = {
    overview: 'Overview',
    margins: 'Profit Margins',
    bestsellers: 'Best Sellers',
    materials: 'Material Usage',
    workers: 'Worker Productivity',
  };

  const handleTabClick = (t) => {
    if (t !== 'overview' && !hasFeature('full_reports')) {
      setShowUpgrade(true);
    } else {
      setTab(t);
    }
  };

  const tabProps = { start, end };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Analytics"
        subtitle="Business intelligence for your crochet operations"
      />

      {/* Date Range */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-xs font-medium text-[#7A827D]">Date Range</span>
          <div className="flex items-center gap-2">
            <input type="date" className="input input-sm w-40" value={start} onChange={e => setStart(e.target.value)} />
            <span className="text-[#7A827D] text-xs">to</span>
            <input type="date" className="input input-sm w-40" value={end} onChange={e => setEnd(e.target.value)} />
          </div>
          <div className="flex gap-1.5 ml-auto">
            {[
              { label: '7d', days: 7 }, { label: '30d', days: 30 },
              { label: '90d', days: 90 }, { label: '1y', days: 365 },
            ].map(({ label, days }) => (
              <button key={label} onClick={() => { setStart(format(subDays(new Date(), days), 'yyyy-MM-dd')); setEnd(format(new Date(), 'yyyy-MM-dd')); }}
                className="btn-secondary btn-sm">{label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tab-group">
        {TABS.map(t => {
          const isLocked = t !== 'overview' && !hasFeature('full_reports');
          return (
            <TabButton
              key={t}
              tab={t}
              active={tab === t}
              label={
                <span className="flex items-center gap-1.5">
                  {TAB_LABELS[t]}
                  {isLocked && <IconLock className="w-3 h-3 text-[#8F6230]" />}
                </span>
              }
              onClick={() => handleTabClick(t)}
            />
          );
        })}
      </div>

      {tab === 'overview' && <OverviewTab {...tabProps} />}
      {tab === 'margins' && <MarginsTab {...tabProps} />}
      {tab === 'bestsellers' && <BestSellersTab {...tabProps} />}
      {tab === 'materials' && <MaterialUsageTab {...tabProps} />}
      {tab === 'workers' && <WorkerProductivityTab {...tabProps} />}

      {showUpgrade && (
        <UpgradePrompt
          onClose={() => setShowUpgrade(false)}
          title="Full Reports Locked"
          message="Detailed analytics and reports are only available on Growth and Business plans. Upgrade now to view margins, best sellers, and team productivity."
        />
      )}
    </div>
  );
}
