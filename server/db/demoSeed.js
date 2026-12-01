const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./database');
const { ROLES, ACCOUNT_STATUS, INVITATION_STATUS, TENANT_TYPES, RELATIONSHIP_TYPES } = require('../constants/roles');
const { SUBMISSIONS_DIR, ATTACHMENTS_DIR, PORTFOLIO_DIR } = require('../middleware/upload');

const ALLOWED_DEMO_ENVS = ['development', 'test', 'demo'];

const DEMO_SLUGS = Object.freeze({
  PRIMARY: 'thread-and-bloom-studio',
  VENDOR: 'kalaweave-supply-co',
  SUBVENDOR: 'deccan-stitch-collective',
});

const DEMO_USERS = Object.freeze([
  { key: 'super_admin', name: 'Priya Raman', email: 'superadmin@knotique.demo', role: ROLES.SUPER_ADMIN, tenantKey: 'PRIMARY', wage_mode: 'per_day', wage_rate: 0, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98201 11001', description: 'Platform oversight & tenant billing support Lead' },
  { key: 'owner', name: 'Aarav Mehta', email: 'owner@threadandbloom.demo', role: ROLES.OWNER, tenantKey: 'PRIMARY', wage_mode: 'per_day', wage_rate: 0, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22001', description: 'Founder & Creative Director at Thread & Bloom Studio' },
  { key: 'admin', name: 'Diya Kulkarni', email: 'admin@threadandbloom.demo', role: ROLES.ADMIN, tenantKey: 'PRIMARY', wage_mode: 'per_day', wage_rate: 0, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22002', description: 'Operations & Inventory Manager' },
  { key: 'worker_meera', name: 'Meera Nair', email: 'meera.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_piece', wage_rate: 165, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22011', description: 'Senior amigurumi plush & heirloom doll artisan (6 yrs experience)' },
  { key: 'worker_rohan', name: 'Rohan Das', email: 'rohan.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_piece', wage_rate: 185, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22012', description: 'Macrame & raffia tote structural weaving specialist' },
  { key: 'worker_kavita', name: 'Kavita Sharma', email: 'kavita.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_hour', wage_rate: 190, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22013', description: 'Granny square blanket & cotton throw craftsperson' },
  { key: 'worker_zoya', name: 'Zoya Siddiqui', email: 'zoya.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_day', wage_rate: 960, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22014', description: 'Wearables, bucket hats & summer bralette crochet artisan' },
  { key: 'worker_devika', name: 'Devika Joshi', email: 'devika.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_piece', wage_rate: 140, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98450 22015', description: 'Home decor cushion cover, coasters & floral garlands maker' },
  { key: 'worker_ananya', name: 'Ananya Verma', email: 'ananya.worker@threadandbloom.demo', role: ROLES.WORKER, tenantKey: 'PRIMARY', wage_mode: 'per_piece', wage_rate: 150, status: ACCOUNT_STATUS.SUSPENDED, is_active: false, phone: '+91 98450 22016', description: 'Seasonal apprentice (currently on sabbatical)' },
  { key: 'vendor', name: 'Vikram Rao', email: 'vendor@kalaweave.demo', role: ROLES.VENDOR, tenantKey: 'VENDOR', wage_mode: 'per_day', wage_rate: 0, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98220 33001', description: 'Partner yarn & small-batch natural dye house coordinator' },
  { key: 'vendor_worker', name: 'Suresh Patel', email: 'suresh.worker@kalaweave.demo', role: ROLES.WORKER, tenantKey: 'VENDOR', wage_mode: 'per_piece', wage_rate: 125, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 98220 33002', description: 'Yarn skein winding & quality inspection specialist' },
  { key: 'subvendor', name: 'Neha Deshmukh', email: 'subvendor@deccanstitch.demo', role: ROLES.SUBVENDOR, tenantKey: 'SUBVENDOR', wage_mode: 'per_day', wage_rate: 0, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 97650 44001', description: 'Regional finishing & crochet assembly unit lead' },
  { key: 'subvendor_worker', name: 'Pooja Iyer', email: 'pooja.worker@deccanstitch.demo', role: ROLES.WORKER, tenantKey: 'SUBVENDOR', wage_mode: 'per_piece', wage_rate: 135, status: ACCOUNT_STATUS.ACTIVE, is_active: true, phone: '+91 97650 44002', description: 'Lining, tassel & final stitch finishing artisan' },
]);

const DEMO_EMAILS = DEMO_USERS.map((u) => u.email);

function assertDemoSeedAllowed() {
  const nodeEnv = String(process.env.NODE_ENV || '').trim().toLowerCase();
  const enabled = String(process.env.ENABLE_DEMO_SEED || '').trim().toLowerCase();

  if (nodeEnv === 'production') {
    throw new Error('REFUSED: Demo seeding cannot run when NODE_ENV=production.');
  }
  if (!ALLOWED_DEMO_ENVS.includes(nodeEnv)) {
    throw new Error(
      `REFUSED: NODE_ENV must be one of [${ALLOWED_DEMO_ENVS.join(', ')}] (received '${nodeEnv || 'unset'}').`
    );
  }
  if (enabled !== 'true') {
    throw new Error('REFUSED: Set ENABLE_DEMO_SEED=true explicitly to run demo data operations.');
  }
}

function dateOffset(daysDelta) {
  const d = new Date(Date.now() + daysDelta * 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isoOffset(daysDelta) {
  return new Date(Date.now() + daysDelta * 24 * 60 * 60 * 1000).toISOString();
}

function createSolidPngBuffer(r, g, b, width = 32, height = 32) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const makeChunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowSize;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 3;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
    }
  }
  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

function ensureDemoAsset(dir, filename, rgb) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, filename);
  if (!fs.existsSync(target)) {
    fs.writeFileSync(target, createSolidPngBuffer(rgb[0], rgb[1], rgb[2]));
  }
  return fs.statSync(target).size;
}

async function ensurePlansPresent(trx) {
  const existing = await trx('plans').select('id');
  const existingIds = new Set(existing.map((p) => p.id));
  const defaults = [
    {
      id: 'free_trial',
      name: '14-Day Free Trial',
      price_monthly: 0,
      price_yearly: 0,
      max_workers: 2,
      max_products: 50,
      max_platforms: 1,
      is_active: true,
      features: JSON.stringify(['basic_analytics', 'manual_payouts']),
    },
    {
      id: 'starter',
      name: 'Starter',
      price_monthly: 49900,
      price_yearly: 399900,
      max_workers: 2,
      max_products: 50,
      max_platforms: 1,
      is_active: true,
      features: JSON.stringify(['basic_analytics', 'manual_payouts']),
    },
    {
      id: 'growth',
      name: 'Growth',
      price_monthly: 149900,
      price_yearly: 1199900,
      max_workers: 10,
      max_products: 500,
      max_platforms: 3,
      is_active: true,
      features: JSON.stringify(['csv_import', 'payout_automation', 'full_reports', 'excel_export', 'packing_slips']),
    },
    {
      id: 'business',
      name: 'Business',
      price_monthly: 349900,
      price_yearly: 2799900,
      max_workers: -1,
      max_products: -1,
      max_platforms: -1,
      is_active: true,
      features: JSON.stringify(['csv_import', 'payout_automation', 'full_reports', 'excel_export', 'packing_slips', 'api_webhooks', 'white_label_reports', 'audit_logs']),
    },
  ];
  for (const p of defaults) {
    if (!existingIds.has(p.id)) {
      await trx('plans').insert(p);
    }
  }
}

async function resetDemoTenant(knexOrDb = db) {
  assertDemoSeedAllowed();

  return knexOrDb.transaction(async (trx) => {
    const slugList = Object.values(DEMO_SLUGS);
    const demoTenants = await trx('tenants').whereIn('slug', slugList).select('id', 'slug');
    const tenantIds = demoTenants.map((t) => t.id);

    const demoUsersQuery = trx('users').whereIn('email', DEMO_EMAILS);
    if (tenantIds.length > 0) {
      demoUsersQuery.orWhereIn('tenant_id', tenantIds);
    }
    const demoUsers = await demoUsersQuery.select('id');
    const userIds = [...new Set(demoUsers.map((u) => u.id))];

    if (tenantIds.length === 0 && userIds.length === 0) {
      return { removedTenants: 0, removedUsers: 0 };
    }

    const requestIds = tenantIds.length > 0
      ? (await trx('production_requests').whereIn('tenant_id', tenantIds).select('id')).map((r) => r.id)
      : [];
    const productIds = tenantIds.length > 0
      ? (await trx('products').whereIn('tenant_id', tenantIds).select('id')).map((r) => r.id)
      : [];

    const submissionIdsSet = new Set();
    if (tenantIds.length > 0) {
      const sRows = await trx('production_submissions').whereIn('tenant_id', tenantIds).select('id');
      sRows.forEach((s) => submissionIdsSet.add(s.id));
    }
    if (requestIds.length > 0) {
      const sRows = await trx('production_submissions').whereIn('production_request_id', requestIds).select('id');
      sRows.forEach((s) => submissionIdsSet.add(s.id));
    }
    const submissionIds = [...submissionIdsSet];

    if (submissionIds.length > 0) {
      await trx('production_submission_media').whereIn('submission_id', submissionIds).del();
      await trx('production_submissions').whereIn('id', submissionIds).del();
    }
    if (requestIds.length > 0) {
      await trx('production_request_attachments').whereIn('request_id', requestIds).del();
      await trx('production_progress_logs').whereIn('request_id', requestIds).del();
      await trx('production_bids').whereIn('request_id', requestIds).del();
      await trx('production_request_recipients').whereIn('request_id', requestIds).del();
    }
    if (userIds.length > 0) {
      await trx('production_bids').whereIn('bidder_user_id', userIds).del();
      await trx('production_request_recipients').where('recipient_type', 'user').whereIn('recipient_id', userIds).del();
      await trx('crocheter_portfolios').whereIn('user_id', userIds).del();
      await trx('payouts').whereIn('worker_id', userIds).del();
      await trx('production_entries').whereIn('worker_id', userIds).del();
      await trx('work_sessions').whereIn('user_id', userIds).del();
    }

    if (tenantIds.length > 0) {
      await trx('production_request_attachments').whereIn('tenant_id', tenantIds).del();
      await trx('production_entries').whereIn('tenant_id', tenantIds).del();
      await trx('production_requests').whereIn('tenant_id', tenantIds).del();
      await trx('work_sessions').whereIn('tenant_id', tenantIds).del();
      await trx('crocheter_portfolios').whereIn('tenant_id', tenantIds).del();
      await trx('payouts').whereIn('tenant_id', tenantIds).del();
      await trx('platform_settlement_payments').whereIn('tenant_id', tenantIds).del();
      await trx('orders').whereIn('tenant_id', tenantIds).del();
      await trx('finished_goods_stock').whereIn('tenant_id', tenantIds).del();
    }

    if (productIds.length > 0) {
      await trx('product_platforms').whereIn('product_id', productIds).del();
      await trx('product_bom').whereIn('product_id', productIds).del();
      await trx('products').whereIn('id', productIds).del();
    }

    if (tenantIds.length > 0) {
      await trx('purchase_log').whereIn('tenant_id', tenantIds).del();
      await trx('stock_adjustments').whereIn('tenant_id', tenantIds).del();
      await trx('raw_materials').whereIn('tenant_id', tenantIds).del();
      await trx('expenses').whereIn('tenant_id', tenantIds).del();
      await trx('todos').whereIn('tenant_id', tenantIds).del();
      await trx('invoices').whereIn('tenant_id', tenantIds).del();
      await trx('invitations').whereIn('tenant_id', tenantIds).del();
      await trx('settings').whereIn('tenant_id', tenantIds).del();
      await trx('warehouses').whereIn('tenant_id', tenantIds).del();
      await trx('audit_logs').whereIn('tenant_id', tenantIds).del();
      await trx('organization_relationships')
        .whereIn('parent_tenant_id', tenantIds)
        .orWhereIn('child_tenant_id', tenantIds)
        .del();
      await trx('supplier_relationships')
        .whereIn('admin_tenant_id', tenantIds)
        .orWhereIn('vendor_tenant_id', tenantIds)
        .del();
      await trx('tenants').whereIn('id', tenantIds).update({ owner_id: null, parent_tenant_id: null });
    }

    if (userIds.length > 0) {
      await trx('users').whereIn('id', userIds).del();
    }
    if (tenantIds.length > 0) {
      await trx('tenants').whereIn('id', tenantIds).del();
    }

    return { removedTenants: tenantIds.length, removedUsers: userIds.length };
  });
}

async function seedDemoEnvironment({ writeCredentialsFile = false, password } = {}) {
  assertDemoSeedAllowed();

  // Clean existing demo records first so reseeding is 100% idempotent
  await resetDemoTenant(db);

  const rawPassword =
    password ||
    process.env.DEMO_USER_PASSWORD ||
    `KnotiqueDemo#${crypto.randomBytes(4).toString('hex')}`;
  const passwordHash = await bcrypt.hash(rawPassword, 10);

  const submissionImgSize = ensureDemoAsset(SUBMISSIONS_DIR, 'demo-proof-bunny.png', [25, 60, 50]);
  const attachmentImgSize = ensureDemoAsset(ATTACHMENTS_DIR, 'demo-spec-pattern.png', [120, 148, 125]);
  ensureDemoAsset(PORTFOLIO_DIR, 'demo-portfolio-1.png', [201, 149, 88]);
  ensureDemoAsset(PORTFOLIO_DIR, 'demo-portfolio-2.png', [25, 60, 50]);

  const summary = await db.transaction(async (trx) => {
    await ensurePlansPresent(trx);

    const extractId = (val) => (typeof val === 'object' ? val.id : val);

    // 1. Seed three coherent demo organizations
    const [primaryTidRaw] = await trx('tenants').insert({
      name: 'Thread & Bloom Studio',
      slug: DEMO_SLUGS.PRIMARY,
      business_category: 'Handcrafted Crochet & Fiber Arts',
      plan_id: 'growth',
      subscription_status: 'active',
      billing_cycle: 'monthly',
      plan_activated_at: isoOffset(-18),
      current_period_start: null,
      current_period_end: null,
      trial_ends_at: null,
      tenant_type: TENANT_TYPES.BUSINESS,
      status: ACCOUNT_STATUS.ACTIVE,
      onboarding_dismissed: false,
    }).returning('id');
    const primaryTid = extractId(primaryTidRaw);

    const [vendorTidRaw] = await trx('tenants').insert({
      name: 'KalaWeave Supply Co.',
      slug: DEMO_SLUGS.VENDOR,
      business_category: 'Artisan Yarn & Dye Works',
      plan_id: 'free_trial',
      subscription_status: 'trialing',
      trial_ends_at: isoOffset(10),
      plan_activated_at: isoOffset(-4),
      billing_cycle: null,
      tenant_type: TENANT_TYPES.VENDOR,
      status: ACCOUNT_STATUS.ACTIVE,
      onboarding_dismissed: false,
    }).returning('id');
    const vendorTid = extractId(vendorTidRaw);

    const [subvendorTidRaw] = await trx('tenants').insert({
      name: 'Deccan Stitch Collective',
      slug: DEMO_SLUGS.SUBVENDOR,
      business_category: 'Boutique Craft Assembly Unit',
      plan_id: 'starter',
      subscription_status: 'active',
      billing_cycle: 'monthly',
      plan_activated_at: isoOffset(-35),
      tenant_type: TENANT_TYPES.SUBVENDOR,
      parent_tenant_id: vendorTid,
      status: ACCOUNT_STATUS.ACTIVE,
      onboarding_dismissed: false,
    }).returning('id');
    const subvendorTid = extractId(subvendorTidRaw);

    const tenantIdByKey = {
      PRIMARY: primaryTid,
      VENDOR: vendorTid,
      SUBVENDOR: subvendorTid,
    };

    // 2. Seed all role accounts cleanly
    const userByKey = {};
    for (const spec of DEMO_USERS) {
      const [uIdRaw] = await trx('users').insert({
        tenant_id: tenantIdByKey[spec.tenantKey],
        name: spec.name,
        email: spec.email,
        password_hash: passwordHash,
        role: spec.role,
        wage_mode: spec.wage_mode,
        wage_rate: spec.wage_rate,
        status: spec.status,
        is_active: spec.is_active,
        token_version: 1,
        phone: spec.phone,
        description: spec.description,
      }).returning('id');
      userByKey[spec.key] = { ...spec, id: extractId(uIdRaw), tenant_id: tenantIdByKey[spec.tenantKey] };
    }

    await trx('tenants').where('id', primaryTid).update({ owner_id: userByKey.owner.id });
    await trx('tenants').where('id', vendorTid).update({ owner_id: userByKey.vendor.id });
    await trx('tenants').where('id', subvendorTid).update({ owner_id: userByKey.subvendor.id });

    // Organization & Supplier relationships
    await trx('organization_relationships').insert({
      parent_tenant_id: vendorTid,
      child_tenant_id: subvendorTid,
      relationship_type: RELATIONSHIP_TYPES.VENDOR_SUBVENDOR,
      status: 'active',
      created_by: userByKey.vendor.id,
    });
    await trx('supplier_relationships').insert({
      admin_tenant_id: primaryTid,
      vendor_tenant_id: vendorTid,
      category: 'Specialty Dyed Cotton & Yarns',
      status: 'active',
      notes: 'Primary supplier for organic combed cotton and raffia yarns',
    });

    // 3. Settings & Warehouses
    await trx('settings').insert([
      { tenant_id: primaryTid, key: 'business_name', value: JSON.stringify('Thread & Bloom Studio') },
      { tenant_id: primaryTid, key: 'labor_cost_per_minute', value: JSON.stringify(1.5) },
      { tenant_id: primaryTid, key: 'platform_commissions', value: JSON.stringify({ amazon: 15, etsy: 6.5, meesho: 12, flipkart: 18, myntra: 20 }) },
      { tenant_id: primaryTid, key: 'currency', value: JSON.stringify('INR') },
    ]);

    await trx('warehouses').insert([
      {
        tenant_id: primaryTid,
        name: 'Bengaluru Indiranagar Studio',
        code: 'TB-BLR-01',
        address_line1: '42, 12th Main Road, HAL 2nd Stage',
        city: 'Bengaluru',
        state: 'Karnataka',
        postal_code: '560008',
        country: 'India',
        is_active: true,
      },
      {
        tenant_id: primaryTid,
        name: 'Jaipur Finishing & Dispatch Hub',
        code: 'TB-JAI-02',
        address_line1: '18 Artisan Lane, C-Scheme',
        city: 'Jaipur',
        state: 'Rajasthan',
        postal_code: '302001',
        country: 'India',
        is_active: true,
      },
    ]);

    // 4. Invitations (Pending & Revoked)
    const inviteSeedSpecs = [
      { email: 'aarohi.artisan@threadandbloom.demo', role: ROLES.WORKER, status: INVITATION_STATUS.PENDING, expires_at: isoOffset(6) },
      { email: 'kiran.ops@threadandbloom.demo', role: ROLES.ADMIN, status: INVITATION_STATUS.PENDING, expires_at: isoOffset(5) },
      { email: 'former.apprentice@threadandbloom.demo', role: ROLES.WORKER, status: INVITATION_STATUS.REVOKED, expires_at: isoOffset(3) },
    ];
    for (const inv of inviteSeedSpecs) {
      const hash = crypto.createHash('sha256').update(crypto.randomBytes(24).toString('hex')).digest('hex');
      await trx('invitations').insert({
        tenant_id: primaryTid,
        email: inv.email,
        role: inv.role,
        invited_by: userByKey.owner.id,
        token_hash: hash,
        status: inv.status,
        expires_at: inv.expires_at,
      });
    }

    // 5. Crocheter Portfolio Showcase items
    await trx('crocheter_portfolios').insert([
      {
        user_id: userByKey.worker_meera.id,
        tenant_id: primaryTid,
        image_url: '/uploads/portfolio/demo-portfolio-1.png',
        title: 'Heirloom Sage Rabbit Collection',
        caption: 'Tight single-crochet stitch tension in organic combed cotton.',
      },
      {
        user_id: userByKey.worker_rohan.id,
        tenant_id: primaryTid,
        image_url: '/uploads/portfolio/demo-portfolio-2.png',
        title: 'Structured Raffia Market Tote',
        caption: 'Double-reinforced base gusset with solid brass rings.',
      },
    ]);

    // 6. Raw Materials (14 materials: healthy, low-stock, and out-of-stock)
    const materialSpecs = [
      { key: 'yarn_ivory', name: 'Combed Cotton Yarn - Ivory', category: 'Yarn', unit: 'kg', stock_quantity: 28.5, cost_per_unit: 620, supplier: 'KalaWeave Supply Co.', reorder_threshold: 8 },
      { key: 'yarn_sage', name: 'Combed Cotton Yarn - Forest Sage', category: 'Yarn', unit: 'kg', stock_quantity: 22.0, cost_per_unit: 640, supplier: 'KalaWeave Supply Co.', reorder_threshold: 8 },
      { key: 'yarn_terracotta', name: 'Organic Yarn - Terracotta Clay', category: 'Yarn', unit: 'kg', stock_quantity: 14.2, cost_per_unit: 660, supplier: 'KalaWeave Supply Co.', reorder_threshold: 6 },
      { key: 'yarn_mustard', name: 'Mercerized Yarn - Marigold Gold', category: 'Yarn', unit: 'kg', stock_quantity: 3.5, cost_per_unit: 710, supplier: 'KalaWeave Supply Co.', reorder_threshold: 6 }, // LOW STOCK
      { key: 'raffia_natural', name: 'Natural Paper Raffia Spool', category: 'Cord & Fiber', unit: 'roll', stock_quantity: 36, cost_per_unit: 290, supplier: 'Coimbatore Natural Fibers', reorder_threshold: 10 },
      { key: 'stuffing_fiber', name: 'Organic Hypoallergenic Polyfill', category: 'Stuffing', unit: 'kg', stock_quantity: 18.0, cost_per_unit: 240, supplier: 'Surat Trim House', reorder_threshold: 5 },
      { key: 'safety_eyes', name: 'Safety Eyes 10mm Matte Black (Pair)', category: 'Hardware', unit: 'pcs', stock_quantity: 420, cost_per_unit: 6.5, supplier: 'Surat Trim House', reorder_threshold: 100 },
      { key: 'brass_clasp', name: 'Antique Brass Swivel Clasp 25mm', category: 'Hardware', unit: 'pcs', stock_quantity: 0, cost_per_unit: 38, supplier: 'Jaipur Metal Craft', reorder_threshold: 40 }, // OUT OF STOCK
      { key: 'wood_handles', name: 'Handcrafted Beechwood Bag Handles', category: 'Hardware', unit: 'pair', stock_quantity: 4, cost_per_unit: 185, supplier: 'Channapatna Woodworks', reorder_threshold: 10 }, // LOW STOCK
      { key: 'linen_lining', name: 'Unbleached Cotton Linen Lining', category: 'Fabric', unit: 'm', stock_quantity: 48, cost_per_unit: 145, supplier: 'KalaWeave Supply Co.', reorder_threshold: 12 },
      { key: 'kraft_boxes', name: 'Rigid Kraft Mailer Gift Box', category: 'Packaging', unit: 'pcs', stock_quantity: 165, cost_per_unit: 34, supplier: 'PackCraft India', reorder_threshold: 40 },
      { key: 'woven_labels', name: 'Woven Thread & Bloom Sewn Tags', category: 'Packaging', unit: 'pcs', stock_quantity: 380, cost_per_unit: 8.2, supplier: 'PackCraft India', reorder_threshold: 80 },
      { key: 'crochet_hook_set', name: 'Rosewood Crochet Hook 3.5mm', category: 'Tools', unit: 'pcs', stock_quantity: 0, cost_per_unit: 220, supplier: 'Channapatna Woodworks', reorder_threshold: 5 }, // OUT OF STOCK
      { key: 'lavender_sachets', name: 'Dried Kashmiri Lavender Gift Pouch', category: 'Packaging', unit: 'pcs', stock_quantity: 95, cost_per_unit: 28, supplier: 'KalaWeave Supply Co.', reorder_threshold: 25 },
    ];

    const materialMap = {};
    for (const m of materialSpecs) {
      const [idRaw] = await trx('raw_materials').insert({
        tenant_id: primaryTid,
        name: m.name,
        category: m.category,
        unit: m.unit,
        stock_quantity: m.stock_quantity,
        cost_per_unit: m.cost_per_unit,
        avg_cost_per_unit: m.cost_per_unit,
        supplier: m.supplier,
        reorder_threshold: m.reorder_threshold,
      }).returning('id');
      materialMap[m.key] = { ...m, id: extractId(idRaw) };
    }

    // 7. Purchases (paid & pending)
    const purchaseSpecs = [
      { matKey: 'yarn_ivory', qty: 30, cost: 620, supplier: 'KalaWeave Supply Co.', daysAgo: 22, status: 'paid', notes: 'Monthly white & cream batch #KW-401' },
      { matKey: 'yarn_sage', qty: 25, cost: 640, supplier: 'KalaWeave Supply Co.', daysAgo: 20, status: 'paid', notes: 'Custom forest sage dye lot' },
      { matKey: 'yarn_terracotta', qty: 18, cost: 660, supplier: 'KalaWeave Supply Co.', daysAgo: 15, status: 'pending', notes: 'Net-30 vendor invoice KW-412' },
      { matKey: 'raffia_natural', qty: 40, cost: 290, supplier: 'Coimbatore Natural Fibers', daysAgo: 12, status: 'paid', notes: 'Summer tote stock' },
      { matKey: 'stuffing_fiber', qty: 20, cost: 240, supplier: 'Surat Trim House', daysAgo: 10, status: 'paid', notes: 'Carded washable polyfill' },
      { matKey: 'kraft_boxes', qty: 200, cost: 34, supplier: 'PackCraft India', daysAgo: 8, status: 'pending', notes: 'Printed festive box run' },
      { matKey: 'linen_lining', qty: 50, cost: 145, supplier: 'KalaWeave Supply Co.', daysAgo: 5, status: 'paid', notes: 'Inner pocket cotton lining' },
      { matKey: 'wood_handles', qty: 15, cost: 185, supplier: 'Channapatna Woodworks', daysAgo: 3, status: 'pending', notes: 'Turned beechwood D-handles' },
    ];
    for (const p of purchaseSpecs) {
      await trx('purchase_log').insert({
        tenant_id: primaryTid,
        material_id: materialMap[p.matKey].id,
        quantity: p.qty,
        cost_per_unit: p.cost,
        total_cost: Number((p.qty * p.cost).toFixed(2)),
        supplier: p.supplier,
        purchase_date: dateOffset(-p.daysAgo),
        notes: p.notes,
        created_by: userByKey.admin.id,
        payment_status: p.status,
        payment_date: p.status === 'paid' ? dateOffset(-p.daysAgo) : null,
      });
    }

    // 8. Products (16 rich handcrafted crochet catalog items) + BOM + Platforms + Finished Stock
    const productSpecs = [
      { key: 'sage_bunny', name: 'Heirloom Sage Crochet Bunny', sku: 'TB-PLU-001', category: 'Plushies', mins: 95, labor: 165, stock: 18, reorder: 6, price: 1199, bom: [['yarn_sage', 0.14], ['stuffing_fiber', 0.12], ['safety_eyes', 1], ['kraft_boxes', 1]] },
      { key: 'ivory_bear', name: 'Organic Cotton Teddy Plush', sku: 'TB-PLU-002', category: 'Plushies', mins: 105, labor: 175, stock: 14, reorder: 5, price: 1299, bom: [['yarn_ivory', 0.16], ['stuffing_fiber', 0.14], ['safety_eyes', 1], ['kraft_boxes', 1]] },
      { key: 'terracotta_fox', name: 'Autumn Clay Fox Amigurumi', sku: 'TB-PLU-003', category: 'Plushies', mins: 110, labor: 185, stock: 4, reorder: 6, price: 1399, bom: [['yarn_terracotta', 0.15], ['stuffing_fiber', 0.12], ['safety_eyes', 1], ['kraft_boxes', 1]] },
      { key: 'raffia_tote', name: 'Structured Raffia Market Tote', sku: 'TB-BAG-001', category: 'Bags & Totes', mins: 140, labor: 240, stock: 11, reorder: 4, price: 2199, bom: [['raffia_natural', 2], ['linen_lining', 0.7], ['wood_handles', 1], ['woven_labels', 1]] },
      { key: 'sage_sling', name: 'Crossbody Botanical Sling Bag', sku: 'TB-BAG-002', category: 'Bags & Totes', mins: 115, labor: 195, stock: 9, reorder: 4, price: 1699, bom: [['yarn_sage', 0.25], ['linen_lining', 0.45], ['woven_labels', 1]] },
      { key: 'ivory_clutch', name: 'Pearl Handle Evening Pouch', sku: 'TB-BAG-003', category: 'Bags & Totes', mins: 85, labor: 150, stock: 2, reorder: 5, price: 1449, bom: [['yarn_ivory', 0.18], ['linen_lining', 0.3], ['kraft_boxes', 1]] },
      { key: 'daisy_cushion', name: 'Marigold Tufted Cushion Cover (16")', sku: 'TB-HOM-001', category: 'Home Decor', mins: 150, labor: 250, stock: 12, reorder: 4, price: 1899, bom: [['yarn_ivory', 0.32], ['yarn_mustard', 0.1], ['woven_labels', 1]] },
      { key: 'coaster_set', name: 'Botanical Scalloped Coasters (Set of 4)', sku: 'TB-HOM-002', category: 'Home Decor', mins: 50, labor: 90, stock: 34, reorder: 10, price: 599, bom: [['yarn_sage', 0.08], ['yarn_ivory', 0.04], ['kraft_boxes', 1]] },
      { key: 'plant_hanger', name: 'Macrame Braided Plant Hanger', sku: 'TB-HOM-003', category: 'Home Decor', mins: 65, labor: 115, stock: 21, reorder: 6, price: 799, bom: [['raffia_natural', 1], ['woven_labels', 1]] },
      { key: 'baby_blanket', name: 'Heirloom Waffle Baby Blanket', sku: 'TB-BAB-001', category: 'Baby & Nursery', mins: 240, labor: 380, stock: 6, reorder: 3, price: 2899, bom: [['yarn_ivory', 0.55], ['yarn_sage', 0.18], ['lavender_sachets', 1], ['kraft_boxes', 1]] },
      { key: 'baby_booties', name: 'Soft Sage Newborn Booties Pair', sku: 'TB-BAB-002', category: 'Baby & Nursery', mins: 45, labor: 85, stock: 19, reorder: 6, price: 549, bom: [['yarn_sage', 0.07], ['kraft_boxes', 1]] },
      { key: 'rattle_bunny', name: 'Beechwood Ring Teether Rattle', sku: 'TB-BAB-003', category: 'Baby & Nursery', mins: 55, labor: 95, stock: 0, reorder: 5, price: 699, bom: [['yarn_ivory', 0.08], ['stuffing_fiber', 0.05], ['safety_eyes', 1]] },
      { key: 'bucket_hat', name: 'Sun-Kissed Granny Square Bucket Hat', sku: 'TB-WEA-001', category: 'Wearables', mins: 90, labor: 155, stock: 15, reorder: 5, price: 1149, bom: [['yarn_ivory', 0.15], ['yarn_terracotta', 0.08], ['woven_labels', 1]] },
      { key: 'crochet_vest', name: 'Meadow Checkered Sweater Vest', sku: 'TB-WEA-002', category: 'Wearables', mins: 210, labor: 340, stock: 5, reorder: 3, price: 2499, bom: [['yarn_sage', 0.35], ['yarn_ivory', 0.25], ['woven_labels', 1]] },
      { key: 'sunflower_garland', name: 'Marigold & Vine Wall Garland', sku: 'TB-HOM-004', category: 'Home Decor', mins: 75, labor: 130, stock: 8, reorder: 4, price: 949, bom: [['yarn_mustard', 0.1], ['yarn_sage', 0.08], ['kraft_boxes', 1]] },
      { key: 'desk_basket', name: 'Ribbed Cotton Valet Desk Tray', sku: 'TB-HOM-005', category: 'Home Decor', mins: 60, labor: 105, stock: 24, reorder: 6, price: 699, bom: [['yarn_terracotta', 0.16], ['woven_labels', 1]] },
    ];

    const productMap = {};
    for (const pr of productSpecs) {
      const [idRaw] = await trx('products').insert({
        tenant_id: primaryTid,
        name: pr.name,
        sku: pr.sku,
        category: pr.category,
        description: `${pr.name} — hand-crocheted in small batches by Thread & Bloom Studio.`,
        standard_time_minutes: pr.mins,
        labor_cost_per_unit: pr.labor,
        bunch_size: 1,
        is_active: true,
      }).returning('id');
      const pid = extractId(idRaw);
      productMap[pr.key] = { ...pr, id: pid };

      await trx('product_bom').insert(
        pr.bom.map(([matKey, qty]) => ({
          product_id: pid,
          material_id: materialMap[matKey].id,
          quantity_per_unit: qty,
        }))
      );

      // Growth plan supports up to 3 active marketplace platforms
      await trx('product_platforms').insert([
        { product_id: pid, platform: 'amazon', selling_price: pr.price, commission_pct: 15 },
        { product_id: pid, platform: 'etsy', selling_price: Math.round(pr.price * 1.1), commission_pct: 6.5 },
        { product_id: pid, platform: 'meesho', selling_price: Math.round(pr.price * 0.92), commission_pct: 12 },
      ]);

      await trx('finished_goods_stock').insert({
        tenant_id: primaryTid,
        product_id: pid,
        quantity: pr.stock,
        reorder_threshold: pr.reorder,
      });
    }

    // 9. Orders (24 varied customer orders across amazon, etsy, meesho)
    const orderRows = [
      ['AMZ-TB-9011', 'amazon', 'sage_bunny', 2, 'delivered', 'received', 24, 'Riya Sengupta', 'Bengaluru', 'Karnataka', '560038'],
      ['AMZ-TB-9012', 'amazon', 'raffia_tote', 1, 'delivered', 'received', 22, 'Kabir Malhotra', 'Mumbai', 'Maharashtra', '400050'],
      ['ETS-TB-8013', 'etsy', 'baby_blanket', 1, 'delivered', 'received', 21, 'Nandini Iyer', 'Chennai', 'Tamil Nadu', '600020'],
      ['MSH-TB-7014', 'meesho', 'coaster_set', 3, 'delivered', 'received', 19, 'Sonal Deshpande', 'Pune', 'Maharashtra', '411004'],
      ['AMZ-TB-9015', 'amazon', 'ivory_bear', 2, 'delivered', 'received', 18, 'Vikash Agarwala', 'Kolkata', 'West Bengal', '700019'],
      ['ETS-TB-8016', 'etsy', 'daisy_cushion', 2, 'delivered', 'received', 16, 'Tara Fernandez', 'Kochi', 'Kerala', '682016'],
      ['MSH-TB-7017', 'meesho', 'plant_hanger', 2, 'delivered', 'pending', 15, 'Manisha Verma', 'Jaipur', 'Rajasthan', '302006'],
      ['AMZ-TB-9018', 'amazon', 'bucket_hat', 1, 'shipped', 'pending', 13, 'Siddharth Nair', 'Hyderabad', 'Telangana', '500033'],
      ['ETS-TB-8019', 'etsy', 'crochet_vest', 1, 'shipped', 'received', 12, 'Anjali Bansal', 'New Delhi', 'Delhi', '110016'],
      ['AMZ-TB-9020', 'amazon', 'sage_sling', 1, 'shipped', 'pending', 11, 'Rhea Kapoor', 'Mumbai', 'Maharashtra', '400001'],
      ['MSH-TB-7021', 'meesho', 'baby_booties', 4, 'packed', 'pending', 9, 'Deepak Joshi', 'Ahmedabad', 'Gujarat', '380009'],
      ['ETS-TB-8022', 'etsy', 'sunflower_garland', 2, 'packed', 'received', 8, 'Shruti Rao', 'Bengaluru', 'Karnataka', '560042'],
      ['AMZ-TB-9023', 'amazon', 'desk_basket', 3, 'packed', 'pending', 7, 'Harish Kulkarni', 'Pune', 'Maharashtra', '411038'],
      ['MSH-TB-7024', 'meesho', 'coaster_set', 2, 'returned', 'pending', 14, 'Meenakshi S', 'Madurai', 'Tamil Nadu', '625001'],
      ['AMZ-TB-9025', 'amazon', 'terracotta_fox', 1, 'cancelled', 'pending', 10, 'Rohan Saxena', 'Lucknow', 'Uttar Pradesh', '226001'],
      ['ETS-TB-8026', 'etsy', 'sage_bunny', 1, 'pending', 'pending', 5, 'Divya Krishnan', 'Chennai', 'Tamil Nadu', '600004'],
      ['AMZ-TB-9027', 'amazon', 'raffia_tote', 2, 'pending', 'pending', 4, 'Gaurav Khanna', 'Gurugram', 'Haryana', '122002'],
      ['MSH-TB-7028', 'meesho', 'plant_hanger', 3, 'pending', 'pending', 3, 'Pooja Chawla', 'Chandigarh', 'Punjab', '160017'],
      ['ETS-TB-8029', 'etsy', 'ivory_clutch', 1, 'pending', 'pending', 2, 'Kritika Sen', 'Bengaluru', 'Karnataka', '560001'],
      ['AMZ-TB-9030', 'amazon', 'baby_blanket', 1, 'pending', 'pending', 2, 'Arjun Reddy', 'Hyderabad', 'Telangana', '500081'],
      ['MSH-TB-7031', 'meesho', 'desk_basket', 2, 'delivered', 'received', 17, 'Nisha Jain', 'Indore', 'Madhya Pradesh', '452001'],
      ['AMZ-TB-9032', 'amazon', 'rattle_bunny', 2, 'pending', 'pending', 1, 'Swati Hegde', 'Mysuru', 'Karnataka', '570001'], // Stock flagged (stock=0)
      ['ETS-TB-8033', 'etsy', 'bucket_hat', 2, 'shipped', 'received', 6, 'Aditi Bose', 'Kolkata', 'West Bengal', '700029'],
      ['AMZ-TB-9034', 'amazon', 'terracotta_fox', 2, 'delivered', 'received', 20, 'Karan Gill', 'Noida', 'Uttar Pradesh', '201301'],
    ];

    let firstOrderId = null;
    for (const [extId, platform, prodKey, qty, status, payStatus, daysAgo, custName, city, state, pin] of orderRows) {
      const prod = productMap[prodKey];
      const listing = platform === 'etsy' ? Math.round(prod.price * 1.1) : platform === 'meesho' ? Math.round(prod.price * 0.92) : prod.price;
      const unitNet = Math.round(listing * 0.88);
      const [oIdRaw] = await trx('orders').insert({
        tenant_id: primaryTid,
        platform,
        external_order_id: extId,
        product_id: prod.id,
        sku: prod.sku,
        product_name: prod.name,
        quantity: qty,
        unit_price: unitNet,
        listing_price: listing,
        order_date: dateOffset(-daysAgo),
        status,
        customer_name: custName,
        customer_city: city,
        customer_state: state,
        customer_address: `${city}, ${state} - ${pin}`,
        customer_pincode: pin,
        shipping_deadline: dateOffset(-daysAgo + 3),
        stock_flagged: prod.stock < qty && ['pending'].includes(status),
        payment_status: payStatus,
        payment_received_amount: payStatus === 'received' ? unitNet * qty : null,
        payment_received_date: payStatus === 'received' ? dateOffset(-Math.max(1, daysAgo - 2)) : null,
      }).returning('id');
      if (!firstOrderId) firstOrderId = extractId(oIdRaw);
    }

    // Platform settlement payments (received payouts from channels)
    await trx('platform_settlement_payments').insert([
      { tenant_id: primaryTid, platform: 'amazon', amount: 8450, settlement_date: dateOffset(-14), reference_no: 'NEFT-AMZ-2601', notes: 'Bi-weekly Amazon seller disbursement', created_by: userByKey.owner.id },
      { tenant_id: primaryTid, platform: 'etsy', amount: 6120, settlement_date: dateOffset(-10), reference_no: 'ETSY-DEP-8842', notes: 'Etsy India fortnightly deposit', created_by: userByKey.admin.id },
      { tenant_id: primaryTid, platform: 'meesho', amount: 3480, settlement_date: dateOffset(-7), reference_no: 'MSH-NEFT-559', notes: 'Meesho supplier remittance cycle', created_by: userByKey.admin.id },
      { tenant_id: primaryTid, platform: 'amazon', amount: 4820, settlement_date: dateOffset(-2), reference_no: 'NEFT-AMZ-2619', notes: 'Recent Amazon settlement transfer', created_by: userByKey.owner.id },
    ]);

    // 10. Production Requests, Recipients, Bids, Progress, Submissions, Attachments
    const [pr1Raw] = await trx('production_requests').insert({
      tenant_id: primaryTid,
      request_code: 'PR-TB-101',
      created_by: userByKey.owner.id,
      target_role: ROLES.WORKER,
      scope_type: 'broadcast',
      product_id: productMap.sage_bunny.id,
      title: 'Festive Sage Bunny Batch (15 Units)',
      description: 'Need 15 tightly stitched Heirloom Sage Crochet Bunnies boxed for upcoming boutique pop-up.',
      specifications: '3.5mm hook, magic ring tension, safety eyes locked before stuffing.',
      quantity: 15,
      unit: 'pieces',
      required_materials: 'Combed Cotton Yarn - Forest Sage, Organic Polyfill, Safety Eyes 10mm',
      target_price: 2550,
      submission_deadline: dateOffset(4),
      completion_deadline: dateOffset(12),
      status: 'open',
      notes: 'Open for internal artisan bids',
    }).returning('id');
    const pr1Id = extractId(pr1Raw);

    await trx('production_request_recipients').insert([
      { request_id: pr1Id, recipient_type: 'user', recipient_id: userByKey.worker_meera.id },
      { request_id: pr1Id, recipient_type: 'user', recipient_id: userByKey.worker_rohan.id },
      { request_id: pr1Id, recipient_type: 'user', recipient_id: userByKey.worker_devika.id },
    ]);

    await trx('production_request_attachments').insert({
      request_id: pr1Id,
      tenant_id: primaryTid,
      file_url: '/uploads/attachments/demo-spec-pattern.png',
      file_name: 'sage-bunny-stitch-chart.png',
      file_type: 'image/png',
      file_size: attachmentImgSize,
      created_by: userByKey.owner.id,
    });

    await trx('production_bids').insert([
      {
        request_id: pr1Id,
        bidder_type: 'user',
        bidder_id: userByKey.worker_meera.id,
        bidder_user_id: userByKey.worker_meera.id,
        proposed_price: 2475,
        quantity: 15,
        estimated_completion_date: dateOffset(10),
        notes: 'Can complete full batch in 10 days with uniform tension.',
        status: 'submitted',
      },
      {
        request_id: pr1Id,
        bidder_type: 'user',
        bidder_id: userByKey.worker_devika.id,
        bidder_user_id: userByKey.worker_devika.id,
        proposed_price: 2625,
        quantity: 15,
        estimated_completion_date: dateOffset(11),
        notes: 'Can finish with custom ear embroidery.',
        status: 'submitted',
      },
    ]);

    const [pr2Raw] = await trx('production_requests').insert({
      tenant_id: primaryTid,
      request_code: 'PR-TB-102',
      created_by: userByKey.admin.id,
      target_role: ROLES.WORKER,
      scope_type: 'direct',
      product_id: productMap.ivory_bear.id,
      title: 'Organic Teddy Plush Pre-Order (10 Units)',
      description: 'Priority Amazon restock for Organic Cotton Teddy Plush.',
      quantity: 10,
      unit: 'pieces',
      target_price: 1750,
      submission_deadline: dateOffset(-5),
      completion_deadline: dateOffset(5),
      status: 'submitted_for_review',
      awarded_to_type: 'user',
      awarded_to_id: userByKey.worker_meera.id,
      awarded_at: isoOffset(-6),
      accepted_at: isoOffset(-6),
    }).returning('id');
    const pr2Id = extractId(pr2Raw);

    await trx('production_request_recipients').insert({
      request_id: pr2Id,
      recipient_type: 'user',
      recipient_id: userByKey.worker_meera.id,
    });
    const [pr2BidRaw] = await trx('production_bids').insert({
      request_id: pr2Id,
      bidder_type: 'user',
      bidder_id: userByKey.worker_meera.id,
      bidder_user_id: userByKey.worker_meera.id,
      proposed_price: 1750,
      quantity: 10,
      estimated_completion_date: dateOffset(4),
      notes: 'Started immediately upon material pickup.',
      status: 'accepted',
    }).returning('id');
    await trx('production_requests').where('id', pr2Id).update({ awarded_bid_id: extractId(pr2BidRaw) });

    await trx('production_progress_logs').insert([
      { request_id: pr2Id, logged_by: userByKey.worker_meera.id, quantity_completed: 6, notes: 'Bodies and ears assembled.', status: 'progress' },
      { request_id: pr2Id, logged_by: userByKey.worker_meera.id, quantity_completed: 10, notes: 'All 10 stitched, tagged, and ready for QA check.', status: 'submitted_for_review' },
    ]);

    const [sub1Raw] = await trx('production_submissions').insert({
      production_request_id: pr2Id,
      worker_id: userByKey.worker_meera.id,
      tenant_id: primaryTid,
      notes: 'Completed 10 Organic Teddy units, woven labels sewn inside left seam.',
      quantity_completed: 10,
      status: 'pending_approval',
    }).returning('id');
    await trx('production_submission_media').insert({
      submission_id: extractId(sub1Raw),
      file_url: '/uploads/submissions/demo-proof-bunny.png',
      file_type: 'image',
      mime_type: 'image/png',
      original_name: 'teddy-batch-qc.png',
      file_size: submissionImgSize,
    });

    const [pr3Raw] = await trx('production_requests').insert({
      tenant_id: vendorTid,
      request_code: 'PR-KV-201',
      created_by: userByKey.vendor.id,
      target_role: ROLES.SUBVENDOR,
      scope_type: 'direct',
      product_id: null,
      title: 'Tassel & Lining Finishing Lot (40 Kits)',
      description: 'Linen interior pocket stitching & tassel attachment assigned to Deccan Stitch Collective.',
      quantity: 40,
      unit: 'kits',
      target_price: 4400,
      submission_deadline: dateOffset(-12),
      completion_deadline: dateOffset(-2),
      status: 'completed',
      awarded_to_type: 'tenant',
      awarded_to_id: subvendorTid,
      awarded_at: isoOffset(-13),
      accepted_at: isoOffset(-12),
      completed_at: isoOffset(-2),
    }).returning('id');
    const pr3Id = extractId(pr3Raw);
    await trx('production_request_recipients').insert({
      request_id: pr3Id,
      recipient_type: 'tenant',
      recipient_id: subvendorTid,
    });

    const [pr4Raw] = await trx('production_requests').insert({
      tenant_id: primaryTid,
      request_code: 'PR-TB-104',
      created_by: userByKey.owner.id,
      target_role: ROLES.VENDOR,
      scope_type: 'direct',
      product_id: productMap.baby_blanket.id,
      title: 'Custom Natural-Dyed Yarn Mill Lot (25kg)',
      description: 'Dye and wind 25kg sage & ivory combed cotton cones for Q4 blanket production.',
      quantity: 25,
      unit: 'kg',
      target_price: 15500,
      submission_deadline: dateOffset(5),
      completion_deadline: dateOffset(14),
      status: 'open',
    }).returning('id');
    await trx('production_request_recipients').insert({
      request_id: extractId(pr4Raw),
      recipient_type: 'tenant',
      recipient_id: vendorTid,
    });

    // 11. Production Entries (16 entries across workers & dates)
    const prodEntries = [
      ['worker_meera', 'sage_bunny', 6, 0, 21, 990, null, 'paid'],
      ['worker_meera', 'ivory_bear', 5, 0, 18, 875, null, 'paid'],
      ['worker_meera', 'terracotta_fox', 4, 1, 8, 740, null, 'ordered'],
      ['worker_rohan', 'raffia_tote', 4, 0, 19, 960, null, 'paid'],
      ['worker_rohan', 'sage_sling', 5, 0, 14, 975, null, 'received'],
      ['worker_rohan', 'raffia_tote', 3, 0, 4, 720, null, 'ordered'],
      ['worker_kavita', 'baby_blanket', 2, 0, 20, 1520, 8.0, 'paid'],
      ['worker_kavita', 'daisy_cushion', 4, 0, 12, 1330, 7.0, 'received'],
      ['worker_kavita', 'baby_blanket', 1, 0, 3, 760, 4.0, 'ordered'],
      ['worker_zoya', 'bucket_hat', 6, 0, 17, 960, 7.5, 'paid'],
      ['worker_zoya', 'crochet_vest', 2, 0, 10, 960, 8.0, 'received'],
      ['worker_zoya', 'bucket_hat', 4, 0, 2, 960, 7.5, 'ordered'],
      ['worker_devika', 'coaster_set', 10, 0, 16, 900, null, 'paid'],
      ['worker_devika', 'plant_hanger', 7, 0, 11, 805, null, 'received'],
      ['worker_devika', 'sunflower_garland', 4, 0, 6, 520, null, 'ordered'],
      ['worker_devika', 'desk_basket', 6, 1, 1, 630, null, 'ordered'],
    ];
    for (const [wKey, pKey, qty, defects, daysAgo, labor, hours, st] of prodEntries) {
      await trx('production_entries').insert({
        tenant_id: primaryTid,
        worker_id: userByKey[wKey].id,
        product_id: productMap[pKey].id,
        quantity: qty,
        defect_count: defects,
        production_date: dateOffset(-daysAgo),
        labor_cost: labor,
        hours_worked: hours,
        status: st,
        is_paid: st === 'paid',
        paid_at: st === 'paid' ? isoOffset(-Math.max(1, daysAgo - 1)) : null,
        notes: `${productMap[pKey].name} production log`,
      });
    }

    // 12. Payouts (5 worker payouts across 'paid', 'received', 'ordered')
    const payoutSpecs = [
      { wKey: 'worker_meera', start: -25, end: -16, pieces: 11, hours: 0, days: 2, amount: 1865, status: 'paid', notes: 'Cleared via UPI cycle #1' },
      { wKey: 'worker_rohan', start: -25, end: -16, pieces: 4, hours: 0, days: 1, amount: 960, status: 'paid', notes: 'Bank NEFT settled' },
      { wKey: 'worker_kavita', start: -15, end: -9, pieces: 4, hours: 7, days: 1, amount: 1330, status: 'received', notes: 'Voucher acknowledged by artisan' },
      { wKey: 'worker_zoya', start: -15, end: -9, pieces: 2, hours: 8, days: 1, amount: 960, status: 'received', notes: 'Approved for Friday release' },
      { wKey: 'worker_devika', start: -8, end: -1, pieces: 10, hours: 0, days: 2, amount: 1150, status: 'ordered', notes: 'Pending batch payout run' },
    ];
    for (const py of payoutSpecs) {
      await trx('payouts').insert({
        tenant_id: primaryTid,
        worker_id: userByKey[py.wKey].id,
        period_start: dateOffset(py.start),
        period_end: dateOffset(py.end),
        total_pieces: py.pieces,
        total_hours: py.hours,
        total_days: py.days,
        total_amount: py.amount,
        status: py.status,
        paid_at: py.status === 'paid' ? isoOffset(py.end + 1) : null,
        notes: py.notes,
      });
    }

    // 13. Expenses (16 realistic INR business expenses)
    const expenseSpecs = [
      [4200, 'shipping', 0, 'upi', 'BlueDart Surface Express', 'INV-BD-881', 'paid', 'Weekly pan-India courier pickups'],
      [1850, 'office', 0, 'card', 'Indiranagar Studio Rent Share', 'RENT-DEC-01', 'paid', 'Studio utility & Internet fiber'],
      [6500, 'salaries', 5, 'bank_transfer', 'Studio Packing Assistant Stipend', 'SAL-TB-102', 'paid', 'Part-time QC & boxing support'],
      [2490, 'marketing', 6, 'card', 'Meta & Instagram Carousel Boost', 'AD-META-309', 'paid', 'Festive collection reel campaign'],
      [3100, 'equipment', 8, 'upi', 'Ergonomic Bamboo Hook & Steamer Kit', 'EQP-441', 'paid', 'Garment steamer for wearables'],
      [1280, 'shipping', 10, 'upi', 'Delhivery Air Parcel', 'DLV-9921', 'paid', 'Express baby blanket shipping'],
      [920, 'travel', 11, 'cash', 'Channapatna Artisan Pickup Visit', 'TRV-105', 'paid', 'Handle quality sample pickup'],
      [4800, 'marketing', 13, 'bank_transfer', 'Product Flatlay Shoot Props', 'MKT-204', 'pending', 'Ceramic trays & linen backdrops'],
      [1450, 'office', 14, 'upi', 'Thermal Shipping Label Rolls', 'OFF-112', 'paid', '4x6 thermal barcode stickers'],
      [780, 'other', 16, 'cash', 'Studio Tea & Artisan Refreshments', 'MSC-044', 'paid', 'Weekly workshop review meetup'],
      [2950, 'equipment', 18, 'card', 'LED Daylight Studio Ring Lights', 'EQP-418', 'paid', 'Color-accurate product photos'],
      [1940, 'shipping', 19, 'upi', 'India Post Speed Post', 'IPS-772', 'paid', 'Remote pin-code Etsy dispatches'],
      [3400, 'marketing', 21, 'bank_transfer', 'Bengaluru Sunday Soul Pop-Up Stall', 'EVT-TB-09', 'pending', 'Booth deposit for craft showcase'],
      [1120, 'travel', 22, 'upi', 'Local Tempo Material Delivery', 'TRV-089', 'paid', 'Cotton yarn bale transport'],
      [890, 'office', 24, 'card', 'Canva & Photo Archive Storage', 'DIG-019', 'paid', 'Lookbook & care cards print'],
      [1650, 'other', 25, 'cheque', 'Custom Hang-Tag Embossing Die', 'DIE-301', 'paid', 'Brass foil stamp for kraft boxes'],
    ];
    for (const [amt, cat, daysAgo, method, vendor, ref, st, notes] of expenseSpecs) {
      await trx('expenses').insert({
        tenant_id: primaryTid,
        user_id: userByKey.admin.id,
        amount: amt,
        category: cat,
        expense_date: dateOffset(-daysAgo),
        payment_method: method,
        vendor,
        receipt_ref: ref,
        payment_status: st,
        notes,
      });
    }

    // 14. Todos (10 studio operational tasks)
    const todoSpecs = [
      ['Review Meera pending teddy plush QA photos', 'Verify safety eyes and woven label placement on PR-TB-102.', 'pending', 'high', 1],
      ['Reorder Antique Brass Clasps & 3.5mm Hooks', 'Two inventory items reached zero stock this week.', 'pending', 'high', 2],
      ['Approve weekly artisan payouts batch', 'Check Devika ordered piecework payout voucher.', 'in_progress', 'high', 2],
      ['Pack Etsy Priority Order ETS-TB-8026', 'Wrap sage bunny in rigid box with lavender sachet.', 'in_progress', 'medium', 3],
      ['Confirm KalaWeave dye lot turnaround', 'Follow up on PR-TB-104 combed cotton quote.', 'pending', 'medium', 4],
      ['Reconcile Meesho COD remittance statement', 'Verify settlement batch against October delivered orders.', 'pending', 'low', 6],
      ['Photograph Meadow Checkered Vest on model', 'Upload catalog image to Products page.', 'pending', 'medium', 5],
      ['Send reminder to pending invitation Aarohi', 'Share onboarding link via WhatsApp/email.', 'completed', 'low', -1],
      ['Update festival gift wrapping insert copy', 'Added care instructions for hand-washed cotton.', 'completed', 'low', -3],
      ['Calibrate digital kitchen scales for yarn cones', 'Completed monthly inventory weight audit.', 'completed', 'medium', -4],
    ];
    for (const [title, description, status, priority, dueOffset] of todoSpecs) {
      await trx('todos').insert({
        tenant_id: primaryTid,
        user_id: userByKey.owner.id,
        title,
        description,
        status,
        priority,
        due_date: dateOffset(dueOffset),
      });
    }

    // 15. Demo Invoices (is_mock: true, covering paid, unpaid, void)
    await trx('invoices').insert([
      {
        tenant_id: primaryTid,
        plan_id: 'growth',
        billing_cycle: 'monthly',
        is_mock: true,
        invoice_number: 'INV-TB-2026-0001',
        amount: 149900,
        currency: 'INR',
        status: 'paid',
        razorpay_payment_id: 'pay_mock_tb_0001',
        billing_date: isoOffset(-48),
      },
      {
        tenant_id: primaryTid,
        plan_id: 'growth',
        billing_cycle: 'monthly',
        is_mock: true,
        invoice_number: 'INV-TB-2026-0002',
        amount: 149900,
        currency: 'INR',
        status: 'paid',
        razorpay_payment_id: 'pay_mock_tb_0002',
        billing_date: isoOffset(-18),
      },
      {
        tenant_id: primaryTid,
        plan_id: 'business',
        billing_cycle: 'yearly',
        is_mock: true,
        invoice_number: 'INV-TB-2026-0003',
        amount: 2799900,
        currency: 'INR',
        status: 'void',
        razorpay_payment_id: null,
        billing_date: isoOffset(-12),
      },
      {
        tenant_id: primaryTid,
        plan_id: 'growth',
        billing_cycle: 'monthly',
        is_mock: true,
        invoice_number: 'INV-TB-2026-0004',
        amount: 149900,
        currency: 'INR',
        status: 'unpaid',
        razorpay_payment_id: null,
        billing_date: isoOffset(-1),
      },
    ]);

    // 16. Focus Work Sessions
    await trx('work_sessions').insert([
      {
        tenant_id: primaryTid,
        user_id: userByKey.worker_meera.id,
        request_id: pr2Id,
        order_id: null,
        title: 'Organic Teddy Assembly Sprint',
        notes: 'Completed head & ear whipstitching on 4 plushies.',
        start_time: isoOffset(-2),
        end_time: isoOffset(-2),
        duration_seconds: 5400,
        status: 'completed',
      },
      {
        tenant_id: primaryTid,
        user_id: userByKey.owner.id,
        request_id: null,
        order_id: firstOrderId,
        title: 'Festive Packaging & Dispatch Audit',
        notes: 'Checked fragile boxes and shipping deadlines.',
        start_time: isoOffset(-1),
        end_time: isoOffset(-1),
        duration_seconds: 2700,
        status: 'completed',
      },
    ]);

    return {
      tenants: { primaryTid, vendorTid, subvendorTid },
      counts: {
        users: DEMO_USERS.length,
        materials: materialSpecs.length,
        purchases: purchaseSpecs.length,
        products: productSpecs.length,
        orders: orderRows.length,
        production_entries: prodEntries.length,
        payouts: payoutSpecs.length,
        expenses: expenseSpecs.length,
        todos: todoSpecs.length,
        invoices: 4,
      },
    };
  });

  if (writeCredentialsFile) {
    const credsPath = path.resolve(__dirname, '../../DEMO_CREDENTIALS.local.md');
    const lines = [
      '# Knotique Demo Credentials (LOCAL ONLY — GITIGNORED)',
      '',
      '> Generated strictly for local/demo testing (`ENABLE_DEMO_SEED=true`). Do NOT commit or share for production.',
      '',
      `**Demo Shared Password**: \`${rawPassword}\``,
      '',
      '| Role | Name | Email | Workspace | Plan / Status |',
      '|------|------|-------|-----------|---------------|',
      ...DEMO_USERS.map((u) => {
        const ws =
          u.tenantKey === 'PRIMARY'
            ? 'Thread & Bloom Studio (Growth - Monthly)'
            : u.tenantKey === 'VENDOR'
              ? 'KalaWeave Supply Co. (14-Day Free Trial)'
              : 'Deccan Stitch Collective (Starter - Monthly)';
        return `| \`${u.role}\` | ${u.name} | \`${u.email}\` | ${ws} | ${u.status} |`;
      }),
      '',
      '## Pending Demo Invitations (User Management)',
      '- `aarohi.artisan@threadandbloom.demo` (`worker`, `pending`)',
      '- `kiran.ops@threadandbloom.demo` (`admin`, `pending`)',
      '- `former.apprentice@threadandbloom.demo` (`worker`, `revoked`)',
      '',
    ];
    fs.writeFileSync(credsPath, lines.join('\n'), 'utf8');
  }

  return summary;
}

module.exports = {
  assertDemoSeedAllowed,
  resetDemoTenant,
  seedDemoEnvironment,
  DEMO_SLUGS,
  DEMO_EMAILS,
};
