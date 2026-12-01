import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuthStore } from '../../store/auth';
import { formatDate } from '../../utils';
import {
  IconCheck,
  IconClose,
  IconCopy,
  IconEdit,
  IconMail,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUser,
} from '../../components/UI/Icons';

const ROLE_LABELS = {
  owner: 'Owner',
  admin: 'Admin',
  vendor: 'Vendor',
  subvendor: 'Subvendor',
  worker: 'Crocheter (Worker)',
  crocheter: 'Crocheter (Worker)',
  super_admin: 'Super Admin',
};

const ROLE_BADGE_CLASS = {
  owner: 'bg-[#193C32] text-white border border-[#142F28]',
  admin: 'bg-[#DCE8DC] text-[#193C32] border border-[#78947D]/30',
  vendor: 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35',
  subvendor: 'bg-[#F5EDE2] text-[#7D5324] border border-[#C99558]/30',
  worker: 'bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/25',
  crocheter: 'bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/25',
  super_admin: 'bg-[#26332F] text-white border border-[#26332F]',
};

const STATUS_BADGE_CLASS = {
  active: 'bg-[#DCE8DC]/75 text-[#193C32] border border-[#78947D]/35',
  pending: 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35',
  suspended: 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/40',
  rejected: 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/40',
  accepted: 'bg-[#DCE8DC]/75 text-[#193C32] border border-[#78947D]/35',
  revoked: 'bg-[#F7F6F1] text-[#7A827D] border border-[#E9E5DB]',
  expired: 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/35',
};

export default function UsersPage() {
  const { user: currentUser } = useAuthStore();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState('members');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Add User Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [provisionMode, setProvisionMode] = useState('invite'); // 'invite' | 'direct_worker'
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'worker' });
  const [directWorkerForm, setDirectWorkerForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    wage_mode: 'per_piece',
    wage_rate: '150',
  });
  const [generatedInviteLink, setGeneratedInviteLink] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Edit / View Modal state
  const [selectedUser, setSelectedUser] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [confirmDeleteUser, setConfirmDeleteUser] = useState(null);

  const {
    data: usersPayload,
    isLoading: usersLoading,
    isError: usersError,
    error: usersErrorObj,
  } = useQuery({
    queryKey: ['org-users', { search, role: roleFilter, status: statusFilter }],
    queryFn: () =>
      api
        .get('/users', {
          params: {
            search: search.trim() || undefined,
            role: roleFilter !== 'all' ? roleFilter : undefined,
            status: statusFilter !== 'all' ? statusFilter : undefined,
          },
        })
        .then((r) => r.data),
  });

  const { data: invitations = [], isLoading: invitesLoading } = useQuery({
    queryKey: ['invitations'],
    queryFn: () => api.get('/invitations').then((r) => r.data),
  });

  const users = usersPayload?.users || [];
  const stats = usersPayload?.stats || {
    total: 0,
    active: 0,
    suspended: 0,
    inactive: 0,
    pending_invitations: 0,
    by_role: {},
  };
  const assignableRoles = useMemo(
    () => usersPayload?.assignable_roles || [],
    [usersPayload?.assignable_roles]
  );
  const defaultRole = useMemo(() => {
    if (assignableRoles.includes('worker')) return 'worker';
    return assignableRoles[0] || '';
  }, [assignableRoles]);

  const invalidateAllUserQueries = () => {
    qc.invalidateQueries({ queryKey: ['org-users'] });
    qc.invalidateQueries({ queryKey: ['invitations'] });
    qc.invalidateQueries({ queryKey: ['workers'] });
    qc.invalidateQueries({ queryKey: ['tenant-usage'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const inviteMutation = useMutation({
    mutationFn: (payload) => api.post('/invitations', payload).then((r) => r.data),
    onSuccess: (res) => {
      toast.success(`Invitation created for ${res.invitation?.email}`);
      const inviteUrl = res?.token
        ? `${window.location.origin}/accept-invite?token=${encodeURIComponent(res.token)}`
        : null;
      setGeneratedInviteLink({
        url: inviteUrl,
        email: res.invitation?.email,
        role: res.invitation?.role,
        expires_at: res.invitation?.expires_at,
      });
      setCopiedLink(false);
      setInviteForm({ email: '', role: defaultRole || 'worker' });
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to send invitation');
    },
  });

  const directWorkerMutation = useMutation({
    mutationFn: (payload) => api.post('/workers', payload).then((r) => r.data),
    onSuccess: () => {
      toast.success('Crocheter account created successfully');
      setAddModalOpen(false);
      setDirectWorkerForm({
        name: '',
        email: '',
        phone: '',
        password: '',
        wage_mode: 'per_piece',
        wage_rate: '150',
      });
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to create worker');
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (id) => api.delete(`/invitations/${id}`).then((r) => r.data),
    onSuccess: () => {
      toast.success('Invitation revoked');
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || 'Failed to revoke invitation');
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ id, data }) => api.patch(`/users/${id}`, data).then((r) => r.data),
    onSuccess: () => {
      toast.success('User details updated');
      setEditForm(null);
      setSelectedUser(null);
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to update user');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/users/${id}/status`, { status }).then((r) => r.data),
    onSuccess: (res) => {
      toast.success(res.message || 'Account status updated');
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to update status');
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: (id) => api.delete(`/users/${id}`).then((r) => r.data),
    onSuccess: () => {
      toast.success('User removed safely');
      setConfirmDeleteUser(null);
      invalidateAllUserQueries();
    },
    onError: (err) => {
      toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to delete user');
    },
  });

  const openAddModal = () => {
    setGeneratedInviteLink(null);
    setCopiedLink(false);
    setProvisionMode('invite');
    setInviteForm({ email: '', role: defaultRole || 'worker' });
    setAddModalOpen(true);
  };

  const openEditModal = (u) => {
    setSelectedUser(u);
    setEditForm({
      id: u.id,
      name: u.name || '',
      phone: u.phone || '',
      role: u.role === 'crocheter' ? 'worker' : u.role,
      wage_mode: u.wage_mode || 'per_piece',
      wage_rate: u.wage_rate ?? 0,
      notes: u.notes || '',
      description: u.description || '',
      can_manage: u.can_manage,
      isSelf: String(currentUser?.id) === String(u.id),
    });
  };

  const handleCopyLink = async () => {
    if (!generatedInviteLink?.url) return;
    try {
      await navigator.clipboard.writeText(generatedInviteLink.url);
      setCopiedLink(true);
      toast.success('Invitation link copied to clipboard');
    } catch {
      toast.error('Unable to access clipboard — copy manually from the input field');
    }
  };

  const roleEntries = [
    ['owner', stats.by_role?.owner || 0],
    ['admin', stats.by_role?.admin || 0],
    ['vendor', stats.by_role?.vendor || 0],
    ['subvendor', stats.by_role?.subvendor || 0],
    ['worker', stats.by_role?.worker || 0],
    ['super_admin', stats.by_role?.super_admin || 0],
  ].filter(([, count]) => count > 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-title">User Management</h1>
          <p className="page-subtitle">
            Manage authorized members, role permissions, and pending invitations within {currentUser?.tenant_name || 'your workspace'}.
          </p>
        </div>
        {assignableRoles.length > 0 && (
          <button
            type="button"
            onClick={openAddModal}
            className="btn-primary self-start sm:self-auto"
          >
            <IconPlus className="w-4 h-4" />
            <span>Add User</span>
          </button>
        )}
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="stat-card">
          <span className="stat-label">Total Users</span>
          <span className="stat-value">{stats.total}</span>
          <span className="text-xs text-[#7A827D]">Members in this organization</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Active Users</span>
          <span className="stat-value text-[#193C32]">{stats.active}</span>
          <span className="text-xs text-[#7A827D]">Verified active accounts</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Pending Invitations</span>
          <span className="stat-value text-[#8F6230]">{stats.pending_invitations}</span>
          <span className="text-xs text-[#7A827D]">Awaiting acceptance</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">Suspended / Inactive</span>
          <span className="stat-value text-[#9E4A30]">{stats.suspended}</span>
          <span className="text-xs text-[#7A827D]">Access paused or deactivated</span>
        </div>
      </div>

      {/* Role Distribution Summary */}
      {roleEntries.length > 0 && (
        <div className="card p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#7A827D]">
              Users by Role
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setRoleFilter('all')}
                className={`badge cursor-pointer transition-colors ${
                  roleFilter === 'all'
                    ? 'bg-[#193C32] text-white'
                    : 'bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB] hover:bg-[#EFECE3]'
                }`}
              >
                All ({stats.total})
              </button>
              {roleEntries.map(([rKey, count]) => (
                <button
                  key={rKey}
                  type="button"
                  onClick={() => setRoleFilter(rKey)}
                  className={`badge cursor-pointer transition-colors ${
                    roleFilter === rKey
                      ? 'ring-2 ring-[#193C32]/30 ' + (ROLE_BADGE_CLASS[rKey] || 'bg-[#EEF3F0] text-[#26332F]')
                      : ROLE_BADGE_CLASS[rKey] || 'bg-[#F7F6F1] text-[#26332F]'
                  }`}
                >
                  {ROLE_LABELS[rKey] || rKey}: {count}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs + Filters */}
      <div className="card space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="tab-group">
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`tab-btn text-xs sm:text-sm px-3 sm:px-4 ${activeTab === 'members' ? 'active' : ''}`}
            >
              Members ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('invitations')}
              className={`tab-btn text-xs sm:text-sm px-3 sm:px-4 ${activeTab === 'invitations' ? 'active' : ''}`}
            >
              Invitations ({invitations.length})
            </button>
          </div>

          {activeTab === 'members' && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 lg:max-w-2xl lg:justify-end">
              <div className="relative flex-1 min-w-[200px]">
                <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, or phone..."
                  className="input input-sm pl-9"
                />
              </div>
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="select select-sm sm:w-44"
              >
                <option value="all">All Roles</option>
                <option value="owner">Owner</option>
                <option value="admin">Admin</option>
                <option value="vendor">Vendor</option>
                <option value="subvendor">Subvendor</option>
                <option value="worker">Crocheter (Worker)</option>
                <option value="super_admin">Super Admin</option>
              </select>
              <select
                aria-label="Filter by account status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="select select-sm sm:w-40"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="suspended">Suspended / Inactive</option>
              </select>
            </div>
          )}
        </div>

        {/* Members Table */}
        {activeTab === 'members' && (
          <>
            {usersLoading ? (
              <div className="py-12 text-center text-sm text-[#7A827D]">Loading organization users...</div>
            ) : usersError ? (
              <div className="p-4 rounded-xl bg-[#FDF4F0] border border-[#F2CFC2] text-sm text-[#9E4A30]">
                {usersErrorObj?.response?.data?.error || 'Unable to load organization users.'}
              </div>
            ) : users.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <IconUser className="w-8 h-8 text-[#7A827D] mx-auto" />
                <p className="text-sm font-medium text-[#26332F]">No users match your current filters</p>
                <p className="text-xs text-[#7A827D]">Try clearing filters or invite a new member to this workspace.</p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="text-xs sm:text-[13px]">
                  <thead>
                    <tr>
                      <th className="px-3">Name</th>
                      <th className="px-3">Email</th>
                      <th className="px-3">Role</th>
                      <th className="px-3">Workspace</th>
                      <th className="px-3">Status</th>
                      <th className="px-3">Created</th>
                      <th className="px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isSelf = String(u.id) === String(currentUser?.id);
                      const roleKey = u.role === 'crocheter' ? 'worker' : u.role;
                      const accStatus = u.account_status || (u.is_active ? 'active' : 'suspended');
                      return (
                        <tr key={u.id}>
                          <td className="px-3">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-[#EEF3F0] border border-[#78947D]/30 text-[#193C32] flex items-center justify-center text-xs font-semibold shrink-0">
                                {u.name?.[0]?.toUpperCase() || '?'}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-medium text-[#26332F] whitespace-nowrap">{u.name}</span>
                                  {isSelf && (
                                    <span className="badge bg-[#DCE8DC]/60 text-[#193C32] text-[10px] py-0 px-1.5">You</span>
                                  )}
                                </div>
                                {u.phone && <p className="text-[11px] text-[#7A827D] whitespace-nowrap">{u.phone}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 text-xs text-[#26332F] max-w-[185px] truncate" title={u.email}>{u.email}</td>
                          <td className="px-3">
                            <span className={`badge ${ROLE_BADGE_CLASS[roleKey] || 'bg-[#EEF3F0] text-[#26332F]'}`}>
                              {ROLE_LABELS[roleKey] || u.role}
                            </span>
                          </td>
                          <td className="px-3 text-xs text-[#26332F] max-w-[150px] truncate" title={u.workspace_name || currentUser?.tenant_name || 'Organization'}>
                            {u.workspace_name || currentUser?.tenant_name || 'Organization'}
                          </td>
                          <td className="px-3">
                            <span className={`badge capitalize ${STATUS_BADGE_CLASS[accStatus] || 'bg-[#F7F6F1] text-[#7A827D]'}`}>
                              {accStatus}
                            </span>
                          </td>
                          <td className="px-3 text-xs text-[#7A827D] whitespace-nowrap">
                            {formatDate(u.created_at)}
                          </td>
                          <td className="px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {u.can_edit && (
                                <button
                                  type="button"
                                  onClick={() => openEditModal(u)}
                                  className="btn-secondary btn-sm"
                                  title="View or Edit user"
                                >
                                  <IconEdit className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Edit</span>
                                </button>
                              )}
                              {u.can_manage && (
                                <>
                                  <button
                                    type="button"
                                    disabled={statusMutation.isPending}
                                    onClick={() =>
                                      statusMutation.mutate({
                                        id: u.id,
                                        status: accStatus === 'active' ? 'suspended' : 'active',
                                      })
                                    }
                                    className="btn-secondary btn-sm"
                                  >
                                    {accStatus === 'active' ? 'Suspend' : 'Activate'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUser(u)}
                                    className="btn-danger btn-sm"
                                    title="Delete user"
                                  >
                                    <IconTrash className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {!u.can_edit && !u.can_manage && (
                                <span className="text-xs text-[#7A827D]">Protected</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* Invitations Table */}
        {activeTab === 'invitations' && (
          <>
            {invitesLoading ? (
              <div className="py-12 text-center text-sm text-[#7A827D]">Loading invitations...</div>
            ) : invitations.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <IconMail className="w-8 h-8 text-[#7A827D] mx-auto" />
                <p className="text-sm font-medium text-[#26332F]">No invitations found</p>
                <p className="text-xs text-[#7A827D]">Use Add User to invite team members safely by link.</p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Invited By</th>
                      <th>Expires</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invitations.map((inv) => {
                      const effectiveStatus = inv.is_expired ? 'expired' : inv.status;
                      return (
                        <tr key={inv.id}>
                          <td className="font-medium text-[#26332F]">{inv.email}</td>
                          <td>
                            <span className={`badge ${ROLE_BADGE_CLASS[inv.role] || 'bg-[#EEF3F0] text-[#26332F]'}`}>
                              {ROLE_LABELS[inv.role] || inv.role}
                            </span>
                          </td>
                          <td>
                            <span className={`badge capitalize ${STATUS_BADGE_CLASS[effectiveStatus] || 'bg-[#F7F6F1] text-[#7A827D]'}`}>
                              {effectiveStatus}
                            </span>
                          </td>
                          <td className="text-xs text-[#7A827D]">{inv.invited_by_name || 'Manager'}</td>
                          <td className="text-xs text-[#7A827D] whitespace-nowrap">{formatDate(inv.expires_at)}</td>
                          <td className="text-right">
                            {inv.status === 'pending' && !inv.is_expired ? (
                              <button
                                type="button"
                                disabled={revokeInviteMutation.isPending}
                                onClick={() => revokeInviteMutation.mutate(inv.id)}
                                className="btn-danger btn-sm"
                              >
                                Revoke
                              </button>
                            ) : (
                              <span className="text-xs text-[#7A827D]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* Add User / Invite Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142F28]/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl border border-[#E9E5DB] shadow-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-[#26332F]">Add Organization User</h3>
                <p className="text-xs text-[#7A827D] mt-0.5">
                  Roles are strictly scoped to your permissions ({assignableRoles.map((r) => ROLE_LABELS[r] || r).join(', ')}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-lg text-[#7A827D] hover:bg-[#F7F6F1]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            {assignableRoles.includes('worker') && (
              <div className="tab-group w-full">
                <button
                  type="button"
                  onClick={() => setProvisionMode('invite')}
                  className={`tab-btn flex-1 ${provisionMode === 'invite' ? 'active' : ''}`}
                >
                  Send Invitation Link
                </button>
                <button
                  type="button"
                  onClick={() => setProvisionMode('direct_worker')}
                  className={`tab-btn flex-1 ${provisionMode === 'direct_worker' ? 'active' : ''}`}
                >
                  Create Crocheter Directly
                </button>
              </div>
            )}

            {provisionMode === 'invite' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  inviteMutation.mutate(inviteForm);
                }}
                className="space-y-4"
              >
                <div>
                  <label className="label">Work / Member Email *</label>
                  <input
                    type="email"
                    required
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="colleague@studio.com"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Assigned Role *</label>
                  <select
                    value={inviteForm.role}
                    onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value }))}
                    className="select"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r] || r}
                      </option>
                    ))}
                  </select>
                </div>

                {generatedInviteLink && (
                  <div className="rounded-xl bg-[#FAF9F5] border border-[#DCE8DC] p-4 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#193C32]">
                      <IconCheck className="w-4 h-4 text-[#193C32]" />
                      <span>Invitation Ready for {generatedInviteLink.email}</span>
                    </div>
                    <p className="text-xs text-[#7A827D]">
                      Share this private link securely with the recipient. Only authorized inviters see this token once.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={generatedInviteLink.url || ''}
                        className="input input-sm text-xs font-mono flex-1 bg-white"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        className="btn-secondary btn-sm shrink-0"
                      >
                        <IconCopy className="w-3.5 h-3.5" />
                        <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-2">
                  <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">
                    Close
                  </button>
                  <button type="submit" disabled={inviteMutation.isPending} className="btn-primary">
                    {inviteMutation.isPending ? 'Generating...' : 'Send Invitation'}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  directWorkerMutation.mutate({
                    ...directWorkerForm,
                    wage_rate: parseFloat(directWorkerForm.wage_rate || 0),
                  });
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="label">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={directWorkerForm.name}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, name: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label">Phone</label>
                    <input
                      type="text"
                      value={directWorkerForm.phone}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, phone: e.target.value }))}
                      className="input"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="label">Email *</label>
                    <input
                      type="email"
                      required
                      value={directWorkerForm.email}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, email: e.target.value }))}
                      className="input"
                    />
                  </div>
                  <div>
                    <label className="label">Temporary Password *</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={directWorkerForm.password}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, password: e.target.value }))}
                      className="input"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="label">Wage Mode</label>
                    <select
                      value={directWorkerForm.wage_mode}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, wage_mode: e.target.value }))}
                      className="select"
                    >
                      <option value="per_piece">Per Piece</option>
                      <option value="per_hour">Per Hour</option>
                      <option value="per_day">Per Day</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Wage Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={directWorkerForm.wage_rate}
                      onChange={(e) => setDirectWorkerForm((f) => ({ ...f, wage_rate: e.target.value }))}
                      className="input"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={directWorkerMutation.isPending} className="btn-primary">
                    {directWorkerMutation.isPending ? 'Creating...' : 'Create Crocheter'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editForm && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142F28]/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl border border-[#E9E5DB] shadow-xl w-full max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-[#26332F]">Edit User</h3>
                <p className="text-xs text-[#7A827D]">{selectedUser.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditForm(null);
                  setSelectedUser(null);
                }}
                className="p-1.5 rounded-lg text-[#7A827D] hover:bg-[#F7F6F1]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const payload = {
                  name: editForm.name,
                  phone: editForm.phone,
                  notes: editForm.notes,
                  description: editForm.description,
                };
                if (!editForm.isSelf && editForm.can_manage && assignableRoles.includes(editForm.role)) {
                  payload.role = editForm.role;
                }
                if (editForm.role === 'worker') {
                  payload.wage_mode = editForm.wage_mode;
                  payload.wage_rate = parseFloat(editForm.wage_rate || 0);
                }
                updateUserMutation.mutate({ id: editForm.id, data: payload });
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="label">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editForm.name}
                    onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Phone</label>
                  <input
                    type="text"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    className="input"
                  />
                </div>
              </div>

              {!editForm.isSelf && editForm.can_manage && assignableRoles.length > 0 && (
                <div>
                  <label className="label">Role</label>
                  <select
                    value={editForm.role}
                    onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                    className="select"
                  >
                    {!assignableRoles.includes(editForm.role) && (
                      <option value={editForm.role}>{ROLE_LABELS[editForm.role] || editForm.role}</option>
                    )}
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r] || r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editForm.role === 'worker' && (
                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="label">Wage Mode</label>
                    <select
                      value={editForm.wage_mode}
                      onChange={(e) => setEditForm((f) => ({ ...f, wage_mode: e.target.value }))}
                      className="select"
                    >
                      <option value="per_piece">Per Piece</option>
                      <option value="per_hour">Per Hour</option>
                      <option value="per_day">Per Day</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Wage Rate (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={editForm.wage_rate}
                      onChange={(e) => setEditForm((f) => ({ ...f, wage_rate: e.target.value }))}
                      className="input"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="label">Internal Notes / Bio</label>
                <textarea
                  rows={3}
                  value={editForm.notes}
                  onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Role notes, specialization, or shift preferences..."
                  className="input"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditForm(null);
                    setSelectedUser(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={updateUserMutation.isPending} className="btn-primary">
                  {updateUserMutation.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#142F28]/45 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-2xl border border-[#E9E5DB] shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#26332F]">Confirm User Removal</h3>
            <p className="text-sm text-[#7A827D]">
              Are you sure you want to remove <strong className="text-[#26332F]">{confirmDeleteUser.name}</strong> ({confirmDeleteUser.email})? Historical financial/production references are safely preserved or anonymized.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setConfirmDeleteUser(null)} className="btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteUserMutation.isPending}
                onClick={() => deleteUserMutation.mutate(confirmDeleteUser.id)}
                className="btn-danger"
              >
                {deleteUserMutation.isPending ? 'Removing...' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
