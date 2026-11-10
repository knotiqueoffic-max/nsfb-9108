import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatCurrency, formatDate, today, daysAgo } from '../../utils/index';

// ─── Materials Used Popover ────────────────────────────────────────────────────────────────────────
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
      <span className="text-slate-400 text-xs italic" title="Custom piece-work order without catalog BOM">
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
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium transition-all border ${
          open
            ? 'bg-violet-100 border-violet-300 text-violet-800'
            : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-violet-50 hover:border-violet-200 hover:text-violet-700'
        }`}
        title="View materials used"
      >
        🧶 {isLoading && open ? '…' : noMaterials ? 'No BOM' : `${materials.length} material${materials.length !== 1 ? 's' : ''}`}
      </button>

      {open && (
        <div className="absolute z-50 left-0 top-full mt-1.5 w-72 bg-white border border-slate-200 rounded-xl shadow-xl animate-fade-in">
          <div className="absolute -top-1.5 left-4 w-3 h-3 bg-white border-t border-l border-slate-200 rotate-45" />

          <div className="p-3">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">Materials Used</p>

            {isLoading ? (
              <div className="flex items-center justify-center py-4">
                <div className="w-5 h-5 border-2 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
              </div>
            ) : noMaterials ? (
              <p className="text-xs text-slate-400 py-2 text-center">No BOM configured for this product.</p>
            ) : (
              <div className="space-y-1.5">
                {materials.map((m) => (
                  <div key={m.material_id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-50 last:border-0">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800 truncate">{m.material_name}</p>
                      <p className="text-[10px] text-slate-400">
                        {m.qty_used} {m.unit} × {formatCurrency(m.avg_cost_per_unit)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-violet-700 shrink-0">{formatCurrency(m.line_total)}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-slate-200">
                  <span className="text-[11px] font-semibold text-slate-600">Total Material Cost</span>
                  <span className="text-xs font-bold text-violet-800">{formatCurrency(data?.total_material_cost ?? 0)}</span>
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

  // Fetch products for filtering
  const { data: productsData } = useQuery({
    queryKey: ['products'],
    queryFn: () => api.get('/products').then((r) => r.data),
  });
  const products = productsData || [];

  // Fetch crocheters (managers only)
  const { data: workersData } = useQuery({
    queryKey: ['workers'],
    queryFn: () => api.get('/workers').then((r) => r.data),
    enabled: isManager,
  });
  const workers = workersData || [];

  // Fetch production entries (includes accepted orders from production requests)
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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Production Tracking, History & Payouts</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            {isWorker
              ? 'Track your accepted orders, mark completed pieces as delivered, and monitor your unpaid balance.'
              : 'Review accepted production requests, track delivery and receiving states, and record verified payouts.'}
          </p>
        </div>
        <button
          onClick={handleExportCSV}
          disabled={entries.length === 0}
          className="btn-secondary self-start sm:self-auto text-xs"
        >
          📥 Export CSV
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="stat-card">
          <span className="stat-label">Total Pieces</span>
          <span className="stat-value">{totalPieces.toLocaleString()}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{isWorker ? 'Total Earned' : 'Total Labor Amount'}</span>
          <span className="stat-value text-slate-900">{formatCurrency(totalLabor)}</span>
        </div>
        <div className="stat-card border-2 border-amber-200 bg-amber-50/60">
          <span className="stat-label text-amber-800 font-bold">Unpaid Balance</span>
          <span className="stat-value text-amber-900">{formatCurrency(unpaidLabor)}</span>
        </div>
      </div>

      {/* Production Tracking & History Table Area */}
      <div className="space-y-4">
        {/* Filters */}
        <div className="card">
          <div className="flex flex-wrap gap-3">
            {isManager && (
              <div>
                <label className="label text-xs">Crocheter</label>
                <select
                  className="select w-44"
                  value={filters.worker_id}
                  onChange={(e) => setFilters((f) => ({ ...f, worker_id: e.target.value }))}
                >
                  <option value="">All Crocheters</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="label text-xs">Product</label>
              <select
                className="select w-44"
                value={filters.product_id}
                onChange={(e) => setFilters((f) => ({ ...f, product_id: e.target.value }))}
              >
                <option value="">All Products</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label text-xs">Tracking State</label>
              <select
                className="select w-40"
                value={filters.status}
                onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
              >
                <option value="">All States</option>
                <option value="ordered">📦 Ordered</option>
                <option value="received">{isWorker ? '🚚 Delivered' : '📥 Received'}</option>
                <option value="paid">✅ Paid</option>
              </select>
            </div>
            <div>
              <label className="label text-xs">From Date</label>
              <input
                type="date"
                className="input w-36"
                value={filters.start}
                onChange={(e) => setFilters((f) => ({ ...f, start: e.target.value }))}
              />
            </div>
            <div>
              <label className="label text-xs">To Date</label>
              <input
                type="date"
                className="input w-36"
                value={filters.end}
                onChange={(e) => setFilters((f) => ({ ...f, end: e.target.value }))}
              />
            </div>
            {(filters.worker_id || filters.product_id || filters.status) && (
              <div className="flex items-end">
                <button
                  onClick={() => setFilters({ worker_id: '', product_id: '', status: '', start: daysAgo(60), end: today() })}
                  className="btn-ghost btn-sm text-xs text-slate-500 hover:text-slate-700"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Bulk Action Toolbar (Admin/Manager) */}
        {isManager && selectedIds.length > 0 && (
          <div className="bg-purple-900 text-white px-4 py-2.5 rounded-xl flex items-center justify-between text-sm shadow-md animate-fade-in">
            <span className="font-medium">{selectedIds.length} orders selected</span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-purple-200">Mark Status:</span>
              <select
                onChange={(e) => {
                  if (e.target.value) {
                    bulkStatusMutation.mutate({ ids: selectedIds, status: e.target.value });
                    e.target.value = '';
                  }
                }}
                className="select-sm bg-purple-800 text-white border-purple-700 text-xs rounded-lg"
                defaultValue=""
              >
                <option value="" disabled>
                  Choose status...
                </option>
                <option value="ordered">📦 Ordered</option>
                <option value="received">📥 Received</option>
                <option value="paid">✅ Paid</option>
              </select>
            </div>
          </div>
        )}

        {/* Orders Table */}
        <div className="card p-0 overflow-hidden">
          <div className="table-wrapper">
            {isLoading ? (
              <div className="p-8 text-center text-slate-400">Loading production history...</div>
            ) : entries.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <p className="text-3xl mb-2">📦</p>
                <p className="font-semibold text-slate-700">No production orders found</p>
                <p className="text-xs text-slate-400 mt-1">
                  {isWorker
                    ? 'When you accept an awarded production request, it will appear here automatically.'
                    : 'Accepted production requests and orders will appear here automatically.'}
                </p>
              </div>
            ) : (
              <table>
                <thead>
                  <tr>
                    {isManager && (
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={selectedIds.length === entries.length && entries.length > 0}
                          onChange={handleSelectAll}
                          className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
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
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr
                      key={e.id}
                      className={
                        selectedIds.includes(e.id)
                          ? 'bg-purple-50'
                          : e.status !== 'paid'
                          ? 'bg-amber-50/20'
                          : ''
                      }
                    >
                      {isManager && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(e.id)}
                            onChange={() => handleSelectOne(e.id)}
                            className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                          />
                        </td>
                      )}
                      <td className="font-medium whitespace-nowrap">{formatDate(e.production_date)}</td>
                      {isManager && <td className="font-medium text-slate-800">{e.worker_name}</td>}
                      <td>
                        <span className="font-semibold text-slate-800 block">{e.product_name}</span>
                        {e.production_request_id && (
                          <span className="text-[10px] text-violet-600 font-mono">Linked Request #{e.production_request_id}</span>
                        )}
                      </td>
                      <td className="text-xs text-slate-500 font-mono">{e.sku}</td>
                      <td className="font-bold text-slate-800">{e.quantity}</td>
                      <td className="font-bold text-emerald-600">{formatCurrency(e.labor_cost)}</td>
                      <td>
                        <MaterialsPopover entryId={e.id} productId={e.product_id} />
                      </td>
                      <td>
                        {/* Role-Specific State Display & Transitions */}
                        {isManager ? (
                          <select
                            value={e.status || 'ordered'}
                            onChange={(evt) => toggleStatusMutation.mutate({ id: e.id, status: evt.target.value })}
                            className={`select-sm rounded-lg text-xs font-semibold ${
                              e.status === 'paid'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : e.status === 'received'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-blue-50 border-blue-200 text-blue-800'
                            }`}
                          >
                            <option value="ordered">📦 Ordered</option>
                            <option value="received">📥 Received</option>
                            <option value="paid" disabled={e.status === 'ordered'}>
                              ✅ Paid {e.status === 'ordered' ? '(Must receive first)' : ''}
                            </option>
                          </select>
                        ) : (
                          <span
                            className={`badge ${
                              e.status === 'paid'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : e.status === 'received'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {e.status === 'paid'
                              ? '✅ Paid'
                              : e.status === 'received'
                              ? '🚚 Delivered'
                              : '📦 Ordered'}
                          </span>
                        )}
                      </td>
                      <td className="text-slate-600 text-xs max-w-xs">
                        {e.notes ? (
                          <span
                            className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 px-2 py-0.5 rounded-lg transition-all"
                            title={e.notes}
                          >
                            <span>📝</span>
                            <span className="truncate max-w-[140px]">{e.notes}</span>
                          </span>
                        ) : (
                          <span className="text-slate-300 italic text-[11px]">No notes</span>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          {/* Crocheter Action: Mark Delivered */}
                          {isWorker && e.status === 'ordered' && (
                            <button
                              onClick={() => {
                                if (window.confirm(`Mark order for ${e.product_name} (${e.quantity} pcs) as delivered to the organization?`)) {
                                  toggleStatusMutation.mutate({ id: e.id, status: 'received' });
                                }
                              }}
                              className="btn-secondary btn-sm text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200"
                              title="Mark this completed order as delivered to the issuer"
                            >
                              🚚 Mark Delivered
                            </button>
                          )}

                          <button
                            onClick={() => setEditingNoteEntry(e)}
                            className="btn-ghost btn-sm p-1 text-xs hover:bg-purple-100 text-purple-700 rounded-md"
                            title={e.notes ? 'Edit Note' : 'Add Note'}
                          >
                            📝 Note
                          </button>

                          {isAdmin && !e.production_request_id && (
                            <button
                              onClick={() => {
                                if (window.confirm(`Delete production entry #${e.id} for ${e.product_name}?`)) {
                                  deleteEntryMutation.mutate(e.id);
                                }
                              }}
                              className="btn-danger btn-sm p-1.5"
                              title="Delete entry"
                            >
                              🗑️
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Edit Notes Modal */}
      {editingNoteEntry && (
        <EditNotesModal entry={editingNoteEntry} onClose={() => setEditingNoteEntry(null)} />
      )}
    </div>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-scale-in">
        <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-slate-50/50">
          <h3 className="font-semibold text-slate-800 flex items-center gap-2">
            <span>📝</span> Edit Order Notes
          </h3>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="p-3 bg-purple-50/50 border border-purple-100 rounded-xl text-xs space-y-1 text-slate-700">
            <p>
              <span className="font-semibold text-purple-900">Order / Product:</span> {entry.product_name}{' '}
              <span className="font-mono text-slate-400">({entry.sku})</span>
            </p>
            <p>
              <span className="font-semibold text-purple-900">Crocheter:</span> {entry.worker_name || 'Self'}
            </p>
            <p>
              <span className="font-semibold text-purple-900">Pieces:</span> {entry.quantity} |{' '}
              <span className="font-semibold text-purple-900">Date:</span> {formatDate(entry.production_date)}
            </p>
          </div>

          <div>
            <label className="label text-xs">Defect Count</label>
            <input
              type="number"
              min="0"
              value={defectCount}
              onChange={(e) => setDefectCount(e.target.value)}
              className="input"
            />
          </div>

          <div>
            <label className="label text-xs">Notes / Remarks</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="input resize-none text-sm"
              rows={4}
              placeholder="Add any production notes, delivery details, material quality remarks, etc..."
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
            <button disabled={mutation.isPending} onClick={() => mutation.mutate()} className="btn-primary flex-1">
              {mutation.isPending ? 'Saving...' : '💾 Save Notes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
