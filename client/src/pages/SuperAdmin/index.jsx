import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatDate } from '../../utils/index';
import { PageHeader, Spinner, EmptyState, ModalShell } from '../../components/UI/Primitives';
import { IconShield, IconBilling, IconLock, IconCheck, IconAlert } from '../../components/UI/Icons';

function OverrideModal({ tenant, onClose }) {
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm({
    defaultValues: {
      plan_id:             tenant.plan_id || 'starter',
      subscription_status: tenant.subscription_status || 'active',
      trial_ends_at:       tenant.trial_ends_at ? tenant.trial_ends_at.split('T')[0] : '',
    },
  });

  const mutation = useMutation({
    mutationFn: (data) => api.put(`/super-admin/tenants/${tenant.id}`, data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['super-admin-tenants'] });
      toast.success(`Override applied for ${tenant.name}`);
      onClose();
    },
    onError: (err) => {
      toast.error(err?.response?.data?.error || 'Failed to update tenant.');
    },
  });

  return (
    <ModalShell title="Manual Plan Override" onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={handleSubmit(d => mutation.mutate({
        ...d,
        trial_ends_at: d.trial_ends_at ? new Date(d.trial_ends_at).toISOString() : null,
      }))} className="space-y-4">
        <div>
          <label className="label">Tenant Name</label>
          <input type="text" className="input" value={tenant.name} disabled />
        </div>

        <div>
          <label className="label">Override Plan</label>
          <select className="select font-medium" {...register('plan_id')}>
            <option value="starter">Starter Plan (₹499)</option>
            <option value="growth">Growth Plan (₹1,499)</option>
            <option value="business">Business Plan (₹3,499)</option>
          </select>
        </div>

        <div>
          <label className="label">Subscription Status</label>
          <select className="select font-medium" {...register('subscription_status')}>
            <option value="trialing">Trialing</option>
            <option value="active">Active (Paid)</option>
            <option value="past_due">Past Due (Delinquent)</option>
            <option value="canceled">Canceled</option>
            <option value="locked">Locked (Suspended)</option>
          </select>
        </div>

        <div>
          <label className="label">Trial Ending Date (Optional)</label>
          <input type="date" className="input" {...register('trial_ends_at')} />
        </div>

        <div className="flex gap-3 pt-4 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1 justify-center">
            Cancel
          </button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1 justify-center">
            {mutation.isPending ? 'Saving…' : 'Apply Override'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export default function SuperAdminPage() {
  const { user } = useAuthStore();
  const [overrideTenant, setOverrideTenant] = useState(null);

  const { data: tenantsData, isLoading } = useQuery({
    queryKey: ['super-admin-tenants'],
    queryFn: () => api.get('/super-admin/tenants').then(r => r.data),
    enabled: user?.role === 'super_admin',
  });

  if (user?.role !== 'super_admin') {
    return (
      <EmptyState
        icon={<IconLock className="w-5 h-5" />}
        title="Access Denied"
        description="Super Admin account required to access platform management."
      />
    );
  }

  const tenants = tenantsData ?? [];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Platform Management"
        subtitle="SaaS Super-Admin Console across all registered Knotique workspaces"
        actions={
          <div className="badge bg-[#DCE8DC]/70 border border-[#78947D]/35 text-[#193C32] px-3 py-1.5 text-xs font-semibold">
            <IconShield className="w-3.5 h-3.5" />
            Super Admin Access
          </div>
        }
      />

      {/* Overview stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Companies', value: tenants.length, icon: IconShield, tone: 'bg-[#F3F7F3] text-[#193C32] border-[#DCE8DC]' },
          { label: 'Active Subscriptions', value: tenants.filter(t => t.subscription_status === 'active').length, icon: IconCheck, tone: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/35' },
          { label: 'Trialing Companies', value: tenants.filter(t => t.subscription_status === 'trialing').length, icon: IconBilling, tone: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/35' },
          { label: 'Locked / Suspended', value: tenants.filter(t => t.subscription_status === 'locked').length, icon: IconAlert, tone: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/35' },
        ].map(card => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="stat-card p-5 flex flex-row items-center gap-4">
              <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${card.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <p className="stat-label">{card.label}</p>
                <h3 className="stat-value mt-1">{card.value}</h3>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tenants Table */}
      <div className="card p-0 overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E9E5DB] bg-[#FAF9F5]">
          <h3 className="section-title">All Registered Workspaces</h3>
        </div>

        {isLoading ? <Spinner /> : tenants.length === 0 ? (
          <p className="text-center text-[#7A827D] py-12 text-sm">No workspaces found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Company (ID)</th>
                  <th>Slug</th>
                  <th>Owner</th>
                  <th>Active Plan</th>
                  <th>Status</th>
                  <th>Trial Ends</th>
                  <th>Usage (Workers / Products)</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map(t => (
                  <tr key={t.id}>
                    <td>
                      <p className="font-semibold text-[#26332F] leading-snug">{t.name}</p>
                      <p className="text-[10px] text-[#7A827D] font-mono">ID: {t.id} • Category: {t.business_category || 'N/A'}</p>
                    </td>
                    <td className="text-xs font-mono text-[#7A827D]">{t.slug}</td>
                    <td>
                      <p className="font-medium text-[#26332F] leading-snug">{t.owner_name || 'System Generated'}</p>
                      <p className="text-xs text-[#7A827D] font-mono">{t.owner_email || '—'}</p>
                    </td>
                    <td>
                      <span className="badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC] capitalize font-semibold">
                        {t.plan_name || t.plan_id}
                      </span>
                    </td>
                    <td>
                      <span className={`badge uppercase text-[10px] font-semibold ${
                        t.subscription_status === 'active'
                          ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/35'
                          : t.subscription_status === 'trialing'
                          ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35'
                          : 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/35'
                      }`}>
                        {t.subscription_status}
                      </span>
                    </td>
                    <td className="text-xs text-[#7A827D] font-mono whitespace-nowrap">
                      {t.trial_ends_at ? formatDate(t.trial_ends_at) : 'Paid / Unlimited'}
                    </td>
                    <td className="text-xs font-medium text-[#26332F] tabular-nums">
                      {t.workers_count} workers / {t.products_count} products
                    </td>
                    <td className="text-right">
                      <button
                        onClick={() => setOverrideTenant(t)}
                        className="btn-secondary btn-sm text-xs"
                      >
                        Override Plan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {overrideTenant && (
        <OverrideModal
          tenant={overrideTenant}
          onClose={() => setOverrideTenant(null)}
        />
      )}
    </div>
  );
}
