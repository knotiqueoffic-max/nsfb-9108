import { useState, useRef, useCallback, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { usePlan } from '../../hooks/usePlan';
import UpgradePrompt from '../../components/UpgradePrompt';
import { formatCurrency, formatDate, today, PLATFORMS, PLATFORM_NAMES, ORDER_STATUSES, capitalize } from '../../utils/index';
import { Spinner, PageHeader, ModalShell } from '../../components/UI/Primitives';
import {
  IconOrders,
  IconUpload,
  IconPlus,
  IconSearch,
  IconTrash,
  IconAlert,
  IconCheck,
  IconLock,
} from '../../components/UI/Icons';

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <ModalShell title={title} onClose={onClose} maxWidth="max-w-lg">
      {children}
    </ModalShell>
  );
}

// ─── Stats Row ────────────────────────────────────────────────────────────────
function StatsRow({ stats }) {
  const items = [
    { key: 'pending', label: 'Pending', accent: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/30' },
    { key: 'packed', label: 'Packed', accent: 'bg-[#EEF3F0] text-[#26332F] border-[#78947D]/30' },
    { key: 'shipped', label: 'Shipped', accent: 'bg-[#F3F7F3] text-[#475E4B] border-[#78947D]/30' },
    { key: 'delivered', label: 'Delivered', accent: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/40' },
    { key: 'stock_flagged', label: 'Stock Flagged', accent: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/30' },
  ];

  const statusMap = {};
  (stats?.by_status || []).forEach(s => { statusMap[s.status] = s.count; });

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
      {items.map(item => {
        const val = item.key === 'stock_flagged' ? (stats?.stock_flagged_count || 0) : (statusMap[item.key] || 0);
        return (
          <div key={item.key} className="card p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium text-[#7A827D] uppercase tracking-wider">{item.label}</p>
              <p className="text-2xl font-semibold text-[#26332F] tabular-nums mt-1">{val}</p>
            </div>
            <span className={`w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-semibold ${item.accent}`}>
              {item.key === 'stock_flagged' ? <IconAlert className="w-4 h-4" /> :
               item.key === 'delivered' ? <IconCheck className="w-4 h-4" /> :
               <IconOrders className="w-4 h-4" />}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Import CSV/Excel Modal ───────────────────────────────────────────────────
function ImportModal({ onClose }) {
  const qc = useQueryClient();
  const [platform, setPlatform] = useState('flipkart');
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [step, setStep] = useState('upload'); // 'upload' | 'preview' | 'summary'
  const [previewData, setPreviewData] = useState(null);
  const [summaryData, setSummaryData] = useState(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const inputRef = useRef();

  const previewMutation = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file);
      if (platform) fd.append('platform', platform);
      return api.post('/orders/import-preview', fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data);
    },
    onSuccess: (data) => {
      setPreviewData(data);
      setStep('preview');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to generate preview.'),
  });

  const commitMutation = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append('file', file);
      if (platform) fd.append('platform', platform);
      fd.append('skip_duplicates', skipDuplicates ? 'true' : 'false');
      return api.post('/orders/import', fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data);
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['orderStats'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      setSummaryData(res);
      setStep('summary');
      toast.success(`Import complete! ${res.imported_count} orders created.`);
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Import commit failed.'),
  });

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) setFile(f);
  }, []);

  return (
    <Modal title={step === 'preview' ? 'Import Preview' : step === 'summary' ? 'Import Complete Summary' : 'Import Orders from CSV / Excel'} onClose={onClose}>
      {step === 'upload' && (
        <div className="space-y-4">
          <div>
            <label className="label">Platform</label>
            <select className="select" value={platform} onChange={e => setPlatform(e.target.value)}>
              {PLATFORMS.map(p => <option key={p} value={p} className="capitalize">{PLATFORM_NAMES[p] || p}</option>)}
            </select>
          </div>
          <div
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all
              ${dragging ? 'border-[#193C32] bg-[#F3F7F3]' : 'border-[#E9E5DB] bg-[#FAF9F5] hover:border-[#78947D] hover:bg-[#F3F7F3]/50'}`}>
            <input ref={inputRef} type="file" accept=".csv,.xlsx,.xls" className="hidden"
              onChange={e => setFile(e.target.files?.[0])} />
            <div className="w-10 h-10 rounded-xl bg-white border border-[#E9E5DB] flex items-center justify-center mx-auto mb-3 text-[#193C32]">
              <IconUpload className="w-5 h-5" />
            </div>
            {file
              ? <p className="text-sm font-medium text-[#193C32]">{file.name}</p>
              : <><p className="text-sm text-[#26332F] font-medium">Drop Flipkart CSV / Excel here or click to browse</p>
                <p className="text-xs text-[#7A827D] mt-1">Parses exact export headers: Ordered On, SKU, Selling Price Per Item, Order State, etc.</p></>
            }
          </div>
          <div className="flex gap-3 pt-2">
            <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button disabled={!file || previewMutation.isPending} onClick={() => previewMutation.mutate()}
              className="btn-primary flex-1">
              {previewMutation.isPending ? 'Analyzing File…' : 'Preview Import'}
            </button>
          </div>
        </div>
      )}

      {step === 'preview' && previewData && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB]">
              <p className="text-xs text-[#7A827D]">Total Rows</p>
              <p className="text-lg font-semibold text-[#26332F] tabular-nums">{previewData.total_rows}</p>
            </div>
            <div className="p-3 bg-[#F3F7F3] rounded-xl border border-[#DCE8DC]">
              <p className="text-xs text-[#475E4B]">Matched SKUs</p>
              <p className="text-lg font-semibold text-[#193C32] tabular-nums">{previewData.matched_count}</p>
            </div>
            <div className="p-3 bg-[#FBF6EF] rounded-xl border border-[#C99558]/30">
              <p className="text-xs text-[#8F6230]">Unmatched SKUs</p>
              <p className="text-lg font-semibold text-[#8F6230] tabular-nums">{previewData.unmatched_count}</p>
            </div>
          </div>

          {previewData.unmatched_count > 0 && (
            <div className="p-4 bg-[#FBF6EF] rounded-xl border border-[#C99558]/40 text-xs text-[#8F6230] space-y-2">
              <div className="flex items-center gap-1.5 font-semibold">
                <IconAlert className="w-4 h-4 shrink-0" />
                <span>Unmatched SKU Warning ({previewData.unmatched_skus.length} unique SKUs)</span>
              </div>
              <p className="leading-relaxed">
                These order rows do not match any existing SKU in your Products module. They will be imported, but <strong>profit will NOT be calculated (₹0 COGS ignored)</strong> until you add or link the product recipes.
              </p>
              <div className="max-h-24 overflow-y-auto space-y-1 bg-white p-2.5 rounded-lg border border-[#E9E5DB] font-mono">
                {previewData.unmatched_skus.map((u) => (
                  <div key={u.sku} className="flex justify-between text-[11px] gap-2">
                    <span className="font-semibold text-[#26332F]">{u.sku}</span>
                    <span className="text-[#7A827D] truncate max-w-[180px]">{u.product_name}</span>
                    <span className="bg-[#FBF6EF] text-[#8F6230] px-1.5 rounded">{u.count} orders</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {previewData.duplicate_count > 0 && (
            <div className="p-3.5 bg-[#EEF3F0] rounded-xl border border-[#DCE8DC] flex items-center justify-between gap-3 text-xs text-[#26332F]">
              <span><strong>{previewData.duplicate_count}</strong> duplicate order IDs detected.</span>
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={e => setSkipDuplicates(e.target.checked)}
                  className="rounded accent-[#193C32]"
                />
                Skip Duplicates (Recommended)
              </label>
            </div>
          )}

          <div className="flex gap-3 pt-2 border-t border-[#E9E5DB]">
            <button onClick={() => setStep('upload')} className="btn-secondary flex-1">Back</button>
            <button
              disabled={commitMutation.isPending}
              onClick={() => commitMutation.mutate()}
              className="btn-primary flex-1"
            >
              {commitMutation.isPending ? 'Importing Orders…' : `Confirm & Import (${previewData.total_rows} Rows)`}
            </button>
          </div>
        </div>
      )}

      {step === 'summary' && summaryData && (
        <div className="space-y-4 text-center py-2">
          <div className="w-12 h-12 bg-[#DCE8DC] text-[#193C32] rounded-full flex items-center justify-center mx-auto">
            <IconCheck className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-[#26332F] text-lg">Import Processed Successfully</h3>

          <div className="grid grid-cols-2 gap-3 text-left">
            <div className="p-3.5 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB]">
              <p className="text-xs text-[#7A827D]">Imported Orders</p>
              <p className="text-xl font-semibold text-[#26332F] tabular-nums">{summaryData.imported_count}</p>
            </div>
            <div className="p-3.5 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB]">
              <p className="text-xs text-[#7A827D]">Skipped Duplicates</p>
              <p className="text-xl font-semibold text-[#26332F] tabular-nums">{summaryData.skipped_duplicates}</p>
            </div>
            <div className="p-3.5 bg-[#F3F7F3] rounded-xl border border-[#DCE8DC]">
              <p className="text-xs text-[#475E4B]">Total Net Revenue</p>
              <p className="text-xl font-semibold text-[#193C32] tabular-nums">{formatCurrency(summaryData.total_revenue || 0)}</p>
            </div>
            <div className="p-3.5 bg-[#FBF6EF] rounded-xl border border-[#C99558]/30">
              <p className="text-xs text-[#8F6230]">Total Net Profit (COGS-based)</p>
              <p className="text-xl font-semibold text-[#8F6230] tabular-nums">{formatCurrency(summaryData.total_profit || 0)}</p>
            </div>
          </div>

          {summaryData.unmatched_count > 0 && (
            <div className="p-3 bg-[#FBF6EF] rounded-xl border border-[#C99558]/35 text-xs text-[#8F6230] text-left space-y-1">
              <p className="font-semibold">{summaryData.unmatched_count} orders have unmatched SKUs</p>
              <p>Profit for these orders is excluded until you add the matching SKUs in Products.</p>
            </div>
          )}

          <button onClick={onClose} className="btn-primary w-full mt-2">
            Close & Refresh Dashboard
          </button>
        </div>
      )}
    </Modal>
  );
}

// ─── Manual Add Modal ─────────────────────────────────────────────────────────
function ManualOrderModal({ workers = [], onClose }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm({
    defaultValues: {
      external_order_id: '', platform: 'manual', product_name: '', sku: '',
      quantity: 1, unit_price: 0, listing_price: '', order_date: today(),
      shipping_deadline: '', status: 'pending', worker_id: '', notes: '',
    },
  });

  const mutation = useMutation({
    mutationFn: (data) => {
      const isReturned = data.worker_id === '__returned__';
      return api.post('/orders', {
        ...data,
        quantity: Number(data.quantity),
        unit_price: Number(data.unit_price),
        listing_price: data.listing_price ? Number(data.listing_price) : null,
        worker_id: isReturned ? null : (data.worker_id ? Number(data.worker_id) : null),
        is_from_returned: isReturned,
        label: isReturned ? 'from the returned' : null,
      }).then(r => r.data);
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['orderStats'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      if (data.production_entry) {
        toast.success(`Order created & production logged for worker!`);
      } else {
        toast.success('Order added!');
      }
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to add order.'),
  });

  return (
    <Modal title="Add Order" onClose={onClose}>
      <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Platform *</label>
            <select className="select" {...register('platform', { required: true })}>
              {PLATFORMS.map(p => <option key={p} value={p} className="capitalize">{PLATFORM_NAMES[p] || p}</option>)}
            </select>
          </div>
          <div>
            <label className="label">External Order ID</label>
            <input className="input" placeholder="e.g. FK-99120" {...register('external_order_id')} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Product Name *</label>
            <input className={`input ${errors.product_name ? 'border-[#D97757]' : ''}`}
              {...register('product_name', { required: 'Required' })} />
          </div>
          <div>
            <label className="label">SKU</label>
            <input className="input" placeholder="e.g. KC-BEAR-01" {...register('sku')} />
          </div>
          <div>
            <label className="label">Fulfilled By</label>
            <select className="select" {...register('worker_id')}>
              <option value="">— Unassigned —</option>
              <option value="__returned__">Returned Parcel</option>
              {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Quantity *</label>
            <input type="number" min="1" className="input tabular-nums"
              {...register('quantity', { required: true, min: 1, valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Listing Price (₹)</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('listing_price', { min: 0, valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Selling Price (₹) *</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('unit_price', { required: true, min: 0, valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Order Date *</label>
            <input type="date" className="input" {...register('order_date', { required: true })} />
          </div>
          <div>
            <label className="label">Ship By Date</label>
            <input type="date" className="input" {...register('shipping_deadline')} />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Customer City & State</label>
            <div className="grid grid-cols-2 gap-2.5">
              <input className="input" placeholder="City" {...register('customer_city')} />
              <input className="input" placeholder="State" {...register('customer_state')} />
            </div>
          </div>
        </div>
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Adding…' : 'Add Order'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Bulk Action Bar ─────────────────────────────────────────────────────────
function BulkActionBar({ selectedIds, workers, onClear, onBulkAction, isPending }) {
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkWorker, setBulkWorker] = useState('');
  const count = selectedIds.size;
  if (count === 0) return null;

  return (
    <div className="sticky bottom-4 z-40 mx-auto animate-fade-in">
      <div className="bg-[#142F28] text-white rounded-2xl border border-white/10 shadow-modal px-5 py-3.5 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2.5 mr-2">
          <span className="w-7 h-7 bg-[#C99558] text-[#142F28] rounded-full flex items-center justify-center text-xs font-bold tabular-nums shrink-0">{count}</span>
          <span className="text-sm font-medium text-[#DCE8DC]">{count === 1 ? 'order' : 'orders'} selected</span>
          <button onClick={onClear} className="text-[#A8BEA9] hover:text-white text-xs underline ml-1">Clear</button>
        </div>

        <div className="h-5 w-px bg-white/15 hidden sm:block" />

        {/* Status bulk apply */}
        <div className="flex items-center gap-2">
          <select
            className="bg-[#193C32] text-white text-xs rounded-lg px-2.5 py-1.5 border border-white/15 focus:outline-none focus:border-[#78947D]"
            value={bulkStatus}
            onChange={e => setBulkStatus(e.target.value)}
          >
            <option value="">Set status…</option>
            {ORDER_STATUSES.map(s => <option key={s} value={s}>{capitalize(s)}</option>)}
          </select>
          <button
            disabled={!bulkStatus || isPending}
            onClick={() => { onBulkAction('status', { status: bulkStatus }); setBulkStatus(''); }}
            className="bg-[#78947D] hover:bg-[#5E7A63] disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
          >
            {isPending ? '…' : 'Apply'}
          </button>
        </div>

        <div className="h-5 w-px bg-white/15 hidden sm:block" />

        {/* Worker bulk assign */}
        <div className="flex items-center gap-2">
          <select
            className="bg-[#193C32] text-white text-xs rounded-lg px-2.5 py-1.5 border border-white/15 focus:outline-none focus:border-[#78947D]"
            value={bulkWorker}
            onChange={e => setBulkWorker(e.target.value)}
          >
            <option value="">Fulfilled by…</option>
            <option value="__returned__">Returned Parcel</option>
            <option value="__unassign__">— Unassign —</option>
            {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          <button
            disabled={!bulkWorker || isPending}
            onClick={() => {
              if (bulkWorker === '__returned__') {
                onBulkAction('label', { label: 'from the returned', is_from_returned: true });
                onBulkAction('assign_worker', { worker_id: null });
              } else {
                onBulkAction('assign_worker', { worker_id: bulkWorker === '__unassign__' ? null : Number(bulkWorker) });
              }
              setBulkWorker('');
            }}
            className="bg-[#78947D] hover:bg-[#5E7A63] disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
          >
            {isPending ? '…' : 'Apply'}
          </button>
        </div>

        <div className="h-5 w-px bg-white/15 hidden sm:block" />

        <button
          disabled={isPending}
          onClick={() => onBulkAction('label', { label: 'from the returned', is_from_returned: true })}
          className="bg-[#C99558] hover:bg-[#B37E42] disabled:opacity-40 text-[#142F28] text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors"
          title="Mark selected orders as fulfilled from returned parcel"
        >
          Label &apos;From Returned&apos;
        </button>

        <div className="ml-auto" />

        <button
          disabled={isPending}
          onClick={() => {
            if (window.confirm(`Delete ${count} selected order${count > 1 ? 's' : ''}? This cannot be undone.`)) {
              onBulkAction('delete', {});
            }
          }}
          className="bg-[#D97757] hover:bg-[#C46041] disabled:opacity-40 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
        >
          <IconTrash className="w-3.5 h-3.5" />
          Delete {count > 1 ? `${count} orders` : 'order'}
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function OrdersPage() {
  const { user } = useAuthStore();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);
  const qc = useQueryClient();

  const [platformFilter, setPlatformFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [workerFilter, setWorkerFilter] = useState('');
  const [fromReturnedFilter, setFromReturnedFilter] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [importModal, setImportModal] = useState(false);
  const [addModal, setAddModal] = useState(false);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { hasFeature } = usePlan();

  const [selectedIds, setSelectedIds] = useState(new Set());

  const toggleSelect = (id) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleSelectAll = (orders) => {
    if (selectedIds.size === orders.length && orders.every(o => selectedIds.has(o.id))) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(orders.map(o => o.id)));
    }
  };

  useEffect(() => {
    setSelectedIds(new Set());
    setPage(1);
  }, [platformFilter, statusFilter, workerFilter, fromReturnedFilter, startDate, endDate, search, limit]);

  const { data: statsData } = useQuery({
    queryKey: ['orderStats'],
    queryFn: () => api.get('/orders/stats').then(r => r.data),
  });

  const { data: workersData } = useQuery({
    queryKey: ['workers'],
    queryFn: () => api.get('/workers').then(r => r.data),
    enabled: isAdmin,
  });

  const { data: ordersData, isLoading } = useQuery({
    queryKey: ['orders', platformFilter, statusFilter, workerFilter, fromReturnedFilter, startDate, endDate, search, page, limit],
    queryFn: () => api.get('/orders', {
      params: {
        platform: platformFilter || undefined,
        status: statusFilter || undefined,
        worker_id: workerFilter || undefined,
        is_from_returned: fromReturnedFilter ? 'true' : undefined,
        start: startDate || undefined,
        end: endDate || undefined,
        search: search || undefined,
        limit: limit === 'all' ? 10000 : limit,
        offset: limit === 'all' ? 0 : (page - 1) * limit,
      },
    }).then(r => r.data),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => api.put(`/orders/${id}/status`, { status }).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['orderStats'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      toast.success('Order status updated!');
      if (res.stock_deduction) {
        toast.success(`Deducted ${res.stock_deduction.deducted} finished goods from stock`);
      }
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to update status.'),
  });

  const toggleLabelMutation = useMutation({
    mutationFn: ({ id, is_from_returned }) => api.put(`/orders/${id}/label`, { is_from_returned }).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      toast.success(res.order?.is_from_returned ? "Labeled as 'From Returned'!" : "Removed 'From Returned' label.");
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to update label.'),
  });

  const assignWorkerMutation = useMutation({
    mutationFn: ({ id, worker_id }) => api.put(`/orders/${id}/assign-worker`, { worker_id }).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      if (res.production_entry) {
        toast.success(`Worker assigned & production entry logged!`);
      } else {
        toast.success('Worker assigned to order!');
      }
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to assign worker.'),
  });

  const deleteOrderMutation = useMutation({
    mutationFn: (id) => api.delete(`/orders/${id}`).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['orderStats'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      toast.success('Order deleted!');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to delete order.'),
  });

  const bulkMutation = useMutation({
    mutationFn: (payload) => api.post('/orders/bulk', payload).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['orderStats'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      setSelectedIds(new Set());
      toast.success(`Done! ${res.updated} order${res.updated !== 1 ? 's' : ''} updated.`);
      if (res.errors?.length) toast.error(`${res.errors.length} order(s) had errors.`);
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Bulk action failed.'),
  });

  const handleBulkAction = (action, extra) => {
    bulkMutation.mutate({ ids: [...selectedIds], action, ...extra });
  };

  const openPackingSlip = async (id) => {
    if (!hasFeature('packing_slips') && !hasFeature('packing_slip')) {
      setShowUpgrade(true);
      return;
    }
    try {
      const response = await api.get(`/orders/${id}/packing-slip`, { responseType: 'blob' });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `packing-slip-${id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to download packing slip PDF');
    }
  };

  const orders = ordersData?.orders ?? ordersData ?? [];
  const totalOrders = ordersData?.total ?? orders.length;
  const stats = statsData ?? {};
  const workers = workersData?.workers ?? workersData ?? [];

  const totalPages = limit === 'all' ? 1 : Math.max(1, Math.ceil(totalOrders / limit));
  const startItem = totalOrders === 0 ? 0 : (limit === 'all' ? 1 : (page - 1) * limit + 1);
  const endItem = limit === 'all' ? totalOrders : Math.min(totalOrders, page * limit);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        subtitle="Manage multi-platform orders, fulfillment status, and artisan assignments"
        actions={
          isAdmin && (
            <>
              <button
                onClick={() => {
                  if (hasFeature('csv_import')) {
                    setImportModal(true);
                  } else {
                    setShowUpgrade(true);
                  }
                }}
                className="btn-secondary"
              >
                <IconUpload className="w-4 h-4" />
                Import CSV
                {!hasFeature('csv_import') && <IconLock className="w-3.5 h-3.5 text-[#8F6230]" />}
              </button>
              <button onClick={() => setAddModal(true)} className="btn-primary">
                <IconPlus className="w-4 h-4" />
                Manual Order
              </button>
            </>
          )
        }
      />

      <StatsRow stats={stats} />

      {/* Platform & Filter Bar */}
      <div className="card p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setPlatformFilter('')}
            className={`btn-sm rounded-full ${!platformFilter ? 'btn-primary' : 'btn-secondary'}`}
          >
            All Platforms
          </button>
          {PLATFORMS.map(p => (
            <button
              key={p}
              onClick={() => setPlatformFilter(p === platformFilter ? '' : p)}
              className={`btn-sm rounded-full capitalize ${platformFilter === p ? `badge platform-${p} ring-1 ring-current` : 'btn-secondary'}`}
            >
              {PLATFORM_NAMES[p] || p}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-3 items-center pt-3 border-t border-[#F1EFE8]">
          <select className="select-sm w-40" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {ORDER_STATUSES.map(s => <option key={s} value={s}>{capitalize(s)}</option>)}
          </select>

          <button
            onClick={() => setFromReturnedFilter(!fromReturnedFilter)}
            className={`btn-sm rounded-lg font-medium text-xs border transition-all flex items-center gap-1.5 ${
              fromReturnedFilter
                ? 'bg-[#C99558] text-[#142F28] border-[#B37E42] font-semibold'
                : 'bg-[#F7F6F1] text-[#8F6230] border-[#E9E5DB] hover:bg-[#FBF6EF]'
            }`}
            title="Filter orders fulfilled from returned parcels"
          >
            From Returned {fromReturnedFilter ? '✓' : ''}
          </button>

          {isAdmin && (
            <select className="select-sm w-44" value={workerFilter} onChange={e => setWorkerFilter(e.target.value)}>
              <option value="">All Workers</option>
              {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          )}

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input className="input input-sm pl-9" placeholder="Search ID, SKU, product, worker…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <input type="date" className="input input-sm flex-1 min-w-[130px] sm:flex-none sm:w-36" value={startDate} onChange={e => setStartDate(e.target.value)} />
            <span className="text-[#7A827D] text-xs">to</span>
            <input type="date" className="input input-sm flex-1 min-w-[130px] sm:flex-none sm:w-36" value={endDate} onChange={e => setEndDate(e.target.value)} />
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {isAdmin && (
                    <th className="w-10">
                      <input
                        type="checkbox"
                        className="w-4 h-4 accent-[#193C32] cursor-pointer rounded"
                        checked={orders.length > 0 && orders.every(o => selectedIds.has(o.id))}
                        onChange={() => toggleSelectAll(orders)}
                        title="Select all"
                      />
                    </th>
                  )}
                  <th>Order ID</th>
                  <th>Platform</th>
                  <th>Product</th>
                  <th>Qty</th>
                  <th>Listing Price</th>
                  <th>Selling Price</th>
                  <th>Profit</th>
                  <th>Order Date</th>
                  <th>Fulfilled By</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 12 : 11} className="text-center text-[#7A827D] py-14">
                      No orders found.
                    </td>
                  </tr>
                ) : orders.map(o => (
                  <tr key={o.id} className={`${o.stock_flagged ? 'bg-[#FDF4F0]/50' : ''} ${selectedIds.has(o.id) ? 'bg-[#F3F7F3]' : ''}`}>
                    {isAdmin && (
                      <td className="w-10">
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-[#193C32] cursor-pointer rounded"
                          checked={selectedIds.has(o.id)}
                          onChange={() => toggleSelect(o.id)}
                        />
                      </td>
                    )}
                    <td className="font-mono text-xs text-[#26332F]">
                      <div className="flex items-center gap-1.5">
                        {o.stock_flagged && <IconAlert className="w-3.5 h-3.5 text-[#D97757] shrink-0" title="Stock insufficient" />}
                        <span>{o.external_order_id || `#${o.id}`}</span>
                      </div>
                      {(o.is_from_returned || o.label === 'from the returned') && (
                        <span className="inline-block mt-1 text-[10px] font-medium text-[#8F6230] bg-[#FBF6EF] border border-[#C99558]/40 rounded px-1.5 py-0.5">
                          From Returned
                        </span>
                      )}
                    </td>
                    <td>
                      <span className={`badge platform-${o.platform}`}>
                        {PLATFORM_NAMES[o.platform] || o.platform}
                      </span>
                    </td>
                    <td>
                      <p className="font-medium text-[#26332F] max-w-[180px] truncate">{o.product_name || o.product_name_resolved}</p>
                      {o.sku && <p className="text-xs text-[#7A827D] font-mono">{o.sku}</p>}
                    </td>
                    <td className="font-semibold tabular-nums">{o.quantity}</td>
                    <td className="text-[#7A827D] tabular-nums">
                      {o.listing_price !== null && o.listing_price !== undefined ? formatCurrency(o.listing_price) : '—'}
                    </td>
                    <td className="font-semibold text-[#26332F] tabular-nums">{formatCurrency(o.unit_price)}</td>
                    <td className={`font-semibold tabular-nums ${o.product_id && o.profit > 0 ? 'text-[#193C32]' : o.product_id && o.profit < 0 ? 'text-[#9E4A30]' : 'text-[#7A827D]'}`}>
                      {o.product_id && o.profit !== null && o.profit !== undefined ? (
                        formatCurrency(o.profit)
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8F6230] bg-[#FBF6EF] border border-[#C99558]/30 rounded px-2 py-0.5" title="Unmatched SKU — profit not calculated until product recipe is added in Products">
                          Unmatched SKU
                        </span>
                      )}
                    </td>
                    <td className="text-xs whitespace-nowrap text-[#7A827D]">{formatDate(o.order_date)}</td>
                    <td>
                      {isAdmin ? (
                        <select
                          className={`select-sm w-36 font-medium ${
                            o.is_from_returned || o.label === 'from the returned'
                              ? 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/50 font-semibold'
                              : ''
                          }`}
                          value={o.is_from_returned || o.label === 'from the returned' ? '__returned__' : (o.worker_id || '')}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__returned__') {
                              assignWorkerMutation.mutate({ id: o.id, worker_id: null });
                              toggleLabelMutation.mutate({ id: o.id, is_from_returned: true });
                            } else {
                              if (o.is_from_returned || o.label === 'from the returned') {
                                toggleLabelMutation.mutate({ id: o.id, is_from_returned: false });
                              }
                              assignWorkerMutation.mutate({ id: o.id, worker_id: val ? Number(val) : null });
                            }
                          }}
                        >
                          <option value="">— Unassigned —</option>
                          <option value="__returned__">Returned Parcel</option>
                          {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                      ) : (
                        o.is_from_returned || o.label === 'from the returned' ? (
                          <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/40">
                            Returned Parcel
                          </span>
                        ) : (
                          <span className="badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC]">
                            {o.worker_name_resolved || o.worker_name || 'Unassigned'}
                          </span>
                        )
                      )}
                    </td>
                    <td>
                      <span className={`badge status-${o.status}`}>
                        {capitalize(o.status)}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        {isAdmin && (
                          <select
                            className="select-sm w-28"
                            value={o.status}
                            onChange={(e) => statusMutation.mutate({ id: o.id, status: e.target.value })}
                          >
                            {ORDER_STATUSES.map(s => (
                              <option key={s} value={s}>{capitalize(s)}</option>
                            ))}
                          </select>
                        )}
                        <button
                          onClick={() => toggleLabelMutation.mutate({ id: o.id, is_from_returned: !o.is_from_returned })}
                          className={`btn-sm px-2 py-1 text-xs rounded-lg border transition-colors ${
                            o.is_from_returned || o.label === 'from the returned'
                              ? 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/50 font-semibold'
                              : 'bg-white text-[#7A827D] border-[#E9E5DB] hover:text-[#8F6230] hover:bg-[#FBF6EF]'
                          }`}
                          title={o.is_from_returned || o.label === 'from the returned' ? "Remove 'From Returned' label" : "Mark as 'From Returned'"}
                        >
                          Ret
                        </button>
                        <button
                          onClick={() => openPackingSlip(o.id)}
                          className="btn-ghost btn-sm px-2 py-1 text-xs flex items-center gap-1"
                          title={hasFeature('packing_slip') ? "View Packing Slip" : "View Packing Slip (Upgrade Required)"}
                        >
                          Slip
                          {!hasFeature('packing_slip') && <IconLock className="w-3 h-3 text-[#8F6230]" />}
                        </button>
                        {isAdmin && (
                          <button onClick={() => {
                            if (window.confirm(`Delete order "${o.external_order_id || o.id}"?`)) {
                              deleteOrderMutation.mutate(o.id);
                            }
                          }} className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]" title="Delete Order">
                            <IconTrash className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Table Footer / Pagination */}
        <div className="px-5 py-3.5 border-t border-[#E9E5DB] bg-[#FAF9F5] flex flex-wrap items-center justify-between gap-4 text-xs text-[#7A827D]">
          <div className="flex items-center gap-2">
            <span className="font-medium">Results per page:</span>
            <select
              className="select-sm w-20 bg-white"
              value={limit}
              onChange={(e) => {
                const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                setLimit(val);
                setPage(1);
              }}
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value="all">All</option>
            </select>
          </div>

          <div className="font-medium tabular-nums">
            Showing <span className="font-semibold text-[#26332F]">{startItem}</span> to <span className="font-semibold text-[#26332F]">{endItem}</span> of <span className="font-semibold text-[#26332F]">{totalOrders}</span> orders
          </div>

          {limit !== 'all' && totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                disabled={page === 1}
                onClick={() => setPage(1)}
                className="px-2.5 py-1 rounded-lg border border-[#E9E5DB] bg-white hover:bg-[#F7F6F1] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-[#26332F]"
                title="First Page"
              >
                ««
              </button>
              <button
                disabled={page === 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-[#E9E5DB] bg-white hover:bg-[#F7F6F1] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-[#26332F]"
                title="Previous Page"
              >
                ‹ Prev
              </button>

              <span className="px-2 font-semibold text-[#26332F] tabular-nums">
                Page {page} of {totalPages}
              </span>

              <button
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-[#E9E5DB] bg-white hover:bg-[#F7F6F1] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-[#26332F]"
                title="Next Page"
              >
                Next ›
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage(totalPages)}
                className="px-2.5 py-1 rounded-lg border border-[#E9E5DB] bg-white hover:bg-[#F7F6F1] disabled:opacity-40 disabled:cursor-not-allowed font-medium text-[#26332F]"
                title="Last Page"
              >
                »»
              </button>
            </div>
          )}
        </div>
      </div>

      {importModal && <ImportModal onClose={() => setImportModal(false)} />}
      {addModal && <ManualOrderModal workers={workers} onClose={() => setAddModal(false)} />}

      {isAdmin && (
        <BulkActionBar
          selectedIds={selectedIds}
          orders={orders}
          workers={workers}
          onClear={() => setSelectedIds(new Set())}
          onBulkAction={handleBulkAction}
          isPending={bulkMutation.isPending}
        />
      )}

      {showUpgrade && (
        <UpgradePrompt
          onClose={() => setShowUpgrade(false)}
          title="Feature Locked"
          message="This feature is available on Growth and Business plans. Upgrade your subscription to unlock full order workflows."
        />
      )}
    </div>
  );
}
