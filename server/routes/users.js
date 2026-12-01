const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const db = require('../db/database');
const { authenticate, requireTenant, workerManagerOnly } = require('../middleware/auth');
const { ROLES, ACCOUNT_STATUS, INVITATION_STATUS, canAssignRole } = require('../constants/roles');
const { logAuditEvent } = require('../services/audit.service');
const { deleteUserSafely } = require('../services/user.service');

router.use(authenticate);
router.use(requireTenant);
router.use(workerManagerOnly);

const USER_PUBLIC_FIELDS = [
  'u.id',
  'u.tenant_id',
  'u.name',
  'u.email',
  'u.phone',
  'u.role',
  'u.status',
  'u.is_active',
  'u.wage_mode',
  'u.wage_rate',
  'u.notes',
  'u.description',
  'u.auth_methods',
  'u.google_profile_photo',
  'u.created_at',
  't.name as workspace_name',
  't.slug as workspace_slug',
  't.tenant_type as workspace_type',
];

function normalizeRole(role) {
  return role === 'crocheter' ? ROLES.WORKER : role;
}

function getAssignableRoles(actorRole) {
  const candidates = [ROLES.OWNER, ROLES.ADMIN, ROLES.VENDOR, ROLES.SUBVENDOR, ROLES.WORKER, ROLES.SUPER_ADMIN];
  return candidates.filter((r) => canAssignRole(actorRole, r));
}

function canManageTarget(actor, target) {
  if (!actor || !target) return false;
  if (String(actor.id) === String(target.id)) return false;
  const normalizedTargetRole = normalizeRole(target.role);

  if (actor.role === ROLES.SUPER_ADMIN) {
    return normalizedTargetRole !== ROLES.SUPER_ADMIN;
  }
  if ([ROLES.OWNER, ROLES.SUPER_ADMIN].includes(normalizedTargetRole)) {
    return false;
  }
  return canAssignRole(actor.role, normalizedTargetRole);
}

// ─── GET /api/users — List organization users, stats, and role policy ────────
router.get('/', async (req, res) => {
  try {
    const { search, role, status, tenant_id } = req.query;
    const scopedTenantId =
      req.user.role === ROLES.SUPER_ADMIN && tenant_id
        ? parseInt(tenant_id, 10)
        : req.tenant_id;

    let query = db('users as u')
      .leftJoin('tenants as t', 'u.tenant_id', 't.id')
      .where('u.tenant_id', scopedTenantId)
      .select(USER_PUBLIC_FIELDS)
      .orderBy('u.created_at', 'desc');

    if (role && role !== 'all') {
      if (role === ROLES.WORKER) {
        query = query.whereIn('u.role', [ROLES.WORKER, 'crocheter']);
      } else {
        query = query.where('u.role', role);
      }
    }

    if (status && status !== 'all') {
      if (status === 'suspended') {
        query = query.where(function () {
          this.where('u.status', ACCOUNT_STATUS.SUSPENDED).orWhere('u.is_active', false);
        });
      } else if (status === 'active') {
        query = query.where('u.status', ACCOUNT_STATUS.ACTIVE).where('u.is_active', true);
      } else {
        query = query.where('u.status', status);
      }
    }

    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      query = query.where(function () {
        this.whereRaw('LOWER(u.name) LIKE ?', [q])
          .orWhereRaw('LOWER(u.email) LIKE ?', [q])
          .orWhereRaw('LOWER(COALESCE(u.phone, \'\')) LIKE ?', [q]);
      });
    }

    const [users, allTenantUsers, pendingInviteCountRow] = await Promise.all([
      query,
      db('users')
        .where('tenant_id', scopedTenantId)
        .select('id', 'role', 'status', 'is_active'),
      db('invitations')
        .where('tenant_id', scopedTenantId)
        .where('status', INVITATION_STATUS.PENDING)
        .count('id as count')
        .first(),
    ]);

    const stats = {
      total: allTenantUsers.length,
      active: 0,
      suspended: 0,
      inactive: 0,
      pending_invitations: parseInt(pendingInviteCountRow?.count || 0, 10),
      by_role: {
        owner: 0,
        admin: 0,
        vendor: 0,
        subvendor: 0,
        worker: 0,
        super_admin: 0,
      },
    };

    allTenantUsers.forEach((u) => {
      const r = normalizeRole(u.role);
      if (stats.by_role[r] !== undefined) stats.by_role[r] += 1;
      const isSuspended = u.status === ACCOUNT_STATUS.SUSPENDED || u.status === ACCOUNT_STATUS.REJECTED || !u.is_active;
      if (isSuspended) {
        stats.suspended += 1;
        stats.inactive += 1;
      } else if (u.status === ACCOUNT_STATUS.PENDING) {
        stats.inactive += 1;
      } else {
        stats.active += 1;
      }
    });

    const enrichedUsers = users.map((u) => {
      const isSuspended = u.status === ACCOUNT_STATUS.SUSPENDED || u.status === ACCOUNT_STATUS.REJECTED || !u.is_active;
      return {
        ...u,
        account_status: isSuspended ? 'suspended' : (u.status || 'active'),
        can_manage: canManageTarget(req.user, u),
        can_edit: String(req.user.id) === String(u.id) || canManageTarget(req.user, u),
      };
    });

    res.json({
      users: enrichedUsers,
      stats,
      assignable_roles: getAssignableRoles(req.user.role),
    });
  } catch (err) {
    console.error('[GET /api/users Error]:', err);
    res.status(500).json({ error: 'Failed to load organization users' });
  }
});

// ─── GET /api/users/:id — Single user details (strictly tenant-scoped) ────────
router.get('/:id', async (req, res) => {
  try {
    let query = db('users as u')
      .leftJoin('tenants as t', 'u.tenant_id', 't.id')
      .where('u.id', req.params.id)
      .select(USER_PUBLIC_FIELDS);

    if (req.user.role !== ROLES.SUPER_ADMIN) {
      query = query.where('u.tenant_id', req.tenant_id);
    }

    const user = await query.first();
    if (!user) return res.status(404).json({ error: 'User not found' });

    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    let productionStats = null;
    let portfolio = [];

    if (normalizeRole(user.role) === ROLES.WORKER) {
      productionStats = await db('production_entries')
        .where('worker_id', user.id)
        .where('tenant_id', user.tenant_id)
        .where('production_date', '>=', thirtyDaysAgo)
        .select(
          db.raw('SUM(quantity) as total_pieces'),
          db.raw('SUM(labor_cost) as total_earnings'),
          db.raw('COUNT(id) as entry_count')
        )
        .first();

      if (await db.schema.hasTable('crocheter_portfolios')) {
        portfolio = await db('crocheter_portfolios')
          .where('user_id', user.id)
          .where('tenant_id', user.tenant_id)
          .orderBy('created_at', 'desc');
      }
    }

    const isSuspended = user.status === ACCOUNT_STATUS.SUSPENDED || user.status === ACCOUNT_STATUS.REJECTED || !user.is_active;

    res.json({
      ...user,
      account_status: isSuspended ? 'suspended' : (user.status || 'active'),
      can_manage: canManageTarget(req.user, user),
      can_edit: String(req.user.id) === String(user.id) || canManageTarget(req.user, user),
      stats: productionStats,
      portfolio,
    });
  } catch (err) {
    console.error('[GET /api/users/:id Error]:', err);
    res.status(500).json({ error: 'Failed to load user details' });
  }
});

// ─── PATCH / PUT /api/users/:id — Edit supported profile fields ───────────────
async function handleUpdateUser(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  let query = db('users').where('id', req.params.id);
  if (req.user.role !== ROLES.SUPER_ADMIN) {
    query = query.where('tenant_id', req.tenant_id);
  }
  const target = await query.first();
  if (!target) return res.status(404).json({ error: 'User not found' });

  const isSelf = String(req.user.id) === String(target.id);
  if (!isSelf && !canManageTarget(req.user, target)) {
    return res.status(403).json({
      error: 'Permission denied',
      message: `Your role '${req.user.role}' cannot modify a '${target.role}' account.`,
    });
  }

  const { name, phone, notes, description, wage_mode, wage_rate, role } = req.body;

  // Reject any attempt to mutate role cleanly unless strictly authorized
  if (role !== undefined && normalizeRole(role) !== normalizeRole(target.role)) {
    if (isSelf) {
      return res.status(403).json({ error: 'You cannot alter your own account role' });
    }
    if ([ROLES.OWNER, ROLES.SUPER_ADMIN].includes(normalizeRole(target.role))) {
      return res.status(403).json({ error: 'Organization owner and super admin roles cannot be reassigned here' });
    }
    if (!canAssignRole(req.user.role, normalizeRole(role))) {
      return res.status(403).json({
        error: 'Permission denied',
        message: `Role '${req.user.role}' cannot assign role '${role}'.`,
      });
    }
  }

  const updateData = {};
  if (name !== undefined) updateData.name = String(name).trim();
  if (phone !== undefined) updateData.phone = phone ? String(phone).trim() : null;
  if (notes !== undefined) updateData.notes = notes ? String(notes).trim() : null;
  if (description !== undefined) updateData.description = description ? String(description).trim() : null;
  if (wage_mode !== undefined && normalizeRole(target.role) === ROLES.WORKER) {
    updateData.wage_mode = wage_mode;
  }
  if (wage_rate !== undefined && normalizeRole(target.role) === ROLES.WORKER) {
    updateData.wage_rate = parseFloat(wage_rate) || 0;
  }
  if (role !== undefined && !isSelf && normalizeRole(role) !== normalizeRole(target.role)) {
    const nextRole = normalizeRole(role);
    // Check max_workers limit if promoting/changing someone into a worker role
    if (nextRole === ROLES.WORKER && target.is_active) {
      const tenant = await db('tenants').where('id', target.tenant_id).first();
      const plan = tenant ? await db('plans').where('id', tenant.plan_id).first() : null;
      if (plan && plan.max_workers !== -1) {
        const countRow = await db('users')
          .where('tenant_id', target.tenant_id)
          .whereIn('role', [ROLES.WORKER, 'crocheter'])
          .where('is_active', true)
          .count('id as count')
          .first();
        if (parseInt(countRow?.count || 0, 10) >= plan.max_workers) {
          return res.status(402).json({
            error: 'Worker limit reached',
            message: `Your ${plan.name} plan allows up to ${plan.max_workers} active workers.`,
            code: 'PLAN_LIMIT_REACHED',
          });
        }
      }
    }
    updateData.role = nextRole;
  }

  if (Object.keys(updateData).length > 0) {
    await db('users').where('id', target.id).where('tenant_id', target.tenant_id).update(updateData);
    await logAuditEvent({
      tenant_id: target.tenant_id,
      user_id: req.user.id,
      action: 'USER_UPDATED_BY_MANAGER',
      target_type: 'users',
      target_id: target.id,
      ip_address: req.ip,
      details: updateData,
    });
  }

  const updated = await db('users as u')
    .leftJoin('tenants as t', 'u.tenant_id', 't.id')
    .where('u.id', target.id)
    .select(USER_PUBLIC_FIELDS)
    .first();

  res.json({
    ...updated,
    account_status: updated.is_active && updated.status === ACCOUNT_STATUS.ACTIVE ? 'active' : updated.status,
    can_manage: canManageTarget(req.user, updated),
  });
}

const updateValidators = [
  body('name').optional().trim().notEmpty().withMessage('Name cannot be empty'),
  body('phone').optional({ nullable: true }).trim(),
  body('notes').optional({ nullable: true }).trim(),
  body('description').optional({ nullable: true }).trim(),
  body('wage_mode').optional({ nullable: true }).isIn(['per_piece', 'per_hour', 'per_day']),
  body('wage_rate').optional({ nullable: true }).isFloat({ min: 0 }),
  body('role').optional().isIn([ROLES.ADMIN, ROLES.VENDOR, ROLES.SUBVENDOR, ROLES.WORKER, ROLES.OWNER, ROLES.SUPER_ADMIN]),
];

router.patch('/:id', updateValidators, handleUpdateUser);
router.put('/:id', updateValidators, handleUpdateUser);

// ─── PATCH /api/users/:id/status — Activate or suspend user ──────────────────
router.patch('/:id/status', [
  body('status').isIn([ACCOUNT_STATUS.ACTIVE, ACCOUNT_STATUS.SUSPENDED]).withMessage("Status must be 'active' or 'suspended'"),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  if (String(req.user.id) === String(req.params.id)) {
    return res.status(400).json({ error: 'You cannot suspend or deactivate your own account here.' });
  }

  let query = db('users').where('id', req.params.id);
  if (req.user.role !== ROLES.SUPER_ADMIN) {
    query = query.where('tenant_id', req.tenant_id);
  }
  const target = await query.first();
  if (!target) return res.status(404).json({ error: 'User not found' });

  if (!canManageTarget(req.user, target)) {
    return res.status(403).json({
      error: 'Permission denied',
      message: `Your role '${req.user.role}' cannot change status of a '${target.role}' account.`,
    });
  }

  const nextStatus = req.body.status;
  const nextActive = nextStatus === ACCOUNT_STATUS.ACTIVE;

  // Enforce plan worker quota before reactivating a suspended worker
  if (nextActive && !target.is_active && normalizeRole(target.role) === ROLES.WORKER) {
    const tenant = await db('tenants').where('id', target.tenant_id).first();
    const plan = tenant ? await db('plans').where('id', tenant.plan_id).first() : null;
    if (plan && plan.max_workers !== -1) {
      const countRow = await db('users')
        .where('tenant_id', target.tenant_id)
        .whereIn('role', [ROLES.WORKER, 'crocheter'])
        .where('is_active', true)
        .count('id as count')
        .first();
      if (parseInt(countRow?.count || 0, 10) >= plan.max_workers) {
        return res.status(402).json({
          error: 'Worker limit reached',
          message: `Your ${plan.name} plan allows up to ${plan.max_workers} active workers. Upgrade to reactivate this worker.`,
          code: 'PLAN_LIMIT_REACHED',
        });
      }
    }
  }

  const updatePayload = {
    status: nextStatus,
    is_active: nextActive,
  };
  if (!nextActive) {
    updatePayload.token_version = (target.token_version || 1) + 1;
  }

  await db('users').where('id', target.id).where('tenant_id', target.tenant_id).update(updatePayload);

  await logAuditEvent({
    tenant_id: target.tenant_id,
    user_id: req.user.id,
    action: nextActive ? 'USER_ACTIVATED' : 'USER_SUSPENDED',
    target_type: 'users',
    target_id: target.id,
    ip_address: req.ip,
    details: { previous_status: target.status, new_status: nextStatus },
  });

  const updated = await db('users as u')
    .leftJoin('tenants as t', 'u.tenant_id', 't.id')
    .where('u.id', target.id)
    .select(USER_PUBLIC_FIELDS)
    .first();

  res.json({
    message: nextActive ? 'User account activated' : 'User account suspended and active sessions revoked',
    user: {
      ...updated,
      account_status: nextStatus,
      can_manage: canManageTarget(req.user, updated),
    },
  });
});

// ─── DELETE /api/users/:id — Safe deletion with strict hierarchy + tenant check ──
router.delete('/:id', async (req, res) => {
  const targetId = parseInt(req.params.id, 10);
  if (isNaN(targetId)) return res.status(400).json({ error: 'Invalid user ID' });

  if (req.user.id === targetId) {
    return res.status(400).json({ error: 'Cannot delete your own account via User Management. Use Settings > Danger Zone.' });
  }

  let query = db('users').where('id', targetId);
  if (req.user.role !== ROLES.SUPER_ADMIN) {
    query = query.where('tenant_id', req.tenant_id);
  }
  const target = await query.first();
  if (!target) return res.status(404).json({ error: 'User not found' });

  if ([ROLES.OWNER, ROLES.SUPER_ADMIN].includes(normalizeRole(target.role))) {
    return res.status(403).json({ error: 'Cannot delete an organization owner or super administrator' });
  }

  if (!canManageTarget(req.user, target)) {
    return res.status(403).json({
      error: 'Permission denied',
      message: `Your role '${req.user.role}' cannot delete a '${target.role}' account.`,
    });
  }

  try {
    await deleteUserSafely(target.id);

    await logAuditEvent({
      tenant_id: target.tenant_id,
      user_id: req.user.id,
      action: 'USER_DELETED_BY_MANAGER',
      target_type: 'users',
      target_id: target.id,
      ip_address: req.ip,
      details: {
        deleted_user_email: target.email,
        deleted_user_role: target.role,
      },
    });

    res.json({ message: 'User deleted safely' });
  } catch (err) {
    console.error('[DELETE /api/users/:id Error]:', err);
    res.status(500).json({ error: 'Failed to delete user safely' });
  }
});

module.exports = router;
