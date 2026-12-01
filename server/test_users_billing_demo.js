const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

// Ensure non-production test env before loading app/routes
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'test';

const app = require('./index');
const db = require('./db/database');
const { ROLES, ACCOUNT_STATUS, TENANT_TYPES } = require('./constants/roles');
const { seedDemoEnvironment, resetDemoTenant, DEMO_SLUGS } = require('./db/demoSeed');

let server;
let baseUrl;

async function apiReq(method, pathname, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, data: json, rawText: text };
}

async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 Running Users, Billing, Security & Demo Seed Tests');
  console.log('======================================================\n');

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  let passed = 0;
  function check(cond, label) {
    assert(cond, label);
    passed += 1;
    console.log(`  ✓ ${label}`);
  }

  const ts = Date.now();
  const pwHash = await bcrypt.hash('TestPass123!', 8);

  const createdTenantIds = [];
  const createdUserIds = [];

  try {
    // Seed Tenant A (trialing + 10 days remaining) and Tenant B (isolation check)
    const [tidARaw] = await db('tenants').insert({
      name: `UsersTest Org A ${ts}`,
      slug: `userstest-a-${ts}`,
      plan_id: 'growth',
      subscription_status: 'trialing',
      trial_ends_at: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
      tenant_type: TENANT_TYPES.BUSINESS,
      status: ACCOUNT_STATUS.ACTIVE,
    }).returning('id');
    const tidA = typeof tidARaw === 'object' ? tidARaw.id : tidARaw;
    createdTenantIds.push(tidA);

    const [tidBRaw] = await db('tenants').insert({
      name: `UsersTest Org B ${ts}`,
      slug: `userstest-b-${ts}`,
      plan_id: 'starter',
      subscription_status: 'active',
      tenant_type: TENANT_TYPES.BUSINESS,
      status: ACCOUNT_STATUS.ACTIVE,
    }).returning('id');
    const tidB = typeof tidBRaw === 'object' ? tidBRaw.id : tidBRaw;
    createdTenantIds.push(tidB);

    const insertUser = async (spec) => {
      const [idRaw] = await db('users').insert({
        password_hash: pwHash,
        is_active: true,
        status: ACCOUNT_STATUS.ACTIVE,
        token_version: 1,
        ...spec,
      }).returning('id');
      const id = typeof idRaw === 'object' ? idRaw.id : idRaw;
      createdUserIds.push(id);
      return id;
    };

    const ownerAId = await insertUser({ tenant_id: tidA, name: 'Owner A', email: `ownera_${ts}@test.local`, role: ROLES.OWNER });
    const adminAId = await insertUser({ tenant_id: tidA, name: 'Admin A', email: `admina_${ts}@test.local`, role: ROLES.ADMIN });
    const workerAId = await insertUser({ tenant_id: tidA, name: 'Worker A', email: `workera_${ts}@test.local`, role: ROLES.WORKER, wage_mode: 'per_piece', wage_rate: 120 });
    const ownerBId = await insertUser({ tenant_id: tidB, name: 'Owner B', email: `ownerb_${ts}@test.local`, role: ROLES.OWNER });

    await db('tenants').where('id', tidA).update({ owner_id: ownerAId });
    await db('tenants').where('id', tidB).update({ owner_id: ownerBId });

    const loginAs = async (email) => {
      const res = await apiReq('POST', '/api/auth/login', { body: { email, password: 'TestPass123!' } });
      assert.strictEqual(res.status, 200, `Login succeeded for ${email}`);
      return res.data.token;
    };

    const ownerAToken = await loginAs(`ownera_${ts}@test.local`);
    const adminAToken = await loginAs(`admina_${ts}@test.local`);
    let workerAToken = await loginAs(`workera_${ts}@test.local`);
    const ownerBToken = await loginAs(`ownerb_${ts}@test.local`);

    // ─── 1. /api/users & RBAC Hierarchy ─────────────────────────────────────────
    console.log('\n--- 1. Organization User Management & Hierarchy ---');
    const listRes = await apiReq('GET', '/api/users', { token: ownerAToken });
    check(listRes.status === 200 && listRes.data.users.length === 3, 'Owner lists all 3 tenant A users');
    check(listRes.data.stats.total === 3 && listRes.data.stats.active === 3, 'Stats total & active match');
    check(
      listRes.data.assignable_roles.includes('admin') &&
      listRes.data.assignable_roles.includes('worker') &&
      !listRes.data.assignable_roles.includes('super_admin') &&
      !listRes.data.assignable_roles.includes('owner'),
      'Owner assignable_roles exclude owner and super_admin'
    );

    const searchRes = await apiReq('GET', '/api/users?role=worker&search=Worker', { token: ownerAToken });
    check(searchRes.status === 200 && searchRes.data.users.length === 1, 'Role + search filtering works');

    const workerBlocked = await apiReq('GET', '/api/users', { token: workerAToken });
    check(workerBlocked.status === 403, 'Worker blocked from GET /api/users (403)');

    const adminEscalate = await apiReq('PATCH', `/api/users/${ownerAId}`, { token: adminAToken, body: { name: 'Hacked Owner' } });
    check(adminEscalate.status === 403, 'Admin cannot edit Owner (403)');

    const ownerToSuperAdmin = await apiReq('PATCH', `/api/users/${workerAId}`, { token: ownerAToken, body: { role: 'super_admin' } });
    check(ownerToSuperAdmin.status === 403, 'Owner cannot promote user to super_admin (403)');

    const crossTenantGet = await apiReq('GET', `/api/users/${workerAId}`, { token: ownerBToken });
    check(crossTenantGet.status === 404, 'Cross-tenant user access blocked cleanly (404)');

    // Suspend worker -> revokes token immediately -> reactivate worker
    const suspRes = await apiReq('PATCH', `/api/users/${workerAId}/status`, { token: ownerAToken, body: { status: 'suspended' } });
    check(suspRes.status === 200 && suspRes.data.user.account_status === 'suspended', 'Owner can suspend worker');

    const suspendedSessionRes = await apiReq('GET', '/api/auth/me', { token: workerAToken });
    check(suspendedSessionRes.status === 403, 'Suspended worker bearer token rejected immediately (403)');

    const reactRes = await apiReq('PATCH', `/api/users/${workerAId}/status`, { token: ownerAToken, body: { status: 'active' } });
    check(reactRes.status === 200 && reactRes.data.user.account_status === 'active', 'Owner can reactivate suspended worker');

    const staleSessionRes = await apiReq('GET', '/api/auth/me', { token: workerAToken });
    check(staleSessionRes.status === 401, 'Pre-suspension JWT remains revoked after reactivation via token_version (401)');
    workerAToken = await loginAs(`workera_${ts}@test.local`);

    // ─── 2. Invitations lifecycle & Cross-Tenant Hijack Guard ──────────────────
    console.log('\n--- 2. Invitations Create / Preview / Revoke / Accept ---');
    const crossEmailInvite = await apiReq('POST', '/api/invitations', {
      token: ownerAToken,
      body: { email: `ownerb_${ts}@test.local`, role: 'worker' },
    });
    check(crossEmailInvite.status === 409, 'Cannot invite email already active in another organization (409)');

    const inv1Res = await apiReq('POST', '/api/invitations', {
      token: ownerAToken,
      body: { email: `invite1_${ts}@test.local`, role: 'worker' },
    });
    check(inv1Res.status === 201 && Boolean(inv1Res.data.token), 'Owner created pending invitation with token');

    const detailsRes = await apiReq('GET', `/api/invitations/details?token=${encodeURIComponent(inv1Res.data.token)}`);
    check(detailsRes.status === 200 && detailsRes.data.valid === true && detailsRes.data.email === `invite1_${ts}@test.local`, 'Public invite details endpoint returns valid preview');

    const revRes = await apiReq('DELETE', `/api/invitations/${inv1Res.data.invitation.id}`, { token: ownerAToken });
    check(revRes.status === 200, 'Owner can revoke pending invitation');

    const detailsAfterRevoke = await apiReq('GET', `/api/invitations/details?token=${encodeURIComponent(inv1Res.data.token)}`);
    check(detailsAfterRevoke.status === 200 && detailsAfterRevoke.data.valid === false && detailsAfterRevoke.data.status === 'revoked', 'Revoked invitation preview marks invalid');

    const inv2Res = await apiReq('POST', '/api/invitations', {
      token: ownerAToken,
      body: { email: `invite2_${ts}@test.local`, role: 'worker' },
    });
    const accRes = await apiReq('POST', '/api/invitations/accept', {
      body: { token: inv2Res.data.token, name: 'Invited Artisan Two', password: 'NewUser123!' },
    });
    check(accRes.status === 200 && Boolean(accRes.data.token) && accRes.data.user.tenant_id === tidA, 'Invitee can accept invitation and join Tenant A');
    createdUserIds.push(accRes.data.user.id);

    // ─── 3. Billing, Trial Countdown, Mock Isolation & PDF Invoices ─────────────
    console.log('\n--- 3. Billing, Plans, Trial Tracking & Invoice PDF ---');
    const plansRes = await apiReq('GET', '/api/billing/plans');
    const businessPlan = plansRes.data.find((p) => p.id === 'business');
    check(plansRes.status === 200 && businessPlan?.price_yearly === 2799900, 'DB plans return authoritative yearly price (2799900 paise)');

    const billMeRes = await apiReq('GET', '/api/tenants/me/billing', { token: ownerAToken });
    const usageMeRes = await apiReq('GET', '/api/tenants/me/usage', { token: ownerAToken });
    check(billMeRes.status === 200 && billMeRes.data.trial_status?.days_remaining === 10, 'Billing endpoint computes accurate trial days remaining');
    check(usageMeRes.status === 200 && typeof usageMeRes.data.usage?.materials?.used === 'number', 'Usage endpoint returns materials & production counts cleanly');

    const subInitRes = await apiReq('POST', '/api/billing/subscribe', {
      token: ownerAToken,
      body: { plan_id: 'business', billing_cycle: 'yearly' },
    });
    check(subInitRes.status === 200 && subInitRes.data.amount === 2799900 && subInitRes.data.subscriptionId.startsWith('sub_mock_'), 'Subscribe initiates yearly business subscription with DB price');

    // Verify plan NOT switched before verify-payment completes
    const preVerifyTenant = await db('tenants').where('id', tidA).first();
    check(preVerifyTenant.plan_id === 'growth', 'Subscribe does not upgrade plan_id prematurely before verification');

    const mismatchVerify = await apiReq('POST', '/api/billing/verify-payment', {
      token: ownerAToken,
      body: { plan_id: 'business', billing_cycle: 'yearly', razorpay_subscription_id: 'sub_mock_tampered_123' },
    });
    check(mismatchVerify.status === 400, 'Verify-payment rejects tampered non-matching subscriptionId (400)');

    const verifyRes = await apiReq('POST', '/api/billing/verify-payment', {
      token: ownerAToken,
      body: {
        plan_id: 'business',
        billing_cycle: 'yearly',
        razorpay_subscription_id: subInitRes.data.subscriptionId,
        razorpay_payment_id: `pay_mock_test_${ts}`,
      },
    });
    check(
      verifyRes.status === 200 &&
      verifyRes.data.tenant.plan_id === 'business' &&
      verifyRes.data.tenant.billing_cycle === 'yearly' &&
      verifyRes.data.tenant.current_period_end === null &&
      verifyRes.data.invoice.amount === 2799900 &&
      verifyRes.data.invoice.is_mock,
      'Verified mock yearly upgrade activates Business without fabricating renewal date'
    );

    const invId = verifyRes.data.invoice.id;
    const pdfRes = await apiReq('GET', `/api/billing/invoices/${invId}/download`, { token: ownerAToken });
    check(pdfRes.status === 200 && pdfRes.headers.get('content-type')?.includes('application/pdf') && pdfRes.rawText.startsWith('%PDF-'), 'Owner downloads valid invoice PDF');

    const crossPdfRes = await apiReq('GET', `/api/billing/invoices/${invId}/download`, { token: ownerBToken });
    check(crossPdfRes.status === 404, 'Cross-tenant invoice PDF download blocked (404)');

    const cancelRes = await apiReq('POST', '/api/billing/cancel', { token: ownerAToken });
    check(cancelRes.status === 200 && cancelRes.data.tenant.subscription_status === 'canceled', 'Owner can cancel active subscription cleanly');

    // ─── 4. Repaired Integration Endpoints ───────────────────────────────────────
    console.log('\n--- 4. Repaired Products Stock, Reports Export, Payouts & Portfolio ---');
    const [prodIdRaw] = await db('products').insert({
      tenant_id: tidA,
      name: 'Test Stock Join Product',
      sku: `SKU-TST-${ts}`,
      category: 'Plushies',
      is_active: true,
    }).returning('id');
    const prodId = typeof prodIdRaw === 'object' ? prodIdRaw.id : prodIdRaw;
    await db('finished_goods_stock').insert({ tenant_id: tidA, product_id: prodId, quantity: 42, reorder_threshold: 5 });

    const productsRes = await apiReq('GET', '/api/products', { token: ownerAToken });
    const joinedProd = productsRes.data.find((p) => p.id === prodId);
    check(productsRes.status === 200 && joinedProd?.stock_quantity === 42 && joinedProd?.reorder_threshold === 5, 'GET /api/products joins live finished_goods_stock quantity');

    const salesExportRes = await apiReq('GET', '/api/reports/export/sales', { token: ownerAToken });
    const marginsExportRes = await apiReq('GET', '/api/reports/export/margins', { token: ownerAToken });
    check(salesExportRes.status === 200 && marginsExportRes.status === 200, 'Reports Excel export works for sales and margins');

    const payoutRes = await apiReq('POST', '/api/payouts', {
      token: ownerAToken,
      body: { worker_id: workerAId, period_start: '2026-01-01', period_end: '2026-01-15', notes: 'Migration 025 check' },
    });
    check(payoutRes.status === 201 && payoutRes.data.status === 'ordered', 'POST /api/payouts inserts status=ordered cleanly after migration 025');

    // ─── 5. Demo Seed Safety Guards & Repeatable Seeding ─────────────────────────
    console.log('\n--- 5. Demo Seed Safety Guards & Idempotency ---');
    const prevEnv = process.env.NODE_ENV;
    const prevDemo = process.env.ENABLE_DEMO_SEED;

    process.env.NODE_ENV = 'production';
    process.env.ENABLE_DEMO_SEED = 'true';
    await assert.rejects(() => seedDemoEnvironment(), /NODE_ENV=production/, 'Demo seed refuses NODE_ENV=production');

    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEMO_SEED = 'false';
    await assert.rejects(() => seedDemoEnvironment(), /ENABLE_DEMO_SEED=true/, 'Demo seed refuses when ENABLE_DEMO_SEED is not true');

    process.env.ENABLE_DEMO_SEED = 'true';
    const seedRes1 = await seedDemoEnvironment({ writeCredentialsFile: false, password: 'SeedUnitTestPassword1!' });
    const seedRes2 = await seedDemoEnvironment({ writeCredentialsFile: false, password: 'SeedUnitTestPassword1!' });
    check(seedRes1.counts.orders === 24 && seedRes2.counts.orders === 24, 'Demo seed is idempotent across repeated invocations');

    const demoLogin = await apiReq('POST', '/api/auth/login', {
      body: { email: 'owner@threadandbloom.demo', password: 'SeedUnitTestPassword1!' },
    });
    check(demoLogin.status === 200 && demoLogin.data.user.tenant_name === 'Thread & Bloom Studio', 'Demo owner logs in with Studio workspace');

    await resetDemoTenant(db);
    const nonDemoIntact = await db('tenants').where('id', tidB).first();
    const demoGone = await db('tenants').where('slug', DEMO_SLUGS.PRIMARY).first();
    check(Boolean(nonDemoIntact) && !demoGone, 'Demo reset removes only demo workspaces while preserving non-demo tenants');

    process.env.NODE_ENV = prevEnv;
    process.env.ENABLE_DEMO_SEED = prevDemo;

    console.log(`\n🎉 ALL ${passed} TESTS IN test_users_billing_demo PASSED!`);
  } finally {
    // Cleanup temporary test tenant records cleanly
    if (createdTenantIds.length > 0) {
      await db('invitations').whereIn('tenant_id', createdTenantIds).del();
      await db('invoices').whereIn('tenant_id', createdTenantIds).del();
      await db('payouts').whereIn('tenant_id', createdTenantIds).del();
      await db('finished_goods_stock').whereIn('tenant_id', createdTenantIds).del();
      await db('products').whereIn('tenant_id', createdTenantIds).del();
      await db('audit_logs').whereIn('tenant_id', createdTenantIds).del();
      await db('tenants').whereIn('id', createdTenantIds).update({ owner_id: null });
    }
    if (createdUserIds.length > 0) {
      await db('users').whereIn('id', createdUserIds).del();
    }
    if (createdTenantIds.length > 0) {
      await db('tenants').whereIn('id', createdTenantIds).del();
    }

    if (server) server.close();
    await db.destroy();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  process.exit(1);
});
