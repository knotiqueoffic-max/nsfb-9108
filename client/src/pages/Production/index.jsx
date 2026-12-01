import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatCurrency, formatDate, today, daysAgo } from '../../utils/index';
import { PageHeader, Spinner, ModalShell } from '../../components/UI/Primitives';
import { IconDownload, IconMaterials, IconEdit, IconTrash, IconProduction, IconPlus } from '../../components/UI/Icons';

// ─── Materials Used Popover ───────────────────────────────────────────────────
function MaterialsPopover({ entryId, productId }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const { data, isLoading } = useQuery({
    queryKey: ['productionMaterials', entryId],
    queryFn: () => api.get(`/production/${entryId}/materials`).then((r) => r.data),
    enabled: open && Boolean(productId),
    staleTime: 5 * 60 * 1000,
  });

  if (!productId) {
    return (
      <span className="text-[#7A827D] text-xs italic" title="Custom piece-work order without catalog BOM">
        Custom Order
      </span>
    );
  }

  const materials = data?.materials ?? [];
  const noMaterials = !isLoading && materials.length === 0;

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all border ${
          open
            ? 'bg-[#DCE8DC]/70 border-[#78947D] text-[#193C32]'
            : 'bg-[#FAF9F5] border-[#E9E5DB] text-[#26332F] hover:bg-[#F3F7F3] hover:border-[#78947D]'
        }`}
        title="View materials used"
      >
        <IconMaterials className="w-3.5 h-3.5 text-[#193C32]" />
        {isLoading && open ? '…' : noMaterials ? 'No BOM' : `${materials.length} material${materials.length !== 1 ? 's' : ''}`}
      </button>

      {open && (
        <div className="absolute z-50 left-0 top-full mt-2 w-72 bg-white border border-[#E9E5DB] rounded-xl shadow-modal animate-fade-in">
          <div className="absolute -top-1.5 left-4 w-3 h-3 bg-white border-t border-l border-[#E9E5DB] rotate-45" />

          <div className="p-3.5">
            <p className="text-[11px] font-semibold text-[#7A827D] uppercase tracking-wider mb-2.5">Materials Used</p>

            {isLoading ? (
              <div className="flex items-center justify-center py-4">
                <div className="w-5 h-5 border-2 border-[#DCE8DC] border-t-[#193C32] rounded-full animate-spin" />
              </div>
            ) : noMaterials ? (
              <p className="text-xs text-[#7A827D] py-2 text-center">No BOM configured for this product.</p>
            ) : (
              <div className="space-y-1.5">
                {materials.map((m) => (
                  <div key={m.material_id} className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F1EFE8] last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#26332F] truncate">{m.material_name}</p>
                      <p className="text-[10px] text-[#7A827D] tabular-nums">
                        {m.qty_used} {m.unit} × {formatCurrency(m.avg_cost_per_unit)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[#193C32] tabular-nums shrink-0">{formatCurrency(m.line_total)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-2 mt-1 border-t border-[#E9E5DB]">
                  <span className="text-[11px] font-semibold text-[#7A827D]">Total Material Cost</span>
                  <span className="text-xs font-semibold text-[#193C32] tabular-nums">{formatCurrency(data?.total_material_cost ?? 0)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Production() {
  const { user } = useAuthStore();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);
  const isManager = ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role);
  const isWorker = user?.role === 'worker' || user?.role === 'crocheter';
  const qc = useQueryClient();

  const [filters, setFilters] = useState({
    worker_id: '',
    product_id: '',
    status: '',
    start: daysAgo(60),
    end: today(),
  });
  const [selectedIds, setSelectedIds] = useState([]);
  const [editingNoteEntry, setEditingNoteEntry] = useState(null);
  const [showLogModal, setShowLogModal] = useState(false);

  const { data: productsData } = useQuery({
    queryKey: ['products'],
    queryFn: () => api.get('/products').then((r) => r.data),
  });
  const products = productsData || [];

  const { data: workersData } = useQuery({
    queryKey: ['workers'],
    queryFn: () => api.get('/workers').then((r) => r.data),
    enabled: isManager,
  });
  const workers = workersData || [];

  const { data: productionData, isLoading } = useQuery({
    queryKey: ['production', filters],
    queryFn: () =>
      api
        .get('/production', {
          params: {
            worker_id: filters.worker_id || undefined,
            product_id: filters.product_id || undefined,
            status: filters.status || undefined,
            start: filters.start || undefined,
            end: filters.end || undefined,
          },
        })
        .then((r) => r.data),
  });
  const entries = productionData?.entries || [];

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }) => api.put(`/production/${id}`, { status }).then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['production'] });
      const displayStatus =
        data.status === 'received'
          ? isWorker
            ? 'Delivered'
            : 'Received'
          : data.status.charAt(0).toUpperCase() + data.status.slice(1);
      toast.success(`Updated order status to: ${displayStatus}`);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to update order status'),
  });

  const bulkStatusMutation = useMutation({
    mutationFn: ({ ids, status }) => api.post('/production/bulk-toggle-paid', { ids, status }).then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['production'] });
      setSelectedIds([]);
      toast.success(data?.message || 'Updated selected entries!');
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Bulk update failed'),
  });

  const deleteEntryMutation = useMutation({
    mutationFn: (id) => api.delete(`/production/${id}`).then((r) => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      toast.success(data?.message || 'Production entry deleted!');
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete entry'),
  });

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(entries.map((item) => item.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const handleExportCSV = () => {
    if (!entries || entries.length === 0) return;
    const csvRows = [];
    csvRows.push(['Date', 'Worker', 'Product / Order', 'SKU / Request Code', 'Qty', 'Labor Cost', 'Status', 'Notes']);
    entries.forEach((e) => {
      const displayStatus =
        e.status === 'received'
          ? isWorker
            ? 'Delivered'
            : 'Received'
          : e.status || '';
      csvRows.push([
        formatDate(e.production_date) || '',
        `"${(e.worker_name || '').replace(/"/g, '""')}"`,
        `"${(e.product_name || '').replace(/"/g, '""')}"`,
        `"${(e.sku || '').replace(/"/g, '""')}"`,
        e.quantity || 0,
        e.labor_cost || 0,
        displayStatus,
        `"${(e.notes || '').replace(/"/g, '""')}"`,
      ]);
    });
    const csvString = csvRows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `production_history_${today()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const totalPieces = entries.reduce((s, e) => s + (e.quantity || 0), 0);
  const totalLabor = entries.reduce((s, e) => s + parseFloat(e.labor_cost || 0), 0);
  const unpaidLabor = entries
    .filter((e) => e.status !== 'paid')
    .reduce((s, e) => s + parseFloat(e.labor_cost || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Tracking, History & Payouts"
        subtitle={
          isWorker
            ? 'Track your accepted orders, mark completed pieces as delivered, and monitor your unpaid balance.'
            : 'Review accepted production requests, track delivery and receiving states, and record verified payouts.'
        }
        actions={
          <div className="flex items-center gap-2">
            {isManager && (
              <button
                type="button"
                onClick={() => setShowLogModal(true)}
                className="btn-primary btn-sm"
              >
                <IconPlus className="w-3.5 h-3.5" />
                Log Production
              </button>
            )}
            <button
              onClick={handleExportCSV}
              disabled={entries.length === 0}
              className="btn-secondary btn-sm"
            >
              <IconDownload className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="stat-card p-5">
          <span className="stat-label">Total Pieces</span>
          <span className="stat-value mt-1">{totalPieces.toLocaleString()}</span>
        </div>
        <div className="stat-card p-5">
          <span className="stat-label">{isWorker ? 'Total Earned' : 'Total Labor Amount'}</span>
          <span className="stat-value text-[#193C32] mt-1">{formatCurrency(totalLabor)}</span>
        </div>
        <div className="stat-card p-5 border-[#C99558]/40 bg-[#FBF6EF]/60">
          <span className="stat-label text-[#8F6230]">Unpaid Balance</span>
          <span className="stat-value text-[#8F6230] mt-1">{formatCurrency(unpaidLabor)}</span>
        </div>
      </div>

      {/* Filters */}
      <div className="card p-5">
        <div className="flex flex-wrap gap-3.5 items-end">
          {isManager && (
            <div>
              <label className="label">Crocheter</label>
              <select
                className="select-sm w-44"
                value={filters.worker_id}
                onChange={(e) => setFilters((f) => ({ ...f, worker_id: e.target.value }))}
              >
                <option value="">All Crocheters</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label">Product</label>
            <select
              className="select-sm w-44"
              value={filters.product_id}
              onChange={(e) => setFilters((f) => ({ ...f, product_id: e.target.value }))}
            >
              <option value="">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Tracking State</label>
            <select
              className="select-sm w-40"
              value={filters.status}
              onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            >
              <option value="">All States</option>
              <option value="ordered">Ordered</option>
              <option value="received">{isWorker ? 'Delivered' : 'Received'}</option>
              <option value="paid">Paid</option>
            </select>
          </div>
          <div>
            <label className="label">From Date</label>
            <input
              type="date"
              className="input input-sm w-36"
              value={filters.start}
              onChange={(e) => setFilters((f) => ({ ...f, start: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">To Date</label>
            <input
              type="date"
              className="input input-sm w-36"
              value={filters.end}
              onChange={(e) => setFilters((f) => ({ ...f, end: e.target.value }))}
            />
          </div>
          {(filters.worker_id || filters.product_id || filters.status) && (
            <button
              onClick={() => setFilters({ worker_id: '', product_id: '', status: '', start: daysAgo(60), end: today() })}
              className="btn-ghost btn-sm text-xs"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {isManager && selectedIds.length > 0 && (
        <div className="bg-[#142F28] text-white px-5 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-modal animate-fade-in">
          <span className="font-medium text-sm">{selectedIds.length} orders selected</span>
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-[#A8BEA9]">Mark Status:</span>
            <select
              onChange={(e) => {
                if (e.target.value) {
                  bulkStatusMutation.mutate({ ids: selectedIds, status: e.target.value });
                  e.target.value = '';
                }
              }}
              className="bg-[#193C32] text-white border border-white/15 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none"
              defaultValue=""
            >
              <option value="" disabled>Choose status...</option>
              <option value="ordered">Ordered</option>
              <option value="received">Received</option>
              <option value="paid">Paid</option>
            </select>
          </div>
        </div>
      )}

      {/* Orders Table */}
      <div className="card p-0 overflow-hidden">
        {isLoading ? (
          <Spinner label="Loading production history..." />
        ) : entries.length === 0 ? (
          <div className="p-14 text-center">
            <div className="w-11 h-11 rounded-2xl bg-[#F7F6F1] border border-[#E9E5DB] flex items-center justify-center mx-auto mb-3 text-[#193C32]">
              <IconProduction className="w-5 h-5" />
            </div>
            <p className="font-semibold text-[#26332F]">No production orders found</p>
            <p className="text-xs text-[#7A827D] mt-1">
              {isWorker
                ? 'When you accept an awarded production request, it will appear here automatically.'
                : 'Accepted production requests and orders will appear here automatically.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {isManager && (
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === entries.length && entries.length > 0}
                        onChange={handleSelectAll}
                        className="rounded border-[#E9E5DB] accent-[#193C32]"
                      />
                    </th>
                  )}
                  <th>Date</th>
                  {isManager && <th>Crocheter</th>}
                  <th>Product / Order Title</th>
                  <th>Code / SKU</th>
                  <th>Pieces</th>
                  <th>Labor Cost</th>
                  <th>Materials</th>
                  <th>Tracking State</th>
                  <th>Notes</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr
                    key={e.id}
                    className={
                      selectedIds.includes(e.id)
                        ? 'bg-[#F3F7F3]'
                        : e.status !== 'paid'
                        ? 'bg-[#FBF6EF]/35'
                        : ''
                    }
                  >
                    {isManager && (
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(e.id)}
                          onChange={() => handleSelectOne(e.id)}
                          className="rounded border-[#E9E5DB] accent-[#193C32]"
                        />
                      </td>
                    )}
                    <td className="font-medium whitespace-nowrap text-xs text-[#7A827D]">{formatDate(e.production_date)}</td>
                    {isManager && <td className="font-medium text-[#26332F]">{e.worker_name}</td>}
                    <td>
                      <span className="font-medium text-[#26332F] block">{e.product_name}</span>
                      {e.production_request_id && (
                        <span className="text-[11px] text-[#78947D] font-mono">Linked Request #{e.production_request_id}</span>
                      )}
                    </td>
                    <td className="text-xs text-[#7A827D] font-mono">{e.sku}</td>
                    <td className="font-semibold text-[#26332F] tabular-nums">{e.quantity}</td>
                    <td className="font-semibold text-[#193C32] tabular-nums">{formatCurrency(e.labor_cost)}</td>
                    <td>
                      <MaterialsPopover entryId={e.id} productId={e.product_id} />
                    </td>
                    <td>
                      {isManager ? (
                        <select
                          value={e.status || 'ordered'}
                          onChange={(evt) => toggleStatusMutation.mutate({ id: e.id, status: evt.target.value })}
                          className={`select-sm text-xs font-medium ${
                            e.status === 'paid'
                              ? 'bg-[#DCE8DC]/60 border-[#78947D]/40 text-[#193C32]'
                              : e.status === 'received'
                              ? 'bg-[#FBF6EF] border-[#C99558]/40 text-[#8F6230]'
                              : 'bg-[#EEF3F0] border-[#78947D]/30 text-[#26332F]'
                          }`}
                        >
                          <option value="ordered">Ordered</option>
                          <option value="received">Received</option>
                          <option value="paid" disabled={e.status === 'ordered'}>
                            Paid {e.status === 'ordered' ? '(Must receive first)' : ''}
                          </option>
                        </select>
                      ) : (
                        <span
                          className={`badge ${
                            e.status === 'paid'
                              ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/35'
                              : e.status === 'received'
                              ? 'bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/35'
                              : 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${
                            e.status === 'paid' ? 'bg-[#193C32]' : e.status === 'received' ? 'bg-[#78947D]' : 'bg-[#C99558]'
                          }`} />
                          {e.status === 'paid' ? 'Paid' : e.status === 'received' ? 'Delivered' : 'Ordered'}
                        </span>
                      )}
                    </td>
                    <td className="text-xs max-w-xs">
                      {e.notes ? (
                        <span
                          className="inline-flex items-center gap-1.5 bg-[#FAF9F5] border border-[#E9E5DB] text-[#26332F] px-2.5 py-1 rounded-lg"
                          title={e.notes}
                        >
                          <span className="truncate max-w-[140px]">{e.notes}</span>
                        </span>
                      ) : (
                        <span className="text-[#969D98] italic text-[11px]">No notes</span>
                      )}
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                        {isWorker && e.status === 'ordered' && (
                          <button
                            onClick={() => {
                              if (window.confirm(`Mark order for ${e.product_name} (${e.quantity} pcs) as delivered to the organization?`)) {
                                toggleStatusMutation.mutate({ id: e.id, status: 'received' });
                              }
                            }}
                            className="btn-secondary btn-sm text-xs font-medium"
                            title="Mark this completed order as delivered to the issuer"
                          >
                            Mark Delivered
                          </button>
                        )}

                        <button
                          onClick={() => setEditingNoteEntry(e)}
                          className="btn-ghost btn-sm px-2 py-1 text-xs"
                          title={e.notes ? 'Edit Note' : 'Add Note'}
                        >
                          <IconEdit className="w-3.5 h-3.5" />
                          Note
                        </button>

                        {isAdmin && !e.production_request_id && (
                          <button
                            onClick={() => {
                              if (window.confirm(`Delete production entry #${e.id} for ${e.product_name}?`)) {
                                deleteEntryMutation.mutate(e.id);
                              }
                            }}
                            className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]"
                            title="Delete entry"
                          >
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
      </div>

      {editingNoteEntry && (
        <EditNotesModal entry={editingNoteEntry} onClose={() => setEditingNoteEntry(null)} />
      )}
      {showLogModal && (
        <LogProductionModal
          workers={workers}
          products={products}
          onClose={() => setShowLogModal(false)}
        />
      )}
    </div>
  );
}

function LogProductionModal({ workers, products, onClose }) {
  const qc = useQueryClient();
  const [workerId, setWorkerId] = useState(workers[0]?.id ? String(workers[0].id) : '');
  const [productId, setProductId] = useState(products[0]?.id ? String(products[0].id) : '');
  const [quantity, setQuantity] = useState('1');
  const [defectCount, setDefectCount] = useState('0');
  const [hoursWorked, setHoursWorked] = useState('');
  const [productionDate, setProductionDate] = useState(today());
  const [notes, setNotes] = useState('');

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/production', payload).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      qc.invalidateQueries({ queryKey: ['workers'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Production entry logged & finished stock updated!');
      onClose();
    },
    onError: (err) => toast.error(err?.response?.data?.error || 'Failed to log production'),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!workerId || !productId) {
      toast.error('Please select both a crocheter and a product.');
      return;
    }
    createMutation.mutate({
      worker_id: parseInt(workerId, 10),
      product_id: parseInt(productId, 10),
      quantity: parseInt(quantity || 1, 10),
      defect_count: parseInt(defectCount || 0, 10),
      hours_worked: hoursWorked ? parseFloat(hoursWorked) : undefined,
      production_date: productionDate,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <ModalShell title="Log Piecework / Production Entry" onClose={onClose} maxWidth="max-w-lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Crocheter / Worker *</label>
          <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="select" required>
            <option value="">-- Select Crocheter --</option>
            {workers.filter((w) => w.is_active !== false).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} ({w.wage_mode?.replace('_', ' ')} ₹{w.wage_rate})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Product *</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="select" required>
            <option value="">-- Select Product --</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="label">Quantity *</label>
            <input type="number" min="1" required value={quantity} onChange={(e) => setQuantity(e.target.value)} className="input tabular-nums" />
          </div>
          <div>
            <label className="label">Defects</label>
            <input type="number" min="0" value={defectCount} onChange={(e) => setDefectCount(e.target.value)} className="input tabular-nums" />
          </div>
          <div>
            <label className="label">Hours (if hourly)</label>
            <input type="number" min="0" step="0.5" value={hoursWorked} onChange={(e) => setHoursWorked(e.target.value)} className="input tabular-nums" />
          </div>
        </div>
        <div>
          <label className="label">Production Date *</label>
          <input type="date" required value={productionDate} onChange={(e) => setProductionDate(e.target.value)} className="input" />
        </div>
        <div>
          <label className="label">Notes</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="input text-xs" placeholder="Batch notes or inspection remarks..." />
        </div>
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={createMutation.isPending} className="btn-primary flex-1">
            {createMutation.isPending ? 'Saving...' : 'Save Entry'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

// ─── Edit Notes Modal ────────────────────────────────────────────────────────
function EditNotesModal({ entry, onClose }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState(entry.notes || '');
  const [defectCount, setDefectCount] = useState(entry.defect_count || 0);

  const mutation = useMutation({
    mutationFn: () =>
      api.put(`/production/${entry.id}`, { notes, defect_count: Number(defectCount) }).then((r) => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['production'] });
      toast.success('Production entry notes updated!');
      onClose();
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to update notes'),
  });

  return (
    <ModalShell title="Edit Order Notes" onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl text-xs space-y-1.5 text-[#26332F]">
          <p>
            <span className="font-semibold text-[#193C32]">Order / Product:</span> {entry.product_name}{' '}
            <span className="font-mono text-[#7A827D]">({entry.sku})</span>
          </p>
          <p>
            <span className="font-semibold text-[#193C32]">Crocheter:</span> {entry.worker_name || 'Self'}
          </p>
          <p className="tabular-nums">
            <span className="font-semibold text-[#193C32]">Pieces:</span> {entry.quantity} |{' '}
            <span className="font-semibold text-[#193C32]">Date:</span> {formatDate(entry.production_date)}
          </p>
        </div>

        <div>
          <label className="label">Defect Count</label>
          <input
            type="number"
            min="0"
            value={defectCount}
            onChange={(e) => setDefectCount(e.target.value)}
            className="input tabular-nums"
          />
        </div>

        <div>
          <label className="label">Notes / Remarks</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="input resize-none text-sm"
            rows={4}
            placeholder="Add any production notes, delivery details, material quality remarks, etc..."
          />
        </div>

        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button disabled={mutation.isPending} onClick={() => mutation.mutate()} className="btn-primary flex-1">
            {mutation.isPending ? 'Saving...' : 'Save Notes'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
