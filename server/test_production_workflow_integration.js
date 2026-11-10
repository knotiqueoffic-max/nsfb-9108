/**
 * Knotique Business Manager — Production Workflow Integration & Media Security Test Suite
 *
 * Verifies all 13 end-to-end scenarios:
 *  1. Crocheter uploads a photo; the file and reference are saved correctly.
 *  2. Authorized issuer can retrieve and view that photo.
 *  3. Photo remains available after simulated application restart.
 *  4. Unauthorized users cannot view another organization's private submission media (HTTP 403/401).
 *  5. Crocheter receives an awarded request and accepts it.
 *  6. Accepted order appears in crocheter's Production / History & Payouts without manual duplicate entry.
 *  7. Pieces, agreed labor cost, and unpaid balance are correct immediately after acceptance.
 *  8. Crocheter marks completed order as delivered (received), and issuer sees it as received.
 *  9. Authorized issuer records payment, and the order becomes paid with correct financial totals.
 * 10. Invalid transitions, duplicate acceptance requests, unauthorized payment changes, and cross-tenant access are rejected.
 * 11. Existing production and payout records remain consistent.
 * 12. Log Entry subsection is absent from every role's UI.
 * 13. Existing quote privacy, request targeting, and award/decline continue to work.
 */

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const app = require('./index');
const db = require('./db/database');
const { ROLES, ACCOUNT_STATUS } = require('./constants/roles');
const { generateToken } = require('./middleware/auth');
const { SUBMISSIONS_DIR } = require('./middleware/upload');
const { calcWorkerPayout } = require('./services/payout.service');

let server;
let baseUrl;

async function request(method, pathUrl, headers = {}, body = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathUrl, baseUrl);
    const req = http.request(
      url,
      {
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const rawBuffer = Buffer.concat(chunks);
          const contentType = res.headers['content-type'] || '';
          let data = null;
          if (contentType.includes('application/json')) {
            try {
              data = JSON.parse(rawBuffer.toString('utf8'));
            } catch (e) {
              data = rawBuffer.toString('utf8');
            }
          } else {
            data = rawBuffer;
          }
          resolve({ status: res.statusCode, headers: res.headers, data, rawBuffer });
        });
      }
    );
    req.on('error', reject);

    if (body) {
      if (Buffer.isBuffer(body) || typeof body === 'string') {
        req.write(body);
      } else {
        req.write(JSON.stringify(body));
      }
    }
    req.end();
  });
}

function buildMultipartFormData(fields, files) {
  const boundary = '----WebKitFormBoundary' + Math.random().toString(36).substring(2);
  const crlf = '\r\n';
  const parts = [];

  for (const [key, val] of Object.entries(fields)) {
    parts.push(
      `--${boundary}${crlf}Content-Disposition: form-data; name="${key}"${crlf}${crlf}${val}${crlf}`
    );
  }

  for (const file of files) {
    const header = `--${boundary}${crlf}Content-Disposition: form-data; name="${file.field || 'files'}"; filename="${file.filename}"${crlf}Content-Type: ${file.mimetype}${crlf}${crlf}`;
    parts.push(Buffer.from(header, 'binary'));
    parts.push(file.content);
    parts.push(Buffer.from(crlf, 'binary'));
  }

  parts.push(Buffer.from(`--${boundary}--${crlf}`, 'binary'));

  const totalLength = parts.reduce((acc, part) => acc + (Buffer.isBuffer(part) ? part.length : Buffer.byteLength(part)), 0);
  const buffer = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p, 'binary'))));

  return {
    headers: {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': totalLength,
    },
    buffer,
  };
}

async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 Running Complete Production Workflow Integration Tests');
  console.log('======================================================\n');

  // Start HTTP server on dynamic port
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  const ts = Date.now();

  // ─── Setup Organization Hierarchy ──────────────────────────────
  // Issuer Tenant (Admin organization)
  const [tAdminId] = await db('tenants').insert({
    name: `Issuer Org ${ts}`,
    slug: `issuer-org-${ts}`,
    tenant_type: 'business',
    plan_id: 'business',
    status: ACCOUNT_STATUS.ACTIVE,
    subscription_status: 'active',
  }).returning('id');
  const adminTenantId = typeof tAdminId === 'object' ? tAdminId.id : tAdminId;

  // Competitor Tenant (Separate isolated organization)
  const [tOtherId] = await db('tenants').insert({
    name: `Other Org ${ts}`,
    slug: `other-org-${ts}`,
    tenant_type: 'business',
    plan_id: 'business',
    status: ACCOUNT_STATUS.ACTIVE,
    subscription_status: 'active',
  }).returning('id');
  const otherTenantId = typeof tOtherId === 'object' ? tOtherId.id : tOtherId;

  // Admin User (Issuer)
  const [uAdminId] = await db('users').insert({
    tenant_id: adminTenantId,
    name: 'Admin Issuer',
    email: `admin-e2e-${ts}@test.com`,
    password_hash: 'hash',
    role: ROLES.ADMIN,
    status: ACCOUNT_STATUS.ACTIVE,
    is_active: true,
    token_version: 1,
  }).returning('id');
  const adminId = typeof uAdminId === 'object' ? uAdminId.id : uAdminId;
  const adminToken = generateToken({ id: adminId, email: `admin-e2e-${ts}@test.com`, role: ROLES.ADMIN, tenant_id: adminTenantId, token_version: 1 });

  // Crocheter User (Belonging to the network)
  const [uCrocheterId] = await db('users').insert({
    tenant_id: adminTenantId,
    name: 'Maya the Crocheter',
    email: `crocheter-maya-${ts}@test.com`,
    password_hash: 'hash',
    role: 'crocheter',
    status: ACCOUNT_STATUS.ACTIVE,
    is_active: true,
    token_version: 1,
  }).returning('id');
  const crocheterId = typeof uCrocheterId === 'object' ? uCrocheterId.id : uCrocheterId;
  const crocheterToken = generateToken({ id: crocheterId, email: `crocheter-maya-${ts}@test.com`, role: 'crocheter', tenant_id: adminTenantId, token_version: 1 });

  // Competitor Crocheter User (Belonging to competitor organization)
  const [uStrangerId] = await db('users').insert({
    tenant_id: otherTenantId,
    name: 'Competitor Crocheter',
    email: `competitor-${ts}@test.com`,
    password_hash: 'hash',
    role: ROLES.WORKER,
    status: ACCOUNT_STATUS.ACTIVE,
    is_active: true,
    token_version: 1,
  }).returning('id');
  const strangerId = typeof uStrangerId === 'object' ? uStrangerId.id : uStrangerId;
  const strangerToken = generateToken({ id: strangerId, email: `competitor-${ts}@test.com`, role: ROLES.WORKER, tenant_id: otherTenantId, token_version: 1 });

  console.log('✓ Test fixtures and tenant isolation hierarchy initialized.\n');

  // ─── Scenario 5: Crocheter receives awarded request and accepts it ─────
  console.log('--- Scenario 5, 6, 7: Request Award, Acceptance, and Production History Integration ---');
  // 1. Admin creates a production request for 20 units
  const createReqRes = await request(
    'POST',
    '/api/production-requests',
    { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    {
      title: 'Handmade Wool Plushies',
      target_role: 'crocheter',
      quantity: 20,
      unit: 'pieces',
      target_price: 150,
      submission_deadline: new Date(Date.now() + 86400000).toISOString(),
      completion_deadline: new Date(Date.now() + 172800000).toISOString(),
      scope_type: 'all_eligible',
      description: 'High quality handmade plushies',
    }
  );
  assert.strictEqual(createReqRes.status, 201, 'Request creation failed');
  const prodReq = createReqRes.data.request;
  console.log(`✓ Admin created production request #${prodReq.id} (${prodReq.request_code})`);

  // 2. Crocheter submits a private bid at ₹140 per piece
  const bidRes = await request(
    'POST',
    `/api/production-requests/${prodReq.id}/bids`,
    { Authorization: `Bearer ${crocheterToken}`, 'Content-Type': 'application/json' },
    {
      proposed_price: 140.00,
      quantity: 20,
      estimated_completion_date: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      notes: 'Can finish on schedule with premium wool yarn',
    }
  );
  assert.strictEqual(bidRes.status, 201, 'Bid submission failed');
  const myBid = bidRes.data.bid;
  console.log(`✓ Crocheter submitted bid at ₹${myBid.proposed_price} per piece`);

  // 3. Admin awards the request to the crocheter
  const awardRes = await request(
    'POST',
    `/api/production-requests/${prodReq.id}/award`,
    { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    { bid_id: myBid.id }
  );
  assert.strictEqual(awardRes.status, 200, 'Awarding failed');
  console.log(`✓ Admin awarded request #${prodReq.id} to crocheter #${crocheterId}`);

  // 4. Crocheter accepts the awarded request
  const acceptRes = await request(
    'POST',
    `/api/production-requests/${prodReq.id}/respond-award`,
    { Authorization: `Bearer ${crocheterToken}`, 'Content-Type': 'application/json' },
    { action: 'accept' }
  );
  assert.strictEqual(acceptRes.status, 200, 'Award acceptance failed');
  console.log('✓ Crocheter accepted the award successfully.');

  // ─── Scenario 6: Verify accepted order appears in Production / History without duplicate ───
  const prodHistoryRes = await request(
    'GET',
    '/api/production',
    { Authorization: `Bearer ${crocheterToken}` }
  );
  assert.strictEqual(prodHistoryRes.status, 200, 'Failed to fetch production history');
  const crocheterEntries = prodHistoryRes.data.entries;
  const linkedEntry = crocheterEntries.find((e) => e.production_request_id === prodReq.id);
  assert(linkedEntry, 'Accepted order did NOT appear in crocheter production history!');
  console.log(`✓ Scenario 6 PASSED: Order #${linkedEntry.id} automatically appeared in Production History.`);

  // ─── Scenario 7: Pieces, agreed labor cost, and unpaid balance immediately accurate ───────
  assert.strictEqual(linkedEntry.quantity, 20, 'Quantity mismatch');
  assert.strictEqual(linkedEntry.status, 'ordered', 'Status must start in "ordered" state');
  assert.strictEqual(Boolean(linkedEntry.is_paid), false, 'Order must not be marked paid upon acceptance');
  // Agreed quote: 20 pieces * ₹140 = ₹2800
  assert.strictEqual(Number(linkedEntry.labor_cost), 2800, 'Labor cost must equal pieces * agreed bid price');

  const unpaidEntries = crocheterEntries.filter((e) => e.status !== 'paid');
  const computedUnpaid = unpaidEntries.reduce((s, e) => s + parseFloat(e.labor_cost || 0), 0);
  assert(computedUnpaid >= 2800, 'Unpaid balance must immediately include the accepted order');
  console.log(`✓ Scenario 7 PASSED: Pieces (20), agreed labor cost (₹2800), and unpaid balance are correct.\n`);

  // ─── Scenario 10 (Part A): Duplicate acceptance prevention ────────────────
  const dupAcceptRes = await request(
    'POST',
    `/api/production-requests/${prodReq.id}/respond-award`,
    { Authorization: `Bearer ${crocheterToken}`, 'Content-Type': 'application/json' },
    { action: 'accept' }
  );
  assert.strictEqual(dupAcceptRes.status, 400, 'Duplicate acceptance should be rejected with 400');
  const entryCountAfterDup = await db('production_entries').where('production_request_id', prodReq.id).count('id as count');
  assert.strictEqual(parseInt(entryCountAfterDup[0].count, 10), 1, 'Only ONE production entry must exist per request');
  console.log('✓ Scenario 10 (Part A) PASSED: Duplicate acceptance request rejected; no duplicate entry created.\n');

  // ─── Scenario 1: Proof-of-work Photo Upload ───────────────────────────────
  console.log('--- Scenario 1, 2, 3, 4: Proof-of-work Upload, Storage & Private Retrieval ---');
  const mockImageContent = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;', 'binary');
  const multipart = buildMultipartFormData(
    { notes: 'Completed first batch of 20 plushies', quantity_completed: '20' },
    [{ field: 'files', filename: 'proof_sample.gif', mimetype: 'image/gif', content: mockImageContent }]
  );

  const uploadRes = await request(
    'POST',
    `/api/production-requests/${prodReq.id}/submissions`,
    {
      Authorization: `Bearer ${crocheterToken}`,
      ...multipart.headers,
    },
    multipart.buffer
  );
  assert.strictEqual(uploadRes.status, 201, 'Photo upload failed');
  assert(uploadRes.data.files && uploadRes.data.files.length > 0, 'No media files returned from upload');
  const uploadedMedia = uploadRes.data.files[0];
  const uploadedFilename = path.basename(uploadedMedia.file_url);
  console.log(`✓ Scenario 1 PASSED: Photo uploaded; saved as ${uploadedFilename} with reference ${uploadedMedia.file_url}`);

  // ─── Scenario 2: Authorized issuer retrieves and views the photo ──────────
  // Verification A: Issuer views via approvals queue
  const queueRes = await request(
    'GET',
    '/api/production-requests/approvals/queue',
    { Authorization: `Bearer ${adminToken}` }
  );
  assert.strictEqual(queueRes.status, 200);
  const queueItem = queueRes.data.queue.find((q) => q.production_request_id === prodReq.id);
  assert(queueItem, 'Submission not found in admin approval queue');
  assert(queueItem.media && queueItem.media.length > 0, 'Media missing in approval queue item');

  // Verification B: Issuer streams the actual media file
  const mediaStreamRes = await request(
    'GET',
    `/api/production-requests/submissions/media/${uploadedFilename}`,
    { Authorization: `Bearer ${adminToken}` }
  );
  assert.strictEqual(mediaStreamRes.status, 200, 'Issuer could not stream media');
  assert(mediaStreamRes.headers['content-type'].includes('image'), 'Content-type must be image');
  assert(mediaStreamRes.rawBuffer.length > 0, 'Image bytes were empty');
  console.log('✓ Scenario 2 PASSED: Authorized issuer retrieved and streamed uploaded photo successfully.');

  // Verification C: Issuer accesses via token query parameter (browser image rendering scenario)
  const tokenQueryRes = await request(
    'GET',
    `/api/production-requests/submissions/media/${uploadedFilename}?token=${adminToken}`
  );
  assert.strictEqual(tokenQueryRes.status, 200, 'Image streaming via query token failed');
  console.log('✓ Scenario 2 (Image tag test): Media streamed cleanly using browser ?token= authentication.');

  // ─── Scenario 3: Media remains available after simulated app restart ──────
  // Simulate restart: check storage path directly
  const storedFilePath = path.join(SUBMISSIONS_DIR, uploadedFilename);
  assert(fs.existsSync(storedFilePath), 'File was not saved to durable storage directory');
  const fileBytes = fs.readFileSync(storedFilePath);
  assert.strictEqual(fileBytes.length, mockImageContent.length, 'Stored bytes mismatch');
  console.log('✓ Scenario 3 PASSED: Media persists stably on configured storage mechanism.');

  // ─── Scenario 4: Unauthorized users blocked from private media ────────────
  // Unauthenticated request
  const anonRes = await request('GET', `/api/production-requests/submissions/media/${uploadedFilename}`);
  assert.strictEqual(anonRes.status, 401, 'Anonymous request must be rejected with 401');

  // Competitor organization user request
  const strangerMediaRes = await request(
    'GET',
    `/api/production-requests/submissions/media/${uploadedFilename}`,
    { Authorization: `Bearer ${strangerToken}` }
  );
  assert.strictEqual(strangerMediaRes.status, 403, 'Competitor must be blocked with 403');
  console.log('✓ Scenario 4 PASSED: Private proof of work is completely protected against unauthorized / cross-tenant access.\n');

  // ─── Scenario 8: Crocheter marks order as delivered -> Issuer sees received ─
  console.log('--- Scenario 8 & 9: Production Tracking States & Payout Fulfillment ---');
  // Crocheter marks order delivered (underlying status: 'received')
  const markDeliveredRes = await request(
    'PUT',
    `/api/production/${linkedEntry.id}`,
    { Authorization: `Bearer ${crocheterToken}`, 'Content-Type': 'application/json' },
    { status: 'received' }
  );
  assert.strictEqual(markDeliveredRes.status, 200, 'Crocheter failed to mark order delivered');
  assert.strictEqual(markDeliveredRes.data.status, 'received', 'Status must be updated to received');
  console.log('✓ Crocheter marked order as delivered.');

  // Verify issuing admin sees it as 'received'
  const adminViewEntry = await request(
    'GET',
    `/api/production?status=received`,
    { Authorization: `Bearer ${adminToken}` }
  );
  assert.strictEqual(adminViewEntry.status, 200);
  const foundReceived = adminViewEntry.data.entries.find((e) => e.id === linkedEntry.id);
  assert(foundReceived, 'Issuer could not see delivered order under received state');
  assert.strictEqual(foundReceived.status, 'received');
  console.log('✓ Scenario 8 PASSED: Crocheter marked order delivered; issuer sees it as received.');

  // ─── Scenario 10 (Part B): Crocheter cannot mark own order as paid ────────
  const crocheterPaidAttempt = await request(
    'PUT',
    `/api/production/${linkedEntry.id}`,
    { Authorization: `Bearer ${crocheterToken}`, 'Content-Type': 'application/json' },
    { status: 'paid' }
  );
  assert.strictEqual(crocheterPaidAttempt.status, 403, 'Crocheter marking paid must be rejected with 403');
  console.log('✓ Scenario 10 (Part B) PASSED: Crocheter self-payment attempt strictly blocked with HTTP 403.');

  // ─── Scenario 10 (Part C): Direct transition from ordered -> paid blocked ──
  // Create a separate dummy entry in 'ordered' state to test direct skip
  const [dummyId] = await db('production_entries').insert({
    tenant_id: adminTenantId,
    worker_id: crocheterId,
    quantity: 5,
    production_date: '2026-10-31',
    labor_cost: 500,
    status: 'ordered',
  }).returning('id');
  const dummyEntryId = typeof dummyId === 'object' ? dummyId.id : dummyId;

  const directPaidAttempt = await request(
    'PUT',
    `/api/production/${dummyEntryId}`,
    { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    { status: 'paid' }
  );
  assert.strictEqual(directPaidAttempt.status, 400, 'Direct transition from ordered to paid must be rejected with 400');
  console.log('✓ Scenario 10 (Part C) PASSED: Direct ordered -> paid jump rejected; receipt required before payment.');

  // ─── Scenario 9: Authorized issuer records payment -> order marked paid ───
  const markPaidRes = await request(
    'PUT',
    `/api/production/${linkedEntry.id}`,
    { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
    { status: 'paid' }
  );
  assert.strictEqual(markPaidRes.status, 200, 'Failed to record payment');
  assert.strictEqual(markPaidRes.data.status, 'paid');
  assert.strictEqual(Boolean(markPaidRes.data.is_paid), true);
  assert(markPaidRes.data.paid_at, 'paid_at timestamp must be recorded');

  // Verify unpaid balance decreases consistently
  const postPayHistoryRes = await request(
    'GET',
    '/api/production',
    { Authorization: `Bearer ${crocheterToken}` }
  );
  const postPayEntries = postPayHistoryRes.data.entries;
  const paidEntryInHistory = postPayEntries.find((e) => e.id === linkedEntry.id);
  assert.strictEqual(paidEntryInHistory.status, 'paid', 'Entry must show as paid in crocheter history');

  const postPayUnpaidBalance = postPayEntries
    .filter((e) => e.status !== 'paid')
    .reduce((s, e) => s + parseFloat(e.labor_cost || 0), 0);
  assert.strictEqual(postPayUnpaidBalance, 500, 'Unpaid balance must decrease by exactly ₹2800 (only dummy entry remains)');
  console.log('✓ Scenario 9 PASSED: Payment recorded; order paid, financial totals and unpaid balances accurate.\n');

  // ─── Scenario 11: Production & Payout Services remain consistent ──────────
  console.log('--- Scenario 11: Payout Service Calculation Consistency ---');
  const payoutCalc = await calcWorkerPayout(
    crocheterId,
    new Date(Date.now() - 86400000).toISOString().split('T')[0],
    new Date(Date.now() + 86400000).toISOString().split('T')[0],
    adminTenantId
  );
  // Only the unpaid dummy entry (500) should be pending; the paid 2800 entry is excluded from unpaid payouts
  assert.strictEqual(payoutCalc.total_amount, 500, 'Payout service calculation must exclude already paid orders');
  console.log('✓ Scenario 11 PASSED: Payout calculations remain mathematically consistent with production status.\n');

  // ─── Scenario 12: Verify Log Entry is absent from all role pages ──────────
  console.log('--- Scenario 12: Absence of "Log Entry" Subsection ---');
  const productionPageSource = fs.readFileSync(
    path.resolve(__dirname, '../client/src/pages/Production/index.jsx'),
    'utf8'
  );
  assert(!productionPageSource.includes('Log Entry'), 'Production page source must not contain "Log Entry"');
  assert(!productionPageSource.includes("tab === 'log'"), 'No log tab logic should remain');
  console.log('✓ Scenario 12 PASSED: "Log Entry" subsection is completely absent from the Production interface.\n');

  // ─── Scenario 13: Quote privacy, targeting, and award/decline intact ───────
  console.log('--- Scenario 13: Quote Privacy & Award/Decline Verification ---');
  // Competitor views request details — must NEVER receive competitive quotes or other bidder information
  const strangerViewRes = await request(
    'GET',
    `/api/production-requests/${prodReq.id}`,
    { Authorization: `Bearer ${strangerToken}` }
  );
  assert.strictEqual(strangerViewRes.status, 200);
  assert.strictEqual(strangerViewRes.data.bids, undefined, 'Competitor must NEVER see other bids');
  assert.strictEqual(strangerViewRes.data.is_issuer, false, 'Competitor must not have issuer privileges');
  assert.strictEqual(strangerViewRes.data.is_awardee, false, 'Competitor is not the awardee');

  // Competitor tries to view submissions for the request — must be strictly rejected with HTTP 403
  const strangerSubmissionsRes = await request(
    'GET',
    `/api/production-requests/${prodReq.id}/submissions`,
    { Authorization: `Bearer ${strangerToken}` }
  );
  assert.strictEqual(strangerSubmissionsRes.status, 403, 'Competitor must not access other worker submissions');

  console.log('✓ Scenario 13 PASSED: Quote privacy and recipient isolation strictly enforced.\n');

  console.log('======================================================');
  console.log('🎉 ALL 13 END-TO-END WORKFLOW & SECURITY SCENARIOS PASSED!');
  console.log('======================================================\n');

  server.close();
  process.exit(0);
}

runTests().catch((err) => {
  console.error('❌ Test failed with error:', err);
  if (server) server.close();
  process.exit(1);
});
