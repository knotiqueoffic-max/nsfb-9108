import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuthStore } from '../store/auth';
import { formatDate } from '../utils';
import { KnotiqueMark } from '../components/UI/Icons';

export default function AcceptInvitePage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { login } = useAuthStore();

  const [form, setForm] = useState({ name: '', phone: '', password: '', confirmPassword: '' });
  const [submitting, setSubmitting] = useState(false);

  const { data: details, isLoading, isError, error } = useQuery({
    queryKey: ['invitation-details', token],
    queryFn: () => api.get('/invitations/details', { params: { token } }).then((r) => r.data),
    enabled: Boolean(token),
    retry: false,
  });

  const handleAccept = async (e) => {
    e.preventDefault();
    if (!token) {
      toast.error('Invitation token is missing.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/invitations/accept', {
        token,
        name: form.name.trim(),
        phone: form.phone.trim() || undefined,
        password: form.password,
      });

      const ok = login(res.data.token, res.data.user);
      if (ok) {
        qc.invalidateQueries({ queryKey: ['org-users'] });
        qc.invalidateQueries({ queryKey: ['invitations'] });
        qc.invalidateQueries({ queryKey: ['auth-me'] });
        toast.success(`Welcome to ${res.data.user?.tenant_name || 'Knotique'}!`);
        navigate('/', { replace: true });
      }
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not accept invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F1] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E9E5DB] shadow-card p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#193C32] text-[#DCE8DC] flex items-center justify-center shrink-0">
            <KnotiqueMark className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#26332F]">Join Organization</h1>
            <p className="text-xs text-[#7A827D]">Knotique Business Manager Invitation</p>
          </div>
        </div>

        {!token ? (
          <div className="p-4 rounded-xl bg-[#FDF4F0] border border-[#F2CFC2] text-sm text-[#9E4A30] space-y-2">
            <p className="font-medium">No invitation token found in link.</p>
            <Link to="/login" className="text-xs underline font-medium">Return to Sign In</Link>
          </div>
        ) : isLoading ? (
          <div className="py-8 text-center text-sm text-[#7A827D]">Validating invitation link...</div>
        ) : isError || !details?.valid ? (
          <div className="p-4 rounded-xl bg-[#FDF4F0] border border-[#F2CFC2] text-sm text-[#9E4A30] space-y-3">
            <p className="font-medium">
              {details?.error || error?.response?.data?.error || 'This invitation link is invalid or expired.'}
            </p>
            <Link to="/login" className="btn-secondary btn-sm inline-flex">Go to Sign In</Link>
          </div>
        ) : (
          <>
            <div className="rounded-xl bg-[#FAF9F5] border border-[#E9E5DB] p-4 space-y-1.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-xs text-[#7A827D]">Organization</span>
                <span className="font-semibold text-[#26332F]">{details.tenant_name}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs text-[#7A827D]">Invited Email</span>
                <span className="font-medium text-[#26332F]">{details.email}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-xs text-[#7A827D]">Role</span>
                <span className="badge bg-[#DCE8DC]/75 text-[#193C32] capitalize">
                  {details.role === 'worker' ? 'Crocheter (Worker)' : details.role}
                </span>
              </div>
              {details.expires_at && (
                <div className="flex justify-between gap-2">
                  <span className="text-xs text-[#7A827D]">Valid Until</span>
                  <span className="text-xs text-[#7A827D]">{formatDate(details.expires_at)}</span>
                </div>
              )}
            </div>

            <form onSubmit={handleAccept} className="space-y-4">
              <div>
                <label className="label">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Your full name"
                  className="input"
                />
              </div>
              <div>
                <label className="label">Phone Number (optional)</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+91 98..."
                  className="input"
                />
              </div>
              <div>
                <label className="label">Create Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="At least 6 characters"
                  className="input"
                />
              </div>
              <div>
                <label className="label">Confirm Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.confirmPassword}
                  onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
                  placeholder="Re-enter password"
                  className="input"
                />
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? 'Creating Account...' : 'Accept Invitation & Sign In'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
