const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const db = require('../db/database');
const { authenticate, adminOnly, workerManagerOnly, requireTenant, checkTenantLock } = require('../middleware/auth');
const { ROLES } = require('../constants/roles');
const { deductMaterialsForProduction, calcLaborCost } = require('../services/cost.service');
const { logAuditEvent } = require('../services/audit.service');

router.use(authenticate);
router.use(requireTenant);

// GET /api/production — filterable by worker, product, date range, status/is_paid
router.get('/', async (req, res) => {
  const { worker_id, product_id, start, end, status, is_paid, limit = 100, offset = 0 } = req.query;

  let query = db('production_entries as pe')
    .join('users as u', 'pe.worker_id', 'u.id')
    .leftJoin('products as p', 'pe.product_id', 'p.id')
    .leftJoin('production_requests as pr', 'pe.production_request_id', 'pr.id')
    .select(
      'pe.*',
      'u.name as worker_name',
      db.raw("COALESCE(p.name, pr.title, 'Production Order') as product_name"),
      db.raw("COALESCE(p.sku, pr.request_code, 'N/A') as sku"),
      'pr.request_code',
      'pr.title as request_title'
    )
    .orderBy('pe.production_date', 'desc')
    .orderBy('pe.created_at', 'desc');

  const isWorker = req.user.role === ROLES.WORKER || req.user.role === 'crocheter';

  // Workers see only their own entries
  if (isWorker) {
    query = query.where('pe.worker_id', req.user.id);
  } else {
    // Managers are scoped to their organization tenant
    if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
      query = query.where('pe.tenant_id', req.tenant_id);
    }
    if (worker_id) {
      query = query.where('pe.worker_id', worker_id);
    }
  }

  if (product_id) query = query.where('pe.product_id', product_id);
  if (start) query = query.where('pe.production_date', '>=', start);
  if (end) query = query.where('pe.production_date', '<=', end);
  if (status) {
    query = query.where('pe.status', status);
  } else if (is_paid !== undefined) {
    if (is_paid === 'true') {
      query = query.where('pe.status', 'paid');
    } else {
      query = query.whereIn('pe.status', ['ordered', 'received']);
    }
  }

  const totalQuery = query.clone().clearSelect().clearOrder().count('pe.id as count');
  const [{ count }] = await totalQuery;

  const entries = await query.limit(parseInt(limit)).offset(parseInt(offset));
  res.json({ entries, total: parseInt(count) });
});

// GET /api/production/:id/materials — BOM breakdown for a single production entry
router.get('/:id/materials', async (req, res) => {
  const isWorker = req.user.role === ROLES.WORKER || req.user.role === 'crocheter';
  let query = db('production_entries').where('id', req.params.id);
  if (isWorker) {
    query = query.where('worker_id', req.user.id);
  } else if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
    query = query.where('tenant_id', req.tenant_id);
  }

  const entry = await query.first();
  if (!entry) return res.status(404).json({ error: 'Entry not found' });

  // If entry has no linked catalog product (e.g. custom piece-work), return empty BOM cleanly
  if (!entry.product_id) {
    return res.json({ entry_id: entry.id, quantity: entry.quantity, materials: [], total_material_cost: 0 });
  }

  const bom = await db('product_bom as pb')
    .join('raw_materials as rm', 'pb.material_id', 'rm.id')
    .where('pb.product_id', entry.product_id)
    .where('rm.tenant_id', entry.tenant_id)
    .select(
      'rm.id as material_id',
      'rm.name as material_name',
      'rm.unit',
      'pb.quantity_per_unit',
      'rm.avg_cost_per_unit',
      'rm.cost_per_unit'
    );

  const materials = bom.map((item) => {
    const qty_used = parseFloat((item.quantity_per_unit * entry.quantity).toFixed(4));
    const avg_cost = parseFloat(item.avg_cost_per_unit || item.cost_per_unit || 0);
    const line_total = parseFloat((qty_used * avg_cost).toFixed(2));
    return {
      material_id: item.material_id,
      material_name: item.material_name,
      unit: item.unit,
      quantity_per_unit: parseFloat(item.quantity_per_unit),
      qty_used,
      avg_cost_per_unit: avg_cost,
      line_total,
    };
  });

  const total_material_cost = parseFloat(materials.reduce((s, m) => s + m.line_total, 0).toFixed(2));
  res.json({ entry_id: entry.id, quantity: entry.quantity, materials, total_material_cost });
});

// GET /api/production/summary — daily/weekly/monthly totals
router.get('/summary', async (req, res) => {
  const { period = 'daily', worker_id, product_id } = req.query;

  let groupBy;
  switch (period) {
    case 'weekly':
      groupBy = "strftime('%Y-W%W', production_date)";
      break;
    case 'monthly':
      groupBy = "strftime('%Y-%m', production_date)";
      break;
    default:
      groupBy = 'production_date';
  }

  let query = db('production_entries as pe')
    .leftJoin('products as p', 'pe.product_id', 'p.id')
    .join('users as u', 'pe.worker_id', 'u.id')
    .select(
      db.raw(`${groupBy} as period`),
      db.raw('SUM(pe.quantity) as total_quantity'),
      db.raw('SUM(pe.labor_cost) as total_labor_cost'),
      db.raw('COUNT(pe.id) as entry_count')
    )
    .groupByRaw(groupBy)
    .orderByRaw(groupBy + ' DESC');

  const isWorker = req.user.role === ROLES.WORKER || req.user.role === 'crocheter';
  if (isWorker) {
    query = query.where('pe.worker_id', req.user.id);
  } else {
    if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
      query = query.where('pe.tenant_id', req.tenant_id);
    }
    if (worker_id) query = query.where('pe.worker_id', worker_id);
  }
  if (product_id) query = query.where('pe.product_id', product_id);

  const summary = await query;
  res.json(summary);
});

// POST /api/production — log a production entry (managers only; retained for backward compatibility)
router.post(
  '/',
  workerManagerOnly,
  [
    body('product_id').isInt({ min: 1 }),
    body('quantity').isInt({ min: 1 }),
    body('production_date').isDate(),
    body('defect_count').optional().isInt({ min: 0 }),
    body('hours_worked').optional().isFloat({ min: 0 }),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { product_id, quantity, defect_count, production_date, notes, hours_worked, status } = req.body;

    let worker_id = req.user.id;
    if (
      [ROLES.OWNER, ROLES.ADMIN, ROLES.VENDOR, ROLES.SUBVENDOR, ROLES.SUPER_ADMIN].includes(req.user.role) &&
      req.body.worker_id
    ) {
      worker_id = parseInt(req.body.worker_id);
    }

    // Validate product exists AND belongs to this tenant
    const product = await db('products')
      .where('id', product_id)
      .where('tenant_id', req.tenant_id)
      .first();
    if (!product) return res.status(404).json({ error: 'Product not found' });

    // Validate worker exists AND belongs to this tenant
    const worker = await db('users')
      .where('id', worker_id)
      .where('tenant_id', req.tenant_id)
      .first();
    if (!worker) return res.status(404).json({ error: 'Worker not found' });

    const labor_cost = await calcLaborCost(worker_id, quantity, parseFloat(hours_worked || 0), product_id);
    const deductions = await deductMaterialsForProduction(product_id, quantity, req.tenant_id);

    const finalStatus = status || 'ordered';

    const [id] = await db('production_entries')
      .insert({
        tenant_id: req.tenant_id,
        worker_id,
        product_id,
        quantity: parseInt(quantity),
        defect_count: parseInt(defect_count || 0),
        production_date,
        notes: notes || null,
        labor_cost,
        hours_worked: hours_worked ? parseFloat(hours_worked) : null,
        status: finalStatus,
        is_paid: finalStatus === 'paid',
        paid_at: finalStatus === 'paid' ? db.fn.now() : null,
      })
      .returning('id');
    const entryId = typeof id === 'object' ? id.id : id;

    // Update finished goods stock
    const existing = await db('finished_goods_stock').where('product_id', product_id).first();
    if (existing) {
      await db('finished_goods_stock')
        .where('product_id', product_id)
        .update({
          quantity: existing.quantity + parseInt(quantity),
          updated_at: db.fn.now(),
        });
    } else {
      await db('finished_goods_stock').insert({ product_id, tenant_id: req.tenant_id, quantity: parseInt(quantity) });
    }

    const entry = await db('production_entries as pe')
      .join('users as u', 'pe.worker_id', 'u.id')
      .leftJoin('products as p', 'pe.product_id', 'p.id')
      .leftJoin('production_requests as pr', 'pe.production_request_id', 'pr.id')
      .where('pe.id', entryId)
      .select(
        'pe.*',
        'u.name as worker_name',
        db.raw("COALESCE(p.name, pr.title, 'Production Order') as product_name"),
        db.raw("COALESCE(p.sku, pr.request_code, 'N/A') as sku")
      )
      .first();

    await logAuditEvent({
      tenant_id: req.tenant_id,
      user_id: req.user.id,
      action: 'PRODUCTION_LOGGED',
      target_type: 'production_entries',
      target_id: entryId,
      ip_address: req.ip,
      details: { worker_id, product_id, quantity },
    });

    res.status(201).json({ entry, deductions });
  }
);

// PUT /api/production/:id — update entry status and details with strict role and transition enforcement
router.put('/:id', async (req, res) => {
  const isWorker = req.user.role === ROLES.WORKER || req.user.role === 'crocheter';
  const isManager = [ROLES.OWNER, ROLES.ADMIN, ROLES.VENDOR, ROLES.SUBVENDOR, ROLES.SUPER_ADMIN].includes(req.user.role);

  let existingEntry = null;

  if (isWorker) {
    // Workers can only access their own assigned entries
    existingEntry = await db('production_entries')
      .where('id', req.params.id)
      .where('worker_id', req.user.id)
      .first();
  } else if (isManager) {
    let query = db('production_entries').where('id', req.params.id);
    if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
      query = query.where('tenant_id', req.tenant_id);
    }
    existingEntry = await query.first();
  }

  if (!existingEntry) {
    return res.status(404).json({ error: 'Production entry not found or access denied' });
  }

  const { quantity, defect_count, production_date, notes, hours_worked, status, is_paid } = req.body;
  const updateData = {};

  // ─── Crocheter Role Enforcement ──────────────────────────────────────────────
  if (isWorker) {
    // Crocheters MUST NOT mark their own order as paid
    if (status === 'paid' || is_paid === true || is_paid === 'true') {
      return res.status(403).json({ error: 'Permission denied: Crocheters cannot mark orders as paid' });
    }

    // Crocheters cannot tamper with agreed pieces, dates, or defect counts on assigned orders
    if (existingEntry.production_request_id) {
      if (quantity !== undefined && parseInt(quantity) !== existingEntry.quantity) {
        return res.status(403).json({ error: 'Permission denied: Crocheters cannot alter agreed production request quantities' });
      }
    }

    // Crocheter status transitions:
    // Crocheter can only transition from 'ordered' to 'received' (marking the order as delivered)
    if (status !== undefined) {
      if (status !== 'received') {
        return res.status(400).json({
          error: `Invalid status transition: Crocheters can only mark ordered work as delivered (received). Status '${status}' is not allowed.`,
        });
      }
      if (existingEntry.status !== 'ordered') {
        return res.status(400).json({
          error: `Invalid status transition: Order is currently '${existingEntry.status}' and cannot be marked as delivered again.`,
        });
      }

      updateData.status = 'received';
      updateData.is_paid = false;
      updateData.paid_at = null;

      // If linked to production_request, log progress
      if (existingEntry.production_request_id) {
        await db('production_progress_logs').insert({
          request_id: existingEntry.production_request_id,
          logged_by: req.user.id,
          quantity_completed: existingEntry.quantity,
          notes: 'Crocheter marked order as delivered to issuing organization.',
          status: 'progress',
          created_at: db.fn.now(),
        });
      }
    }

    if (notes !== undefined) updateData.notes = notes;
    if (hours_worked !== undefined) updateData.hours_worked = parseFloat(hours_worked);
  }

  // ─── Issuing Organization (Manager) Role Enforcement ─────────────────────────
  if (isManager) {
    if (quantity !== undefined) updateData.quantity = parseInt(quantity);
    if (defect_count !== undefined) updateData.defect_count = parseInt(defect_count);
    if (production_date !== undefined) updateData.production_date = production_date;
    if (notes !== undefined) updateData.notes = notes;
    if (hours_worked !== undefined) updateData.hours_worked = parseFloat(hours_worked);

    // State transition validation for managers
    const requestedStatus = status !== undefined ? status : is_paid !== undefined ? (is_paid ? 'paid' : 'ordered') : undefined;

    if (requestedStatus !== undefined) {
      if (!['ordered', 'received', 'paid'].includes(requestedStatus)) {
        return res.status(400).json({ error: `Invalid status '${requestedStatus}'. Allowed: ordered, received, paid.` });
      }

      // Financial Rule: An order must NOT be marked paid directly from 'ordered'.
      // It must be delivered / received before payment can be recorded.
      if (requestedStatus === 'paid' && existingEntry.status === 'ordered') {
        return res.status(400).json({
          error: 'Invalid status transition: Order must be delivered and received before it can be marked as paid.',
        });
      }

      if (requestedStatus === 'paid') {
        updateData.status = 'paid';
        updateData.is_paid = true;
        updateData.paid_at = db.fn.now();

        // If linked to production request, log payment record in progress history
        if (existingEntry.production_request_id) {
          await db('production_progress_logs').insert({
            request_id: existingEntry.production_request_id,
            logged_by: req.user.id,
            quantity_completed: existingEntry.quantity,
            notes: `Payment of ₹${existingEntry.labor_cost} recorded by issuing organization.`,
            status: 'approved',
            created_at: db.fn.now(),
          });
        }
      } else if (requestedStatus === 'received') {
        updateData.status = 'received';
        updateData.is_paid = false;
        updateData.paid_at = null;
      } else if (requestedStatus === 'ordered') {
        updateData.status = 'ordered';
        updateData.is_paid = false;
        updateData.paid_at = null;
      }
    }
  }

  if (Object.keys(updateData).length > 0) {
    await db('production_entries').where('id', existingEntry.id).update(updateData);
  }

  const updatedEntry = await db('production_entries as pe')
    .join('users as u', 'pe.worker_id', 'u.id')
    .leftJoin('products as p', 'pe.product_id', 'p.id')
    .leftJoin('production_requests as pr', 'pe.production_request_id', 'pr.id')
    .where('pe.id', existingEntry.id)
    .select(
      'pe.*',
      'u.name as worker_name',
      db.raw("COALESCE(p.name, pr.title, 'Production Order') as product_name"),
      db.raw("COALESCE(p.sku, pr.request_code, 'N/A') as sku"),
      'pr.request_code',
      'pr.title as request_title'
    )
    .first();

  await logAuditEvent({
    tenant_id: existingEntry.tenant_id,
    user_id: req.user.id,
    action: 'PRODUCTION_ENTRY_UPDATED',
    target_type: 'production_entries',
    target_id: existingEntry.id,
    ip_address: req.ip,
    details: { previous_status: existingEntry.status, new_status: updateData.status },
  });

  res.json(updatedEntry);
});

// PUT /api/production/:id/toggle-paid — manager toggle paid status
router.put('/:id/toggle-paid', workerManagerOnly, async (req, res) => {
  let query = db('production_entries').where('id', req.params.id);
  if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
    query = query.where('tenant_id', req.tenant_id);
  }
  const entry = await query.first();
  if (!entry) return res.status(404).json({ error: 'Entry not found or access denied' });

  const targetPaid = req.body.is_paid !== undefined ? Boolean(req.body.is_paid) : entry.status !== 'paid';

  // Rule: Cannot mark as paid unless already received
  if (targetPaid && entry.status === 'ordered') {
    return res.status(400).json({
      error: 'Invalid status transition: Order must be marked as received/delivered before it can be paid.',
    });
  }

  const newStatus = targetPaid ? 'paid' : 'received';
  await db('production_entries')
    .where('id', entry.id)
    .update({
      status: newStatus,
      is_paid: targetPaid,
      paid_at: targetPaid ? db.fn.now() : null,
    });

  const updated = await db('production_entries as pe')
    .join('users as u', 'pe.worker_id', 'u.id')
    .leftJoin('products as p', 'pe.product_id', 'p.id')
    .leftJoin('production_requests as pr', 'pe.production_request_id', 'pr.id')
    .where('pe.id', entry.id)
    .select(
      'pe.*',
      'u.name as worker_name',
      db.raw("COALESCE(p.name, pr.title, 'Production Order') as product_name"),
      db.raw("COALESCE(p.sku, pr.request_code, 'N/A') as sku"),
      'pr.request_code',
      'pr.title as request_title'
    )
    .first();

  res.json(updated);
});

// DELETE /api/production/:id — manager only (reverses stock changes if catalog product linked)
router.delete('/:id', workerManagerOnly, async (req, res) => {
  let query = db('production_entries').where('id', req.params.id);
  if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
    query = query.where('tenant_id', req.tenant_id);
  }
  const entry = await query.first();
  if (!entry) return res.status(404).json({ error: 'Entry not found or access denied' });

  // Revert finished goods stock and BOM if a catalog product was linked
  if (entry.product_id) {
    const stock = await db('finished_goods_stock').where('product_id', entry.product_id).first();
    if (stock) {
      const newQty = Math.max(0, stock.quantity - entry.quantity);
      await db('finished_goods_stock').where('product_id', entry.product_id).update({
        quantity: newQty,
        updated_at: db.fn.now(),
      });
    }

    const bom = await db('product_bom').where('product_id', entry.product_id);
    for (const item of bom) {
      const restoreQty = item.quantity_per_unit * entry.quantity;
      const mat = await db('raw_materials')
        .where('id', item.material_id)
        .where('tenant_id', entry.tenant_id)
        .first();
      if (mat) {
        await db('raw_materials')
          .where('id', item.material_id)
          .update({
            stock_quantity: mat.stock_quantity + restoreQty,
            updated_at: db.fn.now(),
          });
      }
    }
  }

  await db('production_entries').where('id', req.params.id).del();

  await logAuditEvent({
    tenant_id: entry.tenant_id,
    user_id: req.user.id,
    action: 'PRODUCTION_DELETED',
    target_type: 'production_entries',
    target_id: req.params.id,
    ip_address: req.ip,
  });

  res.json({ message: 'Production entry deleted and stock restored' });
});

// POST /api/production/bulk-toggle-paid — manager bulk mark paid/unpaid or update status
router.post('/bulk-toggle-paid', workerManagerOnly, async (req, res) => {
  const { ids, is_paid, status } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'No entry IDs provided' });
  }

  let scope = db('production_entries').whereIn('id', ids);
  if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
    scope = scope.where('tenant_id', req.tenant_id);
  }

  const entries = await scope;
  if (entries.length === 0) {
    return res.status(404).json({ error: 'No matching entries found in your organization' });
  }

  const targetStatus = status !== undefined ? status : is_paid ? 'paid' : 'ordered';
  if (!['ordered', 'received', 'paid'].includes(targetStatus)) {
    return res.status(400).json({ error: 'Invalid status' });
  }

  // Prevent marking unreceived orders as paid
  if (targetStatus === 'paid') {
    const hasUnreceived = entries.some((e) => e.status === 'ordered');
    if (hasUnreceived) {
      return res.status(400).json({
        error: 'One or more selected orders are still in "ordered" state and have not been delivered/received yet.',
      });
    }
  }

  const validIds = entries.map((e) => e.id);
  await db('production_entries')
    .whereIn('id', validIds)
    .update({
      status: targetStatus,
      is_paid: targetStatus === 'paid',
      paid_at: targetStatus === 'paid' ? db.fn.now() : null,
    });

  res.json({ message: `Updated ${validIds.length} entries to status: ${targetStatus}` });
});

// POST /api/production/bulk-delete — manager bulk delete entries (reverses stock)
router.post('/bulk-delete', workerManagerOnly, async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'No entry IDs provided' });
  }

  let scope = db('production_entries').whereIn('id', ids);
  if (req.user.role !== ROLES.SUPER_ADMIN && req.tenant_id) {
    scope = scope.where('tenant_id', req.tenant_id);
  }
  const entries = await scope;

  for (const entry of entries) {
    if (entry.product_id) {
      const stock = await db('finished_goods_stock').where('product_id', entry.product_id).first();
      if (stock) {
        const newQty = Math.max(0, stock.quantity - entry.quantity);
        await db('finished_goods_stock').where('product_id', entry.product_id).update({
          quantity: newQty,
          updated_at: db.fn.now(),
        });
      }

      const bom = await db('product_bom').where('product_id', entry.product_id);
      for (const item of bom) {
        const restoreQty = item.quantity_per_unit * entry.quantity;
        const mat = await db('raw_materials')
          .where('id', item.material_id)
          .where('tenant_id', entry.tenant_id)
          .first();
        if (mat) {
          await db('raw_materials')
            .where('id', item.material_id)
            .update({
              stock_quantity: mat.stock_quantity + restoreQty,
              updated_at: db.fn.now(),
            });
        }
      }
    }
  }

  const validIds = entries.map((e) => e.id);
  await db('production_entries').whereIn('id', validIds).del();

  await logAuditEvent({
    tenant_id: req.tenant_id,
    user_id: req.user.id,
    action: 'PRODUCTION_BULK_DELETED',
    target_type: 'production_entries',
    ip_address: req.ip,
    details: { count: validIds.length },
  });

  res.json({ message: `Deleted ${validIds.length} production entries and restored stock` });
});

module.exports = router;
