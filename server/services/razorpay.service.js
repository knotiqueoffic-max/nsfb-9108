const Razorpay = require('razorpay');
const crypto = require('crypto');
const db = require('../db/database');

const KEY_ID = process.env.RAZORPAY_KEY_ID;
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || 'knotique_webhook_secret';

let razorpay = null;

// Determine if we are in mock mode (evaluating or dev without keys)
const isMockMode = !KEY_ID || !KEY_SECRET;

if (!isMockMode) {
  razorpay = new Razorpay({
    key_id:     KEY_ID,
    key_secret: KEY_SECRET,
  });
  console.log('💳 Razorpay initialized in LIVE/TEST mode.');
} else {
  console.warn('⚠️ Razorpay environment variables (RAZORPAY_KEY_ID/KEY_SECRET) missing. Running in MOCK Mode.');
}

/**
 * Creates or retrieves a customer in Razorpay for a tenant.
 */
async function createCustomer(tenantId, name, email) {
  const tenant = await db('tenants').where('id', tenantId).first();
  if (!tenant) throw new Error('Tenant not found');

  if (tenant.razorpay_customer_id) {
    return tenant.razorpay_customer_id;
  }

  let customerId;

  if (isMockMode) {
    customerId = `cust_mock_${crypto.randomBytes(5).toString('hex')}`;
  } else {
    try {
      const response = await razorpay.customers.create({
        name,
        email,
        fail_existing: 0,
      });
      customerId = response.id;
    } catch (err) {
      console.error('Razorpay Customer Error:', err);
      customerId = `cust_fallback_${crypto.randomBytes(5).toString('hex')}`;
    }
  }

  await db('tenants').where('id', tenantId).update({ razorpay_customer_id: customerId });
  return customerId;
}

/**
 * Generates/creates a subscription for a tenant.
 * planId can be 'starter' | 'growth' | 'business'
 * billingCycle can be 'monthly' | 'yearly'
 */
async function createSubscription(tenantId, planId, billingCycle = 'monthly') {
  const tenant = await db('tenants').where('id', tenantId).first();
  if (!tenant) throw new Error('Tenant not found');

  const plan = await db('plans').where('id', planId).first();
  if (!plan) throw new Error('Plan not found');

  const cycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const amountPaise = cycle === 'yearly' ? plan.price_yearly : plan.price_monthly;

  // Ensure customer exists
  const owner = await db('users').where('id', tenant.owner_id).first();
  const customerId = await createCustomer(tenantId, owner?.name || tenant.name, owner?.email);

  let subscriptionId;
  let shortUrl = '';

  if (isMockMode) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Payment gateway credentials are missing in production environment.');
    }
    subscriptionId = `sub_mock_${crypto.randomBytes(6).toString('hex')}`;
    shortUrl = `https://mock.razorpay.com/subscription/${subscriptionId}`;
  } else {
    let razorpayPlanId =
      process.env[`RAZORPAY_PLAN_${planId.toUpperCase()}_${cycle.toUpperCase()}`] ||
      (cycle === 'monthly' ? process.env[`RAZORPAY_PLAN_${planId.toUpperCase()}`] : null);

    if (!razorpayPlanId) {
      const rpPlan = await razorpay.plans.create({
        period: cycle,
        interval: 1,
        item: {
          name: `${plan.name} (${cycle}) Subscription`,
          amount: amountPaise,
          currency: 'INR',
        },
      });
      razorpayPlanId = rpPlan.id;
    }

    const rpSub = await razorpay.subscriptions.create({
      plan_id: razorpayPlanId,
      customer_id: customerId,
      total_count: cycle === 'yearly' ? 5 : 12,
      quantity: 1,
      customer_notify: 1,
    });
    subscriptionId = rpSub.id;
    shortUrl = rpSub.short_url || '';
  }

  // Store initiated subscription ID only; never upgrade plan_id before payment verification.
  await db('tenants').where('id', tenantId).update({
    razorpay_subscription_id: subscriptionId,
    updated_at: db.fn.now(),
  });

  return {
    subscriptionId,
    shortUrl,
    amountPaise,
    currency: 'INR',
    billingCycle: cycle,
    isMock: isMockMode,
  };
}

/**
 * Fetches live subscription billing period dates from Razorpay when configured.
 */
async function fetchSubscriptionDetails(subscriptionId) {
  if (!subscriptionId || isMockMode || String(subscriptionId).startsWith('sub_mock')) {
    return { current_start: null, current_end: null, status: null };
  }
  try {
    const sub = await razorpay.subscriptions.fetch(subscriptionId);
    return {
      current_start: sub?.current_start ? new Date(sub.current_start * 1000).toISOString() : null,
      current_end: sub?.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
      status: sub?.status || null,
    };
  } catch (err) {
    console.error('Failed to fetch Razorpay subscription details:', err);
    return { current_start: null, current_end: null, status: null };
  }
}

/**
 * Cancel an active subscription in Razorpay.
 */
async function cancelSubscription(subscriptionId) {
  if (!subscriptionId) return { status: 'cancelled' };
  if (isMockMode || String(subscriptionId).startsWith('sub_mock')) {
    if (process.env.NODE_ENV === 'production' && String(subscriptionId).startsWith('sub_mock')) {
      throw new Error('Mock subscriptions cannot exist in production.');
    }
    return { status: 'cancelled' };
  }

  try {
    const response = await razorpay.subscriptions.cancel(subscriptionId, false);
    return response;
  } catch (err) {
    console.error('Razorpay Subscription Cancel Error:', err);
    throw err;
  }
}

/**
 * Validate webhook signature from Razorpay.
 */
function validateWebhookSignature(signature, body) {
  if (isMockMode && process.env.NODE_ENV !== 'production') return true;
  if (!signature || !WEBHOOK_SECRET) return false;
  const expectedSignature = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(JSON.stringify(body))
    .digest('hex');
  const sigBuf = Buffer.from(String(signature));
  const expBuf = Buffer.from(expectedSignature);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

module.exports = {
  createCustomer,
  createSubscription,
  fetchSubscriptionDetails,
  cancelSubscription,
  validateWebhookSignature,
  isMockMode,
};
