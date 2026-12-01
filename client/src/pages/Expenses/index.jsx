import { useState, useEffect, useMemo } from 'react';
import api from '../../api';
import { PageHeader, Spinner, EmptyState, ModalShell } from '../../components/UI/Primitives';
import { IconExpenses, IconPlus, IconSearch, IconEdit, IconTrash } from '../../components/UI/Icons';

/* ─── Constants ─────────────────────────────────────────────────────────── */
const CATEGORIES = [
  { id: 'office',     label: 'Office & Utilities',  icon: '🏢', color: 'bg-[#EEF3F0] text-[#26332F] border-[#78947D]/30' },
  { id: 'shipping',   label: 'Shipping & Packaging', icon: '📦', color: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/35' },
  { id: 'equipment',  label: 'Equipment & Tools',   icon: '🔧', color: 'bg-[#F3F7F3] text-[#193C32] border-[#DCE8DC]' },
  { id: 'travel',     label: 'Travel & Transport',  icon: '🚗', color: 'bg-[#EEF3F0] text-[#475E4B] border-[#78947D]/30' },
  { id: 'salaries',   label: 'Salaries & Wages',    icon: '💼', color: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/35' },
  { id: 'marketing',  label: 'Marketing & Ads',     icon: '📣', color: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/35' },
  { id: 'other',      label: 'Miscellaneous',        icon: '🔖', color: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' },
];

const PAYMENT_METHODS = [
  { id: 'cash',          label: 'Cash',          icon: '💵' },
  { id: 'upi',           label: 'UPI',           icon: '📱' },
  { id: 'bank_transfer', label: 'Bank Transfer', icon: '🏦' },
  { id: 'card',          label: 'Card',          icon: '💳' },
  { id: 'cheque',        label: 'Cheque',        icon: '📝' },
];

function getCategoryMeta(id) {
  return CATEGORIES.find(c => c.id === id) || CATEGORIES[CATEGORIES.length - 1];
}
function getPaymentMeta(id) {
  return PAYMENT_METHODS.find(m => m.id === id) || { id, label: id, icon: '💰' };
}

function formatCurrency(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const toLocalYmd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => toLocalYmd(new Date());
const monthStart = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};
const daysAgo30 = () => {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return toLocalYmd(d);
};

const EMPTY_FORM = {
  amount: '',
  category: 'other',
  expense_date: today(),
  payment_method: 'cash',
  vendor: '',
  receipt_ref: '',
  notes: '',
};

export default function ExpensesPage() {
  const [expenses, setExpenses]   = useState([]);
  const [stats, setStats]         = useState({ total: 0, this_month: 0, by_category: {}, by_payment_method: {}, count: 0 });
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);

  const [filterCategory, setFilterCategory]   = useState('all');
  const [filterPayment, setFilterPayment]     = useState('all');
  const [filterStart, setFilterStart]         = useState(daysAgo30());
  const [filterEnd, setFilterEnd]             = useState(today());
  const [searchQuery, setSearchQuery]         = useState('');

  const [isModalOpen, setIsModalOpen]   = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [form, setForm]                 = useState(EMPTY_FORM);
  const [saving, setSaving]             = useState(false);
  const [formError, setFormError]       = useState('');
  const [deletingId, setDeletingId]     = useState(null);

  const fetchAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (filterCategory !== 'all') params.category = filterCategory;
      if (filterPayment !== 'all')  params.payment_method = filterPayment;
      if (filterStart) params.start_date = filterStart;
      if (filterEnd)   params.end_date   = filterEnd;

      const [expRes, statRes] = await Promise.all([
        api.get('/expenses', { params }),
        api.get('/expenses/stats', { params: { start_date: filterStart, end_date: filterEnd } }),
      ]);
      setExpenses(expRes.data);
      setStats(statRes.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load expenses');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, [filterCategory, filterPayment, filterStart, filterEnd]);

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return expenses;
    const q = searchQuery.toLowerCase();
    return expenses.filter(e =>
      (e.vendor || '').toLowerCase().includes(q) ||
      (e.notes || '').toLowerCase().includes(q) ||
      (e.receipt_ref || '').toLowerCase().includes(q)
    );
  }, [expenses, searchQuery]);

  const openCreate = () => {
    setEditingExpense(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setIsModalOpen(true);
  };

  const openEdit = (e) => {
    setEditingExpense(e);
    setForm({
      amount:         e.amount || '',
      category:       e.category || 'other',
      expense_date:   e.expense_date ? e.expense_date.substring(0, 10) : today(),
      payment_method: e.payment_method || 'cash',
      vendor:         e.vendor || '',
      receipt_ref:    e.receipt_ref || '',
      notes:          e.notes || '',
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSave = async (evt) => {
    evt.preventDefault();
    if (!form.amount || isNaN(parseFloat(form.amount)) || parseFloat(form.amount) <= 0) {
      setFormError('Please enter a valid amount greater than 0.');
      return;
    }
    try {
      setSaving(true);
      setFormError('');
      if (editingExpense) {
        await api.patch(`/expenses/${editingExpense.id}`, form);
      } else {
        await api.post('/expenses', form);
      }
      setIsModalOpen(false);
      await fetchAll();
    } catch (err) {
      setFormError(err.response?.data?.errors?.[0]?.msg || err.response?.data?.error || 'Failed to save expense');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      setDeletingId(id);
      await api.delete(`/expenses/${id}`);
      await fetchAll();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete');
    } finally {
      setDeletingId(null);
    }
  };

  const setField = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const filteredTotal = filtered.reduce((s, e) => s + parseFloat(e.amount || 0), 0);
  const topCategory = Object.entries(stats.by_category || {})
    .sort((a, b) => b[1] - a[1])
    .find(([, v]) => v > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses Tracker"
        subtitle="Record, categorize, and monitor all business expenditures."
        actions={
          <button onClick={openCreate} className="btn-primary">
            <IconPlus className="w-4 h-4" />
            Add Expense
          </button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="stat-card p-5">
          <p className="stat-label">This Month</p>
          <p className="stat-value mt-1">{formatCurrency(stats.this_month)}</p>
        </div>
        <div className="stat-card p-5">
          <p className="stat-label">Period Total</p>
          <p className="stat-value text-[#193C32] mt-1">{formatCurrency(filteredTotal)}</p>
          <p className="text-xs text-[#7A827D] tabular-nums">{filtered.length} entries</p>
        </div>
        <div className="stat-card p-5 bg-[#FBF6EF]/60 border-[#C99558]/35">
          <p className="stat-label text-[#8F6230]">Top Category</p>
          {topCategory ? (
            <>
              <p className="text-base font-semibold text-[#26332F] mt-1">{getCategoryMeta(topCategory[0]).label}</p>
              <p className="text-xs text-[#8F6230] tabular-nums">{formatCurrency(topCategory[1])}</p>
            </>
          ) : (
            <p className="text-sm text-[#7A827D] mt-1">—</p>
          )}
        </div>
        <div className="stat-card p-5">
          <p className="stat-label">Total Records</p>
          <p className="stat-value mt-1">{stats.count}</p>
        </div>
      </div>

      {/* Category Breakdown Bar */}
      {stats.total > 0 && (
        <div className="card p-5">
          <p className="text-xs font-semibold text-[#7A827D] uppercase tracking-wider mb-3">Spend by Category</p>
          <div className="flex flex-wrap gap-2.5">
            {CATEGORIES.map(cat => {
              const amount = stats.by_category?.[cat.id] || 0;
              if (!amount) return null;
              const pct = stats.total > 0 ? ((amount / stats.total) * 100).toFixed(0) : 0;
              return (
                <div key={cat.id} className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium ${cat.color}`}>
                  <span>{cat.label}</span>
                  <span className="font-semibold tabular-nums">{formatCurrency(amount)}</span>
                  <span className="opacity-70 tabular-nums">({pct}%)</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center gap-3.5 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-xs font-medium text-[#7A827D]">From</label>
          <input
            type="date"
            value={filterStart}
            onChange={e => setFilterStart(e.target.value)}
            className="input input-sm w-36"
          />
          <label className="text-xs font-medium text-[#7A827D]">To</label>
          <input
            type="date"
            value={filterEnd}
            onChange={e => setFilterEnd(e.target.value)}
            className="input input-sm w-36"
          />
        </div>

        <div className="tab-group">
          {[
            { label: 'This Month', start: monthStart(), end: today() },
            { label: 'Last 30d',   start: daysAgo30(), end: today() },
            { label: 'This Year',  start: `${new Date().getFullYear()}-01-01`, end: today() },
          ].map(p => (
            <button
              key={p.label}
              onClick={() => { setFilterStart(p.start); setFilterEnd(p.end); }}
              className={`tab-btn text-xs py-1 px-3 ${filterStart === p.start && filterEnd === p.end ? 'active' : ''}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <select
          value={filterCategory}
          onChange={e => setFilterCategory(e.target.value)}
          className="select-sm w-44"
        >
          <option value="all">All Categories</option>
          {CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>

        <select
          value={filterPayment}
          onChange={e => setFilterPayment(e.target.value)}
          className="select-sm w-44"
        >
          <option value="all">All Payment Methods</option>
          {PAYMENT_METHODS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>

        <div className="relative flex-1 min-w-[180px]">
          <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search vendor, notes, ref..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="input input-sm pl-9"
          />
        </div>
      </div>

      {/* Expense Table */}
      {loading ? (
        <Spinner label="Loading expenses..." />
      ) : error ? (
        <div className="bg-[#FDF4F0] text-[#9E4A30] p-4 rounded-2xl border border-[#F2CFC2] text-sm">{error}</div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<IconExpenses className="w-5 h-5" />}
          title="No expenses found"
          description={
            searchQuery || filterCategory !== 'all' || filterPayment !== 'all'
              ? 'Try adjusting your filters.'
              : 'Click "Add Expense" to log your first entry.'
          }
        />
      ) : (
        <div className="card p-0 overflow-hidden">
          <div className="flex items-center justify-between px-6 py-3.5 border-b border-[#E9E5DB] bg-[#FAF9F5]">
            <span className="text-xs font-medium text-[#7A827D] tabular-nums">{filtered.length} records</span>
            <span className="text-sm font-semibold text-[#26332F] tabular-nums">Total: {formatCurrency(filteredTotal)}</span>
          </div>

          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Vendor</th>
                  <th>Category</th>
                  <th>Payment</th>
                  <th>Ref #</th>
                  <th>Paid By</th>
                  <th className="text-right">Amount</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((exp) => {
                  const cat = getCategoryMeta(exp.category);
                  const pay = getPaymentMeta(exp.payment_method);
                  return (
                    <tr key={exp.id}>
                      <td className="text-[#7A827D] text-xs font-medium whitespace-nowrap">
                        {new Date(exp.expense_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="max-w-[180px]">
                        <p className="font-medium text-[#26332F] truncate">{exp.vendor || <span className="text-[#969D98] italic">—</span>}</p>
                        {exp.notes && <p className="text-xs text-[#7A827D] truncate">{exp.notes}</p>}
                      </td>
                      <td>
                        <span className={`badge border ${cat.color}`}>
                          {cat.label}
                        </span>
                      </td>
                      <td>
                        <span className="badge bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]">
                          {pay.label}
                        </span>
                      </td>
                      <td className="text-xs text-[#7A827D] font-mono">
                        {exp.receipt_ref || '—'}
                      </td>
                      <td className="text-xs text-[#7A827D]">
                        {exp.paid_by_name || '—'}
                      </td>
                      <td className="text-right font-semibold text-[#26332F] tabular-nums">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td>
                        <div className="flex items-center gap-1 justify-end">
                          <button
                            onClick={() => openEdit(exp)}
                            className="btn-ghost btn-sm p-1.5"
                            title="Edit"
                          >
                            <IconEdit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(exp.id)}
                            disabled={deletingId === exp.id}
                            className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0] disabled:opacity-40"
                            title="Delete"
                          >
                            <IconTrash className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <ModalShell
          title={editingExpense ? 'Edit Expense' : 'Add New Expense'}
          onClose={() => setIsModalOpen(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="bg-[#FDF4F0] text-[#9E4A30] border border-[#F2CFC2] px-4 py-2.5 rounded-xl text-xs">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Amount (₹) *</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A827D] text-sm font-medium">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={form.amount}
                    onChange={e => setField('amount', e.target.value)}
                    className="input pl-8 tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="label">Date *</label>
                <input
                  type="date"
                  required
                  value={form.expense_date}
                  onChange={e => setField('expense_date', e.target.value)}
                  className="input"
                />
              </div>
            </div>

            <div>
              <label className="label">Category *</label>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORIES.map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setField('category', cat.id)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-all text-left ${
                      form.category === cat.id
                        ? 'bg-[#F3F7F3] border-[#193C32] text-[#193C32] font-semibold'
                        : 'bg-[#FAF9F5] text-[#7A827D] border-[#E9E5DB] hover:bg-white'
                    }`}
                  >
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Payment Method *</label>
              <div className="flex flex-wrap gap-2">
                {PAYMENT_METHODS.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setField('payment_method', m.id)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-all ${
                      form.payment_method === m.id
                        ? 'bg-[#193C32] text-white border-[#193C32]'
                        : 'bg-white text-[#7A827D] border-[#E9E5DB] hover:bg-[#FAF9F5]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="label">Vendor / Supplier</label>
              <input
                type="text"
                placeholder="e.g. Sharma Stationery, BSES Delhi"
                value={form.vendor}
                onChange={e => setField('vendor', e.target.value)}
                className="input"
              />
            </div>

            <div>
              <label className="label">Receipt / Reference Number</label>
              <input
                type="text"
                placeholder="e.g. INV-2024-0041, UPI Ref 3819..."
                value={form.receipt_ref}
                onChange={e => setField('receipt_ref', e.target.value)}
                className="input font-mono"
              />
            </div>

            <div>
              <label className="label">Notes</label>
              <textarea
                rows={2}
                placeholder="Add any additional details..."
                value={form.notes}
                onChange={e => setField('notes', e.target.value)}
                className="input resize-none"
              />
            </div>

            <div className="pt-3 border-t border-[#E9E5DB] flex items-center justify-end gap-3">
              <button type="button" onClick={() => setIsModalOpen(false)} className="btn-secondary flex-1">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary flex-1">
                {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
