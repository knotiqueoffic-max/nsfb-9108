import { useState, useRef, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { format, parseISO } from 'date-fns';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { PageHeader, Spinner, ModalShell } from '../../components/UI/Primitives';
import { IconAlert, IconTrash, IconUpload } from '../../components/UI/Icons';

export default function Profile() {
  const { user, updateUser } = useAuthStore();
  const qc = useQueryClient();
  const fileInputRef = useRef(null);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const deleteAccountMutation = useMutation({
    mutationFn: (data) => api.deleteAccount(data),
    onSuccess: () => {
      toast.success('Your account has been deleted permanently.');
      useAuthStore.getState().logout();
      window.location.href = '/login';
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete account'),
  });

  const { register, handleSubmit, reset, formState: { errors } } = useForm({
    defaultValues: {
      name: user?.name || '',
      phone: user?.phone || '',
      description: user?.description || '',
    },
  });

  const { data: meData } = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get('/auth/me').then((r) => r.data),
  });

  useEffect(() => {
    if (meData) {
      reset({
        name: meData.name || '',
        phone: meData.phone || '',
        description: meData.description || '',
      });
    }
  }, [meData, reset]);

  const { data: portfolioItems, isLoading: portfolioLoading } = useQuery({
    queryKey: ['my-portfolio'],
    queryFn: () => api.get('/auth/portfolio').then((r) => r.data),
  });

  const updateProfileMutation = useMutation({
    mutationFn: (data) => api.put('/auth/profile', data).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Profile updated successfully!');
      if (data?.user) updateUser(data.user);
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['auth-me'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to update profile'),
  });

  const uploadPortfolioMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Please select an image to upload');
      setIsUploading(true);
      const formData = new FormData();
      formData.append('image', file);
      if (title.trim()) formData.append('title', title.trim());
      if (caption.trim()) formData.append('caption', caption.trim());
      return api.post('/auth/portfolio', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }).then((r) => r.data);
    },
    onSuccess: () => {
      toast.success('Work sample added to your portfolio!');
      setTitle('');
      setCaption('');
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      qc.invalidateQueries({ queryKey: ['my-portfolio'] });
    },
    onError: (err) => toast.error(err.message || err.response?.data?.error || 'Failed to upload portfolio item'),
    onSettled: () => setIsUploading(false),
  });

  const deletePortfolioMutation = useMutation({
    mutationFn: (id) => api.delete(`/auth/portfolio/${id}`).then((r) => r.data),
    onSuccess: () => {
      toast.success('Portfolio item removed');
      qc.invalidateQueries({ queryKey: ['my-portfolio'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to delete portfolio item'),
  });

  const handleProfileSubmit = (formData) => {
    updateProfileMutation.mutate(formData);
  };

  const isCrocheter = user?.role === 'worker';
  const roleDisplay = isCrocheter ? 'Artisan / Crocheter' : (user?.role || 'User').replace('_', ' ');

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <PageHeader
        title="My Artisan Profile"
        subtitle="Manage your personal details, contact information, and showcase your crochet craft portfolio"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Profile Card & Bio Form */}
        <div className="lg:col-span-1 space-y-6">
          <div className="card text-center p-6 space-y-4">
            <div className="w-20 h-20 rounded-full bg-[#DCE8DC] text-[#193C32] font-semibold text-3xl flex items-center justify-center mx-auto border border-[#78947D]/30 overflow-hidden">
              {user?.google_profile_photo ? (
                <img src={user.google_profile_photo} alt={user.name} className="w-full h-full object-cover" />
              ) : (
                user?.name?.[0]?.toUpperCase() || 'K'
              )}
            </div>
            <div>
              <h2 className="text-lg font-semibold text-[#26332F]">{user?.name}</h2>
              <p className="text-xs text-[#7A827D] font-mono mt-0.5">{user?.email}</p>
              <div className="mt-2.5 badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC] capitalize">
                {roleDisplay}
              </div>
            </div>

            {user?.tenant_name && (
              <p className="text-xs text-[#7A827D] pt-3 border-t border-[#F1EFE8]">
                Workspace: <span className="font-semibold text-[#26332F]">{user.tenant_name}</span>
              </p>
            )}
          </div>

          {/* Edit Profile Form */}
          <div className="card p-6">
            <h3 className="section-title mb-4">Edit Profile Info</h3>
            <form onSubmit={handleSubmit(handleProfileSubmit)} className="space-y-4">
              <div>
                <label className="label">Full Name *</label>
                <input
                  type="text"
                  className={`input ${errors.name ? 'border-[#D97757]' : ''}`}
                  {...register('name', { required: 'Name is required' })}
                />
                {errors.name && <p className="text-[#D97757] text-xs mt-1">{errors.name.message}</p>}
              </div>

              <div>
                <label className="label">Phone Number</label>
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  className="input"
                  {...register('phone')}
                />
              </div>

              <div>
                <label className="label">Artisan Bio / Description</label>
                <textarea
                  rows={4}
                  placeholder="Tell clients and workshop managers about your specialty (e.g. amigurumi, granny squares, wearables, gauge tension, years of experience)..."
                  className="input"
                  {...register('description')}
                />
              </div>

              <button
                type="submit"
                disabled={updateProfileMutation.isPending}
                className="btn-primary w-full py-2.5 text-sm"
              >
                {updateProfileMutation.isPending ? 'Saving…' : 'Save Profile'}
              </button>
            </form>
          </div>

          {/* Danger Zone */}
          <div className="card p-5 border-[#F2CFC2] bg-[#FDF4F0]/40 space-y-3">
            <h4 className="text-xs font-semibold text-[#9E4A30] uppercase tracking-wider flex items-center gap-1.5">
              <IconAlert className="w-3.5 h-3.5" /> Danger Zone
            </h4>
            <p className="text-xs text-[#7A827D]">
              Permanently delete your account, crochet portfolio, and personal data.
            </p>
            <button
              type="button"
              onClick={() => {
                setDeleteConfirmText('');
                setDeletePassword('');
                setShowDeleteModal(true);
              }}
              className="btn-danger btn-sm w-full"
            >
              <IconTrash className="w-3.5 h-3.5" /> Delete My Account
            </button>
          </div>
        </div>

        {/* Right Column: Portfolio Showcase */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-6 space-y-6">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="section-title">Craft Portfolio & Work Samples</h3>
                <span className="badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC] font-mono tabular-nums">
                  {portfolioItems?.length || 0} pieces
                </span>
              </div>
              <p className="text-xs text-[#7A827D] mt-1">
                Upload photos of your completed crochet projects to showcase your stitch precision, color harmony, and versatility.
              </p>
            </div>

            {/* Upload New Piece */}
            <div className="p-4 bg-[#FAF9F5] border border-dashed border-[#D5D0C4] rounded-xl space-y-3">
              <p className="text-xs font-semibold text-[#26332F]">Add New Work Sample</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Project Title (e.g. Daisy Bucket Hat)"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input input-sm"
                />
                <input
                  type="text"
                  placeholder="Notes (e.g. Mercerized cotton, 3mm hook, 6 hours)"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="input input-sm"
                />
              </div>

              <div className="flex items-center justify-between flex-wrap gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="text-xs text-[#7A827D] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#E9E5DB] file:text-xs file:font-medium file:bg-white file:text-[#26332F] hover:file:bg-[#F7F6F1]"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
                <button
                  type="button"
                  onClick={() => uploadPortfolioMutation.mutate()}
                  disabled={isUploading || !file}
                  className="btn-primary btn-sm"
                >
                  <IconUpload className="w-3.5 h-3.5" />
                  {isUploading ? 'Uploading…' : 'Upload Piece'}
                </button>
              </div>
            </div>

            {/* Portfolio Grid */}
            {portfolioLoading ? (
              <Spinner />
            ) : (!portfolioItems || portfolioItems.length === 0) ? (
              <div className="text-center py-14 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
                <p className="font-semibold text-[#26332F] text-sm">No portfolio pieces yet</p>
                <p className="text-xs text-[#7A827D] mt-1 max-w-sm mx-auto">
                  Take photos of your amigurumi, cardigans, baby blankets, or motifs and upload them above to build your reputation.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {portfolioItems.map((item) => (
                  <div
                    key={item.id}
                    className="group border border-[#E9E5DB] rounded-xl overflow-hidden bg-white shadow-card hover:shadow-card-hover transition-shadow flex flex-col justify-between"
                  >
                    <div
                      onClick={() => setPreviewImage(item.image_url)}
                      className="aspect-square bg-[#F7F6F1] overflow-hidden cursor-pointer relative"
                    >
                      <img
                        src={item.image_url}
                        alt={item.title || 'Portfolio sample'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <div className="absolute inset-0 bg-[#142F28]/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold">
                        Enlarge
                      </div>
                    </div>

                    <div className="p-3.5 space-y-1">
                      <p className="font-semibold text-[#26332F] text-sm truncate" title={item.title || 'Untitled'}>
                        {item.title || 'Crochet Project'}
                      </p>
                      {item.caption && (
                        <p className="text-xs text-[#7A827D] line-clamp-2" title={item.caption}>
                          {item.caption}
                        </p>
                      )}
                      <div className="pt-2 flex items-center justify-between text-[11px] text-[#7A827D] border-t border-[#F1EFE8] mt-2">
                        <span>{format(parseISO(item.created_at), 'dd MMM yyyy')}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm('Delete this portfolio item?')) {
                              deletePortfolioMutation.mutate(item.id);
                            }
                          }}
                          className="text-[#9E4A30] hover:underline font-medium"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Modal */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0B1B17]/85 backdrop-blur-md cursor-pointer animate-fade-in"
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            <img src={previewImage} alt="Preview" className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain mx-auto" />
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute top-3 right-3 bg-[#142F28]/85 text-white rounded-full px-3 py-1.5 text-xs hover:bg-[#142F28] transition-colors"
            >
              ✕ Close
            </button>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <ModalShell title="Delete Account Permanently" onClose={() => setShowDeleteModal(false)} maxWidth="max-w-md">
          <div className="space-y-4">
            <div className="p-3.5 bg-[#FDF4F0] border border-[#F2CFC2] rounded-xl text-xs text-[#9E4A30] space-y-1">
              <p className="font-semibold">Warning: This action cannot be undone.</p>
              <p>Your profile data, active sessions, and craft portfolio pieces will be permanently erased.</p>
            </div>

            <div>
              <label className="label">
                To confirm, type <span className="font-bold text-[#9E4A30]">DELETE</span> or your email (<span className="font-mono text-[#7A827D]">{user?.email}</span>):
              </label>
              <input
                type="text"
                placeholder='Type "DELETE" or your email'
                className="input"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                autoFocus
              />
            </div>

            <div>
              <label className="label">Password (Optional if confirmed with &quot;DELETE&quot; / Google OAuth)</label>
              <input
                type="password"
                placeholder="Enter password (optional)"
                className="input"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  (!deleteConfirmText.trim() && !deletePassword) ||
                  (deleteConfirmText.trim().toUpperCase() !== 'DELETE' &&
                    deleteConfirmText.trim().toLowerCase() !== user?.email?.toLowerCase() &&
                    !deletePassword) ||
                  deleteAccountMutation.isPending
                }
                onClick={() =>
                  deleteAccountMutation.mutate({
                    confirmText: deleteConfirmText,
                    password: deletePassword,
                  })
                }
                className="btn-danger flex-1"
              >
                {deleteAccountMutation.isPending ? 'Deleting…' : 'Confirm Permanent Deletion'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
