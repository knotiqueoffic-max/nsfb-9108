import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../api/index';
import { useAuthStore } from '../store/auth';
import { KnotiqueMark, IconCheck, IconClose } from '../components/UI/Icons';

const PLANS = [
  {
    id: 'free_trial',
    name: '14-Day Free Trial',
    price_monthly: 0,
    price_yearly: 0,
    badge: '14 Days Free',
    description: 'Risk-free full access to all Knotique tools. Start creating right away.',
    features: [
      { text: '14-Day full platform access', included: true },
      { text: 'Up to 2 workers / crocheters', included: true },
      { text: 'Up to 50 products & materials', included: true },
      { text: '1 sales platform link', included: true },
      { text: 'Production requests & bidding', included: true },
      { text: 'Worker photo/video submissions', included: true },
      { text: 'Manual orders log & basic reports', included: true },
      { text: 'No credit card required', included: true },
      { text: 'Bulk CSV imports & exports', included: false },
      { text: 'Automated piece-rate payouts', included: false },
      { text: 'Packing slip PDF generation', included: false },
    ],
  },
  {
    id: 'starter',
    name: 'Starter',
    price_monthly: 499,
    price_yearly: 399,
    description: 'Perfect for independent artisans and single-workshop operations.',
    features: [
      { text: 'Up to 2 workers / crocheters', included: true },
      { text: 'Up to 50 products & materials', included: true },
      { text: '1 sales platform link', included: true },
      { text: 'Production requests & bidding', included: true },
      { text: 'Worker photo/video submissions', included: true },
      { text: 'Basic reports & margin tracking', included: true },
      { text: 'Manual orders log', included: true },
      { text: 'Low stock alerts', included: false },
      { text: 'Bulk CSV imports & exports', included: false },
      { text: 'Automated piece-rate payouts', included: false },
      { text: 'Packing slip PDF generation', included: false },
    ],
  },
  {
    id: 'growth',
    name: 'Growth',
    price_monthly: 1499,
    price_yearly: 1199,
    description: 'Best for growing craft studios, expanding supply vendors, and regional hubs.',
    features: [
      { text: 'Up to 10 workers / crocheters', included: true },
      { text: 'Up to 500 products & materials', included: true },
      { text: 'Up to 3 sales platforms', included: true },
      { text: 'Production requests & bidding', included: true },
      { text: 'Worker photo/video submissions', included: true },
      { text: 'Full reports, COGS & analytics', included: true },
      { text: 'CSV order imports', included: true },
      { text: 'Automated piece-rate payouts', included: true },
      { text: 'Low stock alerts', included: true },
      { text: 'Packing slip PDF generation', included: false },
    ],
    popular: true,
  },
  {
    id: 'business',
    name: 'Business',
    price_monthly: 3499,
    price_yearly: 2799,
    description: 'Unlimited capacity for full production lines, large vendor networks, and brands.',
    features: [
      { text: 'Unlimited workers / crocheters', included: true },
      { text: 'Unlimited products & materials', included: true },
      { text: 'Unlimited sales platforms', included: true },
      { text: 'Production requests & bidding', included: true },
      { text: 'Worker photo/video submissions', included: true },
      { text: 'Full reports, analytics & Excel exports', included: true },
      { text: 'CSV order imports', included: true },
      { text: 'Automated piece-rate payouts', included: true },
      { text: 'Low stock alerts', included: true },
      { text: 'Packing slip PDF generation', included: true },
    ],
  },
];

export default function PricingPage({ isPostSignup = false }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, updateUser } = useAuthStore();
  const qc = useQueryClient();

  const isPostSignupMode = isPostSignup || searchParams.get('post_signup') === 'true' || searchParams.get('welcome') === 'true';
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [submittingPlan, setSubmittingPlan] = useState(null);

  const { data: usageData, isLoading: isUsageLoading } = useQuery({
    queryKey: ['tenant-usage'],
    queryFn: () => api.get('/tenants/me/usage').then((r) => r.data),
    enabled: !!user,
  });

  const currentPlanId = usageData?.plan?.id || user?.plan_id;
  const isWorkerRole = user?.role === 'worker' || user?.role === 'crocheter';

  const subscribeMutation = useMutation({
    mutationFn: (planId) => api.post('/billing/subscribe', { plan_id: planId }).then((r) => r.data),
    onSuccess: (data, planId) => {
      if (data.isFreeTrial) {
        if (data.tenant) updateUser(data.tenant);
        qc.invalidateQueries({ queryKey: ['tenant-usage'] });
        setSubmittingPlan(null);
        toast.success(data.message || '14-Day Free Trial activated! Welcome aboard.');
        navigate('/');
        return;
      }

      toast.success('Simulating subscription checkout...');
      setTimeout(() => {
        api
          .post('/billing/verify-payment', {
            razorpay_payment_id: `pay_mock_${Math.random().toString(36).substring(2, 11)}`,
            razorpay_subscription_id: data.subscriptionId || `sub_mock_${Date.now()}`,
            plan_id: planId,
          })
          .then((res) => {
            if (res.data?.tenant) updateUser(res.data.tenant);
            qc.invalidateQueries({ queryKey: ['tenant-usage'] });
            setSubmittingPlan(null);
            toast.success('Plan activated successfully!');
            navigate('/billing');
          })
          .catch((err) => {
            setSubmittingPlan(null);
            toast.error(err?.response?.data?.error || 'Payment verification failed.');
          });
      }, 1000);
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
      toast.error('Worker accounts are managed by your administrator and do not require a subscription.');
      return;
    }

    setSubmittingPlan(planId);
    subscribeMutation.mutate(planId);
  };

  return (
    <div className="min-h-screen bg-[#F7F6F1] py-10 sm:py-14">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Top bar */}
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

        {/* Post-Signup Welcome Banner */}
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
                Your <span className="font-semibold underline uppercase">{user?.role || 'Admin'}</span> workspace is now initialized. Every account starts with a 14-day free trial on us, or you can select a plan below.
              </p>
            </div>
            <button
              onClick={() => handleAction('free_trial')}
              disabled={submittingPlan !== null}
              className="px-5 py-3 rounded-xl bg-white text-[#142F28] hover:bg-[#F7F6F1] font-semibold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              {submittingPlan === 'free_trial' ? 'Activating…' : 'Continue with Free Trial →'}
            </button>
          </div>
        )}

        {/* Worker Notice Banner */}
        {isWorkerRole && (
          <div className="mb-8 p-5 rounded-2xl bg-[#FBF6EF] border border-[#C99558]/40 text-[#8F6230] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold text-[#26332F] text-sm">Crocheter / Worker Account Detected</h3>
              <p className="text-xs text-[#8F6230] mt-1">
                Your account is linked to your employer or contracting vendor workspace. You do not need to purchase or manage a subscription.
              </p>
            </div>
            <Link to="/production-requests" className="btn-primary btn-sm whitespace-nowrap">
              Go to Production Requests →
            </Link>
          </div>
        )}

        {/* Header & Role Badge */}
        <div className="text-center space-y-4 max-w-2xl mx-auto mb-14">
          {user && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30 text-xs font-medium uppercase tracking-wider">
              <span>Account Role: <strong className="font-semibold">{user.role}</strong></span>
              <span>•</span>
              <span>Permanent</span>
            </div>
          )}

          <h1 className="text-3xl sm:text-4xl font-semibold text-[#26332F] tracking-tight">
            Plans built for workshops of all sizes
          </h1>
          <p className="text-[#7A827D] text-sm leading-relaxed">
            Transparent pricing for Admins, Vendors, and Sub-Vendors. Choose the plan that fits your production scale. All plans include our 14-day free trial.
          </p>

          {/* Monthly / Yearly Billing Toggle */}
          <div className="tab-group mt-6">
            <button
              onClick={() => setBillingCycle('monthly')}
              className={`tab-btn text-xs py-2 px-4 ${billingCycle === 'monthly' ? 'active' : ''}`}
            >
              Billed Monthly
            </button>
            <button
              onClick={() => setBillingCycle('yearly')}
              className={`tab-btn text-xs py-2 px-4 flex items-center gap-1.5 ${billingCycle === 'yearly' ? 'active' : ''}`}
            >
              <span>Billed Yearly</span>
              <span className="text-[10px] bg-[#DCE8DC] text-[#193C32] px-2 py-0.5 rounded-full font-semibold">
                Save 20%
              </span>
            </button>
          </div>
        </div>

        {/* Pricing Cards Grid */}
        {user && isUsageLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch mb-20 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-2xl p-7 border border-[#E9E5DB] h-96 flex flex-col justify-between">
                <div>
                  <div className="h-6 w-24 bg-[#EFECE3] rounded-md mb-2"></div>
                  <div className="h-4 w-40 bg-[#F7F6F1] rounded-md mb-6"></div>
                  <div className="h-10 w-28 bg-[#EFECE3] rounded-md mb-6"></div>
                  <div className="space-y-3">
                    <div className="h-3 w-full bg-[#F7F6F1] rounded"></div>
                    <div className="h-3 w-5/6 bg-[#F7F6F1] rounded"></div>
                    <div className="h-3 w-4/6 bg-[#F7F6F1] rounded"></div>
                  </div>
                </div>
                <div className="h-10 w-full bg-[#EFECE3] rounded-xl"></div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch mb-20">
            {PLANS.map((plan) => {
              const isFree = plan.price_monthly === 0;
              const price = billingCycle === 'monthly' ? plan.price_monthly : plan.price_yearly;
              const isCurrent = currentPlanId === plan.id;

              return (
                <div
                  key={plan.id}
                  className={`bg-white rounded-2xl p-6 border flex flex-col justify-between relative shadow-card transition-all duration-200 hover:shadow-card-hover ${
                    plan.id === 'free_trial'
                      ? 'border-[#78947D] ring-1 ring-[#78947D]/30'
                      : plan.popular
                      ? 'border-[#193C32] ring-2 ring-[#193C32]/15'
                      : 'border-[#E9E5DB]'
                  }`}
                >
                  {plan.popular ? (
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
                      {plan.description}
                    </p>

                    <div className="mt-5 flex items-baseline">
                      {isFree ? (
                        <>
                          <span className="text-3xl font-semibold text-[#26332F] tabular-nums">₹0</span>
                          <span className="text-[#475E4B] font-semibold text-xs ml-2">/ 14 Days Free</span>
                        </>
                      ) : (
                        <>
                          <span className="text-3xl font-semibold text-[#26332F] tabular-nums">₹{price}</span>
                          <span className="text-[#7A827D] text-xs ml-1.5">/mo</span>
                        </>
                      )}
                    </div>
                    {isFree ? (
                      <p className="text-[11px] text-[#475E4B] font-medium mt-1">
                        Requires only sign in · No card needed
                      </p>
                    ) : billingCycle === 'yearly' ? (
                      <p className="text-[11px] text-[#7A827D] font-medium mt-1 tabular-nums">
                        Billed ₹{price * 12} annually
                      </p>
                    ) : (
                      <p className="text-[11px] text-[#7A827D] font-medium mt-1">
                        Standard monthly billing
                      </p>
                    )}

                    <ul className="mt-6 space-y-2.5 border-t border-[#F1EFE8] pt-5">
                      {plan.features.map((f, i) => (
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
                        onClick={() => handleAction(plan.id)}
                        disabled={submittingPlan !== null || isWorkerRole}
                        className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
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

        {/* FAQs */}
        <div className="max-w-3xl mx-auto space-y-6">
          <h2 className="text-2xl font-semibold text-center text-[#26332F] mb-8 tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              {
                q: 'Do Admins, Vendors, and Sub-Vendors get the same plans?',
                a: 'Yes! All workspace accounts (Admin, Vendor, Sub-Vendor) enjoy the exact same unified subscription tiers and pricing models.',
              },
              {
                q: 'Can I cancel my subscription anytime?',
                a: 'Yes, you can cancel your subscription at any time directly from the Billing tab. Your limits will remain active until the end of your billing cycle.',
              },
              {
                q: 'Do workers / crocheters pay for a subscription?',
                a: 'No. Crocheters and production workers are invited by their Admins, Vendors, or Sub-Vendors and never need to pay for a subscription.',
              },
              {
                q: 'How is data separation handled across organizations?',
                a: 'Knotique enforces strict database tenant isolation. Your orders, bids, worker payouts, and materials remain 100% private and protected.',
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
