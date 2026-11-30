import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format, parseISO } from 'date-fns';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { usePlan } from '../../hooks/usePlan';
import UpgradePrompt from '../../components/UpgradePrompt';
import { PageHeader, Spinner, EmptyState, ModalShell } from '../../components/UI/Primitives';
import { IconWorkers, IconPlus, IconEdit, IconTrash, IconDownload, IconLock, IconSearch } from '../../components/UI/Icons';

const formatINR = (v) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(v ?? 0);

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

// ─── Worker Form Modal ────────────────────────────────────────────────────────
function WorkerModal({ worker, onClose }) {
  const qc = useQueryClient();
  const isEdit = !!worker;

  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: {
      name: worker?.name ?? '',
      email: worker?.email ?? '',
      password: '',
      wage_mode: worker?.wage_mode ?? 'per_piece',
      wage_rate: worker?.wage_rate ?? 0,
      status: worker?.status ?? 'active',
    },
  });

  const wageMode = watch('wage_mode');

  const wageModeLabel = {
    per_piece: '₹ per piece',
    per_hour: '₹ per hour',
    per_day: '₹ per day',
  };

  const mutation = useMutation({
    mutationFn: (data) => isEdit
      ? api.put(`/workers/${worker.id}`, data).then(r => r.data)
      : api.post('/workers', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workers'] });
      toast.success(isEdit ? 'Crocheter updated!' : 'Crocheter added!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to save crocheter.'),
  });

  const onSubmit = (data) => {
    const payload = {
      ...data,
      wage_rate: Number(data.wage_rate),
    };
    if (isEdit && !data.password) delete payload.password;
    mutation.mutate(payload);
  };

  return (
    <Modal title={isEdit ? `Edit — ${worker.name}` : 'Add Crocheter'} onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div>
          <label className="label">Full Name *</label>
          <input className={`input ${errors.name ? 'border-[#D97757]' : ''}`}
            {...register('name', { required: 'Name is required' })} />
          {errors.name && <p className="text-[#D97757] text-xs mt-1">{errors.name.message}</p>}
        </div>
        <div>
          <label className="label">Email *</label>
          <input type="email" className={`input ${errors.email ? 'border-[#D97757]' : ''}`}
            {...register('email', { required: 'Email is required' })} />
          {errors.email && <p className="text-[#D97757] text-xs mt-1">{errors.email.message}</p>}
        </div>
        <div>
          <label className="label">{isEdit ? 'New Password (leave blank to keep)' : 'Password *'}</label>
          <input type="password" className={`input ${errors.password ? 'border-[#D97757]' : ''}`}
            {...register('password', isEdit ? {} : { required: 'Password is required', minLength: { value: 6, message: 'Min 6 chars' } })} />
          {errors.password && <p className="text-[#D97757] text-xs mt-1">{errors.password.message}</p>}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Wage Mode *</label>
            <select className="select" {...register('wage_mode', { required: true })}>
              <option value="per_piece">Per Piece</option>
              <option value="per_hour">Per Hour</option>
              <option value="per_day">Per Day</option>
            </select>
          </div>
          <div>
            <label className="label">Rate ({wageModeLabel[wageMode] ?? '₹'}) *</label>
            <input type="number" step="0.01" className="input tabular-nums"
              {...register('wage_rate', { required: true, min: { value: 0, message: 'Must be ≥ 0' }, valueAsNumber: true })} />
          </div>
        </div>
        {isEdit && (
          <div>
            <label className="label">Status</label>
            <select className="select" {...register('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        )}
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Saving…' : isEdit ? 'Update' : 'Add Worker'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── Worker Card ─────────────────────────────────────────────────────────────
function WorkerCard({ worker, onEdit, onToggle, onDelete }) {
  const isActive = Boolean(worker.is_active);
  return (
    <div className={`card p-5 flex flex-col justify-between transition-all ${isActive ? '' : 'border-dashed opacity-75'}`}>
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-[#DCE8DC]/70 border border-[#78947D]/30 flex items-center justify-center text-[#193C32] font-semibold text-base shrink-0">
              {worker.name?.[0]?.toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-[#26332F] truncate">{worker.name}</p>
              <p className="text-xs text-[#7A827D] truncate">{worker.email}</p>
            </div>
          </div>
          <span className={`badge shrink-0 ${
            isActive
              ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30'
              : 'bg-[#F7F6F1] text-[#7A827D] border border-[#E9E5DB]'
          }`}>
            <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-[#193C32]' : 'bg-[#7A827D]'}`} />
            {isActive ? 'Active' : 'Inactive'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
          <div className="p-2.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
            <p className="text-[#7A827D]">Wage Mode</p>
            <p className="font-semibold capitalize text-[#26332F] mt-0.5">{worker.wage_mode?.replace('_', ' ') || '—'}</p>
          </div>
          <div className="p-2.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
            <p className="text-[#7A827D]">Rate</p>
            <p className="font-semibold text-[#26332F] tabular-nums mt-0.5">{formatINR(worker.wage_rate)}</p>
          </div>
          <div className="p-2.5 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl">
            <p className="text-[#475E4B]">30d Pieces</p>
            <p className="font-semibold text-[#193C32] tabular-nums mt-0.5">{worker.stats?.total_pieces ?? worker.pieces_30d ?? 0}</p>
          </div>
          <div className="p-2.5 bg-[#FBF6EF] border border-[#F5E9D6] rounded-xl">
            <p className="text-[#8F6230]">30d Earnings</p>
            <p className="font-semibold text-[#8F6230] tabular-nums mt-0.5">{formatINR(worker.stats?.total_earnings ?? worker.earnings_30d)}</p>
          </div>
        </div>
      </div>

      <div className="flex gap-2 mt-4 pt-3.5 border-t border-[#F1EFE8]">
        <button onClick={() => onEdit(worker)} className="btn-secondary btn-sm flex-1">
          <IconEdit className="w-3.5 h-3.5" /> Edit
        </button>
        <button onClick={() => onToggle(worker)} className={`btn-sm flex-1 ${isActive ? 'btn-ghost border border-[#E9E5DB]' : 'btn-secondary'}`}>
          {isActive ? 'Deactivate' : 'Reactivate'}
        </button>
        <button onClick={() => onDelete(worker)} className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0] shrink-0" title="Delete worker">
          <IconTrash className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// ─── Payouts Section ──────────────────────────────────────────────────────────
function PayoutsSection() {
  const qc = useQueryClient();
  const [periodStart, setPeriodStart] = useState(format(new Date(new Date().getFullYear(), new Date().getMonth(), 1), 'yyyy-MM-dd'));
  const [periodEnd, setPeriodEnd] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [showPreview, setShowPreview] = useState(false);
  const [selectedPayoutIds, setSelectedPayoutIds] = useState([]);

  const { data: previewData, isLoading: previewLoading, refetch: fetchPreview } = useQuery({
    queryKey: ['payoutsPreview', periodStart, periodEnd],
    queryFn: () => api.get('/payouts/preview', { params: { period_start: periodStart, period_end: periodEnd } }).then(r => r.data),
    enabled: false,
  });

  const { data: payoutsData, isLoading: payoutsLoading } = useQuery({
    queryKey: ['payouts'],
    queryFn: () => api.get('/payouts').then(r => r.data),
  });

  const generateMutation = useMutation({
    mutationFn: () => api.post('/payouts', { period_start: periodStart, period_end: periodEnd }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['payouts'] });
      toast.success('Payouts generated!');
      setShowPreview(false);
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to generate payouts.'),
  });

  const updatePayoutStatusMutation = useMutation({
    mutationFn: ({ id, status }) => api.put(`/payouts/${id}/mark-paid`, { status }).then(r => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['payouts'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      toast.success(`Payout status updated to ${data.status}!`);
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to update payout status.'),
  });

  const bulkPayoutStatusMutation = useMutation({
    mutationFn: ({ ids, status }) => api.post('/payouts/bulk-update-status', { ids, status }).then(r => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['payouts'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      setSelectedPayoutIds([]);
      toast.success(data?.message || 'Updated selected payouts!');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Bulk update failed.'),
  });

  const handleSelectAllPayouts = (e) => {
    if (e.target.checked) {
      setSelectedPayoutIds(payouts.map(p => p.id));
    } else {
      setSelectedPayoutIds([]);
    }
  };

  const handleSelectOnePayout = (id) => {
    setSelectedPayoutIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const preview = previewData?.preview ?? previewData ?? [];
  const payouts = payoutsData?.payouts ?? payoutsData ?? [];

  const handleExportCSV = () => {
    if (!payouts || payouts.length === 0) return;
    const csvRows = [];
    csvRows.push(['Worker Name', 'Period Start', 'Period End', 'Amount', 'Status']);
    payouts.forEach(p => {
      csvRows.push([
        `"${(p.worker_name || '').replace(/"/g, '""')}"`,
        p.period_start ? format(parseISO(p.period_start), 'yyyy-MM-dd') : '',
        p.period_end ? format(parseISO(p.period_end), 'yyyy-MM-dd') : '',
        p.amount || 0,
        p.status || ''
      ]);
    });
    const csvString = csvRows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `payouts_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Period Picker */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Payouts</h2>
            <p className="text-xs text-[#7A827D] mt-0.5">Preview and generate piece-rate, hourly, or daily payouts for a date range</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3.5 items-end">
          <div>
            <label className="label">Period Start</label>
            <input type="date" className="input input-sm" value={periodStart} onChange={e => setPeriodStart(e.target.value)} />
          </div>
          <div>
            <label className="label">Period End</label>
            <input type="date" className="input input-sm" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)} />
          </div>
          <button onClick={() => { setShowPreview(true); fetchPreview(); }} className="btn-secondary btn-sm">
            <IconSearch className="w-3.5 h-3.5" />
            Preview Payouts
          </button>
        </div>

        {showPreview && (
          <div className="mt-5 pt-5 border-t border-[#E9E5DB]">
            {previewLoading ? <Spinner /> : (
              <>
                <div className="table-wrapper mb-4">
                  <table>
                    <thead>
                      <tr><th>Worker</th><th>Pieces</th><th>Hours</th><th>Days</th><th className="text-right">Amount</th></tr>
                    </thead>
                    <tbody>
                      {preview.length === 0 ? (
                        <tr><td colSpan={5} className="text-center text-[#7A827D] py-8">No production data for this period.</td></tr>
                      ) : preview.map((p, i) => (
                        <tr key={i}>
                          <td className="font-medium text-[#26332F]">{p.worker_name}</td>
                          <td className="tabular-nums">{p.pieces ?? 0}</td>
                          <td className="tabular-nums">{p.hours ?? 0}</td>
                          <td className="tabular-nums">{p.days ?? 0}</td>
                          <td className="font-semibold text-[#193C32] text-right tabular-nums">{formatINR(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex gap-3">
                  <button onClick={() => setShowPreview(false)} className="btn-secondary flex-1">Cancel</button>
                  <button onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending || preview.length === 0}
                    className="btn-primary flex-1">
                    {generateMutation.isPending ? 'Generating…' : 'Generate Payouts'}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Payouts History */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="section-title">Payout History</h2>
            <p className="text-xs text-[#7A827D] mt-0.5">Track generated payouts and update disbursement status</p>
          </div>
          <button
            onClick={handleExportCSV}
            className="btn-secondary btn-sm"
            disabled={payouts.length === 0}
          >
            <IconDownload className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        {/* Payout Bulk Actions Bar */}
        {selectedPayoutIds.length > 0 && (
          <div className="p-3.5 bg-[#142F28] text-white rounded-xl shadow-modal flex flex-wrap items-center justify-between gap-3 animate-fade-in mb-4">
            <span className="font-medium text-sm">
              Selected {selectedPayoutIds.length} {selectedPayoutIds.length === 1 ? 'payout' : 'payouts'}
            </span>
            <div className="flex gap-2.5 items-center flex-wrap">
              <span className="text-xs text-[#A8BEA9]">Bulk Update Status:</span>
              <select
                onChange={(e) => {
                  if (e.target.value) {
                    bulkPayoutStatusMutation.mutate({ ids: selectedPayoutIds, status: e.target.value });
                    e.target.value = "";
                  }
                }}
                className="bg-[#193C32] text-white border border-white/15 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none"
                defaultValue=""
              >
                <option value="" disabled>Choose status...</option>
                <option value="ordered">Ordered</option>
                <option value="received">Received</option>
                <option value="paid">Paid</option>
              </select>
              <button
                onClick={() => setSelectedPayoutIds([])}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs transition-colors"
              >
                Clear Selection
              </button>
            </div>
          </div>
        )}

        {payoutsLoading ? <Spinner /> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      checked={selectedPayoutIds.length === payouts.length && payouts.length > 0}
                      onChange={handleSelectAllPayouts}
                      className="rounded border-[#E9E5DB] accent-[#193C32]"
                    />
                  </th>
                  <th>Worker</th>
                  <th>Period</th>
                  <th>Amount</th>
                  <th>Payout Status</th>
                </tr>
              </thead>
              <tbody>
                {payouts.length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-[#7A827D] py-10">No payouts generated yet.</td></tr>
                ) : payouts.map(p => (
                  <tr key={p.id} className={selectedPayoutIds.includes(p.id) ? 'bg-[#F3F7F3]' : (p.status !== 'paid' ? 'bg-[#FBF6EF]/35' : '')}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedPayoutIds.includes(p.id)}
                        onChange={() => handleSelectOnePayout(p.id)}
                        className="rounded border-[#E9E5DB] accent-[#193C32]"
                      />
                    </td>
                    <td className="font-medium text-[#26332F]">{p.worker_name}</td>
                    <td className="text-xs text-[#7A827D] whitespace-nowrap">
                      {format(parseISO(p.period_start), 'dd MMM')} – {format(parseISO(p.period_end), 'dd MMM yyyy')}
                    </td>
                    <td className="font-semibold text-[#193C32] tabular-nums">{formatINR(p.amount)}</td>
                    <td>
                      <select
                        value={p.status || 'ordered'}
                        onChange={(evt) => updatePayoutStatusMutation.mutate({ id: p.id, status: evt.target.value })}
                        className={`select-sm w-36 font-medium ${
                          p.status === 'paid'
                            ? 'bg-[#DCE8DC]/60 border-[#78947D]/40 text-[#193C32]'
                            : p.status === 'received'
                            ? 'bg-[#FBF6EF] border-[#C99558]/40 text-[#8F6230]'
                            : 'bg-[#EEF3F0] border-[#78947D]/30 text-[#26332F]'
                        }`}
                      >
                        <option value="ordered">Ordered</option>
                        <option value="received">Received</option>
                        <option value="paid">Paid</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function WorkersPage() {
  const { user: authUser } = useAuthStore();
  const qc = useQueryClient();
  const [workerModal, setWorkerModal] = useState(null);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const { plan, isLimitReached } = usePlan();

  const { data: workersData, isLoading } = useQuery({
    queryKey: ['workers'],
    queryFn: () => api.get('/workers').then(r => r.data),
  });

  const toggleMutation = useMutation({
    mutationFn: (worker) => api.put(`/workers/${worker.id}`, {
      is_active: !worker.is_active,
    }).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workers'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      toast.success('Worker status updated!');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed.'),
  });

  const deleteWorkerMutation = useMutation({
    mutationFn: (id) => api.delete(`/workers/${id}`).then(r => r.data),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['workers'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      toast.success(data?.message || 'Worker deleted.');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to delete worker.'),
  });

  const workers = workersData?.workers ?? workersData ?? [];

  const isManager = ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(authUser?.role);

  if (!isManager) {
    return (
      <EmptyState
        icon={<IconLock className="w-5 h-5" />}
        title="Manager access required"
        description="You do not have permission to view this page."
      />
    );
  }

  const handleAddWorker = () => {
    if (isLimitReached('workers')) {
      setShowUpgrade(true);
    } else {
      setWorkerModal('add');
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Crocheters"
        subtitle="Manage crocheters, wage rates, 30-day output, and payouts"
        actions={
          <button onClick={handleAddWorker} className="btn-primary">
            <IconPlus className="w-4 h-4" />
            Add Crocheter
          </button>
        }
      />

      {isLoading ? <Spinner label="Loading team members..." /> : workers.length === 0 ? (
        <EmptyState
          icon={<IconWorkers className="w-5 h-5" />}
          title="No crocheters yet"
          description="Add your first artisan team member to start assigning production work and tracking payouts."
          action={
            <button onClick={handleAddWorker} className="btn-primary btn-sm">
              <IconPlus className="w-4 h-4" /> Add Crocheter
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {workers.map(w => (
            <WorkerCard
              key={w.id}
              worker={w}
              onEdit={(wk) => setWorkerModal(wk)}
              onToggle={(wk) => toggleMutation.mutate(wk)}
              onDelete={(wk) => {
                if (window.confirm(`Delete crocheter "${wk.name}"?`)) {
                  deleteWorkerMutation.mutate(wk.id);
                }
              }}
            />
          ))}
        </div>
      )}

      <PayoutsSection />

      {workerModal && (
        <WorkerModal
          worker={workerModal === 'add' ? null : workerModal}
          onClose={() => {
            setWorkerModal(null);
            qc.invalidateQueries({ queryKey: ['tenant-usage'] });
          }}
        />
      )}

      {showUpgrade && (
        <UpgradePrompt
          onClose={() => setShowUpgrade(false)}
          title="Crocheter Limit Reached"
          message={`Your current plan allows up to ${plan?.max_workers} active crocheters. Upgrade to Growth or Business to expand your production team.`}
          limitKey="workers"
          currentLimit={plan?.max_workers}
        />
      )}
    </div>
  );
}
