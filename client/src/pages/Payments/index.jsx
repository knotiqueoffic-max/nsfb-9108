import { useState, useEffect, useCallback } from 'react';
import api from '../../api/index.js';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { PageHeader, Spinner, ModalShell } from '../../components/UI/Primitives';
import {
  IconPayments,
  IconPlus,
  IconCheck,
  IconTrash,
  IconLock,
  IconReports,
  IconMaterials,
  IconExpenses,
  IconWorkers,
} from '../../components/UI/Icons';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (v) =>
  '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const today = () => new Date().toISOString().split('T')[0];
const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

const PLATFORMS = ['flipkart', 'meesho', 'myntra', 'etsy', 'amazon', 'manual'];
const PLATFORM_LABELS = {
  flipkart: 'Flipkart', meesho: 'Meesho', myntra: 'Myntra',
  etsy: 'Etsy', amazon: 'Amazon', manual: 'Manual',
};
const PLATFORM_COLORS = {
  flipkart: '#C99558', meesho: '#B86B6B', myntra: '#D97757',
  etsy: '#8F6230', amazon: '#4E7469', manual: '#7A827D',
};

const EXPENSE_CATEGORIES = [
  { id: 'office', label: 'Office & Utilities' },
  { id: 'shipping', label: 'Shipping & Packaging' },
  { id: 'equipment', label: 'Equipment & Tools' },
  { id: 'travel', label: 'Travel & Transport' },
  { id: 'salaries', label: 'Salaries & Wages' },
  { id: 'marketing', label: 'Marketing & Ads' },
  { id: 'other', label: 'Miscellaneous' },
];
const PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'cheque'];

function Badge({ status }) {
  const isDone = status === 'received' || status === 'paid';
  const cls = isDone
    ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/35'
    : 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35';
  return (
    <span className={`badge ${cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${isDone ? 'bg-[#193C32]' : 'bg-[#C99558]'}`} />
      {status === 'received' ? 'Received' : status === 'paid' ? 'Paid' : 'Pending'}
    </span>
  );
}

function SummaryCard({ label, value, sub, color = 'forest', icon: Icon }) {
  const toneMap = {
    violet: 'bg-[#F3F7F3] text-[#193C32] border-[#DCE8DC]',
    emerald: 'bg-[#DCE8DC]/60 text-[#193C32] border-[#78947D]/35',
    amber: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/35',
    rose: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/35',
    blue: 'bg-[#EEF3F0] text-[#26332F] border-[#78947D]/30',
    slate: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]',
    forest: 'bg-[#F3F7F3] text-[#193C32] border-[#DCE8DC]',
  };
  return (
    <div className="stat-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="stat-label truncate">{label}</p>
          <p className="stat-value mt-2 truncate">{value}</p>
        </div>
        {Icon && (
          <span className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${toneMap[color] || toneMap.forest}`}>
            <Icon className="w-[18px] h-[18px]" />
          </span>
        )}
      </div>
      {sub && <p className="text-[#7A827D] text-xs mt-2 truncate">{sub}</p>}
    </div>
  );
}

function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <ModalShell title={title} onClose={onClose} maxWidth={wide ? 'max-w-2xl' : 'max-w-md'}>
      {children}
    </ModalShell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 1 — PLATFORM SETTLEMENTS
// ─────────────────────────────────────────────────────────────────────────────
function PlatformSettlementsTab() {
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [payments, setPayments] = useState([]);
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [showOrders, setShowOrders] = useState(false);

  const [filterPlatform, setFilterPlatform] = useState('');
  const [filterStart, setFilterStart] = useState(monthStart());
  const [filterEnd, setFilterEnd] = useState(today());

  const [addModal, setAddModal] = useState(false);
  const [editModal, setEditModal] = useState(null);
  const [form, setForm] = useState({
    platform: 'flipkart',
    amount: '',
    settlement_date: today(),
    reference_no: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);

  const fetchSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterStart) p.set('start', filterStart);
      if (filterEnd)   p.set('end', filterEnd);
      const { data } = await api.get(`/payments/settlements/summary?${p}`);
      setSummary(data);
    } catch { /* ignore */ } finally { setSummaryLoading(false); }
  }, [filterStart, filterEnd]);

  const fetchPayments = useCallback(async () => {
    setPaymentsLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterPlatform) p.set('platform', filterPlatform);
      if (filterStart)    p.set('start', filterStart);
      if (filterEnd)      p.set('end', filterEnd);
      p.set('limit', '200');
      const { data } = await api.get(`/payments/settlement-payments?${p}`);
      setPayments(data.payments || []);
    } catch { /* ignore */ } finally { setPaymentsLoading(false); }
  }, [filterPlatform, filterStart, filterEnd]);

  const fetchOrders = useCallback(async () => {
    if (!showOrders) return;
    setOrdersLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterPlatform) p.set('platform', filterPlatform);
      if (filterStart)    p.set('start', filterStart);
      if (filterEnd)      p.set('end', filterEnd);
      p.set('limit', '200');
      const { data } = await api.get(`/payments/settlements?${p}`);
      setOrders(data.settlements || []);
    } catch { /* ignore */ } finally { setOrdersLoading(false); }
  }, [showOrders, filterPlatform, filterStart, filterEnd]);

  useEffect(() => { fetchSummary(); fetchPayments(); }, [fetchSummary, fetchPayments]);
  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const openAdd = () => {
    setForm({ platform: filterPlatform || 'flipkart', amount: '', settlement_date: today(), reference_no: '', notes: '' });
    setAddModal(true);
  };
  const openEdit = (p) => {
    setForm({ platform: p.platform, amount: String(p.amount), settlement_date: p.settlement_date, reference_no: p.reference_no || '', notes: p.notes || '' });
    setEditModal(p);
  };

  const handleSave = async () => {
    if (!form.amount || !form.settlement_date) return;
    setSaving(true);
    try {
      if (editModal) {
        await api.put(`/payments/settlement-payments/${editModal.id}`, form);
      } else {
        await api.post('/payments/settlement-payments', form);
      }
      setAddModal(false); setEditModal(null);
      fetchSummary(); fetchPayments();
    } catch (e) {
      alert(e?.response?.data?.error || 'Failed to save');
    } finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this settlement entry?')) return;
    setDeleting(id);
    try {
      await api.delete(`/payments/settlement-payments/${id}`);
      fetchSummary(); fetchPayments();
    } catch { /* ignore */ } finally { setDeleting(null); }
  };

  const totalPaid = payments.reduce((s, p) => s + parseFloat(p.amount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard
          label="Total Expected"
          value={summaryLoading ? '…' : fmt(summary?.total_expected)}
          sub="Selling Price × qty (per Orders page)"
          color="blue" icon={IconReports}
        />
        <SummaryCard
          label="Total Received"
          value={summaryLoading ? '…' : fmt(summary?.total_received)}
          sub="Sum of all settlement payments logged"
          color="emerald" icon={IconCheck}
        />
        <SummaryCard
          label="Net Pending"
          value={summaryLoading ? '…' : fmt(summary?.total_pending)}
          sub="Expected − Received"
          color="amber" icon={IconPayments}
        />
      </div>

      {/* Platform Breakdown */}
      {summary && (
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-[#26332F] mb-3.5">By Platform</h3>
          <div className="flex flex-wrap gap-3">
            {PLATFORMS.filter(p => (summary.by_platform?.[p]?.expected || 0) > 0 || (summary.by_platform?.[p]?.received || 0) > 0).map(p => (
              <div key={p} className="text-center p-3.5 rounded-xl bg-[#FAF9F5] border border-[#E9E5DB] min-w-[130px]">
                <div className="text-xs font-medium text-[#7A827D] mb-1">{PLATFORM_LABELS[p]}</div>
                <div className="text-sm font-semibold text-[#26332F] tabular-nums">{fmt(summary.by_platform?.[p]?.expected)}</div>
                <div className="text-xs text-[#193C32] tabular-nums mt-0.5">{fmt(summary.by_platform?.[p]?.received)} recv&apos;d</div>
                <div className={`text-xs font-medium tabular-nums mt-0.5 ${(summary.by_platform?.[p]?.pending || 0) > 0 ? 'text-[#8F6230]' : 'text-[#193C32]'}`}>
                  {(summary.by_platform?.[p]?.pending || 0) > 0 ? `${fmt(summary.by_platform?.[p]?.pending)} pending` : '✓ Settled'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters + Add button */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-3.5 items-end">
          <div>
            <label className="label">Platform</label>
            <select value={filterPlatform} onChange={e => setFilterPlatform(e.target.value)} className="select-sm w-36">
              <option value="">All</option>
              {PLATFORMS.map(p => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
            </select>
          </div>
          <div>
            <label className="label">From</label>
            <input type="date" value={filterStart} onChange={e => setFilterStart(e.target.value)} className="input input-sm" />
          </div>
          <div>
            <label className="label">To</label>
            <input type="date" value={filterEnd} onChange={e => setFilterEnd(e.target.value)} className="input input-sm" />
          </div>
          <button onClick={openAdd} className="btn-primary btn-sm ml-auto">
            <IconPlus className="w-3.5 h-3.5" />
            Log Settlement Received
          </button>
        </div>
      </div>

      {/* Settlement Payments Log */}
      <div className="card p-0 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#E9E5DB] bg-[#FAF9F5]">
          <div>
            <h3 className="font-semibold text-[#26332F] text-sm">Settlement Payments Received</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">Each row represents one bank transfer or lump-sum payment from a platform</p>
          </div>
          {payments.length > 0 && (
            <span className="text-xs font-semibold text-[#193C32] bg-[#DCE8DC]/70 border border-[#78947D]/35 px-3 py-1 rounded-full tabular-nums">
              {payments.length} entries · {fmt(totalPaid)} total
            </span>
          )}
        </div>

        {paymentsLoading ? <Spinner /> : payments.length === 0 ? (
          <div className="py-16 flex flex-col items-center gap-3 text-[#7A827D] px-4 text-center">
            <div className="w-11 h-11 rounded-2xl bg-[#F7F6F1] border border-[#E9E5DB] flex items-center justify-center text-[#193C32]">
              <IconPayments className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#26332F]">No settlement payments logged yet</p>
            <p className="text-xs max-w-xs">When Flipkart sends you a payment, click &quot;Log Settlement Received&quot; above and enter the amount</p>
            <button onClick={openAdd} className="btn-primary btn-sm mt-1">Log First Settlement</button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Platform</th>
                  <th className="text-right">Amount Received</th>
                  <th>Date</th>
                  <th>Reference / UTR</th>
                  <th>Notes</th>
                  <th className="text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.map(p => (
                  <tr key={p.id}>
                    <td>
                      <span className={`badge platform-${p.platform}`}>
                        {PLATFORM_LABELS[p.platform] || p.platform}
                      </span>
                    </td>
                    <td className="text-right">
                      <span className="text-base font-semibold text-[#193C32] tabular-nums">{fmt(p.amount)}</span>
                    </td>
                    <td className="text-[#26332F] font-medium whitespace-nowrap text-xs">{p.settlement_date}</td>
                    <td className="text-[#7A827D] font-mono text-xs">{p.reference_no || '—'}</td>
                    <td className="text-[#7A827D] text-xs max-w-48">
                      <span className="truncate block">{p.notes || '—'}</span>
                    </td>
                    <td className="text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button onClick={() => openEdit(p)} className="btn-secondary btn-sm py-1 px-2.5 text-xs">
                          Edit
                        </button>
                        <button onClick={() => handleDelete(p.id)} disabled={deleting === p.id}
                          className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0] disabled:opacity-40" title="Delete">
                          {deleting === p.id ? '…' : <IconTrash className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#F3F7F3] border-t border-[#DCE8DC]">
                <tr>
                  <td className="px-4 py-3 text-sm font-semibold text-[#193C32]">Total</td>
                  <td className="px-4 py-3 text-right text-lg font-semibold text-[#193C32] tabular-nums">{fmt(totalPaid)}</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {/* Orders Reference (collapsible) */}
      <div className="card p-0 overflow-hidden">
        <button
          onClick={() => setShowOrders(v => !v)}
          className="w-full flex items-center justify-between px-6 py-4 hover:bg-[#FAF9F5] transition-colors"
        >
          <div className="text-left">
            <h3 className="font-semibold text-[#26332F] text-sm">Orders Reference</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">See individual orders to cross-check what&apos;s outstanding</p>
          </div>
          <span className="text-[#7A827D] text-xs font-medium">{showOrders ? '▲ Hide' : '▼ Show'}</span>
        </button>
        {showOrders && (
          <div className="border-t border-[#E9E5DB]">
            {ordersLoading ? <Spinner /> : (
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Order ID</th>
                      <th>Platform</th>
                      <th>Product</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Selling Price</th>
                      <th className="text-right">Expected</th>
                      <th>Order Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-8 text-[#7A827D]">No orders in this range</td></tr>
                    ) : orders.map(o => (
                      <tr key={o.id}>
                        <td className="font-mono text-xs text-[#7A827D]">{o.external_order_id || `#${o.id}`}</td>
                        <td>
                          <span className={`badge platform-${o.platform}`}>
                            {PLATFORM_LABELS[o.platform] || o.platform}
                          </span>
                        </td>
                        <td className="max-w-40">
                          <p className="truncate text-[#26332F] text-xs font-medium">{o.product_name_resolved || o.product_name || '—'}</p>
                        </td>
                        <td className="text-right text-[#7A827D] tabular-nums">{o.quantity}</td>
                        <td className="text-right text-[#26332F] tabular-nums">{fmt(o.unit_price)}</td>
                        <td className="text-right font-semibold text-[#26332F] tabular-nums">{fmt(o.expected_amount)}</td>
                        <td className="text-xs text-[#7A827D] whitespace-nowrap">{o.order_date}</td>
                      </tr>
                    ))}
                  </tbody>
                  {orders.length > 0 && (
                    <tfoot className="bg-[#FAF9F5] border-t border-[#E9E5DB]">
                      <tr>
                        <td colSpan={5} className="px-4 py-3 text-xs font-semibold text-[#7A827D]">Total Expected from Orders</td>
                        <td className="px-4 py-3 text-right font-semibold text-[#193C32] tabular-nums">
                          {fmt(orders.reduce((s, o) => s + parseFloat(o.expected_amount || 0), 0))}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {(addModal || editModal) && (
        <Modal
          title={editModal ? 'Edit Settlement Entry' : 'Log Settlement Payment Received'}
          onClose={() => { setAddModal(false); setEditModal(null); }}
          wide
        >
          <div className="space-y-4">
            <div className="bg-[#EEF3F0] border border-[#DCE8DC] rounded-xl p-3.5 text-xs text-[#26332F] leading-relaxed">
              <strong>How this works:</strong> Enter the actual amount Flipkart (or another platform) transferred to your bank account, along with the date. You don&apos;t need to match it to individual orders — just log what came in.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Platform *</label>
                <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} className="select">
                  {PLATFORMS.map(p => <option key={p} value={p}>{PLATFORM_LABELS[p]}</option>)}
                  <option value="manual">Manual / Other</option>
                </select>
              </div>
              <div>
                <label className="label">Date Received *</label>
                <input type="date" value={form.settlement_date}
                  onChange={e => setForm(f => ({ ...f, settlement_date: e.target.value }))}
                  className="input" />
              </div>
            </div>
            <div>
              <label className="label">Amount Received (₹) *</label>
              <input type="number" step="0.01" value={form.amount}
                onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                className="input text-lg font-semibold tabular-nums"
                placeholder="e.g. 8500.00" autoFocus />
              <p className="text-xs text-[#7A827D] mt-1">Enter the exact amount that hit your bank account</p>
            </div>
            <div>
              <label className="label">Reference No / UTR (optional)</label>
              <input type="text" value={form.reference_no}
                onChange={e => setForm(f => ({ ...f, reference_no: e.target.value }))}
                className="input font-mono"
                placeholder="e.g. Flipkart Settlement ID, bank UTR, NEFT ref…" />
            </div>
            <div>
              <label className="label">Notes (optional)</label>
              <textarea value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                rows={2} className="input resize-none"
                placeholder="e.g. Week of Aug 1-7, includes returns deducted, Flipkart commission ₹200 cut…" />
            </div>
            <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
              <button onClick={() => { setAddModal(false); setEditModal(null); }} className="btn-secondary flex-1">
                Cancel
              </button>
              <button onClick={handleSave} disabled={saving || !form.amount || !form.settlement_date}
                className="btn-primary flex-1 disabled:opacity-50">
                {saving ? 'Saving…' : editModal ? 'Save Changes' : 'Log Settlement'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 2 — WORKER PAYOUTS
// ─────────────────────────────────────────────────────────────────────────────
function WorkerPayoutsTab() {
  const [summary, setSummary] = useState(null);
  const [payouts, setPayouts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterStart, setFilterStart] = useState(monthStart());
  const [filterEnd, setFilterEnd] = useState(today());
  const [page, setPage] = useState(0);
  const LIMIT = 50;
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState(new Set());

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const p1 = new URLSearchParams();
      if (filterStart) p1.set('start', filterStart);
      if (filterEnd)   p1.set('end', filterEnd);

      const p2 = new URLSearchParams(p1);
      if (filterStatus) p2.set('status', filterStatus);
      p2.set('limit', LIMIT); p2.set('offset', page * LIMIT);

      const [s, r] = await Promise.all([
        api.get(`/payments/payouts/summary?${p1}`),
        api.get(`/payments/payouts?${p2}`),
      ]);
      setSummary(s.data);
      setPayouts(r.data.payouts || []);
      setTotal(r.data.total || 0);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [filterStatus, filterStart, filterEnd, page]);

  useEffect(() => { fetchAll(); setSelected(new Set()); }, [fetchAll]);

  const markPaid = async (id) => {
    setSaving(true);
    try {
      await api.put(`/payouts/${id}/mark-paid`, { status: 'paid' });
      fetchAll();
    } catch { /* ignore */ } finally { setSaving(false); }
  };

  const bulkMarkPaid = async () => {
    if (selected.size === 0) return;
    setSaving(true);
    try {
      await api.post('/payouts/bulk-update-status', { ids: [...selected], status: 'paid' });
      setSelected(new Set());
      fetchAll();
    } catch { /* ignore */ } finally { setSaving(false); }
  };

  const toggleSelect = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleAll = () => { if (selected.size === payouts.length) setSelected(new Set()); else setSelected(new Set(payouts.map(p => p.id))); };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="Total Earned" value={fmt(summary?.total_earned)} sub="All payouts in period" color="forest" icon={IconWorkers} />
        <SummaryCard label="Total Paid" value={fmt(summary?.total_paid)} sub="Marked as paid" color="emerald" icon={IconCheck} />
        <SummaryCard label="Pending Payouts" value={fmt(summary?.total_pending)} sub="Not yet paid out" color="amber" icon={IconPayments} />
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-3.5 items-end">
          <div>
            <label className="label">Status</label>
            <select value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(0); }} className="select-sm w-36">
              <option value="">All</option>
              <option value="ordered">Ordered</option>
              <option value="paid">Paid</option>
            </select>
          </div>
          <div>
            <label className="label">Period From</label>
            <input type="date" value={filterStart} onChange={e => { setFilterStart(e.target.value); setPage(0); }} className="input input-sm" />
          </div>
          <div>
            <label className="label">Period To</label>
            <input type="date" value={filterEnd} onChange={e => { setFilterEnd(e.target.value); setPage(0); }} className="input input-sm" />
          </div>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="bg-[#142F28] text-white rounded-xl p-3.5 flex items-center gap-3 shadow-modal animate-fade-in">
          <span className="font-medium text-sm">{selected.size} selected</span>
          <button onClick={bulkMarkPaid} disabled={saving} className="bg-[#78947D] hover:bg-[#5E7A63] text-white text-xs font-semibold py-1.5 px-4 rounded-lg disabled:opacity-50">
            {saving ? 'Saving…' : 'Mark All Paid'}
          </button>
          <button onClick={() => setSelected(new Set())} className="text-[#A8BEA9] hover:text-white text-xs py-1.5 px-3">Cancel</button>
        </div>
      )}

      <div className="card p-0 overflow-hidden">
        {loading ? <Spinner /> : (
          <>
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th className="w-10">
                      <input type="checkbox" checked={selected.size === payouts.length && payouts.length > 0} onChange={toggleAll} className="rounded accent-[#193C32]" />
                    </th>
                    <th>Worker</th>
                    <th>Period</th>
                    <th className="text-right">Pieces</th>
                    <th className="text-right">Amount</th>
                    <th className="text-center">Status</th>
                    <th>Paid At</th>
                    <th className="text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.length === 0 ? (
                    <tr><td colSpan={8} className="text-center py-12 text-[#7A827D]">No payouts found for this period</td></tr>
                  ) : payouts.map(p => (
                    <tr key={p.id}>
                      <td>
                        <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSelect(p.id)} className="rounded accent-[#193C32]" />
                      </td>
                      <td>
                        <p className="font-medium text-[#26332F]">{p.worker_name}</p>
                        <p className="text-xs text-[#7A827D] capitalize">{p.wage_mode?.replace('_', ' ')}</p>
                      </td>
                      <td className="text-xs text-[#7A827D] whitespace-nowrap">{p.period_start} → {p.period_end}</td>
                      <td className="text-right text-[#26332F] tabular-nums">{p.pieces || 0}</td>
                      <td className="text-right font-semibold text-[#193C32] tabular-nums">{fmt(p.amount)}</td>
                      <td className="text-center"><Badge status={p.status === 'paid' ? 'paid' : 'pending'} /></td>
                      <td className="text-xs text-[#7A827D] whitespace-nowrap">
                        {p.paid_at ? new Date(p.paid_at).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="text-center">
                        {p.status !== 'paid' && (
                          <button onClick={() => markPaid(p.id)} disabled={saving}
                            className="btn-secondary btn-sm text-xs py-1 px-3 disabled:opacity-50">
                            Mark Paid
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {total > LIMIT && (
              <div className="flex items-center justify-between px-5 py-3.5 border-t border-[#E9E5DB] bg-[#FAF9F5]">
                <span className="text-xs text-[#7A827D] tabular-nums">Showing {page * LIMIT + 1}–{Math.min((page + 1) * LIMIT, total)} of {total}</span>
                <div className="flex gap-2">
                  <button disabled={page === 0} onClick={() => setPage(p => p - 1)} className="btn-secondary btn-sm disabled:opacity-40">← Prev</button>
                  <button disabled={(page + 1) * LIMIT >= total} onClick={() => setPage(p => p + 1)} className="btn-secondary btn-sm disabled:opacity-40">Next →</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 3 — MATERIAL & OTHER EXPENSES
// ─────────────────────────────────────────────────────────────────────────────
function MaterialExpensesTab() {
  const [subTab, setSubTab] = useState('materials');
  const [matSummary, setMatSummary] = useState(null);
  const [expSummary, setExpSummary] = useState(null);
  const [materials, setMaterials] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterStart, setFilterStart] = useState(monthStart());
  const [filterEnd, setFilterEnd] = useState(today());
  const [filterStatus, setFilterStatus] = useState('');
  const [expModal, setExpModal] = useState(false);
  const [expForm, setExpForm] = useState({
    amount: '', category: 'other', expense_date: today(),
    payment_method: 'cash', vendor: '', notes: '', payment_status: 'paid',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      if (filterStart) p.set('start', filterStart);
      if (filterEnd)   p.set('end', filterEnd);
      if (filterStatus) p.set('payment_status', filterStatus);
      const ps = new URLSearchParams();
      if (filterStart) ps.set('start', filterStart);
      if (filterEnd)   ps.set('end', filterEnd);

      const [ms, es, mr, er] = await Promise.all([
        api.get(`/payments/material-expenses/summary?${ps}`),
        api.get(`/payments/other-expenses/summary?${ps}`),
        api.get(`/payments/material-expenses?${p}&limit=100`),
        api.get(`/payments/other-expenses?${p}&limit=100`),
      ]);
      setMatSummary(ms.data);
      setExpSummary(es.data);
      setMaterials(mr.data.purchases || []);
      setExpenses(er.data.expenses || []);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [filterStart, filterEnd, filterStatus]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const toggleMatPayment = async (purchase) => {
    const action = purchase.payment_status === 'paid' ? 'mark-pending' : 'mark-paid';
    try {
      await api.put(`/payments/material-expenses/${purchase.id}/${action}`, {
        payment_date: today(),
      });
      fetchAll();
    } catch { /* ignore */ }
  };

  const toggleExpPayment = async (expense) => {
    const newStatus = expense.payment_status === 'paid' ? 'pending' : 'paid';
    try {
      await api.patch(`/payments/other-expenses/${expense.id}`, { payment_status: newStatus });
      fetchAll();
    } catch { /* ignore */ }
  };

  const saveExpense = async () => {
    if (!expForm.amount || !expForm.expense_date) return;
    setSaving(true);
    try {
      await api.post('/payments/other-expenses', expForm);
      setExpModal(false);
      setExpForm({ amount: '', category: 'other', expense_date: today(), payment_method: 'cash', vendor: '', notes: '', payment_status: 'paid' });
      fetchAll();
    } catch (e) { alert(e?.response?.data?.error || 'Failed to save'); } finally { setSaving(false); }
  };

  const deleteExpense = async (id) => {
    if (!confirm('Delete this expense?')) return;
    try {
      await api.delete(`/payments/other-expenses/${id}`);
      fetchAll();
    } catch { /* ignore */ }
  };

  const totalMaterials = (matSummary?.total_paid || 0) + (matSummary?.total_pending || 0);
  const totalOther = (expSummary?.total_paid || 0) + (expSummary?.total_pending || 0);
  const totalPending = (matSummary?.total_pending || 0) + (expSummary?.total_pending || 0);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard label="Total Material Spend" value={fmt(totalMaterials)} sub={`${fmt(matSummary?.total_pending)} pending`} color="blue" icon={IconMaterials} />
        <SummaryCard label="Total Other Expenses" value={fmt(totalOther)} sub={`${fmt(expSummary?.total_pending)} pending`} color="forest" icon={IconExpenses} />
        <SummaryCard label="Total Pending to Suppliers" value={fmt(totalPending)} sub="Unpaid bills" color="amber" icon={IconPayments} />
      </div>

      {/* Sub-tab filter bar */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-3.5 items-end">
          <div className="tab-group">
            {['materials', 'other'].map(t => (
              <button key={t} onClick={() => setSubTab(t)}
                className={`tab-btn text-xs py-1.5 px-3.5 ${subTab === t ? 'active' : ''}`}>
                {t === 'materials' ? 'Material Purchases' : 'Other Expenses'}
              </button>
            ))}
          </div>
          <div>
            <label className="label">Status</label>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="select-sm w-32">
              <option value="">All</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
          </div>
          <div>
            <label className="label">From</label>
            <input type="date" value={filterStart} onChange={e => setFilterStart(e.target.value)} className="input input-sm" />
          </div>
          <div>
            <label className="label">To</label>
            <input type="date" value={filterEnd} onChange={e => setFilterEnd(e.target.value)} className="input input-sm" />
          </div>
          {subTab === 'other' && (
            <button onClick={() => setExpModal(true)} className="btn-primary btn-sm ml-auto">
              <IconPlus className="w-3.5 h-3.5" /> Add Expense
            </button>
          )}
        </div>
      </div>

      {loading ? <Spinner /> : (
        <div className="card p-0 overflow-hidden">
          {subTab === 'materials' ? (
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Material</th>
                    <th>Supplier</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Total Cost</th>
                    <th>Purchase Date</th>
                    <th className="text-center">Payment</th>
                    <th>Paid Date</th>
                    <th className="text-center">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.length === 0 ? (
                    <tr><td colSpan={8} className="text-center py-12 text-[#7A827D]">No purchases found</td></tr>
                  ) : materials.map(m => (
                    <tr key={m.id}>
                      <td>
                        <p className="font-medium text-[#26332F]">{m.material_name}</p>
                        <p className="text-xs text-[#7A827D]">{m.unit}</p>
                      </td>
                      <td className="text-[#7A827D]">{m.supplier || '—'}</td>
                      <td className="text-right tabular-nums text-[#26332F]">{m.quantity}</td>
                      <td className="text-right font-semibold text-[#26332F] tabular-nums">{fmt(m.total_cost)}</td>
                      <td className="text-xs text-[#7A827D] whitespace-nowrap">{m.purchase_date}</td>
                      <td className="text-center"><Badge status={m.payment_status || 'paid'} /></td>
                      <td className="text-xs text-[#7A827D] whitespace-nowrap">{m.payment_date || '—'}</td>
                      <td className="text-center">
                        <button onClick={() => toggleMatPayment(m)}
                          className={`btn-sm text-xs px-3 py-1 ${m.payment_status === 'paid' ? 'btn-secondary' : 'btn-primary'}`}>
                          {m.payment_status === 'paid' ? 'Mark Pending' : 'Mark Paid'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Vendor</th>
                    <th>Notes</th>
                    <th className="text-right">Amount</th>
                    <th>Date</th>
                    <th className="text-center">Payment</th>
                    <th className="text-center">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {expenses.length === 0 ? (
                    <tr><td colSpan={7} className="text-center py-12 text-[#7A827D]">No expenses found — click &quot;+ Add Expense&quot; to log one</td></tr>
                  ) : expenses.map(e => {
                    const catMeta = EXPENSE_CATEGORIES.find(c => c.id === e.category) || { label: e.category };
                    return (
                      <tr key={e.id}>
                        <td>
                          <span className="badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC]">{catMeta.label}</span>
                        </td>
                        <td className="text-[#26332F] font-medium">{e.vendor || '—'}</td>
                        <td className="text-[#7A827D] text-xs max-w-40">
                          <span className="truncate block">{e.notes || '—'}</span>
                        </td>
                        <td className="text-right font-semibold text-[#26332F] tabular-nums">{fmt(e.amount)}</td>
                        <td className="text-xs text-[#7A827D] whitespace-nowrap">{e.expense_date}</td>
                        <td className="text-center"><Badge status={e.payment_status || 'paid'} /></td>
                        <td className="text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button onClick={() => toggleExpPayment(e)}
                              className={`btn-sm text-xs px-2.5 py-1 ${e.payment_status === 'paid' ? 'btn-secondary' : 'btn-primary'}`}>
                              {e.payment_status === 'paid' ? 'Pending' : 'Paid'}
                            </button>
                            <button onClick={() => deleteExpense(e.id)} className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]">
                              <IconTrash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Add Expense Modal */}
      {expModal && (
        <Modal title="Log New Expense" onClose={() => setExpModal(false)}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="label">Amount (₹) *</label>
                <input type="number" step="0.01" value={expForm.amount}
                  onChange={e => setExpForm(f => ({ ...f, amount: e.target.value }))}
                  className="input tabular-nums" placeholder="0.00" />
              </div>
              <div>
                <label className="label">Date *</label>
                <input type="date" value={expForm.expense_date}
                  onChange={e => setExpForm(f => ({ ...f, expense_date: e.target.value }))}
                  className="input" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="label">Category</label>
                <select value={expForm.category} onChange={e => setExpForm(f => ({ ...f, category: e.target.value }))}
                  className="select">
                  {EXPENSE_CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Payment Method</label>
                <select value={expForm.payment_method} onChange={e => setExpForm(f => ({ ...f, payment_method: e.target.value }))}
                  className="select">
                  {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m.replace('_', ' ')}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="label">Vendor / Supplier</label>
              <input type="text" value={expForm.vendor}
                onChange={e => setExpForm(f => ({ ...f, vendor: e.target.value }))}
                className="input" placeholder="e.g. Amazon, Local market…" />
            </div>
            <div>
              <label className="label">Description / Notes</label>
              <textarea value={expForm.notes}
                onChange={e => setExpForm(f => ({ ...f, notes: e.target.value }))}
                rows={2} className="input resize-none"
                placeholder="e.g. Glue gun repair, bubble wrap, shipping labels…" />
            </div>
            <div>
              <label className="label">Payment Status</label>
              <div className="flex gap-3">
                {['paid', 'pending'].map(s => (
                  <label key={s} className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border cursor-pointer transition-colors ${expForm.payment_status === s ? 'border-[#193C32] bg-[#F3F7F3] text-[#193C32] font-semibold' : 'border-[#E9E5DB] text-[#7A827D] hover:bg-[#FAF9F5]'}`}>
                    <input type="radio" name="pay_status" value={s} checked={expForm.payment_status === s}
                      onChange={() => setExpForm(f => ({ ...f, payment_status: s }))} className="sr-only" />
                    <span className="text-sm capitalize">{s}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
              <button onClick={() => setExpModal(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={saveExpense} disabled={saving || !expForm.amount || !expForm.expense_date}
                className="btn-primary flex-1 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save Expense'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB 4 — OVERVIEW
// ─────────────────────────────────────────────────────────────────────────────
const CUSTOM_TOOLTIP = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white border border-[#E9E5DB] rounded-xl shadow-modal p-3 text-xs">
      <p className="font-semibold text-[#26332F] mb-1.5">{label}</p>
      {payload.map(p => (
        <p key={p.dataKey} style={{ color: p.color }} className="font-medium tabular-nums">
          {p.name}: ₹{Number(p.value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
        </p>
      ))}
    </div>
  );
};

function OverviewTab() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [start, setStart] = useState(monthStart());
  const [end, setEnd] = useState(today());
  const [groupBy, setGroupBy] = useState('month');

  const fetch = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ start, end, group_by: groupBy });
      const { data: d } = await api.get(`/payments/overview?${p}`);
      setData(d);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [start, end, groupBy]);

  useEffect(() => { fetch(); }, [fetch]);

  const netColor = !data ? 'slate'
    : data.net_cash_position > 0 ? 'emerald'
    : data.net_cash_position < 0 ? 'rose'
    : 'slate';

  return (
    <div className="space-y-6">
      {/* Date Controls */}
      <div className="card p-4">
        <div className="flex flex-wrap gap-3.5 items-end">
          <div>
            <label className="label">From</label>
            <input type="date" value={start} onChange={e => setStart(e.target.value)} className="input input-sm" />
          </div>
          <div>
            <label className="label">To</label>
            <input type="date" value={end} onChange={e => setEnd(e.target.value)} className="input input-sm" />
          </div>
          <div>
            <label className="label">Group Chart By</label>
            <select value={groupBy} onChange={e => setGroupBy(e.target.value)} className="select-sm w-32">
              <option value="month">Monthly</option>
              <option value="week">Weekly</option>
            </select>
          </div>
          <button onClick={fetch} className="btn-primary btn-sm">Refresh</button>
        </div>
      </div>

      {loading ? <Spinner /> : !data ? (
        <div className="card text-center py-16 text-[#7A827D]">Failed to load overview</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <SummaryCard label="Total Received" value={fmt(data.total_received)} sub={`${fmt(data.total_pending_receivable)} still pending`} color="emerald" icon={IconCheck} />
            <SummaryCard label="Pending Receivable" value={fmt(data.total_pending_receivable)} sub="Expected but not yet received" color="amber" icon={IconPayments} />
            <SummaryCard label="Paid to Workers" value={fmt(data.total_paid_workers)} sub={`${fmt(data.total_pending_workers)} pending`} color="forest" icon={IconWorkers} />
            <SummaryCard label="Pending to Workers" value={fmt(data.total_pending_workers)} sub="Payouts not yet disbursed" color="rose" icon={IconExpenses} />
            <SummaryCard label="Materials & Expenses" value={fmt(data.total_spent)} sub={`${fmt(data.total_pending_outgoing)} pending to suppliers`} color="blue" icon={IconMaterials} />
            <SummaryCard label="Pending to Suppliers" value={fmt(data.total_pending_outgoing)} sub="Unpaid material bills" color="slate" icon={IconReports} />
          </div>

          {/* Net Cash Position */}
          <div className={`rounded-2xl p-6 border ${
            netColor === 'emerald' ? 'border-[#78947D]/45 bg-[#F3F7F3]' :
            netColor === 'rose' ? 'border-[#D97757]/45 bg-[#FDF4F0]' :
            'border-[#E9E5DB] bg-white'
          }`}>
            <div className="flex items-start justify-between flex-wrap gap-6">
              <div>
                <h3 className="text-xs font-semibold text-[#7A827D] uppercase tracking-wider mb-1.5">Net Cash Position</h3>
                <p className={`text-3xl sm:text-4xl font-semibold tabular-nums ${
                  netColor === 'emerald' ? 'text-[#193C32]' : netColor === 'rose' ? 'text-[#9E4A30]' : 'text-[#26332F]'
                }`}>
                  {fmt(data.net_cash_position)}
                </p>
              </div>
              <div className="text-xs text-[#7A827D] bg-white rounded-xl border border-[#E9E5DB] p-4 max-w-xs space-y-1">
                <p className="font-semibold text-[#26332F] mb-2">Formula</p>
                <p>Total Received from Platforms</p>
                <p className="text-[#9E4A30]">− Total Paid to Workers</p>
                <p className="text-[#9E4A30]">− Total Materials Paid</p>
                <p className="text-[#9E4A30]">− Total Other Expenses Paid</p>
                <div className="border-t border-[#E9E5DB] mt-2 pt-2 font-semibold text-[#26332F]">= Net Cash Position</div>
                <p className="text-[#969D98] mt-1 text-[10px]">Excludes pending/unpaid amounts on all sides.</p>
              </div>
            </div>
          </div>

          {/* Chart */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="section-title">Money In vs Money Out</h3>
                <p className="text-xs text-[#7A827D] mt-0.5">Actual cash inflows compared against outflows</p>
              </div>
            </div>
            {data.chart_data?.length === 0 ? (
              <div className="text-center py-12 text-[#7A827D] text-sm">No chart data for this range</div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.chart_data} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE3" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={v => '₹' + (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v)} tick={{ fontSize: 11, fill: '#7A827D' }} axisLine={false} tickLine={false} />
                  <Tooltip content={<CUSTOM_TOOLTIP />} cursor={{ fill: '#F7F6F1' }} />
                  <Legend wrapperStyle={{ fontSize: 12, color: '#26332F' }} />
                  <Bar dataKey="money_in" name="Money In" fill="#193C32" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="money_out" name="Money Out" fill="#D97757" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Breakdown Table */}
          <div className="card">
            <h3 className="section-title mb-4">Detailed Breakdown</h3>
            <table className="w-full text-sm">
              <tbody className="divide-y divide-[#F1EFE8]">
                {[
                  { label: 'Total Expected from Platforms', value: data.total_expected, cls: 'text-[#26332F]' },
                  { label: 'Total Received from Platforms', value: data.total_received, cls: 'text-[#193C32] font-semibold' },
                  { label: 'Pending Receivable (platforms)', value: data.total_pending_receivable, cls: 'text-[#8F6230]' },
                  null,
                  { label: 'Total Paid to Workers', value: data.total_paid_workers, cls: 'text-[#9E4A30]' },
                  { label: 'Pending to Workers', value: data.total_pending_workers, cls: 'text-[#8F6230]' },
                  null,
                  { label: 'Total Materials Paid', value: data.total_materials_paid, cls: 'text-[#9E4A30]' },
                  { label: 'Materials Pending', value: data.total_materials_pending, cls: 'text-[#8F6230]' },
                  null,
                  { label: 'Other Expenses Paid', value: data.total_other_paid, cls: 'text-[#9E4A30]' },
                  { label: 'Other Expenses Pending', value: data.total_other_pending, cls: 'text-[#8F6230]' },
                  null,
                  { label: 'Net Cash Position', value: data.net_cash_position, cls: `font-semibold text-lg ${data.net_cash_position >= 0 ? 'text-[#193C32]' : 'text-[#9E4A30]'}` },
                ].map((row, i) => row === null ? (
                  <tr key={`sep-${i}`}><td colSpan={2} className="py-1 bg-[#FAF9F5]/60" /></tr>
                ) : (
                  <tr key={row.label}>
                    <td className="py-2.5 pr-4 text-[#7A827D]">{row.label}</td>
                    <td className={`py-2.5 text-right tabular-nums ${row.cls}`}>{fmt(row.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'settlements', label: 'Platform Settlements' },
  { id: 'payouts', label: 'Worker Payouts' },
  { id: 'expenses', label: 'Material & Expenses' },
  { id: 'overview', label: 'Overview' },
];

export default function PaymentsPage() {
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments"
        subtitle="Track all money in & out — platform settlements, worker payouts, and expenses"
        actions={
          <div className="bg-[#FBF6EF] border border-[#C99558]/40 text-[#8F6230] text-xs px-3 py-1.5 rounded-full font-medium flex items-center gap-1.5">
            <IconLock className="w-3.5 h-3.5" />
            <span>Owner / Admin only</span>
          </div>
        }
      />

      {/* Tabs */}
      <div className="tab-group">
        {TABS.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`tab-btn ${activeTab === t.id ? 'active' : ''}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'settlements' && <PlatformSettlementsTab />}
      {activeTab === 'payouts' && <WorkerPayoutsTab />}
      {activeTab === 'expenses' && <MaterialExpensesTab />}
      {activeTab === 'overview' && <OverviewTab />}
    </div>
  );
}
