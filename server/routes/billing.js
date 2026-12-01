const router = require('express').Router();
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const db = require('../db/database');
const { authenticate, requireTenant, planSubscriberOnly } = require('../middleware/auth');
const {
  createSubscription,
  cancelSubscription,
  validateWebhookSignature,
  fetchSubscriptionDetails,
  isMockMode,
} = require('../services/razorpay.service');
const { logAuditEvent } = require('../services/audit.service');

const PLAN_ORDER = { free_trial: 0, starter: 1, growth: 2, business: 3 };

function safeParseFeatures(features) {
  if (Array.isArray(features)) return features;
  if (!features) return [];
  try {
    return JSON.parse(features);
  } catch {
    return [];
  }
}

// ─── Webhook (Public; does not use authenticate middleware) ──────────────────
router.post('/webhook', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  if (!signature) {
    return res.status(400).json({ error: 'Signature header missing' });
  }

  const isValid = validateWebhookSignature(signature, req.body);
  if (!isValid) {
    return res.status(400).json({ error: 'Invalid signature' });
  }

  const event = req.body.event;
  const payload = req.body.payload;

  try {
    if (event && event.startsWith('subscription.')) {
      const subObj = payload?.subscription?.entity;
      const subId = subObj?.id;

      // Find tenant associated with subscription ID
      const tenant = subId ? await db('tenants').where('razorpay_subscription_id', subId).first() : null;
      if (tenant) {
        let status = 'active';
        if (event === 'subscription.charged') status = 'active';
        if (event === 'subscription.pending') status = 'past_due';
        if (event === 'subscription.halted')  status = 'locked';
        if (event === 'subscription.cancelled') status = 'canceled';

        const updateFields = {
          subscription_status: status,
          updated_at: db.fn.now(),
        };
        if (subObj.current_start) {
          updateFields.current_period_start = new Date(subObj.current_start * 1000).toISOString();
        }
        if (subObj.current_end) {
          updateFields.current_period_end = new Date(subObj.current_end * 1000).toISOString();
        }

        await db('tenants').where('id', tenant.id).update(updateFields);

        // Insert an invoice if charged
        if (event === 'subscription.charged') {
          const invCount = await db('invoices').count('id as count').first();
          const nextInvNum = `INV-${new Date().getFullYear()}-${String(parseInt(invCount.count, 10) + 1).padStart(4, '0')}`;

          await db('invoices').insert({
            tenant_id:           tenant.id,
            plan_id:             tenant.plan_id,
            billing_cycle:       tenant.billing_cycle || 'monthly',
            is_mock:             false,
            invoice_number:      nextInvNum,
            amount:              subObj.amount || 149900,
            currency:            subObj.currency || 'INR',
            status:              'paid',
            razorpay_payment_id: payload.payment?.entity?.id || null,
          });
        }
      }
    }
    res.json({ status: 'ok' });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// ─── GET /api/billing/plans — list all available plans (Public) ─────────────
router.get('/plans', async (req, res) => {
  const plans = await db('plans').where('is_active', true);
  const sorted = [...plans].sort((a, b) => (PLAN_ORDER[a.id] ?? 99) - (PLAN_ORDER[b.id] ?? 99));
  res.json(
    sorted.map((p) => ({
      ...p,
      features_list: safeParseFeatures(p.features),
    }))
  );
});

// All other endpoints require user authentication
router.use(authenticate);
router.use(requireTenant);

// ─── GET /api/billing/invoices — payment history ──────────────────────────────
router.get('/invoices', planSubscriberOnly, async (req, res) => {
  const invoices = await db('invoices as i')
    .leftJoin('plans as p', 'i.plan_id', 'p.id')
    .where('i.tenant_id', req.tenant_id)
    .select('i.*', 'p.name as plan_name')
    .orderBy('i.billing_date', 'desc')
    .orderBy('i.id', 'desc');
  res.json(invoices);
});

// ─── GET /api/billing/invoices/:id/download — download PDF invoice receipt ────
router.get('/invoices/:id/download', planSubscriberOnly, async (req, res) => {
  const invoice = await db('invoices as i')
    .leftJoin('plans as p', 'i.plan_id', 'p.id')
    .leftJoin('tenants as t', 'i.tenant_id', 't.id')
    .where('i.id', req.params.id)
    .where('i.tenant_id', req.tenant_id)
    .select('i.*', 'p.name as plan_name', 't.name as tenant_name', 't.slug as tenant_slug')
    .first();

  if (!invoice) {
    return res.status(404).json({ error: 'Invoice not found' });
  }

  const amountRupees = ((Number(invoice.amount || 0)) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.invoice_number}.pdf"`);
  doc.pipe(res);

  doc.fontSize(20).fillColor('#193C32').text('KNOTIQUE BUSINESS MANAGER', { align: 'left' });
  doc.fontSize(10).fillColor('#7A827D').text('Subscription Billing Receipt', { align: 'left' });
  doc.moveDown(0.75);

  if (invoice.is_mock) {
    doc
      .fontSize(10)
      .fillColor('#D97757')
      .text('TEST / DEMO RECEIPT — Simulated payment generated in non-production mock billing mode.');
    doc.moveDown(0.75);
  }

  doc.fontSize(12).fillColor('#26332F').text(`Invoice Number: ${invoice.invoice_number}`);
  doc.fontSize(10).fillColor('#26332F').text(`Workspace: ${invoice.tenant_name || 'Organization'}`);
  doc.text(`Billing Date: ${invoice.billing_date ? new Date(invoice.billing_date).toLocaleDateString('en-IN') : 'N/A'}`);
  doc.text(`Plan: ${invoice.plan_name || invoice.plan_id || 'Subscription'} (${invoice.billing_cycle || 'monthly'})`);
  doc.text(`Status: ${String(invoice.status || 'paid').toUpperCase()}`);
  doc.text(`Amount: Rs. ${amountRupees} (${invoice.currency || 'INR'})`);
  doc.text(`Payment Reference: ${invoice.razorpay_payment_id || 'Unavailable'}`);

  doc.moveDown(1.5);
  doc.fontSize(9).fillColor('#7A827D').text('Thank you for building with Knotique Business Manager.');
  doc.end();
});

// ─── POST /api/billing/subscribe ──────────────────────────────────────────────
router.post('/subscribe', planSubscriberOnly, async (req, res) => {
  const { plan_id, billing_cycle = 'monthly' } = req.body;
  if (!plan_id) return res.status(400).json({ error: 'plan_id is required' });

  const plan = await db('plans').where({ id: plan_id, is_active: true }).first();
  if (!plan && plan_id !== 'free') {
    return res.status(404).json({ error: 'Selected plan does not exist or is inactive.' });
  }

  // Handle Free 14-Day Trial: No payment gateway required
  if (plan_id === 'free_trial' || plan_id === 'free') {
    try {
      const nowIso = new Date().toISOString();
      const trialEndsAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
      await db('tenants').where('id', req.tenant_id).update({
        plan_id:                  'free_trial',
        subscription_status:      'trialing',
        trial_ends_at:            trialEndsAt,
        plan_activated_at:        nowIso,
        billing_cycle:            null,
        current_period_start:     null,
        current_period_end:       null,
        razorpay_subscription_id: null,
        updated_at:               db.fn.now(),
      });

      const updatedTenant = await db('tenants').where('id', req.tenant_id).first();

      await logAuditEvent({
        tenant_id: req.tenant_id,
        user_id: req.user.id,
        action: 'TRIAL_ACTIVATED',
        target_type: 'tenants',
        target_id: req.tenant_id,
        ip_address: req.ip,
      });

      return res.json({
        status:      'success',
        isFreeTrial: true,
        tenant:      updatedTenant,
        message:     'Your 14-Day Free Trial has been activated successfully! Enjoy full access.',
      });
    } catch (err) {
      console.error('Free trial activation error:', err);
      return res.status(500).json({ error: 'Failed to activate free trial.' });
    }
  }

  const cycle = billing_cycle === 'yearly' ? 'yearly' : 'monthly';

  try {
    const subResult = await createSubscription(req.tenant_id, plan_id, cycle);

    await logAuditEvent({
      tenant_id: req.tenant_id,
      user_id: req.user.id,
      action: 'SUBSCRIPTION_INITIALIZED',
      target_type: 'tenants',
      target_id: req.tenant_id,
      ip_address: req.ip,
      details: { plan_id, billing_cycle: cycle, subscriptionId: subResult.subscriptionId, is_mock: subResult.isMock },
    });

    res.json({
      subscriptionId: subResult.subscriptionId,
      shortUrl: subResult.shortUrl,
      amount: subResult.amountPaise,
      currency: subResult.currency,
      billing_cycle: subResult.billingCycle,
      is_mock: subResult.isMock,
      key: process.env.RAZORPAY_KEY_ID || null,
      message: 'Subscription initialized successfully.',
    });
  } catch (err) {
    console.error('Subscribe endpoint error:', err);
    res.status(500).json({ error: err.message || 'Failed to initiate subscription.' });
  }
});

// ─── POST /api/billing/verify-payment ─────────────────────────────────────────
router.post('/verify-payment', planSubscriberOnly, async (req, res) => {
  const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature, plan_id, billing_cycle = 'monthly' } = req.body;

  if (!plan_id) {
    return res.status(400).json({ error: 'plan_id is required for payment verification' });
  }

  const plan = await db('plans').where({ id: plan_id, is_active: true }).first();
  if (!plan || plan.id === 'free_trial') {
    return res.status(400).json({ error: 'Valid paid plan is required for payment verification' });
  }

  const tenant = await db('tenants').where('id', req.tenant_id).first();
  if (!tenant) {
    return res.status(404).json({ error: 'Tenant not found' });
  }

  const cycle = billing_cycle === 'yearly' ? 'yearly' : 'monthly';
  const allowMockVerification = isMockMode && process.env.NODE_ENV !== 'production';

  if (!allowMockVerification) {
    if (!razorpay_payment_id || !razorpay_subscription_id || !razorpay_signature) {
      return res.status(400).json({ error: 'Missing required payment verification credentials.' });
    }
    if (!tenant.razorpay_subscription_id || razorpay_subscription_id !== tenant.razorpay_subscription_id) {
      return res.status(400).json({ error: 'Subscription ID does not match the initiated subscription.' });
    }
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return res.status(500).json({ error: 'Payment verification secret is not configured.' });
    }
    const generatedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${razorpay_payment_id}|${razorpay_subscription_id}`)
      .digest('hex');

    const sigBuf = Buffer.from(String(razorpay_signature));
    const genBuf = Buffer.from(generatedSignature);
    if (sigBuf.length !== genBuf.length || !crypto.timingSafeEqual(sigBuf, genBuf)) {
      return res.status(400).json({ error: 'Invalid payment signature. Verification failed.' });
    }
  } else {
    // Non-production mock mode still requires matching server-initiated mock subscription ID
    if (
      !razorpay_subscription_id ||
      !String(razorpay_subscription_id).startsWith('sub_mock_') ||
      !tenant.razorpay_subscription_id ||
      razorpay_subscription_id !== tenant.razorpay_subscription_id
    ) {
      return res.status(400).json({
        error: 'Mock payment verification requires a matching server-initiated mock subscription ID.',
      });
    }
  }

  const periodDetails = allowMockVerification
    ? { current_start: null, current_end: null }
    : await fetchSubscriptionDetails(razorpay_subscription_id);

  const authoritativeAmount = cycle === 'yearly' ? plan.price_yearly : plan.price_monthly;
  const nowIso = new Date().toISOString();

  const { updatedTenant, createdInvoice } = await db.transaction(async (trx) => {
    await trx('tenants').where('id', req.tenant_id).update({
      subscription_status:  'active',
      plan_id:              plan.id,
      billing_cycle:        cycle,
      plan_activated_at:    nowIso,
      current_period_start: periodDetails.current_start,
      current_period_end:   periodDetails.current_end,
      trial_ends_at:        null,
      updated_at:           trx.fn.now(),
    });

    const invCount = await trx('invoices').count('id as count').first();
    const nextInvNum = `INV-${new Date().getFullYear()}-${String(parseInt(invCount.count, 10) + 1).padStart(4, '0')}`;

    const [invId] = await trx('invoices').insert({
      tenant_id:           req.tenant_id,
      plan_id:             plan.id,
      billing_cycle:       cycle,
      is_mock:             allowMockVerification,
      invoice_number:      nextInvNum,
      amount:              authoritativeAmount,
      currency:            'INR',
      status:              'paid',
      razorpay_payment_id: razorpay_payment_id || `pay_mock_${crypto.randomBytes(6).toString('hex')}`,
      razorpay_signature:  razorpay_signature || null,
    }).returning('id');

    const resolvedInvId = typeof invId === 'object' ? invId.id : invId;
    const tRow = await trx('tenants').where('id', req.tenant_id).first();
    const invRow = await trx('invoices').where('id', resolvedInvId).first();
    return { updatedTenant: tRow, createdInvoice: invRow };
  });

  await logAuditEvent({
    tenant_id: req.tenant_id,
    user_id: req.user.id,
    action: 'SUBSCRIPTION_VERIFIED_PAID',
    target_type: 'tenants',
    target_id: req.tenant_id,
    ip_address: req.ip,
    details: {
      plan_id: plan.id,
      billing_cycle: cycle,
      amount: authoritativeAmount,
      invoice_number: createdInvoice.invoice_number,
      is_mock: allowMockVerification,
    },
  });

  res.json({
    status: 'success',
    tenant: updatedTenant,
    invoice: createdInvoice,
    is_mock: allowMockVerification,
    message: allowMockVerification
      ? 'Mock subscription verified and activated (non-production mode).'
      : 'Subscription activated and verified successfully!',
  });
});

// ─── POST /api/billing/cancel ─────────────────────────────────────────────────
router.post('/cancel', planSubscriberOnly, async (req, res) => {
  try {
    const tenant = await db('tenants').where('id', req.tenant_id).first();
    const canCancel =
      tenant &&
      (tenant.razorpay_subscription_id || ['active', 'trialing', 'past_due'].includes(tenant.subscription_status));
    if (!canCancel) {
      return res.status(400).json({ error: 'No active or trialing subscription to cancel.' });
    }

    if (tenant.razorpay_subscription_id) {
      await cancelSubscription(tenant.razorpay_subscription_id);
    }

    await db('tenants').where('id', req.tenant_id).update({
      subscription_status:      'canceled',
      plan_id:                  'starter',
      razorpay_subscription_id: null,
      billing_cycle:            null,
      current_period_start:     null,
      current_period_end:       null,
      trial_ends_at:            null,
      updated_at:               db.fn.now(),
    });

    const updatedTenant = await db('tenants').where('id', req.tenant_id).first();

    await logAuditEvent({
      tenant_id: req.tenant_id,
      user_id: req.user.id,
      action: 'SUBSCRIPTION_CANCELED',
      target_type: 'tenants',
      target_id: req.tenant_id,
      ip_address: req.ip,
    });

    res.json({
      status: 'success',
      tenant: updatedTenant,
      message: 'Subscription cancelled successfully. Account reverted to Starter tier.',
    });
  } catch (err) {
    console.error('Cancel subscription endpoint error:', err);
    res.status(500).json({ error: err.message || 'Failed to cancel subscription.' });
  }
});

module.exports = router;
