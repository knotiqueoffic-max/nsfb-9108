import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatDate } from '../../utils/index';
import { PageHeader, Spinner } from '../../components/UI/Primitives';
import { IconAlert, IconCheck, IconClose, IconDownload, IconLock } from '../../components/UI/Icons';

const PLAN_COPY = {
  free_trial: {
    badge: '14 Days Free',
    description: '14 days of workspace access to test workflows before choosing a paid tier.',
    highlights: [
      'Up to 2 active crocheters',
      'Up to 50 catalog products',
      '1 active marketplace channel',
      'Basic analytics & manual payouts',
    ],
  },
  starter: {
    badge: 'Starter',
    description: 'Essential toolkit for independent artisans and solo craft studios.',
    highlights: [
      'Up to 2 active crocheters',
      'Up to 50 catalog products',
      '1 active marketplace channel',
      'Basic analytics & manual payouts',
    ],
  },
  growth: {
    badge: 'Most Popular',
    popular: true,
    description: 'Complete operations suite for growing workshops and multi-channel sellers.',
    highlights: [
      'Up to 10 active crocheters',
      'Up to 500 catalog products',
      'Up to 3 sales platforms',
      'CSV order imports & Excel exports',
      'Automated piece-rate payouts & packing slips',
    ],
  },
  business: {
    badge: 'Scale Unlimited',
    description: 'Unlimited teams, catalogs, channels, and full audit governance.',
    highlights: [
      'Unlimited workers / crocheters',
      'Unlimited catalog products',
      'Unlimited sales platforms',
      'Full analytics, Excel & packing slip PDFs',
      'Audit logs & white-label reports',
    ],
  },
};

const PLAN_RANK = { free_trial: 0, starter: 1, growth: 2, business: 3 };

function formatInrFromPaise(paise) {
  const rupees = Number(paise || 0) / 100;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: rupees % 1 === 0 ? 0 : 2 })}`;
}

function getFeatureLabel(key) {
  const norm = String(key || '').trim().toLowerCase().replace(/\s+/g, '_');
  const map = {
    basic_analytics: 'Basic Analytics',
    basic_reports: 'Basic Reports',
    manual_orders: 'Manual Orders',
    manual_payouts: 'Manual Payouts',
    production_tracking: 'Production Tracking',
    csv_import: 'CSV Order Imports',
    payout_automation: 'Payout Automation',
    full_reports: 'Full Profit & Cost Analytics',
    excel_export: 'Excel Report Exports',
    packing_slips: 'Packing Slip PDFs',
    low_stock_alerts: 'Low Stock Alerts',
    '14_day_trial': '14-Day Trial Access',
    api_webhooks: 'API & Webhooks',
    white_label_reports: 'White-Label Reports',
    audit_logs: 'Security Audit Logs',
  };
  return (
    map[norm] ||
    String(key || '')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export default function BillingPage() {
  const { user, updateUser } = useAuthStore();
  const qc = useQueryClient();

  const [billingCycle, setBillingCycle] = useState('monthly');
  const [confirmPlanModal, setConfirmPlanModal] = useState(null);
  const [confirmCancelModal, setConfirmCancelModal] = useState(false);
  const [submittingPlan, setSubmittingPlan] = useState(null);
  const [downloadingInvoiceId, setDownloadingInvoiceId] = useState(null);

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    document.body.appendChild(script);
    return () => {
      if (document.body.contains(script)) {
        document.body.removeChild(script);
      }
    };
  }, []);

  const { data: plansData = [], isLoading: plansLoading } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: () => api.get('/billing/plans').then((r) => r.data),
  });

  const { data: billingData, isLoading: billingLoading } = useQuery({
    queryKey: ['billing-me'],
    queryFn: () => api.get('/tenants/me/billing').then((r) => r.data),
  });

  const { data: usageData, isLoading: usageLoading } = useQuery({
    queryKey: ['tenant-usage'],
    queryFn: () => api.get('/tenants/me/usage').then((r) => r.data),
  });

  const { data: invoicesData = [], isLoading: invoicesLoading } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api.get('/billing/invoices').then((r) => r.data),
    enabled: ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role),
  });

  const refreshAllBilling = (tenantPayload) => {
    if (tenantPayload) {
      updateUser({
        plan_id: tenantPayload.plan_id,
        subscription_status: tenantPayload.subscription_status,
        trial_ends_at: tenantPayload.trial_ends_at,
        billing_cycle: tenantPayload.billing_cycle,
        plan_activated_at: tenantPayload.plan_activated_at,
        current_period_start: tenantPayload.current_period_start,
        current_period_end: tenantPayload.current_period_end,
      });
    }
    qc.invalidateQueries({ queryKey: ['auth-me'] });
    qc.invalidateQueries({ queryKey: ['billing-me'] });
    qc.invalidateQueries({ queryKey: ['tenant-usage'] });
    qc.invalidateQueries({ queryKey: ['invoices'] });
  };

  const verifyMutation = useMutation({
    mutationFn: (payload) => api.post('/billing/verify-payment', payload).then((r) => r.data),
    onSuccess: (data) => {
      refreshAllBilling(data.tenant);
      setSubmittingPlan(null);
      setConfirmPlanModal(null);
      toast.success(data.message || 'Subscription activated successfully!');
    },
    onError: (err) => {
      setSubmittingPlan(null);
      toast.error(err?.response?.data?.error || 'Payment verification failed.');
    },
  });

  const handleCheckout = (subData, planObj, cycle) => {
    if (subData.is_mock || subData.subscriptionId?.startsWith('sub_mock_')) {
      toast.success('Non-production mock checkout: Completing simulated verification...');
      verifyMutation.mutate({
        razorpay_payment_id: `pay_mock_${Date.now()}`,
        razorpay_subscription_id: subData.subscriptionId,
        plan_id: planObj.id,
        billing_cycle: cycle,
      });
      return;
    }

    if (!window.Razorpay) {
      setSubmittingPlan(null);
      toast.error('Razorpay checkout script failed to load. Please refresh and retry.');
      return;
    }

    const options = {
      key: subData.key,
      subscription_id: subData.subscriptionId,
      name: 'Knotique Business Manager',
      description: `${planObj.name} (${cycle}) Subscription`,
      handler: (response) => {
        verifyMutation.mutate({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id,
          razorpay_signature: response.razorpay_signature,
          plan_id: planObj.id,
          billing_cycle: cycle,
        });
      },
      modal: {
        ondismiss: () => {
          setSubmittingPlan(null);
        },
      },
      prefill: {
        name: user?.name || '',
        email: user?.email || '',
      },
      theme: { color: '#193C32' },
    };

    const rzp = new window.Razorpay(options);
    rzp.open();
  };

  const subscribeMutation = useMutation({
    mutationFn: ({ planId, cycle }) =>
      api.post('/billing/subscribe', { plan_id: planId, billing_cycle: cycle }).then((r) => r.data),
    onSuccess: (data, variables) => {
      if (data.isFreeTrial) {
        refreshAllBilling(data.tenant);
        setSubmittingPlan(null);
        setConfirmPlanModal(null);
        toast.success(data.message || '14-Day Free Trial activated!');
        return;
      }
      const chosenPlan = plansData.find((p) => p.id === variables.planId) || { id: variables.planId, name: variables.planId };
      handleCheckout(data, chosenPlan, variables.cycle);
    },
    onError: (err) => {
      setSubmittingPlan(null);
      toast.error(err?.response?.data?.error || 'Failed to initiate subscription checkout.');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.post('/billing/cancel').then((r) => r.data),
    onSuccess: (data) => {
      refreshAllBilling(data.tenant);
      setConfirmCancelModal(false);
      toast.success(data.message || 'Subscription cancelled.');
    },
    onError: (err) => {
      toast.error(err?.response?.data?.error || 'Failed to cancel subscription.');
    },
  });

  const handleDownloadInvoice = async (inv) => {
    setDownloadingInvoiceId(inv.id);
    try {
      const response = await api.get(`/billing/invoices/${inv.id}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${inv.invoice_number}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to download invoice PDF.');
    } finally {
      setDownloadingInvoiceId(null);
    }
  };

  const tenant = billingData?.tenant;
  const currentPlan = billingData?.plan || usageData?.plan;
  const trialStatus = billingData?.trial_status || usageData?.trial_status;
  const isMockMode = Boolean(billingData?.is_mock_mode || usageData?.is_mock_mode);
  const usage = usageData?.usage;

  const activeCycle = tenant?.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
  const currentPlanListPaise = currentPlan
    ? activeCycle === 'yearly'
      ? currentPlan.price_yearly
      : currentPlan.price_monthly
    : 0;

  const sortedPlans = useMemo(
    () => [...plansData].sort((a, b) => (PLAN_RANK[a.id] ?? 99) - (PLAN_RANK[b.id] ?? 99)),
    [plansData]
  );

  if (billingLoading || usageLoading || plansLoading) {
    return <Spinner label="Loading live billing & plan details..." />;
  }

  const trialDaysLeft = trialStatus?.days_remaining;
  const trialProgressPct =
    typeof trialDaysLeft === 'number'
      ? Math.min(100, Math.max(0, Math.round(((14 - trialDaysLeft) / 14) * 100)))
      : 0;

  const selectedModalPricePaise = confirmPlanModal
    ? confirmPlanModal.cycle === 'yearly'
      ? confirmPlanModal.plan.price_yearly
      : confirmPlanModal.plan.price_monthly
    : 0;
  const listPriceDiffPaise = selectedModalPricePaise - (currentPlanListPaise || 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Billing & Subscriptions"
        subtitle="Real-time plan entitlements, trial expiration tracking, upgrades, and downloadable invoices"
      />

      {isMockMode && (
        <div className="rounded-2xl bg-[#FBF6EF] border border-[#C99558]/40 px-5 py-3.5 flex items-start gap-3 text-xs sm:text-sm text-[#8F6230]">
          <IconAlert className="w-4 h-4 text-[#C99558] mt-0.5 shrink-0" />
          <div>
            <strong className="font-semibold text-[#26332F]">Non-Production Mock Billing Mode Active:</strong> Razorpay live credentials are not configured in this environment. Test upgrades generate simulated checkouts marked <span className="font-mono font-semibold">is_mock</span>; production verification requires signed live credentials.
          </div>
        </div>
      )}

      {/* Current Subscription Hero Card */}
      <div className="bg-[#142F28] text-white rounded-2xl p-6 sm:p-7 border border-[#193C32] shadow-card space-y-6">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-[11px] uppercase tracking-widest text-[#A8BEA9] font-semibold">
                Active Subscription
              </span>
              <span className="bg-white/10 border border-white/15 text-white capitalize px-2.5 py-0.5 rounded-full text-xs font-medium">
                {tenant?.subscription_status || 'active'}
              </span>
              {tenant?.billing_cycle && (
                <span className="bg-[#DCE8DC]/15 border border-[#DCE8DC]/20 text-[#DCE8DC] capitalize px-2.5 py-0.5 rounded-full text-xs font-medium">
                  {tenant.billing_cycle} billing
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                {currentPlan?.name || 'Starter'}
              </h2>
              <span className="text-lg font-medium text-[#DCE8DC] tabular-nums">
                {currentPlan?.id === 'free_trial'
                  ? '₹0 / 14 days'
                  : `${formatInrFromPaise(currentPlanListPaise)}${activeCycle === 'yearly' ? '/year' : '/mo'}`}
              </span>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs text-[#C7D3CA] pt-1">
              <span>
                Activated:{' '}
                <strong className="text-white font-medium">
                  {tenant?.plan_activated_at
                    ? formatDate(tenant.plan_activated_at)
                    : tenant?.created_at
                      ? formatDate(tenant.created_at)
                      : 'Unavailable'}
                </strong>
              </span>
              {tenant?.subscription_status === 'trialing' ? (
                <span>
                  Trial Expires:{' '}
                  <strong className="text-[#F5E9D6] font-medium">
                    {tenant?.trial_ends_at ? formatDate(tenant.trial_ends_at) : 'Unavailable'}
                  </strong>
                </span>
              ) : (
                <span>
                  Next Renewal:{' '}
                  <strong className="text-white font-medium">
                    {tenant?.current_period_end
                      ? formatDate(tenant.current_period_end)
                      : 'Renewal date unavailable.'}
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            {['active', 'trialing', 'past_due'].includes(tenant?.subscription_status) && (
              <button
                type="button"
                onClick={() => setConfirmCancelModal(true)}
                className="bg-[#D97757]/20 hover:bg-[#D97757]/30 text-[#FAE4DC] border border-[#D97757]/40 font-medium px-4 py-2.5 rounded-xl text-xs transition-colors"
              >
                Cancel Subscription
              </button>
            )}
          </div>
        </div>

        {/* Trial Countdown & Progress Bar */}
        {tenant?.subscription_status === 'trialing' && (
          <div className="rounded-xl bg-white/[0.06] border border-white/10 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#F5E9D6]">
                {trialStatus?.is_expired
                  ? 'Your 14-day free trial has expired. Upgrade below to unlock write access.'
                  : `${trialDaysLeft ?? 0} day${trialDaysLeft === 1 ? '' : 's'} remaining in your 14-day trial`}
              </span>
              {trialStatus?.is_expiring_soon && !trialStatus?.is_expired && (
                <span className="badge bg-[#D97757] text-white text-[10px]">
                  Expiring Soon — Upgrade to avoid interruption
                </span>
              )}
              {trialStatus?.is_expired && (
                <span className="badge bg-[#D97757] text-white text-[10px]">Trial Expired</span>
              )}
            </div>
            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  trialStatus?.is_expired || trialStatus?.is_expiring_soon ? 'bg-[#D97757]' : 'bg-[#C99558]'
                }`}
                style={{ width: `${trialProgressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Active Plan Entitlements & Capacity Bars */}
        {usage && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/10">
            {[
              { label: 'Active Workers / Crocheters', item: usage.workers },
              { label: 'Catalog Products', item: usage.products },
              { label: 'Sales Channels Used', item: usage.platforms },
            ].map(({ label, item }) => {
              const pct = item.unlimited
                ? 15
                : item.limit > 0
                  ? Math.min(100, Math.round((item.used / item.limit) * 100))
                  : 100;
              return (
                <div key={label} className="rounded-xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#C7D3CA]">{label}</span>
                    <span className="font-semibold text-white tabular-nums">
                      {item.used} / {item.unlimited ? 'Unlimited' : item.limit}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct >= 90 && !item.unlimited ? 'bg-[#D97757]' : 'bg-[#DCE8DC]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {currentPlan?.features_list?.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {currentPlan.features_list.map((fk) => (
              <span
                key={fk}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.08] border border-white/10 text-[11px] text-[#DCE8DC]"
              >
                <IconCheck className="w-3 h-3 text-[#78947D]" />
                {getFeatureLabel(fk)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Available Plans Section */}
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="section-title">Available Plans & Upgrades</h3>
            <p className="text-xs text-[#7A827D] mt-0.5">
              Authoritative plan pricing and resource limits fetched directly from server configuration.
            </p>
          </div>

          <div className="tab-group">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`tab-btn text-xs py-2 px-4 ${billingCycle === 'monthly' ? 'active' : ''}`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`tab-btn text-xs py-2 px-4 flex items-center gap-1.5 ${billingCycle === 'yearly' ? 'active' : ''}`}
            >
              <span>Yearly</span>
              <span className="text-[10px] bg-[#DCE8DC] text-[#193C32] px-2 py-0.5 rounded-full font-semibold">
                Save 33%
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {sortedPlans.map((plan) => {
            const copy = PLAN_COPY[plan.id] || {};
            const isFree = plan.price_monthly === 0;
            const cyclePricePaise = billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly;
            const isCurrent =
              currentPlan?.id === plan.id &&
              (isFree || !tenant?.billing_cycle || tenant?.billing_cycle === billingCycle);
            const currentRank = PLAN_RANK[currentPlan?.id] ?? 0;
            const targetRank = PLAN_RANK[plan.id] ?? 0;
            const isDowngrade = targetRank < currentRank && plan.id !== 'free_trial';

            return (
              <div
                key={plan.id}
                className={`card rounded-2xl flex flex-col justify-between p-6 transition-all duration-200 ${
                  isCurrent
                    ? 'border-[#193C32] ring-2 ring-[#193C32]/15 bg-[#F3F7F3]/40'
                    : copy.popular
                      ? 'border-[#78947D] ring-1 ring-[#78947D]/30'
                      : 'hover:border-[#78947D]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3 min-h-[22px]">
                    {copy.badge ? (
                      <span
                        className={`badge text-[10px] font-semibold uppercase tracking-wider ${
                          copy.popular ? 'bg-[#193C32] text-white' : 'bg-[#DCE8DC]/75 text-[#193C32]'
                        }`}
                      >
                        {copy.badge}
                      </span>
                    ) : (
                      <span />
                    )}
                    {isCurrent && (
                      <span className="badge bg-[#193C32] text-white text-[10px]">Current</span>
                    )}
                  </div>

                  <h4 className="text-lg font-semibold text-[#26332F]">{plan.name}</h4>
                  <p className="text-xs text-[#7A827D] mt-1 leading-relaxed min-h-[34px]">
                    {copy.description}
                  </p>

                  <div className="mt-4">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-3xl font-semibold text-[#26332F] tabular-nums">
                        {formatInrFromPaise(cyclePricePaise)}
                      </span>
                      <span className="text-xs text-[#7A827D]">
                        {isFree ? '/ 14 days' : billingCycle === 'yearly' ? '/ year' : '/ month'}
                      </span>
                    </div>
                    {!isFree && billingCycle === 'yearly' && (
                      <p className="text-[11px] text-[#475E4B] font-medium mt-1 tabular-nums">
                        Equivalent to ₹{Math.round(plan.price_yearly / 100 / 12).toLocaleString('en-IN')}/mo billed annually
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#F1EFE8] grid grid-cols-3 gap-1.5 text-center bg-[#FAF9F5] rounded-xl p-2.5">
                    <div>
                      <p className="text-[10px] uppercase text-[#7A827D]">Workers</p>
                      <p className="text-xs font-semibold text-[#26332F]">
                        {plan.max_workers === -1 ? '∞' : plan.max_workers}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#7A827D]">Products</p>
                      <p className="text-xs font-semibold text-[#26332F]">
                        {plan.max_products === -1 ? '∞' : plan.max_products}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase text-[#7A827D]">Channels</p>
                      <p className="text-xs font-semibold text-[#26332F]">
                        {plan.max_platforms === -1 ? '∞' : plan.max_platforms}
                      </p>
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2 text-xs text-[#26332F]">
                    {(copy.highlights || (plan.features_list || []).map(getFeatureLabel)).map((feat, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <IconCheck className="w-3.5 h-3.5 text-[#193C32] mt-0.5 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-[#F1EFE8]">
                  {isCurrent ? (
                    <span className="w-full text-center py-2.5 text-[#193C32] text-xs font-semibold rounded-xl bg-[#DCE8DC]/60 border border-[#78947D]/30 block">
                      Current Active Plan
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={submittingPlan !== null}
                      onClick={() => setConfirmPlanModal({ plan, cycle: isFree ? 'monthly' : billingCycle })}
                      className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        copy.popular || plan.id === 'business'
                          ? 'bg-[#193C32] hover:bg-[#142F28] text-white shadow-sm'
                          : 'bg-[#F7F6F1] hover:bg-[#EFECE3] text-[#26332F] border border-[#E9E5DB]'
                      }`}
                    >
                      {plan.id === 'free_trial'
                        ? 'Switch to Free Trial'
                        : isDowngrade
                          ? `Downgrade to ${plan.name}`
                          : currentPlan?.id === plan.id
                            ? `Switch to ${billingCycle === 'yearly' ? 'Yearly' : 'Monthly'}`
                            : `Upgrade to ${plan.name}`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invoice History */}
      <div className="space-y-4">
        <h3 className="section-title">Payment & Invoice History</h3>
        <div className="card">
          {invoicesLoading ? (
            <Spinner />
          ) : invoicesData.length === 0 ? (
            <p className="text-center text-[#7A827D] text-sm py-8">No invoices recorded for this workspace yet.</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Plan</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Reference</th>
                    <th className="text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody>
                  {invoicesData.map((inv) => {
                    const invStatus = String(inv.status || 'unpaid').toLowerCase();
                    const statusStyle =
                      invStatus === 'paid'
                        ? 'bg-[#DCE8DC]/75 text-[#193C32] border border-[#78947D]/30'
                        : invStatus === 'void'
                          ? 'bg-[#F7F6F1] text-[#7A827D] border border-[#E9E5DB]'
                          : 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35';

                    return (
                      <tr key={inv.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#26332F]">{inv.invoice_number}</span>
                            {inv.is_mock && (
                              <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35 text-[10px]">
                                Demo
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-xs text-[#26332F] capitalize">
                          {inv.plan_name || inv.plan_id || 'Subscription'}
                          {inv.billing_cycle ? ` (${inv.billing_cycle})` : ''}
                        </td>
                        <td className="text-xs text-[#7A827D]">{formatDate(inv.billing_date)}</td>
                        <td className="font-semibold text-[#26332F] tabular-nums">
                          {formatInrFromPaise(inv.amount)}
                        </td>
                        <td>
                          <span className={`badge capitalize ${statusStyle}`}>{invStatus}</span>
                        </td>
                        <td className="text-xs text-[#7A827D] font-mono">
                          {inv.razorpay_payment_id || '—'}
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            disabled={downloadingInvoiceId === inv.id}
                            onClick={() => handleDownloadInvoice(inv)}
                            className="btn-secondary btn-sm inline-flex items-center gap-1.5"
                          >
                            <IconDownload className="w-3.5 h-3.5" />
                            <span>{downloadingInvoiceId === inv.id ? 'Generating...' : 'PDF'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Plan Change Confirmation Modal */}
      {confirmPlanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142F28]/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl border border-[#E9E5DB] shadow-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-[#26332F]">Confirm Plan Change</h3>
              <button
                type="button"
                onClick={() => !submittingPlan && setConfirmPlanModal(null)}
                className="p-1.5 rounded-lg text-[#7A827D] hover:bg-[#F7F6F1]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF9F5] border border-[#E9E5DB] p-4 text-sm">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A827D] font-semibold">Current Plan</p>
                <p className="font-semibold text-[#26332F] mt-1">{currentPlan?.name || 'Starter'}</p>
                <p className="text-xs text-[#7A827D] tabular-nums">
                  {formatInrFromPaise(currentPlanListPaise)} ({tenant?.billing_cycle || 'monthly'})
                </p>
              </div>
              <div className="border-l border-[#E9E5DB] pl-3">
                <p className="text-[11px] uppercase tracking-wider text-[#193C32] font-semibold">Selected Plan</p>
                <p className="font-semibold text-[#193C32] mt-1">{confirmPlanModal.plan.name}</p>
                <p className="text-xs text-[#26332F] tabular-nums">
                  {formatInrFromPaise(selectedModalPricePaise)} ({confirmPlanModal.cycle})
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs text-[#7A827D] bg-[#F7F6F1] rounded-xl p-4 border border-[#E9E5DB]">
              <div className="flex justify-between text-[#26332F] font-medium">
                <span>Difference in plan list prices</span>
                <span className="tabular-nums">
                  {listPriceDiffPaise >= 0 ? '+' : '−'}
                  {formatInrFromPaise(Math.abs(listPriceDiffPaise))}
                </span>
              </div>
              <p className="leading-relaxed">
                This figure reflects only the difference between published plan list prices and is <strong>not</strong> a confirmed prorated calculation. Any confirmed payable charge is presented during payment verification.
              </p>
              {isMockMode && confirmPlanModal.plan.id !== 'free_trial' && (
                <p className="text-[#8F6230] font-medium pt-1">
                  Running in non-production mock billing mode: confirms a simulated checkout without charging a real card.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={submittingPlan !== null}
                onClick={() => setConfirmPlanModal(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingPlan !== null}
                onClick={() => {
                  setSubmittingPlan(confirmPlanModal.plan.id);
                  subscribeMutation.mutate({
                    planId: confirmPlanModal.plan.id,
                    cycle: confirmPlanModal.cycle,
                  });
                }}
                className="btn-primary"
              >
                <IconLock className="w-3.5 h-3.5" />
                <span>
                  {submittingPlan ? 'Processing...' : `Confirm & Activate ${confirmPlanModal.plan.name}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Subscription Confirmation Modal */}
      {confirmCancelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142F28]/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl border border-[#E9E5DB] shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#26332F]">Cancel Subscription?</h3>
            <p className="text-sm text-[#7A827D]">
              Cancelling will transition your workspace to the Starter tier and clear active paid cycle metadata. Existing catalog and production records remain safe.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setConfirmCancelModal(false)} className="btn-secondary">
                Keep Plan
              </button>
              <button
                type="button"
                disabled={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate()}
                className="btn-danger"
              >
                {cancelMutation.isPending ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
