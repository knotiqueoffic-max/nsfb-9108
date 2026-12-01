import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useFieldArray } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { usePlan } from '../../hooks/usePlan';
import UpgradePrompt from '../../components/UpgradePrompt';
import { Spinner, PageHeader, EmptyState, ModalShell } from '../../components/UI/Primitives';
import { IconProducts, IconPlus, IconSearch, IconEdit, IconTrash, IconClose, IconUpload } from '../../components/UI/Icons';

const formatINR = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(v ?? 0);

const PLATFORMS = ['flipkart', 'meesho', 'myntra', 'etsy', 'amazon'];

function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <ModalShell title={title} onClose={onClose} maxWidth={wide ? 'max-w-3xl' : 'max-w-2xl'}>
      {children}
    </ModalShell>
  );
}

// ─── Product Form ─────────────────────────────────────────────────────────────
function ProductFormModal({ product, materials, onClose }) {
  const qc = useQueryClient();
  const isEdit = !!product;

  const { data: fullProduct, isLoading: detailLoading } = useQuery({
    queryKey: ['product', product?.id],
    queryFn: () => api.get(`/products/${product.id}`).then(r => r.data),
    enabled: isEdit,
  });

  const source = isEdit ? fullProduct : null;

  const buildDefaultBom = (bom) => {
    if (bom?.length) {
      return bom.map(b => ({
        material_id: String(b.material_id),
        quantity_per_unit: b.quantity_per_unit,
      }));
    }
    return [{ material_id: '', quantity_per_unit: 1 }];
  };

  const buildDefaultPrices = (platforms) => {
    const out = {};
    const map = {};
    if (Array.isArray(platforms)) {
      platforms.forEach(p => { map[p.platform] = p.selling_price; });
    } else if (platforms && typeof platforms === 'object') {
      Object.assign(map, platforms);
    }
    PLATFORMS.forEach(p => { out[p] = map[p] ?? 0; });
    return out;
  };

  const { register, handleSubmit, control, reset, formState: { errors } } = useForm({
    defaultValues: {
      name: '',
      sku: '',
      category: '',
      description: '',
      standard_time_minutes: 0,
      labor_cost_per_unit: 0,
      bunch_size: 1,
      reorder_threshold: 0,
      bom: [{ material_id: '', quantity_per_unit: 1 }],
      platform_prices: buildDefaultPrices(null),
    },
  });

  useEffect(() => {
    if (source) {
      reset({
        name: source.name ?? '',
        sku: source.sku ?? '',
        category: source.category ?? '',
        description: source.description ?? '',
        standard_time_minutes: source.standard_time_minutes ?? 0,
        labor_cost_per_unit: source.labor_cost_per_unit ?? 0,
        bunch_size: source.bunch_size ?? 1,
        reorder_threshold: source.stock?.reorder_threshold ?? source.reorder_threshold ?? 0,
        bom: buildDefaultBom(source.bom),
        platform_prices: buildDefaultPrices(source.platforms),
      });
    }
  }, [source, reset]);

  const { fields, append, remove } = useFieldArray({ control, name: 'bom' });

  const mutation = useMutation({
    mutationFn: (data) => isEdit
      ? api.put(`/products/${product.id}`, data).then(r => r.data)
      : api.post('/products', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product', product?.id] });
      toast.success(isEdit ? 'Product updated!' : 'Product created!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to save product.'),
  });

  const onSubmit = (data) => {
    mutation.mutate({
      ...data,
      standard_time_minutes: Number(data.standard_time_minutes),
      labor_cost_per_unit: Number(data.labor_cost_per_unit),
      bunch_size: Number(data.bunch_size),
      reorder_threshold: Number(data.reorder_threshold),
      bom: data.bom.filter(b => b.material_id).map(b => ({
        material_id: Number(b.material_id),
        quantity_per_unit: Number(b.quantity_per_unit),
      })),
      platforms: PLATFORMS.map(p => ({
        platform: p,
        selling_price: Number(data.platform_prices[p] ?? 0),
        commission_pct: 0,
      })),
    });
  };

  return (
    <Modal title={isEdit ? `Edit — ${product.name}` : 'Add New Product'} onClose={onClose} wide>
      {isEdit && detailLoading ? <Spinner /> : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Basic Info */}
          <div>
            <h4 className="font-semibold text-[#7A827D] mb-3 text-xs uppercase tracking-wider">Basic Info</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="label">Product Name *</label>
                <input className={`input ${errors.name ? 'border-[#D97757]' : ''}`}
                  {...register('name', { required: 'Name is required' })} />
                {errors.name && <p className="text-[#D97757] text-xs mt-1">{errors.name.message}</p>}
              </div>
              <div>
                <label className="label">SKU *</label>
                <input className={`input ${errors.sku ? 'border-[#D97757]' : ''}`}
                  {...register('sku', { required: 'SKU is required' })} />
                {errors.sku && <p className="text-[#D97757] text-xs mt-1">{errors.sku.message}</p>}
              </div>
              <div>
                <label className="label">Category</label>
                <input className="input" placeholder="e.g. Toys, Bags" {...register('category')} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Description</label>
                <textarea className="input resize-none h-20" {...register('description')} />
              </div>
              <div>
                <label className="label">Labor Cost / Piece (₹)</label>
                <input type="number" step="0.5" className="input tabular-nums" placeholder="e.g. 25"
                  {...register('labor_cost_per_unit', { valueAsNumber: true, min: 0 })} />
              </div>
              <div>
                <label className="label">Standard Time (min)</label>
                <input type="number" className="input tabular-nums" placeholder="e.g. 30"
                  {...register('standard_time_minutes', { valueAsNumber: true, min: 0 })} />
              </div>
              <div>
                <label className="label">Bunch Size</label>
                <input type="number" className="input tabular-nums" {...register('bunch_size', { valueAsNumber: true, min: 1 })} />
              </div>
              <div>
                <label className="label">Reorder Threshold</label>
                <input type="number" className="input tabular-nums" {...register('reorder_threshold', { valueAsNumber: true, min: 0 })} />
              </div>
            </div>
          </div>

          {/* BOM */}
          <div className="pt-4 border-t border-[#F1EFE8]">
            <div className="flex items-center justify-between mb-3">
              <h4 className="font-semibold text-[#7A827D] text-xs uppercase tracking-wider">Bill of Materials</h4>
              <button type="button" onClick={() => append({ material_id: '', quantity_per_unit: 1 })}
                className="btn-secondary btn-sm">+ Add Row</button>
            </div>
            <div className="space-y-2.5">
              {fields.map((field, idx) => (
                <div key={field.id} className="flex gap-2.5 items-center">
                  <select className="select flex-1" {...register(`bom.${idx}.material_id`)}>
                    <option value="">— Select material —</option>
                    {materials.map(m => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
                  </select>
                  <input type="number" step="0.001" className="input w-28 tabular-nums" placeholder="Qty"
                    {...register(`bom.${idx}.quantity_per_unit`, { valueAsNumber: true, min: 0.001 })} />
                  <button type="button" onClick={() => remove(idx)} className="btn-danger btn-sm shrink-0 p-2" aria-label="Remove material">
                    <IconClose className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {fields.length === 0 && <p className="text-[#7A827D] text-sm">No materials added yet.</p>}
            </div>
          </div>

          {/* Platform Prices */}
          <div className="pt-4 border-t border-[#F1EFE8]">
            <h4 className="font-semibold text-[#7A827D] mb-3 text-xs uppercase tracking-wider">Platform Selling Prices (₹)</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {PLATFORMS.map(p => (
                <div key={p}>
                  <label className="label capitalize">{p}</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A827D] text-xs">₹</span>
                    <input type="number" step="0.01" className="input pl-7 tabular-nums"
                      {...register(`platform_prices.${p}`, { valueAsNumber: true, min: 0 })} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-3 pt-4 border-t border-[#E9E5DB]">
            <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
            <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
              {mutation.isPending ? 'Saving…' : isEdit ? 'Update Product' : 'Create Product'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

// ─── Product Detail Modal ────────────────────────────────────────────────────
function ProductDetailModal({ product, onEdit, onDelete, onClose, isAdmin }) {
  const qc = useQueryClient();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const { data: detail, isLoading: detailLoading } = useQuery({
    queryKey: ['product', product.id],
    queryFn: () => api.get(`/products/${product.id}`).then(r => r.data),
  });
  const { data: cogs, isLoading: cogsLoading } = useQuery({
    queryKey: ['productCogs', product.id],
    queryFn: () => api.get(`/products/${product.id}/cogs`).then(r => r.data),
  });

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await api.post(`/products/${product.id}/photo`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['product', product.id] });
      toast.success('Product photo updated!');
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to upload product photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const marginColor = (pct) => {
    if (pct >= 25) return 'text-[#193C32]';
    if (pct >= 10) return 'text-[#8F6230]';
    return 'text-[#9E4A30]';
  };

  return (
    <Modal title={product.name} onClose={onClose} wide>
      {detailLoading ? <Spinner /> : (
        <div className="space-y-6">
          {(detail?.photo_url || isAdmin) && (
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
              <div className="w-20 h-20 rounded-xl bg-[#EEF3F0] border border-[#DCE8DC] overflow-hidden flex items-center justify-center shrink-0">
                {detail?.photo_url ? (
                  <img src={detail.photo_url} alt={detail.name} className="w-full h-full object-cover" />
                ) : (
                  <IconProducts className="w-7 h-7 text-[#78947D]" />
                )}
              </div>
              <div className="flex-1 text-center sm:text-left">
                <p className="text-xs font-semibold text-[#26332F]">Catalog Image</p>
                <p className="text-xs text-[#7A827D] mt-0.5">Shown on product catalog cards and production reference sheets.</p>
              </div>
              {isAdmin && (
                <label className="btn-secondary btn-sm cursor-pointer shrink-0">
                  <IconUpload className="w-3.5 h-3.5" />
                  <span>{uploadingPhoto ? 'Uploading...' : detail?.photo_url ? 'Change Photo' : 'Upload Photo'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={uploadingPhoto} />
                </label>
              )}
            </div>
          )}

          {/* Basic */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
              <p className="text-[#7A827D] text-[11px] uppercase tracking-wider mb-1">SKU</p>
              <p className="font-semibold font-mono text-xs text-[#26332F]">{detail?.sku}</p>
            </div>
            <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
              <p className="text-[#7A827D] text-[11px] uppercase tracking-wider mb-1">Category</p>
              <p className="font-semibold text-[#26332F]">{detail?.category || '—'}</p>
            </div>
            <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
              <p className="text-[#7A827D] text-[11px] uppercase tracking-wider mb-1">Standard Time</p>
              <p className="font-semibold tabular-nums text-[#26332F]">{detail?.standard_time_minutes ?? 0} min</p>
            </div>
            <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
              <p className="text-[#7A827D] text-[11px] uppercase tracking-wider mb-1">Bunch Size</p>
              <p className="font-semibold tabular-nums text-[#26332F]">{detail?.bunch_size ?? 1}</p>
            </div>
          </div>
          {detail?.description && (
            <p className="text-[#7A827D] text-sm leading-relaxed">{detail.description}</p>
          )}

          {/* COGS */}
          {!cogsLoading && cogs && (
            <div>
              <h4 className="font-semibold text-[#7A827D] mb-2.5 text-xs uppercase tracking-wider">COGS Breakdown</h4>
              <div className="p-4 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#7A827D]">Material Cost</span>
                  <span className="font-medium tabular-nums text-[#26332F]">{formatINR(cogs.material_cost ?? cogs.material_cost_per_unit)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7A827D]">Labor Cost</span>
                  <span className="font-medium tabular-nums text-[#26332F]">{formatINR(cogs.labor_cost ?? cogs.labor_cost_per_unit)}</span>
                </div>
                <div className="flex justify-between border-t border-[#DCE8DC] pt-2 mt-1">
                  <span className="font-semibold text-[#193C32]">Total COGS</span>
                  <span className="font-semibold text-[#193C32] tabular-nums">{formatINR(cogs.total_cogs)}</span>
                </div>
              </div>
            </div>
          )}

          {/* BOM */}
          {detail?.bom?.length > 0 && (
            <div>
              <h4 className="font-semibold text-[#7A827D] mb-2.5 text-xs uppercase tracking-wider">Bill of Materials</h4>
              <div className="table-wrapper">
                <table>
                  <thead><tr><th>Material</th><th>Qty / Unit</th><th className="text-right">Cost</th></tr></thead>
                  <tbody>
                    {detail.bom.map((b, i) => {
                      const unitCost = b.avg_cost_per_unit || b.cost_per_unit || 0;
                      const lineTotal = b.quantity_per_unit * unitCost;
                      return (
                        <tr key={i}>
                          <td className="font-medium text-[#26332F]">{b.material_name}</td>
                          <td className="tabular-nums">{b.quantity_per_unit} {b.unit || 'unit'}</td>
                          <td className="text-right font-medium tabular-nums">{formatINR(lineTotal)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Platform Prices */}
          {detail?.platform_prices && (
            <div>
              <h4 className="font-semibold text-[#7A827D] mb-2.5 text-xs uppercase tracking-wider">Platform Pricing</h4>
              <div className="table-wrapper">
                <table>
                  <thead><tr><th>Platform</th><th>Price</th><th>Commission</th><th>Profit</th><th className="text-right">Margin</th></tr></thead>
                  <tbody>
                    {PLATFORMS.filter(p => detail.platform_prices[p] > 0).map(p => {
                      const price = detail.platform_prices[p] ?? 0;
                      const commission = detail.platform_commissions?.[p] ?? 0;
                      const commAmt = price * (commission / 100);
                      const profit = price - commAmt - (cogs?.total_cogs ?? 0);
                      const margin = price > 0 ? (profit / price) * 100 : 0;
                      return (
                        <tr key={p}>
                          <td><span className={`badge platform-${p}`}>{p}</span></td>
                          <td className="font-semibold tabular-nums">{formatINR(price)}</td>
                          <td className="text-xs text-[#7A827D] tabular-nums">{commission}% ({formatINR(commAmt)})</td>
                          <td className="tabular-nums">{formatINR(profit)}</td>
                          <td className={`font-semibold text-right tabular-nums ${marginColor(margin)}`}>{margin.toFixed(1)}%</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {isAdmin && (
            <div className="flex gap-3 pt-4 border-t border-[#E9E5DB]">
              <button onClick={onEdit} className="btn-secondary flex-1">
                <IconEdit className="w-4 h-4" /> Edit
              </button>
              <button onClick={onDelete} className="btn-danger flex-1">
                <IconTrash className="w-4 h-4" /> Delete
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// ─── Product Card ─────────────────────────────────────────────────────────────
function ProductCard({ product, onClick }) {
  const { data: cogs } = useQuery({
    queryKey: ['productCogs', product.id],
    queryFn: () => api.get(`/products/${product.id}/cogs`).then(r => r.data),
    staleTime: 10 * 60 * 1000,
  });
  const isLowStock = (product.stock_quantity ?? 0) <= (product.reorder_threshold ?? 0);

  return (
    <div
      onClick={onClick}
      className="card p-5 cursor-pointer hover:shadow-card-hover hover:border-[#78947D] transition-all duration-200 group flex flex-col justify-between"
    >
      <div className="flex items-start gap-3.5">
        <div className="w-12 h-12 rounded-xl bg-[#F3F7F3] border border-[#DCE8DC] flex items-center justify-center text-[#193C32] shrink-0 overflow-hidden group-hover:bg-[#DCE8DC]/70 transition-colors">
          {product.photo_url ? (
            <img src={product.photo_url} alt={product.name} className="w-full h-full object-cover" />
          ) : (
            <IconProducts className="w-5 h-5" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-[#26332F] text-[15px] truncate">{product.name}</h3>
          <p className="text-xs text-[#7A827D] font-mono mt-0.5 truncate">SKU: {product.sku}</p>
          {product.category && (
            <span className="badge bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB] mt-2">
              {product.category}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3.5 border-t border-[#F1EFE8] grid grid-cols-2 gap-3 text-xs">
        <div>
          <p className="text-[#7A827D]">COGS</p>
          <p className="font-semibold text-[#26332F] tabular-nums mt-0.5">{cogs ? formatINR(cogs.total_cogs) : '—'}</p>
        </div>
        <div>
          <p className="text-[#7A827D]">Stock</p>
          <p className={`font-semibold tabular-nums mt-0.5 ${isLowStock ? 'text-[#9E4A30]' : 'text-[#193C32]'}`}>
            {product.stock_quantity ?? 0} pcs
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function ProductsPage() {
  const { user } = useAuthStore();
  const qc = useQueryClient();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [formModal, setFormModal] = useState(null);
  const [detailProduct, setDetailProduct] = useState(null);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { plan, isLimitReached } = usePlan();

  const { data: productsData, isLoading } = useQuery({
    queryKey: ['products', search, category],
    queryFn: () => api.get('/products', {
      params: { search: search || undefined, category: category || undefined },
    }).then(r => r.data),
  });

  const { data: materialsData } = useQuery({
    queryKey: ['materials'],
    queryFn: () => api.get('/materials').then(r => r.data),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/products/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      setDetailProduct(null);
      toast.success('Product deleted.');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Delete failed.'),
  });

  const products = productsData?.products ?? productsData ?? [];
  const materials = materialsData?.materials ?? materialsData ?? [];
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))];

  const handleAddProduct = () => {
    if (isLimitReached('products')) {
      setShowUpgrade(true);
    } else {
      setFormModal('add');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        subtitle="Catalog, Bill of Materials (BOM), and multi-platform pricing"
        actions={
          isAdmin && (
            <button onClick={handleAddProduct} className="btn-primary">
              <IconPlus className="w-4 h-4" />
              Add Product
            </button>
          )
        }
      />

      {/* Filters */}
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            className="input input-sm pl-9"
            placeholder="Search products by name or SKU…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select className="select-sm w-48" value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">All Categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className="ml-auto text-xs font-medium text-[#7A827D] tabular-nums">
          {products.length} {products.length === 1 ? 'product' : 'products'}
        </span>
      </div>

      {/* Main product catalog display */}
      {isLoading ? <Spinner label="Loading product catalog..." /> : products.length === 0 ? (
        <EmptyState
          icon={<IconProducts className="w-5 h-5" />}
          title="No products found"
          description={search || category ? 'Try adjusting your search or category filter.' : 'Create your first product and configure its Bill of Materials.'}
          action={isAdmin && !search && !category && (
            <button onClick={handleAddProduct} className="btn-primary btn-sm">
              <IconPlus className="w-4 h-4" /> Add Product
            </button>
          )}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {products.map(p => (
            <ProductCard key={p.id} product={p} onClick={() => setDetailProduct(p)} />
          ))}
        </div>
      )}

      {formModal && (
        <ProductFormModal
          product={formModal === 'add' ? null : formModal}
          materials={materials}
          onClose={() => {
            setFormModal(null);
            qc.invalidateQueries({ queryKey: ['tenant-usage'] });
          }}
        />
      )}
      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          isAdmin={isAdmin}
          onClose={() => setDetailProduct(null)}
          onEdit={() => { setFormModal(detailProduct); setDetailProduct(null); }}
          onDelete={() => {
            if (window.confirm(`Delete "${detailProduct.name}"?`)) {
              deleteMutation.mutate(detailProduct.id);
            }
          }}
        />
      )}

      {showUpgrade && (
        <UpgradePrompt
          onClose={() => setShowUpgrade(false)}
          title="Product Limit Reached"
          message={`Your current plan allows up to ${plan?.max_products} active products in your catalog. Upgrade to Growth or Business to expand your catalog.`}
          limitKey="products"
          currentLimit={plan?.max_products}
        />
      )}
    </div>
  );
}
