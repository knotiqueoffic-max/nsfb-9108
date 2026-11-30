import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatDate } from '../../utils/index';
import { PageHeader, Spinner } from '../../components/UI/Primitives';
import { IconCheck } from '../../components/UI/Icons';

const PLANS = [
  {
    id: 'free_trial',
    name: '14-Day Free Trial',
    price: 0,
    description: '14 days of free access. No payment card required.',
    features: ['Up to 2 workers', 'Up to 50 products', '1 sales platform link', 'Basic reports & production tracking', 'No credit card needed'],
    badge: 'Free Trial',
  },
  {
    id: 'starter',
    name: 'Starter',
    price: 499,
    description: 'Perfect for single artisans starting out.',
    features: ['Up to 2 workers', 'Up to 50 products', '1 sales platform link', 'Basic reports', 'Manual orders'],
  },
  {
    id: 'growth',
    name: 'Growth',
    price: 1499,
    description: 'Great for growing craft workshops.',
    features: [
      'Up to 10 workers',
      'Up to 500 products',
      'Up to 3 sales platforms',
      'Full reports & export',
      'CSV order imports',
      'Payout automation',
      'Low stock alerts',
    ],
    popular: true,
  },
  {
    id: 'business',
    name: 'Business',
    price: 3499,
    description: 'Unlimited capacity for full production.',
    features: [
      'Unlimited workers',
      'Unlimited products',
      'Unlimited platforms',
      'Full reports & exports',
      'CSV order imports',
      'Payout automation',
      'Low stock alerts',
      'Bulk imports & actions',
      'Packing slip PDF generation',
      'Excel exports',
    ],
  },
];

export default function BillingPage() {
  const { user, updateUser } = useAuthStore();
  const qc = useQueryClient();
  const [submittingPlan, setSubmittingPlan] = useState(null);

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    document.body.appendChild(script);
    return () => {
      document.body.removeChild(script);
    };
  }, []);

  const { data: usageData, isLoading: isUsageLoading } = useQuery({
    queryKey: ['tenant-usage'],
    queryFn: () => api.get('/tenants/me/usage').then(r => r.data),
  });

  const { data: invoicesData, isLoading: isInvoicesLoading } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => api.get('/billing/invoices').then(r => r.data),
    enabled: ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role),
  });

  const subscribeMutation = useMutation({
    mutationFn: (planId) => api.post('/billing/subscribe', { plan_id: planId }).then(r => r.data),
    onSuccess: (data, planId) => {
      if (data.isFreeTrial) {
        updateUser(data.tenant);
        qc.invalidateQueries({ queryKey: ['tenant-usage'] });
        qc.invalidateQueries({ queryKey: ['invoices'] });
        setSubmittingPlan(null);
        toast.success(data.message || '14-Day Free Trial activated successfully!');
        return;
      }
      handleRazorpayCheckout(data, planId);
    },
    onError: (err) => {
      setSubmittingPlan(null);
      toast.error(err?.response?.data?.error || 'Failed to initiate checkout.');
    },
  });

  const verifyMutation = useMutation({
    mutationFn: (payload) => api.post('/billing/verify-payment', payload).then(r => r.data),
    onSuccess: (data) => {
      updateUser(data.tenant);
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      setSubmittingPlan(null);
      toast.success('Subscription activated successfully!');
    },
    onError: (err) => {
      setSubmittingPlan(null);
      toast.error(err?.response?.data?.error || 'Payment verification failed.');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.post('/billing/cancel').then(r => r.data),
    onSuccess: (data) => {
      updateUser(data.tenant);
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      toast.success('Subscription cancelled. Reverted to Starter plan.');
    },
    onError: (err) => {
      toast.error(err?.response?.data?.error || 'Failed to cancel subscription.');
    },
  });

  const handleRazorpayCheckout = (subData, planId) => {
    if (subData.subscriptionId?.startsWith('sub_mock')) {
      toast.success('Mock Checkout: Simulating payment flow...');
      setTimeout(() => {
        verifyMutation.mutate({
          razorpay_payment_id:      `pay_mock_${Math.random().toString(36).substr(2, 9)}`,
          razorpay_subscription_id: subData.subscriptionId,
          plan_id:                  planId,
        });
      }, 1000);
      return;
    }

    const options = {
      key:             subData.key || 'rzp_test_mock_key',
      subscription_id: subData.subscriptionId,
      name:            'Knotique SaaS',
      description:     `${planId.toUpperCase()} Plan Subscription`,
      image:           'https://knotique.com/logo.png',
      handler: function (response) {
        verifyMutation.mutate({
          razorpay_payment_id:      response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id,
          razorpay_signature:       response.razorpay_signature,
          plan_id:                  planId,
        });
      },
      prefill: {
        name:  user.name,
        email: user.email,
      },
      theme: {
        color: '#193C32',
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.open();
  };

  const handleSelectPlan = (planId) => {
    setSubmittingPlan(planId);
    subscribeMutation.mutate(planId);
  };

  const handleCancelSubscription = () => {
    if (window.confirm('Are you sure you want to cancel your subscription? Your workspace limit will downgrade to Starter.')) {
      cancelMutation.mutate();
    }
  };

  const invoices = invoicesData ?? [];
  const currentPlan = usageData?.plan;
  const subscription = usageData?.subscription;

  if (isUsageLoading) {
    return <Spinner label="Loading billing & subscription details..." />;
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Billing & Subscriptions"
        subtitle="Manage plan payments, invoices, and workspace capacity limits"
      />

      {/* Subscription Summary Card */}
      <div className="bg-[#142F28] text-white rounded-2xl p-6 sm:p-7 border border-[#193C32] shadow-card relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
          <div>
            <span className="text-[11px] uppercase tracking-widest text-[#A8BEA9] font-semibold block mb-1.5">Current Plan</span>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">{currentPlan?.name || 'Starter'}</h2>
            <p className="text-sm text-[#C7D3CA] mt-2 flex items-center gap-2">
              <span>Status:</span>
              <span className="bg-white/10 border border-white/15 text-white capitalize px-2.5 py-0.5 rounded-full text-xs font-medium">
                {subscription?.status || 'active'}
              </span>
            </p>
            {subscription?.status === 'trialing' && (
              <p className="text-xs text-[#F5E9D6] font-medium mt-2">
                Trial ends on {formatDate(subscription?.trial_ends_at)}
              </p>
            )}
          </div>

          <div className="flex gap-3">
            {currentPlan?.id !== 'starter' && (
              <button
                onClick={handleCancelSubscription}
                disabled={cancelMutation.isPending}
                className="bg-[#D97757]/20 hover:bg-[#D97757]/30 text-[#FAE4DC] border border-[#D97757]/40 font-medium px-4 py-2.5 rounded-xl text-xs transition-colors"
              >
                {cancelMutation.isPending ? 'Cancelling…' : 'Cancel Subscription'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Plan Selection Cards */}
      <div className="space-y-4">
        <h3 className="section-title">Available Plans</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {PLANS.map((plan) => {
            const isCurrent = currentPlan?.id === plan.id;
            const isFree = plan.price === 0;
            return (
              <div
                key={plan.id}
                className={`card rounded-2xl flex flex-col justify-between p-6 transition-all duration-200 ${
                  plan.id === 'free_trial'
                    ? 'border-[#78947D] ring-1 ring-[#78947D]/30'
                    : isCurrent
                    ? 'border-[#193C32] ring-2 ring-[#193C32]/15 bg-[#F3F7F3]/40'
                    : 'hover:border-[#78947D]'
                }`}
              >
                <div>
                  {plan.popular ? (
                    <span className="badge bg-[#193C32] text-white text-[10px] font-semibold uppercase tracking-wider mb-3">
                      Best Value
                    </span>
                  ) : plan.id === 'free_trial' ? (
                    <span className="badge bg-[#78947D] text-white text-[10px] font-semibold uppercase tracking-wider mb-3">
                      14 Days Free
                    </span>
                  ) : null}
                  <h4 className="text-lg font-semibold text-[#26332F]">{plan.name}</h4>
                  <p className="text-xs text-[#7A827D] mt-1 leading-relaxed">{plan.description}</p>

                  <div className="mt-4 flex items-baseline">
                    {isFree ? (
                      <>
                        <span className="text-3xl font-semibold text-[#26332F] tabular-nums">₹0</span>
                        <span className="text-[#475E4B] font-semibold text-xs ml-1.5">/ 14 Days Free</span>
                      </>
                    ) : (
                      <>
                        <span className="text-3xl font-semibold text-[#26332F] tabular-nums">₹{plan.price}</span>
                        <span className="text-[#7A827D] text-xs ml-1">/mo</span>
                      </>
                    )}
                  </div>

                  <ul className="mt-6 space-y-2 text-xs text-[#26332F] border-t border-[#F1EFE8] pt-4">
                    {plan.features.map((f, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <IconCheck className="w-3.5 h-3.5 text-[#193C32] mt-0.5 shrink-0" />
                        <span>{f}</span>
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
                      onClick={() => handleSelectPlan(plan.id)}
                      disabled={submittingPlan !== null}
                      className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        plan.popular || plan.id === 'free_trial'
                          ? 'bg-[#193C32] hover:bg-[#142F28] text-white shadow-sm'
                          : 'bg-[#F7F6F1] hover:bg-[#EFECE3] text-[#26332F] border border-[#E9E5DB]'
                      }`}
                    >
                      {submittingPlan === plan.id ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                          Activating…
                        </>
                      ) : plan.id === 'free_trial' ? (
                        'Activate 14-Day Free Trial'
                      ) : (
                        `Upgrade to ${plan.name}`
                      )}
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
        <h3 className="section-title">Payment History</h3>
        <div className="card">
          {isInvoicesLoading ? (
            <Spinner />
          ) : invoices.length === 0 ? (
            <p className="text-center text-[#7A827D] text-sm py-8">No invoice history found.</p>
          ) : (
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Invoice Number</th>
                    <th>Date</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Payment ID</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="font-mono text-xs font-semibold text-[#26332F]">{inv.invoice_number}</td>
                      <td className="text-xs text-[#7A827D]">{formatDate(inv.billing_date)}</td>
                      <td className="font-semibold text-[#26332F] tabular-nums">₹{(inv.amount / 100).toFixed(2)}</td>
                      <td>
                        <span className="badge bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#193C32]" /> Paid
                        </span>
                      </td>
                      <td className="text-xs text-[#7A827D] font-mono">{inv.razorpay_payment_id || 'Mock Payment'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
