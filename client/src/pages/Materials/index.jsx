import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { Spinner, PageHeader, ModalShell } from '../../components/UI/Primitives';
import {
  IconMaterials,
  IconDownload,
  IconPlus,
  IconSearch,
  IconEdit,
  IconTrash,
  IconAlert,
  IconReports,
  IconLock,
} from '../../components/UI/Icons';

const formatINR = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(v ?? 0);

// ─── CSV Export Helper ────────────────────────────────────────────────────────
function exportToCsv(filename, rows, headers) {
  const escape = (val) => {
    const str = val == null ? '' : String(val);
    return str.includes(',') || str.includes('"') || str.includes('\n')
      ? `"${str.replace(/"/g, '""')}"`
      : str;
  };
  const csvContent = [
    headers.map(escape).join(','),
    ...rows.map(row => row.map(escape).join(',')),
  ].join('\n');
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

// ─── Profit Update Info Banner ────────────────────────────────────────────────
function ProfitUpdateInfo({ materialName }) {
  const navigate = useNavigate();
  const [verifyDate, setVerifyDate] = useState(format(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), 'yyyy-MM-dd'));

  const handleVerify = () => {
    const end = format(new Date(), 'yyyy-MM-dd');
    navigate(`/?start_date=${verifyDate}&end_date=${end}`);
  };

  return (
    <div className="rounded-xl border border-[#DCE8DC] bg-[#F3F7F3] p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <IconReports className="w-4 h-4 text-[#193C32] mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-[#193C32]">
            Dashboard profit will update automatically
          </p>
          <p className="text-xs text-[#475E4B] mt-0.5 leading-relaxed">
            The new average cost for <strong>{materialName}</strong> will be used immediately
            in all profit calculations on the Dashboard. No extra action needed.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <label className="text-xs text-[#193C32] font-medium shrink-0">Verify from:</label>
        <input
          type="date"
          value={verifyDate}
          onChange={e => setVerifyDate(e.target.value)}
          className="input input-sm text-xs h-8 py-1 flex-1 min-w-[140px]"
          max={format(new Date(), 'yyyy-MM-dd')}
        />
        <button
          type="button"
          onClick={handleVerify}
          className="btn-secondary btn-sm text-xs px-3 h-8 shrink-0"
        >
          Go to Dashboard →
        </button>
      </div>
    </div>
  );
}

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

// ─── Material Form Modal ─────────────────────────────────────────────────────
function MaterialModal({ material, categories, onClose }) {
  const qc = useQueryClient();
  const isEdit = !!material;
  const [updateAvgCost, setUpdateAvgCost] = useState(false);

  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: material ? {
      name: material.name, category: material.category, unit: material.unit,
      stock_quantity: material.stock_quantity, cost_per_unit: material.cost_per_unit,
      supplier: material.supplier, reorder_threshold: material.reorder_threshold,
    } : { stock_quantity: 0, cost_per_unit: 0, reorder_threshold: 0 },
  });

  const watchedCost = watch('cost_per_unit');
  const priceChanged = isEdit && Number(watchedCost) !== Number(material?.cost_per_unit);

  const mutation = useMutation({
    mutationFn: (data) => isEdit
      ? api.put(`/materials/${material.id}`, data).then(r => r.data)
      : api.post('/materials', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      qc.invalidateQueries({ queryKey: ['materialCategories'] });
      toast.success(isEdit ? 'Material updated!' : 'Material added!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || e?.response?.data?.errors?.[0]?.msg || 'Failed to save material.'),
  });

  const onSubmit = (data) => {
    mutation.mutate({
      ...data,
      stock_quantity: Number(data.stock_quantity) || 0,
      cost_per_unit: Number(data.cost_per_unit) || 0,
      reorder_threshold: Number(data.reorder_threshold) || 0,
      ...(isEdit && priceChanged ? { update_avg_cost: updateAvgCost } : {}),
    });
  };

  return (
    <Modal title={isEdit ? 'Edit Material' : 'Add Material'} onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="label">Name *</label>
            <input className={`input ${errors.name ? 'border-[#D97757]' : ''}`} placeholder="e.g. Cotton Yarn 4mm"
              {...register('name', { required: 'Name is required' })} />
            {errors.name && <p className="text-[#D97757] text-xs mt-1">{errors.name.message}</p>}
          </div>
          <div>
            <label className="label">Category *</label>
            <input className={`input ${errors.category ? 'border-[#D97757]' : ''}`} placeholder="e.g. Yarn"
              list="cat-list" {...register('category', { required: 'Category is required' })} />
            <datalist id="cat-list">{categories.map(c => <option key={c} value={c} />)}</datalist>
            {errors.category && <p className="text-[#D97757] text-xs mt-1">{errors.category.message}</p>}
          </div>
          <div>
            <label className="label">Unit *</label>
            <input className={`input ${errors.unit ? 'border-[#D97757]' : ''}`} placeholder="e.g. grams, meters"
              {...register('unit', { required: 'Unit is required' })} />
            {errors.unit && <p className="text-[#D97757] text-xs mt-1">{errors.unit.message}</p>}
          </div>
          <div>
            <label className="label">Stock Quantity</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('stock_quantity', { valueAsNumber: true, min: { value: 0, message: 'Must be ≥ 0' } })} />
          </div>
          <div>
            <label className="label">Cost / Unit (₹)</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('cost_per_unit', { valueAsNumber: true, min: { value: 0, message: 'Must be ≥ 0' } })} />
          </div>
          <div>
            <label className="label">Supplier</label>
            <input className="input" placeholder="Supplier name" {...register('supplier')} />
          </div>
          <div>
            <label className="label">Reorder Threshold</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('reorder_threshold', { valueAsNumber: true, min: 0 })} />
          </div>
        </div>

        {/* Propagate price toggle */}
        {isEdit && priceChanged && (
          <div className={`rounded-xl border p-3.5 transition-all ${updateAvgCost ? 'bg-[#F3F7F3] border-[#78947D]' : 'bg-[#FBF6EF] border-[#C99558]/40'}`}>
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <div className="relative mt-0.5 flex-shrink-0">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={updateAvgCost}
                  onChange={e => setUpdateAvgCost(e.target.checked)}
                />
                <div className={`w-10 h-5 rounded-full transition-colors ${updateAvgCost ? 'bg-[#193C32]' : 'bg-[#C99558]/60'}`} />
                <div className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${updateAvgCost ? 'translate-x-5' : ''}`} />
              </div>
              <div>
                <p className={`text-sm font-semibold ${updateAvgCost ? 'text-[#193C32]' : 'text-[#8F6230]'}`}>
                  {updateAvgCost ? 'Updating COGS calculations' : 'Also update product COGS calculations?'}
                </p>
                <p className={`text-xs mt-0.5 ${updateAvgCost ? 'text-[#475E4B]' : 'text-[#8F6230]'}`}>
                  {updateAvgCost
                    ? 'The new price will be used as the average cost for all products that include this material.'
                    : 'The new price will be stored but won\'t affect product cost/price suggestions until the next purchase.'}
                </p>
              </div>
            </label>
          </div>
        )}

        {isEdit && priceChanged && updateAvgCost && (
          <ProfitUpdateInfo materialName={material?.name} />
        )}

        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Update' : 'Add Material'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Adjust Stock Modal ───────────────────────────────────────────────────────
function AdjustModal({ material, onClose }) {
  const qc = useQueryClient();
  const { register, handleSubmit, formState: { errors } } = useForm({ defaultValues: { quantity_delta: 0, reason: '' } });
  const mutation = useMutation({
    mutationFn: (data) => api.post(`/materials/${material.id}/adjust`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['materials'] });
      toast.success('Stock adjusted!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to adjust stock.'),
  });
  return (
    <Modal title={`Adjust Stock — ${material.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4">
        <div>
          <label className="label">Quantity Delta *</label>
          <input type="number" step="0.01" className={`input tabular-nums ${errors.quantity_delta ? 'border-[#D97757]' : ''}`}
            placeholder="Use negative to reduce stock"
            {...register('quantity_delta', { required: 'Required', valueAsNumber: true })} />
          <p className="text-xs text-[#7A827D] mt-1.5 tabular-nums">
            Current stock: {material.stock_quantity} {material.unit}
          </p>
          {errors.quantity_delta && <p className="text-[#D97757] text-xs mt-1">{errors.quantity_delta.message}</p>}
        </div>
        <div>
          <label className="label">Reason</label>
          <input className="input" placeholder="e.g. Manual correction, wastage" {...register('reason')} />
        </div>
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Saving…' : 'Adjust Stock'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Purchase Modal ───────────────────────────────────────────────────────────
function PurchaseModal({ materials, onClose }) {
  const qc = useQueryClient();
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: { material_id: '', quantity: 1, cost_per_unit: 0, supplier: '', purchase_date: format(new Date(), 'yyyy-MM-dd'), notes: '' },
  });
  const qty = watch('quantity', 1);
  const cpu = watch('cost_per_unit', 0);
  const total = (Number(qty) || 0) * (Number(cpu) || 0);

  const mutation = useMutation({
    mutationFn: (data) => api.post('/purchases', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['materials'] });
      toast.success('Purchase recorded & stock updated!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to record purchase.'),
  });

  return (
    <Modal title="Add Purchase" onClose={onClose}>
      <form onSubmit={handleSubmit(d => mutation.mutate({ ...d, quantity: Number(d.quantity), cost_per_unit: Number(d.cost_per_unit) }))} className="space-y-4">
        <div>
          <label className="label">Material *</label>
          <select className={`select ${errors.material_id ? 'border-[#D97757]' : ''}`}
            {...register('material_id', { required: 'Select a material' })}>
            <option value="">— Select material —</option>
            {materials.map(m => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
          </select>
          {errors.material_id && <p className="text-[#D97757] text-xs mt-1">{errors.material_id.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Quantity *</label>
            <input type="number" step="0.01" className={`input tabular-nums ${errors.quantity ? 'border-[#D97757]' : ''}`}
              {...register('quantity', { required: true, min: { value: 0.01, message: 'Must be > 0' }, valueAsNumber: true })} />
          </div>
          <div>
            <label className="label">Cost / Unit (₹) *</label>
            <input type="number" step="0.01" className={`input tabular-nums ${errors.cost_per_unit ? 'border-[#D97757]' : ''}`}
              {...register('cost_per_unit', { required: true, min: 0, valueAsNumber: true })} />
          </div>
        </div>
        <div className="p-3.5 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl flex items-center justify-between text-sm">
          <span className="text-[#7A827D]">Calculated Total</span>
          <span className="font-semibold text-[#193C32] tabular-nums">{formatINR(total)}</span>
        </div>
        <div>
          <label className="label">Supplier</label>
          <input className="input" placeholder="Supplier name" {...register('supplier')} />
        </div>
        <div>
          <label className="label">Purchase Date *</label>
          <input type="date" className={`input ${errors.purchase_date ? 'border-[#D97757]' : ''}`}
            {...register('purchase_date', { required: 'Date is required' })} />
        </div>
        <div>
          <label className="label">Notes</label>
          <input className="input" placeholder="Optional notes" {...register('notes')} />
        </div>
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Saving…' : 'Add Purchase'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function MaterialsPage() {
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);

  const [tab, setTab] = useState('inventory');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [matModal, setMatModal] = useState(null);
  const [adjModal, setAdjModal] = useState(null);
  const [purchaseModal, setPurchaseModal] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ['materialCategories'],
    queryFn: () => api.get('/materials/categories').then(r => r.data),
  });

  const { data: materialsData, isLoading: matLoading } = useQuery({
    queryKey: ['materials', search, category, lowStock],
    queryFn: () => api.get('/materials', {
      params: { search: search || undefined, category: category || undefined, low_stock: lowStock || undefined },
    }).then(r => r.data),
  });

  const { data: purchasesData, isLoading: purLoading } = useQuery({
    queryKey: ['purchases'],
    queryFn: () => api.get('/purchases').then(r => r.data),
    enabled: tab === 'purchases',
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/materials/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['materials'] }); toast.success('Material deleted.'); },
    onError: (e) => toast.error(e?.response?.data?.error || 'Delete failed.'),
  });

  const deletePurchaseMutation = useMutation({
    mutationFn: (id) => api.delete(`/purchases/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchases'] });
      qc.invalidateQueries({ queryKey: ['materials'] });
      toast.success('Purchase entry deleted & stock reverted!');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Delete failed.'),
  });

  const materials = materialsData?.materials ?? materialsData ?? [];
  const purchases = purchasesData?.purchases ?? purchasesData ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Materials"
        subtitle="Manage raw material inventory, reorder thresholds, and purchase logs"
      />

      {/* Tabs */}
      <div className="tab-group">
        {['inventory', 'purchases'].map(t => (
          <button key={t} onClick={() => setTab(t)} className={`tab-btn ${tab === t ? 'active' : ''}`}>
            {t === 'inventory' ? 'Inventory' : 'Purchase Log'}
          </button>
        ))}
      </div>

      {/* Inventory Tab */}
      {tab === 'inventory' && (
        <div className="card space-y-5">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input className="input input-sm pl-9" placeholder="Search materials…"
                value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <select className="select-sm w-44" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">All Categories</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <button onClick={() => setLowStock(x => !x)}
              className={`btn-sm ${lowStock ? 'btn-danger' : 'btn-secondary'}`}>
              <IconAlert className="w-3.5 h-3.5" />
              {lowStock ? 'Low Stock Only' : 'Show Low Stock'}
            </button>

            <div className="ml-auto flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  exportToCsv(
                    `materials_inventory_${new Date().toISOString().slice(0, 10)}.csv`,
                    materials.map(m => [
                      m.name,
                      m.category || '',
                      m.unit,
                      m.stock_quantity,
                      m.cost_per_unit,
                      m.avg_cost_per_unit ?? '',
                      m.supplier || '',
                      m.reorder_threshold,
                      m.stock_quantity <= m.reorder_threshold ? 'Low Stock' : 'OK',
                    ]),
                    ['Name', 'Category', 'Unit', 'Stock Quantity', 'Cost/Unit (₹)', 'Avg Cost/Unit (₹)', 'Supplier', 'Reorder Threshold', 'Status'],
                  );
                }}
                className="btn-secondary btn-sm"
                title="Export current list as CSV"
              >
                <IconDownload className="w-3.5 h-3.5" />
                Export CSV
              </button>
              {isAdmin ? (
                <button onClick={() => setMatModal('add')} className="btn-primary btn-sm">
                  <IconPlus className="w-3.5 h-3.5" />
                  Add Material
                </button>
              ) : (
                <button disabled title="Admin/Owner access required to add materials" className="btn-primary btn-sm opacity-50 cursor-not-allowed">
                  <IconLock className="w-3.5 h-3.5" />
                  Add Material
                </button>
              )}
            </div>
          </div>

          {matLoading ? <Spinner /> : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Name</th><th>Category</th><th>Unit</th><th>Stock</th>
                    <th>Avg Cost/Unit</th><th>Supplier</th><th>Threshold</th><th>Status</th><th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.length === 0 ? (
                    <tr><td colSpan={9} className="text-center text-[#7A827D] py-12">No materials found.</td></tr>
                  ) : materials.map(m => {
                    const isLow = m.stock_quantity <= m.reorder_threshold;
                    return (
                      <tr key={m.id}>
                        <td className="font-medium text-[#26332F]">{m.name}</td>
                        <td><span className="badge bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]">{m.category}</span></td>
                        <td className="text-[#7A827D]">{m.unit}</td>
                        <td className={`tabular-nums ${isLow ? 'text-[#9E4A30] font-semibold' : 'font-medium'}`}>{m.stock_quantity}</td>
                        <td className="tabular-nums">{formatINR(m.cost_per_unit)}</td>
                        <td className="text-[#7A827D]">{m.supplier || '—'}</td>
                        <td className="tabular-nums text-[#7A827D]">{m.reorder_threshold}</td>
                        <td>
                          {isLow ? (
                            <span className="badge bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#D97757]" /> Low Stock
                            </span>
                          ) : (
                            <span className="badge bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#193C32]" /> Healthy
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center justify-end gap-1">
                            <button onClick={() => setMatModal(m)} className="btn-ghost btn-sm p-1.5" title="Edit material">
                              <IconEdit className="w-4 h-4" />
                            </button>
                            <button onClick={() => setAdjModal(m)} className="btn-ghost btn-sm p-1.5" title="Adjust stock">
                              <IconMaterials className="w-4 h-4" />
                            </button>
                            {isAdmin && (
                              <button onClick={() => {
                                if (window.confirm(`Delete "${m.name}"?`)) deleteMutation.mutate(m.id);
                              }} className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]" title="Delete material">
                                <IconTrash className="w-4 h-4" />
                              </button>
                            )}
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

      {/* Purchase Log Tab */}
      {tab === 'purchases' && (
        <div className="card space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <p className="text-sm font-medium text-[#7A827D] tabular-nums">{purchases.length} purchase record(s)</p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  exportToCsv(
                    `materials_purchases_${new Date().toISOString().slice(0, 10)}.csv`,
                    purchases.map(p => [
                      p.purchase_date ? format(parseISO(p.purchase_date), 'dd MMM yyyy') : '',
                      p.material_name || '',
                      p.quantity,
                      p.unit || '',
                      p.cost_per_unit,
                      (p.quantity * p.cost_per_unit).toFixed(2),
                      p.supplier || '',
                      p.notes || '',
                    ]),
                    ['Date', 'Material', 'Quantity', 'Unit', 'Cost/Unit (₹)', 'Total (₹)', 'Supplier', 'Notes'],
                  );
                }}
                className="btn-secondary btn-sm"
                title="Export purchase log as CSV"
              >
                <IconDownload className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button onClick={() => setPurchaseModal(true)} className="btn-primary btn-sm">
                <IconPlus className="w-3.5 h-3.5" />
                Add Purchase
              </button>
            </div>
          </div>
          {purLoading ? <Spinner /> : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr><th>Date</th><th>Material</th><th>Qty</th><th>Cost/Unit</th><th>Total</th><th>Supplier</th><th>Notes</th>{isAdmin && <th className="text-right">Action</th>}</tr>
                </thead>
                <tbody>
                  {purchases.length === 0 ? (
                    <tr><td colSpan={8} className="text-center text-[#7A827D] py-12">No purchase records yet.</td></tr>
                  ) : purchases.map(p => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap">{p.purchase_date ? format(parseISO(p.purchase_date), 'dd MMM yyyy') : '—'}</td>
                      <td className="font-medium text-[#26332F]">{p.material_name}</td>
                      <td className="tabular-nums">{p.quantity} {p.unit}</td>
                      <td className="tabular-nums">{formatINR(p.cost_per_unit)}</td>
                      <td className="font-semibold text-[#193C32] tabular-nums">{formatINR(p.quantity * p.cost_per_unit)}</td>
                      <td className="text-[#7A827D]">{p.supplier || '—'}</td>
                      <td className="text-[#7A827D] text-xs">{p.notes || '—'}</td>
                      {isAdmin && (
                        <td className="text-right">
                          <button
                            onClick={() => {
                              if (window.confirm(`Delete purchase record for "${p.material_name}"?`)) {
                                deletePurchaseMutation.mutate(p.id);
                              }
                            }}
                            className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]"
                            title="Delete purchase entry"
                          >
                            <IconTrash className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {matModal && (
        <MaterialModal
          material={matModal === 'add' ? null : matModal}
          categories={categories}
          onClose={() => setMatModal(null)}
        />
      )}
      {adjModal && <AdjustModal material={adjModal} onClose={() => setAdjModal(null)} />}
      {purchaseModal && <PurchaseModal materials={materials} onClose={() => setPurchaseModal(false)} />}
    </div>
  );
}
