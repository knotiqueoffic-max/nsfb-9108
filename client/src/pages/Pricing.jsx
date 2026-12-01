import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../api/index';
import { useAuthStore } from '../store/auth';
import { KnotiqueMark, IconCheck, IconClose } from '../components/UI/Icons';

const PLAN_METADATA = {
  free_trial: {
    description: 'Risk-free 14-day workspace evaluation with no payment card required.',
    highlights: [
      { text: '14-Day workspace trial access', included: true },
      { text: 'Up to 2 workers / crocheters', included: true },
      { text: 'Up to 50 catalog products', included: true },
      { text: '1 active sales platform', included: true },
      { text: 'Production requests & submissions', included: true },
      { text: 'Bulk CSV & Excel exports', included: false },
      { text: 'Automated payouts', included: false },
    ],
  },
  starter: {
    description: 'Essential plan for independent artisans and single-studio operations.',
    highlights: [
      { text: 'Up to 2 workers / crocheters', included: true },
      { text: 'Up to 50 catalog products', included: true },
      { text: '1 active sales platform', included: true },
      { text: 'Production requests & submissions', included: true },
      { text: 'Basic analytics & margin tracking', included: true },
      { text: 'Bulk CSV & Excel exports', included: false },
      { text: 'Automated payouts', included: false },
    ],
  },
  growth: {
    popular: true,
    description: 'Built for growing craft studios, supply vendors, and regional hubs.',
    highlights: [
      { text: 'Up to 10 workers / crocheters', included: true },
      { text: 'Up to 500 catalog products', included: true },
      { text: 'Up to 3 active sales platforms', included: true },
      { text: 'Full analytics, COGS & Excel exports', included: true },
      { text: 'CSV order imports & packing slips', included: true },
      { text: 'Payout automation', included: true },
    ],
  },
  business: {
    description: 'Unlimited capacity for full production lines and large vendor networks.',
    highlights: [
      { text: 'Unlimited workers / crocheters', included: true },
      { text: 'Unlimited catalog products', included: true },
      { text: 'Unlimited sales platforms', included: true },
      { text: 'Full analytics, Excel & packing slips', included: true },
      { text: 'API webhooks & white-label reports', included: true },
      { text: 'Security audit logs', included: true },
    ],
  },
};

const PLAN_ORDER = { free_trial: 0, starter: 1, growth: 2, business: 3 };

function formatInrFromPaise(paise) {
  const rupees = Number(paise || 0) / 100;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: rupees % 1 === 0 ? 0 : 2 })}`;
}

export default function PricingPage({ isPostSignup = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, updateUser } = useAuthStore();
  const qc = useQueryClient();

  const isPostSignupMode =
    isPostSignup || searchParams.get('post_signup') === 'true' || searchParams.get('welcome') === 'true';
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [submittingPlan, setSubmittingPlan] = useState(null);

  const { data: plansData = [], isLoading: plansLoading } = useQuery({
    queryKey: ['billing-plans'],
    queryFn: () => api.get('/billing/plans').then((r) => r.data),
  });

  const { data: usageData, isLoading: isUsageLoading } = useQuery({
    queryKey: ['tenant-usage'],
    queryFn: () => api.get('/tenants/me/usage').then((r) => r.data),
    enabled: !!user,
  });

  const sortedPlans = useMemo(
    () => [...plansData].sort((a, b) => (PLAN_ORDER[a.id] ?? 99) - (PLAN_ORDER[b.id] ?? 99)),
    [plansData]
  );

  const currentPlanId = usageData?.plan?.id || user?.plan_id;
  const isWorkerRole = user?.role === 'worker' || user?.role === 'crocheter';

  const subscribeMutation = useMutation({
    mutationFn: ({ planId, cycle }) =>
      api.post('/billing/subscribe', { plan_id: planId, billing_cycle: cycle }).then((r) => r.data),
    onSuccess: (data, variables) => {
      if (data.isFreeTrial) {
        if (data.tenant) updateUser(data.tenant);
        qc.invalidateQueries({ queryKey: ['tenant-usage'] });
        qc.invalidateQueries({ queryKey: ['billing-me'] });
        qc.invalidateQueries({ queryKey: ['auth-me'] });
        setSubmittingPlan(null);
        toast.success(data.message || '14-Day Free Trial activated!');
        navigate('/');
        return;
      }

      if (data.is_mock || data.subscriptionId?.startsWith('sub_mock_')) {
        toast.success('Non-production mock checkout: Activating subscription...');
        api
          .post('/billing/verify-payment', {
            razorpay_payment_id: `pay_mock_${Date.now()}`,
            razorpay_subscription_id: data.subscriptionId,
            plan_id: variables.planId,
            billing_cycle: variables.cycle,
          })
          .then((res) => {
            if (res.data?.tenant) updateUser(res.data.tenant);
            qc.invalidateQueries({ queryKey: ['tenant-usage'] });
            qc.invalidateQueries({ queryKey: ['billing-me'] });
            qc.invalidateQueries({ queryKey: ['auth-me'] });
            qc.invalidateQueries({ queryKey: ['invoices'] });
            setSubmittingPlan(null);
            toast.success('Plan activated successfully!');
            navigate('/billing');
          })
          .catch((err) => {
            setSubmittingPlan(null);
            toast.error(err?.response?.data?.error || 'Payment verification failed.');
          });
        return;
      }

      setSubmittingPlan(null);
      navigate('/billing');
    },
    onError: (err) => {
      setSubmittingPlan(null);
      toast.error(err?.response?.data?.error || 'Subscription initiation failed.');
    },
  });

  const handleAction = (planId) => {
    if (!user) {
      navigate(`/signup?plan=${planId}`);
      return;
    }

    if (isWorkerRole) {
      toast.error('Worker accounts do not purchase subscriptions.');
      return;
    }

    setSubmittingPlan(planId);
    subscribeMutation.mutate({ planId, cycle: planId === 'free_trial' ? 'monthly' : billingCycle });
  };

  return (
    <div className="min-h-screen bg-[#F7F6F1] py-10 sm:py-14">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between mb-10">
          <Link to="/" className="flex items-center gap-2.5 text-[#26332F]">
            <div className="w-9 h-9 rounded-xl bg-[#142F28] text-[#DCE8DC] flex items-center justify-center">
              <KnotiqueMark className="w-5 h-5" />
            </div>
            <span className="font-semibold text-base tracking-tight">Knotique</span>
          </Link>
          {user ? (
            <Link to="/" className="btn-secondary btn-sm">Back to Dashboard</Link>
          ) : (
            <Link to="/login" className="btn-secondary btn-sm">Sign In</Link>
          )}
        </div>

        {isPostSignupMode && (
          <div className="mb-10 p-6 sm:p-8 rounded-2xl bg-[#142F28] text-white shadow-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-[#DCE8DC] text-[11px] font-semibold uppercase tracking-wider mb-3">
                <span>Step 2 of 2</span>
                <span>•</span>
                <span>Workspace Created</span>
              </div>
              <h2 className="text-2xl font-semibold tracking-tight">
                Welcome to Knotique{user?.name ? `, ${user.name}` : ''}!
              </h2>
              <p className="text-[#C7D3CA] text-sm mt-1.5 max-w-xl leading-relaxed">
                Your <span className="font-semibold underline uppercase">{user?.role || 'Admin'}</span> workspace is ready. Start with the 14-day free trial or pick a plan below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleAction('free_trial')}
              disabled={submittingPlan !== null}
              className="px-5 py-3 rounded-xl bg-white text-[#142F28] hover:bg-[#F7F6F1] font-semibold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              {submittingPlan === 'free_trial' ? 'Activating…' : 'Continue with Free Trial →'}
            </button>
          </div>
        )}

        {isWorkerRole && (
          <div className="mb-8 p-5 rounded-2xl bg-[#FBF6EF] border border-[#C99558]/40 text-[#8F6230] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold text-[#26332F] text-sm">Crocheter / Worker Account Detected</h3>
              <p className="text-xs text-[#8F6230] mt-1">
                Your account belongs to your employer or vendor workspace. You do not need an individual subscription.
              </p>
            </div>
            <Link to="/production-requests" className="btn-primary btn-sm whitespace-nowrap">
              Go to Production Requests →
            </Link>
          </div>
        )}

        <div className="text-center space-y-4 max-w-2xl mx-auto mb-14">
          {user && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30 text-xs font-medium uppercase tracking-wider">
              <span>Account Role: <strong className="font-semibold">{user.role}</strong></span>
            </div>
          )}

          <h1 className="text-3xl sm:text-4xl font-semibold text-[#26332F] tracking-tight">
            Plans built for craft studios of all sizes
          </h1>
          <p className="text-[#7A827D] text-sm leading-relaxed">
            Transparent INR pricing fetched directly from the platform catalog for Owners, Admins, Vendors, and Sub-Vendors.
          </p>

          <div className="tab-group mt-6">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`tab-btn text-xs py-2 px-4 ${billingCycle === 'monthly' ? 'active' : ''}`}
            >
              Billed Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`tab-btn text-xs py-2 px-4 flex items-center gap-1.5 ${billingCycle === 'yearly' ? 'active' : ''}`}
            >
              <span>Billed Yearly</span>
              <span className="text-[10px] bg-[#DCE8DC] text-[#193C32] px-2 py-0.5 rounded-full font-semibold">
                Save 33%
              </span>
            </button>
          </div>
        </div>

        {plansLoading || (user && isUsageLoading) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch mb-20 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-2xl p-7 border border-[#E9E5DB] h-96" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch mb-20">
            {sortedPlans.map((plan) => {
              const meta = PLAN_METADATA[plan.id] || { description: '', highlights: [] };
              const isFree = plan.price_monthly === 0;
              const cyclePaise = billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly;
              const isCurrent = currentPlanId === plan.id;

              return (
                <div
                  key={plan.id}
                  className={`bg-white rounded-2xl p-6 border flex flex-col justify-between relative shadow-card transition-all duration-200 hover:shadow-card-hover ${
                    plan.id === 'free_trial'
                      ? 'border-[#78947D] ring-1 ring-[#78947D]/30'
                      : meta.popular
                        ? 'border-[#193C32] ring-2 ring-[#193C32]/15'
                        : 'border-[#E9E5DB]'
                  }`}
                >
                  {meta.popular ? (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#193C32] text-white text-[10px] font-semibold px-3 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                      Most Popular
                    </span>
                  ) : plan.id === 'free_trial' ? (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#78947D] text-white text-[10px] font-semibold px-3 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                      14 Days Free
                    </span>
                  ) : null}

                  <div>
                    <h3 className="text-lg font-semibold text-[#26332F]">{plan.name}</h3>
                    <p className="text-[#7A827D] text-xs mt-1.5 leading-relaxed min-h-[36px]">
                      {meta.description}
                    </p>

                    <div className="mt-5 flex items-baseline">
                      <span className="text-3xl font-semibold text-[#26332F] tabular-nums">
                        {formatInrFromPaise(cyclePaise)}
                      </span>
                      <span className="text-[#7A827D] text-xs ml-1.5">
                        {isFree ? '/ 14 Days Free' : billingCycle === 'yearly' ? '/year' : '/mo'}
                      </span>
                    </div>

                    {isFree ? (
                      <p className="text-[11px] text-[#475E4B] font-medium mt-1">
                        No card needed · 14-day trial window
                      </p>
                    ) : billingCycle === 'yearly' ? (
                      <p className="text-[11px] text-[#475E4B] font-medium mt-1 tabular-nums">
                        Billed {formatInrFromPaise(plan.price_yearly)} annually (₹
                        {Math.round(plan.price_yearly / 100 / 12).toLocaleString('en-IN')}/mo equiv.)
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#7A827D] font-medium mt-1">
                        Standard monthly billing
                      </p>
                    )}

                    <ul className="mt-6 space-y-2.5 border-t border-[#F1EFE8] pt-5">
                      {meta.highlights.map((f, i) => (
                        <li
                          key={i}
                          className={`flex items-start gap-2.5 text-xs ${
                            f.included ? 'text-[#26332F]' : 'text-[#969D98] line-through'
                          }`}
                        >
                          <span className={`mt-0.5 shrink-0 ${f.included ? 'text-[#193C32]' : 'text-[#D5D0C4]'}`}>
                            {f.included ? <IconCheck className="w-3.5 h-3.5" /> : <IconClose className="w-3.5 h-3.5" />}
                          </span>
                          <span>{f.text}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-6 pt-3">
                    {isCurrent ? (
                      <span className="w-full text-center py-2.5 text-[#193C32] bg-[#DCE8DC]/60 border border-[#78947D]/35 text-xs font-semibold rounded-xl block">
                        Your Current Plan
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAction(plan.id)}
                        disabled={submittingPlan !== null || isWorkerRole}
                        className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          meta.popular || plan.id === 'free_trial'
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
                          user ? 'Activate 14-Day Free Trial' : 'Start 14-Day Free Trial'
                        ) : (
                          `Choose ${plan.name}`
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="max-w-3xl mx-auto space-y-6">
          <h2 className="text-2xl font-semibold text-center text-[#26332F] mb-8 tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              {
                q: 'Do Admins, Vendors, and Sub-Vendors get the same plans?',
                a: 'Yes! All workspace accounts enjoy unified plan tiers and clear resource limits.',
              },
              {
                q: 'Can I cancel my subscription anytime?',
                a: 'Yes, you can cancel anytime from Billing & Plan and revert cleanly to Starter.',
              },
              {
                q: 'Do workers / crocheters pay for a subscription?',
                a: 'No. Crocheters and production workers join their studio workspace without a subscription.',
              },
              {
                q: 'How is data separation handled across organizations?',
                a: 'Knotique enforces strict database tenant isolation across users, orders, bids, and financials.',
              },
            ].map((faq, i) => (
              <div key={i} className="card p-5">
                <h4 className="font-semibold text-[#26332F] text-sm">{faq.q}</h4>
                <p className="text-[#7A827D] text-xs mt-2 leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
