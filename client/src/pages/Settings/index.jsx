import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '../../api/index.js';
import { useAuthStore } from '../../store/auth';
import { PageHeader, Spinner, ModalShell } from '../../components/UI/Primitives';
import {
  IconPlus,
  IconTrash,
  IconDownload,
  IconShield,
  IconLock,
  IconAlert,
  IconCheck,
} from '../../components/UI/Icons';

const PLATFORMS = ['flipkart', 'meesho', 'myntra', 'etsy', 'amazon'];

function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <ModalShell title={title} onClose={onClose} maxWidth="max-w-lg">
      {children}
    </ModalShell>
  );
}

// ─── Platform Commissions ─────────────────────────────────────────────────────
function PlatformCommissions({ settings }) {
  const qc = useQueryClient();
  const [commissions, setCommissions] = useState(() => {
    const c = {};
    PLATFORMS.forEach(p => { c[p] = settings?.platform_commissions?.[p] ?? 0; });
    return c;
  });

  useEffect(() => {
    if (settings?.platform_commissions) {
      const c = {};
      PLATFORMS.forEach(p => { c[p] = settings.platform_commissions[p] ?? 0; });
      setCommissions(c);
    }
  }, [settings]);

  const mutation = useMutation({
    mutationFn: () => api.put('/settings', { platform_commissions: commissions }).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); toast.success('Commissions saved!'); },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to save.'),
  });

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">Platform Commissions</h2>
          <p className="text-[#7A827D] text-xs mt-0.5">Used for marketplace profit margin calculations</p>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
        {PLATFORMS.map(p => (
          <div key={p}>
            <label className="label capitalize flex items-center gap-2">
              <span className={`badge platform-${p}`}>{p}</span>
            </label>
            <div className="relative">
              <input type="number" step="0.1" min="0" max="100"
                className="input pr-8 tabular-nums"
                value={commissions[p]}
                onChange={e => setCommissions(prev => ({ ...prev, [p]: parseFloat(e.target.value) || 0 }))} />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7A827D] text-xs">%</span>
            </div>
          </div>
        ))}
      </div>
      <button onClick={() => mutation.mutate()} disabled={mutation.isPending} className="btn-primary btn-sm">
        {mutation.isPending ? 'Saving…' : 'Save Commissions'}
      </button>
    </div>
  );
}

// ─── Business Settings ────────────────────────────────────────────────────────
function BusinessSettings({ settings }) {
  const qc = useQueryClient();
  const { register, handleSubmit } = useForm({
    defaultValues: {
      business_name: settings?.business_name ?? '',
      default_profit_margin_pct: settings?.default_profit_margin_pct ?? 25,
      labor_cost_per_minute: settings?.labor_cost_per_minute ?? 1,
    },
  });

  const mutation = useMutation({
    mutationFn: (data) => api.put('/settings', data).then(r => r.data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['settings'] }); toast.success('Business settings saved!'); },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to save.'),
  });

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">Business Settings</h2>
          <p className="text-[#7A827D] text-xs mt-0.5">General business configuration and labor baselines</p>
        </div>
      </div>
      <form onSubmit={handleSubmit(d => mutation.mutate({
        business_name: d.business_name,
        default_profit_margin_pct: Number(d.default_profit_margin_pct),
        labor_cost_per_minute: Number(d.labor_cost_per_minute),
      }))} className="space-y-4 max-w-2xl">
        <div>
          <label className="label">Business Name</label>
          <input className="input" placeholder="Knotique Creations" {...register('business_name')} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">Default Profit Margin (%)</label>
            <div className="relative">
              <input type="number" step="0.5" min="0" max="100" className="input pr-8 tabular-nums"
                {...register('default_profit_margin_pct', { valueAsNumber: true })} />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7A827D] text-xs">%</span>
            </div>
          </div>
          <div>
            <label className="label">Labor Cost / Minute (₹)</label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#7A827D] text-xs">₹</span>
              <input type="number" step="0.01" min="0" className="input pl-8 tabular-nums"
                {...register('labor_cost_per_minute', { valueAsNumber: true })} />
            </div>
          </div>
        </div>
        <button type="submit" disabled={mutation.isPending} className="btn-primary btn-sm">
          {mutation.isPending ? 'Saving…' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}

// ─── Add User Modal ───────────────────────────────────────────────────────────
function AddUserModal({ onClose }) {
  const qc = useQueryClient();
  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    defaultValues: { name: '', email: '', password: '', role: 'worker', wage_mode: 'per_piece', wage_rate: 0 },
  });
  const role = watch('role');

  const mutation = useMutation({
    mutationFn: (data) => api.post('/auth/register', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workers'] });
      qc.invalidateQueries({ queryKey: ['org-users'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      toast.success('User created!');
      onClose();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to create user.'),
  });

  return (
    <Modal title="Add User" onClose={onClose}>
      <form onSubmit={handleSubmit(d => mutation.mutate({ ...d, wage_rate: Number(d.wage_rate) }))} className="space-y-4">
        <div>
          <label className="label">Full Name *</label>
          <input className={`input ${errors.name ? 'border-[#D97757]' : ''}`}
            {...register('name', { required: 'Name is required' })} />
        </div>
        <div>
          <label className="label">Email *</label>
          <input type="email" className={`input ${errors.email ? 'border-[#D97757]' : ''}`}
            {...register('email', { required: 'Email is required' })} />
        </div>
        <div>
          <label className="label">Password *</label>
          <input type="password" className={`input ${errors.password ? 'border-[#D97757]' : ''}`}
            {...register('password', { required: 'Password is required', minLength: { value: 6, message: 'Min 6 chars' } })} />
          {errors.password && <p className="text-[#D97757] text-xs mt-1">{errors.password.message}</p>}
        </div>
        <div>
          <label className="label">Role *</label>
          <select className="select" {...register('role', { required: true })}>
            <option value="worker">Worker</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        {role === 'worker' && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Wage Mode</label>
              <select className="select" {...register('wage_mode')}>
                <option value="per_piece">Per Piece</option>
                <option value="per_hour">Per Hour</option>
                <option value="per_day">Per Day</option>
              </select>
            </div>
            <div>
              <label className="label">Wage Rate (₹)</label>
              <input type="number" step="0.01" className="input tabular-nums" {...register('wage_rate', { valueAsNumber: true, min: 0 })} />
            </div>
          </div>
        )}
        <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={mutation.isPending} className="btn-primary flex-1">
            {mutation.isPending ? 'Creating…' : 'Create User'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ─── User Management ──────────────────────────────────────────────────────────
function UserManagement() {
  const { user: authUser } = useAuthStore();
  const qc = useQueryClient();
  const [addModal, setAddModal] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['org-users', { settingsPreview: true }],
    queryFn: () => api.get('/users').then(r => r.data),
  });
  const orgUsers = data?.users ?? [];

  const deleteUserMutation = useMutation({
    mutationFn: (id) => api.delete(`/users/${id}`).then(r => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['org-users'] });
      qc.invalidateQueries({ queryKey: ['workers'] });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      toast.success(res?.message || 'User removed safely');
    },
    onError: (err) => toast.error(err.response?.data?.message || err.response?.data?.error || 'Failed to delete user'),
  });

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">User Management</h2>
          <p className="text-[#7A827D] text-xs mt-0.5">All organization members, roles, and access statuses</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/users" className="btn-secondary btn-sm">Open Full User Console</Link>
          <button onClick={() => setAddModal(true)} className="btn-primary btn-sm">
            <IconPlus className="w-3.5 h-3.5" /> Add User
          </button>
        </div>
      </div>
      {isLoading ? <Spinner /> : (
        <div className="table-wrapper">
          <table>
            <thead>
              <tr><th>Name</th><th>Email</th><th>Role</th><th>Wage Mode</th><th>Status</th><th className="text-right">Actions</th></tr>
            </thead>
            <tbody>
              {orgUsers.length === 0
                ? <tr><td colSpan={6} className="text-center text-[#7A827D] py-8">No users yet.</td></tr>
                : orgUsers.map(u => {
                  const st = u.account_status || (u.is_active ? 'active' : 'suspended');
                  return (
                  <tr key={u.id}>
                    <td className="font-medium text-[#26332F]">{u.name}</td>
                    <td className="text-[#7A827D] text-xs">{u.email}</td>
                    <td>
                      <span className={`badge capitalize ${
                        ['owner', 'admin'].includes(u.role)
                          ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30'
                          : 'bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]'
                      }`}>{u.role === 'worker' ? 'Crocheter' : u.role}</span>
                    </td>
                    <td className="text-[#7A827D] capitalize text-xs">{u.wage_mode?.replace('_', ' ') ?? '—'}</td>
                    <td>
                      <span className={`badge capitalize ${
                        st === 'active'
                          ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30'
                          : st === 'suspended'
                            ? 'bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/35'
                            : 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${st === 'active' ? 'bg-[#193C32]' : st === 'suspended' ? 'bg-[#D97757]' : 'bg-[#C99558]'}`} />
                        {st}
                      </span>
                    </td>
                    <td className="text-right">
                      {u.can_manage && u.id !== authUser?.id && (
                        <button
                          onClick={() => {
                            if (window.confirm(`Remove user "${u.name}"?`)) {
                              deleteUserMutation.mutate(u.id);
                            }
                          }}
                          disabled={deleteUserMutation.isPending}
                          className="btn-ghost btn-sm text-xs py-1 px-2 text-[#9E4A30] hover:bg-[#FDF4F0]"
                          title="Delete User"
                        >
                          <IconTrash className="w-3.5 h-3.5" /> Delete
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
      {addModal && <AddUserModal onClose={() => setAddModal(false)} />}
    </div>
  );
}

// ─── Change Password ──────────────────────────────────────────────────────────
function ChangePassword() {
  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm();
  const mutation = useMutation({
    mutationFn: ({ currentPassword, newPassword }) =>
      api.put('/auth/change-password', { currentPassword, newPassword }).then(r => r.data),
    onSuccess: (res) => {
      if (res?.token) {
        const currentUser = useAuthStore.getState().user;
        if (currentUser) useAuthStore.getState().login(res.token, currentUser);
      }
      toast.success(res?.message || 'Password changed!');
      reset();
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to change password.'),
  });
  const newPwd = watch('newPassword');
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">Change Password</h2>
          <p className="text-[#7A827D] text-xs mt-0.5">Update your login credentials</p>
        </div>
      </div>
      <form onSubmit={handleSubmit(d => mutation.mutate(d))} className="space-y-4 max-w-md">
        <div>
          <label className="label">Current Password *</label>
          <input type="password" className={`input ${errors.currentPassword ? 'border-[#D97757]' : ''}`}
            {...register('currentPassword', { required: 'Required' })} />
        </div>
        <div>
          <label className="label">New Password *</label>
          <input type="password" className={`input ${errors.newPassword ? 'border-[#D97757]' : ''}`}
            {...register('newPassword', { required: 'Required', minLength: { value: 6, message: 'Min 6 chars' } })} />
          {errors.newPassword && <p className="text-[#D97757] text-xs mt-1">{errors.newPassword.message}</p>}
        </div>
        <div>
          <label className="label">Confirm New Password *</label>
          <input type="password" className={`input ${errors.confirmPassword ? 'border-[#D97757]' : ''}`}
            {...register('confirmPassword', {
              required: 'Required',
              validate: v => v === newPwd || 'Passwords do not match',
            })} />
          {errors.confirmPassword && <p className="text-[#D97757] text-xs mt-1">{errors.confirmPassword.message}</p>}
        </div>
        <button type="submit" disabled={mutation.isPending} className="btn-primary btn-sm">
          <IconLock className="w-3.5 h-3.5" />
          {mutation.isPending ? 'Changing…' : 'Change Password'}
        </button>
      </form>
    </div>
  );
}

// ─── Auto Daily Backup & Database Security ──────────────────────────────────────
function DatabaseBackup() {
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [actionFile, setActionFile] = useState(null);
  const qc = useQueryClient();

  const { data: backupData, isLoading, refetch } = useQuery({
    queryKey: ['backupStatus'],
    queryFn: () => api.get('/settings/backups').then(r => r.data),
  });

  const backups = backupData?.backups ?? [];
  const autoBackupEnabled = backupData?.auto_backup_enabled ?? true;
  const backupRetentionDays = backupData?.backup_retention_days ?? 30;
  const lastBackupAt = backupData?.last_backup_at;

  const [autoEnabled, setAutoEnabled] = useState(autoBackupEnabled);
  const [retentionDays, setRetentionDays] = useState(backupRetentionDays);

  useEffect(() => {
    if (backupData) {
      setAutoEnabled(backupData.auto_backup_enabled ?? true);
      setRetentionDays(backupData.backup_retention_days ?? 30);
    }
  }, [backupData]);

  const prefMutation = useMutation({
    mutationFn: (data) => api.put('/settings', data).then(r => r.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['backupStatus'] });
      toast.success('Backup preferences updated!');
    },
    onError: (e) => toast.error(e?.response?.data?.error || 'Failed to update backup settings.'),
  });

  const handleRunBackup = async () => {
    setCreating(true);
    try {
      const res = await api.post('/settings/backups/run');
      toast.success(res.data?.message || 'New backup snapshot created!');
      refetch();
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to create backup.');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (filename) => {
    try {
      const res = await api.get(`/settings/backups/download/${encodeURIComponent(filename)}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success(`Downloaded ${filename}`);
    } catch {
      toast.error('Download failed.');
    }
  };

  const handleRestore = async (filename) => {
    if (!window.confirm(`⚠️ Are you sure you want to restore database from '${filename}'?\n\nA safety snapshot of the current state will be saved automatically before replacing.`)) {
      return;
    }
    setActionFile(filename);
    try {
      const res = await api.post(`/settings/backups/restore/${encodeURIComponent(filename)}`);
      qc.invalidateQueries();
      refetch();
      toast.success(res.data?.message || 'Database restored successfully!');
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to restore database.');
    } finally {
      setActionFile(null);
    }
  };

  const handleDelete = async (filename) => {
    if (!window.confirm(`Delete backup '${filename}' permanently?`)) return;
    setActionFile(filename);
    try {
      const res = await api.delete(`/settings/backups/${encodeURIComponent(filename)}`);
      toast.success(res.data?.message || 'Backup deleted');
      refetch();
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to delete backup.');
    } finally {
      setActionFile(null);
    }
  };

  const handleManualReset = async () => {
    const confirmName = window.prompt("⚠️ WARNING: This will delete all products, raw materials, orders, production logs, and purchase records!\n\nType 'RESET' below to confirm manual database wipe:");
    if (confirmName !== 'RESET') {
      toast('Database reset cancelled.');
      return;
    }

    setResetting(true);
    try {
      await api.post('/settings/reset-database');
      qc.invalidateQueries();
      refetch();
      toast.success('Database wiped clean! Zero entries remain.');
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Failed to reset database.');
    } finally {
      setResetting(false);
    }
  };

  const formatSize = (bytes) => {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="card space-y-6">
      <div className="card-header mb-0">
        <div>
          <h2 className="section-title flex items-center gap-2">
            <IconShield className="w-4 h-4 text-[#193C32]" />
            Auto Daily Backup & Data Security
          </h2>
          <p className="text-[#7A827D] text-xs mt-0.5">Automated database protection & snapshot management</p>
        </div>
        <button
          onClick={handleRunBackup}
          disabled={creating}
          className="btn-primary btn-sm shrink-0"
        >
          {creating ? 'Creating…' : 'Instant Backup Now'}
        </button>
      </div>

      {/* Auto Backup Configuration Bar */}
      <div className="p-4 sm:p-5 bg-[#F3F7F3] rounded-xl border border-[#DCE8DC] space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={autoEnabled}
                onChange={(e) => setAutoEnabled(e.target.checked)}
              />
              <div className="w-11 h-6 bg-[#D5D0C4] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-[#E9E5DB] after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#193C32]"></div>
            </label>
            <div>
              <span className="text-sm font-semibold text-[#26332F]">Automated Daily Backups</span>
              <p className="text-xs text-[#7A827D]">Automatically creates daily snapshots every 24 hours</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#7A827D] font-medium">Keep for:</span>
              <select
                className="select-sm w-28 bg-white"
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
              >
                <option value={7}>7 Days</option>
                <option value={14}>14 Days</option>
                <option value={30}>30 Days</option>
                <option value={60}>60 Days</option>
                <option value={90}>90 Days</option>
              </select>
            </div>
            <button
              onClick={() => prefMutation.mutate({ auto_backup_enabled: autoEnabled, backup_retention_days: retentionDays })}
              disabled={prefMutation.isPending}
              className="btn-secondary btn-sm text-xs"
            >
              {prefMutation.isPending ? 'Saving…' : 'Save Config'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DCE8DC] text-xs text-[#475E4B]">
          <div className="flex items-center gap-2">
            <span className={`inline-block w-2 h-2 rounded-full ${autoEnabled ? 'bg-[#193C32]' : 'bg-[#7A827D]'}`}></span>
            <span>Status: <strong>{autoEnabled ? 'Active (Scheduled Daily)' : 'Paused'}</strong></span>
          </div>
          <div>
            <span>Last Snapshot: <strong>{lastBackupAt ? new Date(lastBackupAt).toLocaleString() : 'No backups recorded yet'}</strong></span>
          </div>
        </div>
      </div>

      {/* Snapshots Table */}
      <div>
        <h3 className="text-xs font-semibold text-[#7A827D] uppercase tracking-wider mb-2.5">
          Available Backup Snapshots ({backups.length})
        </h3>
        {isLoading ? <Spinner /> : backups.length === 0 ? (
          <div className="text-center py-8 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl text-[#7A827D] text-xs">
            No backup snapshots stored on server yet. Click <strong>Instant Backup Now</strong> above to create one.
          </div>
        ) : (
          <div className="table-wrapper max-h-64 overflow-y-auto">
            <table>
              <thead>
                <tr>
                  <th>Snapshot File</th>
                  <th>Type</th>
                  <th>Created Date & Time</th>
                  <th>Size</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => (
                  <tr key={b.filename}>
                    <td className="font-mono text-xs text-[#26332F] font-medium">
                      {b.filename}
                    </td>
                    <td>
                      <span className={`badge text-[11px] ${
                        b.is_auto
                          ? 'bg-[#EEF3F0] text-[#193C32] border border-[#78947D]/30'
                          : b.filename.includes('safety')
                          ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35'
                          : 'bg-[#F7F6F1] text-[#26332F] border border-[#E9E5DB]'
                      }`}>
                        {b.is_auto ? 'Daily Auto' : b.filename.includes('safety') ? 'Safety' : 'Manual'}
                      </span>
                    </td>
                    <td className="text-xs text-[#7A827D]">
                      {new Date(b.created_at).toLocaleString()}
                    </td>
                    <td className="text-xs text-[#7A827D] font-mono tabular-nums">
                      {formatSize(b.size)}
                    </td>
                    <td className="text-right space-x-1 whitespace-nowrap">
                      <button
                        onClick={() => handleDownload(b.filename)}
                        title="Download backup file"
                        className="btn-ghost btn-sm text-xs py-1 px-2 text-[#193C32]"
                      >
                        <IconDownload className="w-3.5 h-3.5" /> Download
                      </button>
                      <button
                        onClick={() => handleRestore(b.filename)}
                        disabled={actionFile === b.filename}
                        title="Restore database from this snapshot"
                        className="btn-ghost btn-sm text-xs py-1 px-2 text-[#8F6230] hover:bg-[#FBF6EF]"
                      >
                        {actionFile === b.filename ? 'Restoring…' : 'Restore'}
                      </button>
                      <button
                        onClick={() => handleDelete(b.filename)}
                        disabled={actionFile === b.filename}
                        title="Delete snapshot file"
                        className="btn-ghost btn-sm text-xs py-1 px-2 text-[#9E4A30] hover:bg-[#FDF4F0]"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Database Reset Section */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-4 bg-[#FDF4F0] rounded-xl border border-[#F2CFC2]">
        <div className="w-10 h-10 rounded-xl bg-white border border-[#F2CFC2] text-[#9E4A30] flex items-center justify-center shrink-0">
          <IconAlert className="w-5 h-5" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-[#9E4A30]">Manual Database Reset (Clear All Business Entries)</p>
          <p className="text-xs text-[#9E4A30]/80 mt-0.5">Wipe products, orders, and logs to start clean. (Will never run automatically)</p>
        </div>
        <button onClick={handleManualReset} disabled={resetting} className="btn-danger btn-sm shrink-0">
          {resetting ? 'Resetting…' : 'Reset Database'}
        </button>
      </div>
    </div>
  );
}

// ─── Platform Connector Status ────────────────────────────────────────────────
function ConnectorStatus() {
  const { data, isLoading } = useQuery({
    queryKey: ['connectorStatus'],
    queryFn: () => api.get('/connectors/status').then(r => r.data),
  });

  const platforms = Array.isArray(data) ? data : (data?.platforms ?? []);

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="section-title">Platform API Connections</h2>
          <p className="text-[#7A827D] text-xs mt-0.5">Status of marketplace integrations</p>
        </div>
      </div>
      {isLoading ? <Spinner /> : (
        <div className="space-y-3">
          {PLATFORMS.map(p => {
            const status = platforms.find(x => x.platform === p);
            const connected = status?.connected ?? false;
            return (
              <div key={p} className={`flex items-center gap-4 p-4 rounded-xl border
                ${connected ? 'bg-[#F3F7F3] border-[#DCE8DC]' : 'bg-[#FAF9F5] border-[#E9E5DB]'}`}>
                <span className={`badge platform-${p}`}>{p.charAt(0).toUpperCase() + p.slice(1)}</span>
                <div className="flex-1">
                  <p className={`text-sm font-medium flex items-center gap-1.5 ${connected ? 'text-[#193C32]' : 'text-[#7A827D]'}`}>
                    {connected ? (
                      <>
                        <IconCheck className="w-4 h-4" /> Connected
                      </>
                    ) : (
                      'Not configured'
                    )}
                  </p>
                  {!connected && (
                    <p className="text-xs text-[#7A827D] mt-0.5">
                      Add <code className="bg-white border border-[#E9E5DB] px-1.5 py-0.5 rounded text-[11px] font-mono">{p.toUpperCase()}_API_KEY</code> to your server .env file
                    </p>
                  )}
                  {status?.last_sync && (
                    <p className="text-xs text-[#7A827D] mt-0.5">Last sync: {status.last_sync}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-5 p-4 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB]">
        <p className="text-xs font-semibold text-[#26332F] mb-2">To connect a platform:</p>
        <ol className="text-xs text-[#7A827D] space-y-1 list-decimal list-inside">
          <li>Open your server <code className="bg-white border border-[#E9E5DB] px-1.5 py-0.5 rounded font-mono">.env</code> file</li>
          <li>Add the API key for the platform (e.g. <code className="bg-white border border-[#E9E5DB] px-1.5 py-0.5 rounded font-mono">FLIPKART_API_KEY=your_key_here</code>)</li>
          <li>Restart the server</li>
        </ol>
      </div>
    </div>
  );
}

// ─── Danger Zone: Self Account Deletion ──────────────────────────────────────
function DangerZone() {
  const { user } = useAuthStore();
  const [showModal, setShowModal] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');

  const deleteAccountMutation = useMutation({
    mutationFn: (data) => api.deleteAccount(data),
    onSuccess: () => {
      toast.success('Your account has been deleted permanently.');
      useAuthStore.getState().logout();
      window.location.href = '/login';
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete account.'),
  });

  const isConfirmed =
    confirmText.trim().toUpperCase() === 'DELETE' ||
    (user?.email && confirmText.trim().toLowerCase() === user.email.toLowerCase()) ||
    password.length > 0;

  const handleDelete = (e) => {
    e.preventDefault();
    if (!isConfirmed) return;
    deleteAccountMutation.mutate({ confirmText, password });
  };

  return (
    <div className="card border-[#F2CFC2] bg-[#FDF4F0]/40">
      <div className="card-header">
        <div>
          <h2 className="section-title text-[#9E4A30] flex items-center gap-2">
            <IconAlert className="w-4 h-4 text-[#D97757]" />
            <span>Danger Zone</span>
          </h2>
          <p className="text-[#7A827D] text-xs mt-0.5">Irreversible actions for your user account</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl bg-white border border-[#F2CFC2]">
        <div>
          <h3 className="text-sm font-semibold text-[#26332F]">Delete Account</h3>
          <p className="text-xs text-[#7A827D] mt-0.5">
            Permanently delete your user profile and login credentials. Financial and production records will preserve historical anonymity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setConfirmText('');
            setPassword('');
            setShowModal(true);
          }}
          className="btn-danger btn-sm shrink-0"
        >
          <IconTrash className="w-3.5 h-3.5" /> Delete My Account
        </button>
      </div>

      {showModal && (
        <Modal title="Delete Account Permanently" onClose={() => setShowModal(false)}>
          <form onSubmit={handleDelete} className="space-y-4">
            <div className="p-3.5 bg-[#FDF4F0] border border-[#F2CFC2] rounded-xl text-xs text-[#9E4A30] space-y-1">
              <p className="font-semibold">Warning: This action cannot be undone.</p>
              <p>Your profile data, active sessions, and direct portfolio items will be immediately and permanently removed.</p>
            </div>

            <div>
              <label className="label">
                To confirm, type <span className="font-bold text-[#9E4A30]">DELETE</span> or your account email (<span className="font-mono text-[#7A827D]">{user?.email}</span>):
              </label>
              <input
                type="text"
                placeholder='Type "DELETE" or your email'
                className="input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                autoFocus
              />
            </div>

            <div>
              <label className="label">Account Password (Optional if confirmed with &quot;DELETE&quot; / Google OAuth)</label>
              <input
                type="password"
                placeholder="Enter password (optional)"
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!isConfirmed || deleteAccountMutation.isPending}
                className="btn-danger flex-1"
              >
                {deleteAccountMutation.isPending ? 'Deleting…' : 'Confirm Permanent Deletion'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const { user } = useAuthStore();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);
  const isOwner = ['owner', 'super_admin'].includes(user?.role);

  const { data: settingsData, isLoading } = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get('/settings').then(r => r.data),
    enabled: isAdmin,
  });

  const settings = settingsData?.settings ?? settingsData ?? {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Configure your Knotique workspace, commissions, team access, and backups"
      />

      {isAdmin && (
        <>
          {isLoading ? <Spinner /> : (
            <>
              <PlatformCommissions settings={settings} />
              <BusinessSettings settings={settings} />
            </>
          )}
          <UserManagement />
          {isOwner && <DatabaseBackup />}
          <ConnectorStatus />
        </>
      )}

      <ChangePassword />
      <DangerZone />
    </div>
  );
}
