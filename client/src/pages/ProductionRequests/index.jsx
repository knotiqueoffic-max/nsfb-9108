import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { formatCurrency, formatDate, today } from '../../utils/index';
import { PageHeader, Spinner, EmptyState, ModalShell } from '../../components/UI/Primitives';
import {
  IconRequests,
  IconPlus,
  IconShield,
  IconCheck,
  IconAlert,
  IconClose,
  IconUpload,
} from '../../components/UI/Icons';

function Modal({ title, onClose, children, maxWidth = 'max-w-2xl' }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <ModalShell title={title} onClose={onClose} maxWidth={maxWidth}>
      {children}
    </ModalShell>
  );
}

function getMediaUrl(url) {
  if (!url) return '';
  const token = localStorage.getItem('knotique_token');
  if (!token) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}token=${encodeURIComponent(token)}`;
}

const STATUS_BADGES = {
  draft:                { label: 'Draft', bg: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' },
  open:                 { label: 'Open for Bids', bg: 'bg-[#EEF3F0] text-[#193C32] border-[#78947D]/40' },
  awarded:              { label: 'Awarded — Awaiting Acceptance', bg: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/40' },
  accepted:             { label: 'Accepted — In Production', bg: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/40' },
  in_progress:          { label: 'In Progress', bg: 'bg-[#EEF3F0] text-[#26332F] border-[#78947D]/35' },
  submitted_for_review: { label: 'Under Review', bg: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/40' },
  approved:             { label: 'Approved', bg: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/40' },
  completed:            { label: 'Completed', bg: 'bg-[#193C32] text-white border-[#193C32]' },
  declined:             { label: 'Award Declined', bg: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/40' },
  cancelled:            { label: 'Cancelled', bg: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' },
  expired:              { label: 'Expired', bg: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' },
};

const SUBMISSION_STATUS_BADGES = {
  pending_approval: { label: 'Pending Approval', bg: 'bg-[#FBF6EF] text-[#8F6230] border-[#C99558]/40' },
  approved:         { label: 'Approved', bg: 'bg-[#DCE8DC]/70 text-[#193C32] border-[#78947D]/40' },
  rejected:         { label: 'Changes Requested', bg: 'bg-[#FDF4F0] text-[#9E4A30] border-[#D97757]/40' },
};

export default function ProductionRequests() {
  const user = useAuthStore((s) => s.user);
  const qc = useQueryClient();

  const isManager = ['owner', 'admin', 'vendor', 'subvendor', 'super_admin'].includes(user?.role);
  const isCrocheter = user?.role === 'worker' || user?.role === 'crocheter';
  const isVendor = user?.role === 'vendor';
  const isSubvendor = user?.role === 'subvendor';
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);

  const [activeTab, setActiveTab] = useState(isManager ? 'issued' : 'received');

  useEffect(() => {
    if (!isManager && activeTab !== 'received') {
      setActiveTab('received');
    }
  }, [isManager, activeTab]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedRequestId, setSelectedRequestId] = useState(null);
  const [bidModalRequest, setBidModalRequest] = useState(null);
  const [progressModalRequest, setProgressModalRequest] = useState(null);
  const [reviewModalRequest, setReviewModalRequest] = useState(null);

  // Work Submission Upload & Review State
  const [uploadModalRequest, setUploadModalRequest] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviews, setFilePreviews] = useState([]);
  const [submissionNotes, setSubmissionNotes] = useState('');
  const [submissionQty, setSubmissionQty] = useState('');
  const [uploadConsent, setUploadConsent] = useState(false);
  const [attachmentFiles, setAttachmentFiles] = useState([]);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [reviewNotesMap, setReviewNotesMap] = useState({});
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  // Queries
  const { data: issuedData, isLoading: issuedLoading } = useQuery({
    queryKey: ['production-requests', 'issued'],
    queryFn: () => api.get('/production-requests?view=issued').then((r) => r.data),
    enabled: isManager,
  });

  const {
    data: receivedData,
    isLoading: receivedLoading,
    isError: receivedError,
    error: receivedErrorObj,
    refetch: refetchReceived,
  } = useQuery({
    queryKey: ['production-requests', 'received'],
    queryFn: () => api.get('/production-requests?view=received').then((r) => r.data),
  });

  const { data: approvalsData, isLoading: approvalsLoading } = useQuery({
    queryKey: ['production-requests', 'approvals-queue'],
    queryFn: () => api.get('/production-requests/approvals/queue').then((r) => r.data),
    enabled: isManager,
    refetchInterval: 15000,
  });
  const approvalsQueue = approvalsData?.queue || [];
  const pendingApprovalsCount = approvalsQueue.length;

  const { data: singleRequestData, isLoading: singleLoading } = useQuery({
    queryKey: ['production-request', selectedRequestId],
    queryFn: () => api.get(`/production-requests/${selectedRequestId}`).then((r) => r.data),
    enabled: !!selectedRequestId,
  });

  const { data: productsData } = useQuery({
    queryKey: ['products'],
    queryFn: () => api.get('/products').then((r) => r.data),
    enabled: isManager,
  });

  const { data: suppliersData } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => api.get('/suppliers').then((r) => r.data),
    enabled: isAdmin,
  });

  const { data: subvendorsData } = useQuery({
    queryKey: ['subvendors'],
    queryFn: () => api.get('/tenants/subvendors').then((r) => r.data),
    enabled: isVendor,
  });

  const { data: crochetersData } = useQuery({
    queryKey: ['workers'],
    queryFn: () => api.get('/workers').then((r) => r.data),
    enabled: isManager,
  });

  const handleFilesChosen = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const validFiles = [];
    const newPreviews = [];

    files.forEach((file) => {
      if (file.size > 50 * 1024 * 1024) {
        toast.error(`"${file.name}" exceeds the 50MB size limit`);
        return;
      }
      const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
      const isImage = file.type.startsWith('image/') || /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!isImage && !isVideo) {
        toast.error(`"${file.name}" is not a supported image or video file`);
        return;
      }
      validFiles.push(file);
      newPreviews.push({
        file,
        url: URL.createObjectURL(file),
        isVideo,
        name: file.name,
        size: (file.size / (1024 * 1024)).toFixed(1),
      });
    });

    setSelectedFiles((prev) => [...prev, ...validFiles]);
    setFilePreviews((prev) => [...prev, ...newPreviews]);
  };

  const removeSelectedFile = (index) => {
    const item = filePreviews[index];
    if (item?.url) URL.revokeObjectURL(item.url);
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    setFilePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  // Mutations
  const createMutation = useMutation({
    mutationFn: async (data) => {
      const created = await api.post('/production-requests', data).then((r) => r.data);
      const reqId = created?.request?.id || created?.id;
      if (reqId && attachmentFiles.length > 0) {
        const fd = new FormData();
        attachmentFiles.forEach((f) => fd.append('files', f));
        await api.post(`/production-requests/${reqId}/attachments`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      return created;
    },
    onSuccess: (data) => {
      toast.success(data?.message || 'Production request published!');
      setAttachmentFiles([]);
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      setShowCreateModal(false);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to create request'),
  });

  const submitBidMutation = useMutation({
    mutationFn: ({ requestId, data }) => api.post(`/production-requests/${requestId}/bids`, data).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Bid submitted privately!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', bidModalRequest?.id] });
      setBidModalRequest(null);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to submit bid'),
  });

  const awardMutation = useMutation({
    mutationFn: ({ requestId, bidId }) => api.post(`/production-requests/${requestId}/award`, { bid_id: bidId }).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Request awarded! Awaiting recipient acceptance.');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', selectedRequestId] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to award request'),
  });

  const respondAwardMutation = useMutation({
    mutationFn: ({ requestId, action, reason }) => api.post(`/production-requests/${requestId}/respond-award`, { action, reason }).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Response recorded!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', selectedRequestId] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to respond to award'),
  });

  const progressMutation = useMutation({
    mutationFn: ({ requestId, data }) => api.post(`/production-requests/${requestId}/progress`, data).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Progress logged successfully!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', progressModalRequest?.id] });
      setProgressModalRequest(null);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to log progress'),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ requestId, decision, feedback }) => api.post(`/production-requests/${requestId}/review`, { decision, feedback }).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Review recorded!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', reviewModalRequest?.id] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      setReviewModalRequest(null);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to record review'),
  });

  const uploadSubmissionMutation = useMutation({
    mutationFn: async ({ requestId, files, notes, quantity_completed }) => {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      if (notes) fd.append('notes', notes);
      if (quantity_completed) fd.append('quantity_completed', quantity_completed);
      return api.uploadSubmission(requestId, fd);
    },
    onSuccess: (data) => {
      toast.success(data?.message || 'Proof of work submitted successfully for approval!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', uploadModalRequest?.id] });
      qc.invalidateQueries({ queryKey: ['production-requests', 'approvals-queue'] });
      setUploadModalRequest(null);
      setSelectedFiles([]);
      setFilePreviews([]);
      setSubmissionNotes('');
      setSubmissionQty('');
      setUploadConsent(false);
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to upload work submission'),
  });

  const reviewSubmissionMutation = useMutation({
    mutationFn: ({ requestId, submissionId, status, reviewer_notes }) =>
      api.patch(`/production-requests/${requestId}/submissions/${submissionId}/review`, {
        status,
        reviewer_notes,
      }).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Review recorded successfully!');
      qc.invalidateQueries({ queryKey: ['production-requests'] });
      qc.invalidateQueries({ queryKey: ['production-request', selectedRequestId] });
      qc.invalidateQueries({ queryKey: ['production-requests', 'approvals-queue'] });
      qc.invalidateQueries({ queryKey: ['production'] });
      qc.invalidateQueries({ queryKey: ['stock'] });
      qc.invalidateQueries({ queryKey: ['products'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to review submission'),
  });

  // Forms
  const { register: regCreate, handleSubmit: handleCreateSubmit, watch: watchCreate, reset: resetCreate, formState: { errors: errorsCreate } } = useForm({
    defaultValues: {
      title: '',
      target_role: isAdmin ? 'vendor' : isVendor ? 'subvendor' : 'worker',
      scope_type: 'all_eligible',
      quantity: 10,
      unit: 'pieces',
      target_price: '',
      submission_deadline: '',
      completion_deadline: '',
      specifications: '',
      required_materials: '',
      recipient_ids: [],
    },
  });

  const { register: regBid, handleSubmit: handleBidSubmit, reset: resetBid } = useForm();
  const { register: regProgress, handleSubmit: handleProgressSubmit, reset: resetProgress } = useForm();
  const { register: regReview, handleSubmit: handleReviewSubmit, reset: resetReview } = useForm();

  const issuedRequests = issuedData?.requests || [];
  const receivedRequests = receivedData?.requests || [];
  const selectedScopeType = watchCreate('scope_type');
  const selectedTargetRole = watchCreate('target_role');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Requests & Approvals"
        subtitle={
          isManager
            ? 'Issue production requests, review worker proof-of-work, and inspect competitive quotes.'
            : 'View assigned production work, submit proof-of-work photos & videos, and track approvals.'
        }
        actions={
          isManager && (
            <button
              onClick={() => { resetCreate(); setAttachmentFiles([]); setShowCreateModal(true); }}
              className="btn-primary"
            >
              <IconPlus className="w-4 h-4" />
              Issue Production Request
            </button>
          )
        }
      />

      {/* Tabs */}
      <div className="tab-group">
        {isManager && (
          <button
            onClick={() => setActiveTab('issued')}
            className={`tab-btn ${activeTab === 'issued' ? 'active' : ''}`}
          >
            Issued Requests ({issuedRequests.length})
          </button>
        )}

        <button
          onClick={() => setActiveTab('received')}
          className={`tab-btn ${activeTab === 'received' ? 'active' : ''}`}
        >
          Available Work & My Bids {receivedLoading ? '(…)' : `(${receivedRequests.length})`}
        </button>

        {isManager && (
          <button
            onClick={() => setActiveTab('approvals')}
            className={`tab-btn flex items-center gap-2 ${activeTab === 'approvals' ? 'active' : ''}`}
          >
            <span>Production Approvals</span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                activeTab === 'approvals'
                  ? 'bg-[#193C32] text-white'
                  : pendingApprovalsCount > 0
                  ? 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/40'
                  : 'bg-[#E9E5DB] text-[#7A827D]'
              }`}
            >
              {approvalsLoading ? '…' : pendingApprovalsCount}
            </span>
          </button>
        )}
      </div>

      {/* ─── ISSUED REQUESTS VIEW (Managers) ──────────────────────────────────── */}
      {activeTab === 'issued' && isManager && (
        <div>
          {issuedLoading ? (
            <Spinner />
          ) : issuedRequests.length === 0 ? (
            <EmptyState
              icon={<IconRequests className="w-5 h-5" />}
              title="No production requests issued yet"
              description="Click 'Issue Production Request' to publish requirements to vendors, subvendors, or crocheters."
              action={
                <button onClick={() => { resetCreate(); setAttachmentFiles([]); setShowCreateModal(true); }} className="btn-primary btn-sm">
                  <IconPlus className="w-4 h-4" /> Issue Production Request
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {issuedRequests.map((req) => {
                const badge = STATUS_BADGES[req.status] || { label: req.status, bg: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' };
                return (
                  <div key={req.id} className="card hover:shadow-card-hover transition-shadow flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <span className="text-xs font-mono font-semibold text-[#7A827D]">{req.request_code}</span>
                        <span className={`badge border ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </div>
                      <h3 className="font-semibold text-[#26332F] text-base">{req.title}</h3>
                      {req.product_name && (
                        <p className="text-xs text-[#7A827D] mt-1">
                          Product: <span className="font-medium text-[#26332F]">{req.product_name}</span> ({req.sku})
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#F1EFE8] text-xs">
                        <div>
                          <span className="text-[#7A827D] block">Quantity</span>
                          <span className="font-semibold text-[#26332F] tabular-nums">{req.quantity} {req.unit}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Target Role</span>
                          <span className="font-semibold text-[#26332F] capitalize">{req.target_role}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Bids Received</span>
                          <span className="font-semibold text-[#193C32] tabular-nums">{req.bid_count ?? req.bids_count ?? 0}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Deadline</span>
                          <span className="font-semibold text-[#26332F]">{formatDate(req.submission_deadline)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F1EFE8] flex gap-2">
                      <button
                        onClick={() => setSelectedRequestId(req.id)}
                        className="btn-primary btn-sm flex-1 py-2 text-xs justify-center"
                      >
                        Inspect Details & Bids ({req.bid_count ?? req.bids_count ?? 0})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── RECEIVED REQUESTS VIEW (Recipients / Bidders / Crocheters) ────────── */}
      {activeTab === 'received' && (
        <div>
          {receivedLoading ? (
            <Spinner label="Checking for available production requests…" />
          ) : receivedError ? (
            <div className="card text-center py-12 border-[#F2CFC2] bg-[#FDF4F0]">
              <IconAlert className="w-7 h-7 text-[#D97757] mx-auto mb-2" />
              <p className="text-[#9E4A30] font-semibold">Unable to load production requests</p>
              <p className="text-[#7A827D] text-sm mt-1 max-w-md mx-auto">
                {receivedErrorObj?.response?.data?.error || receivedErrorObj?.message || 'A network error or connection timeout occurred while contacting the server.'}
              </p>
              <button
                onClick={() => refetchReceived()}
                className="btn-danger btn-sm mt-4"
              >
                Retry
              </button>
            </div>
          ) : receivedRequests.length === 0 ? (
            <EmptyState
              icon={<IconRequests className="w-5 h-5" />}
              title="No incoming production requests"
              description="When an organization issues work targeting your role, it will appear here for private bidding."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {receivedRequests.map((req) => {
                const badge = STATUS_BADGES[req.status] || { label: req.status, bg: 'bg-[#F7F6F1] text-[#7A827D] border-[#E9E5DB]' };
                const hasMyBid = !!req.my_bid;
                const awardedMatchesCaller =
                  (req.awarded_to_type === 'user' && String(req.awarded_to_id) === String(user?.id)) ||
                  (req.awarded_to_type === 'tenant' && String(req.awarded_to_id) === String(user?.tenant_id));
                const isAwardedToMe = req.my_bid?.status === 'awarded' || (awardedMatchesCaller && req.status === 'awarded');
                const isAcceptedByMe = req.my_bid?.status === 'accepted' || (awardedMatchesCaller && ['accepted', 'in_progress', 'submitted_for_review'].includes(req.status));

                return (
                  <div key={req.id} className="card hover:shadow-card-hover transition-shadow flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <span className="text-xs font-mono font-semibold text-[#7A827D]">{req.request_code}</span>
                        <span className={`badge border ${badge.bg}`}>
                          {badge.label}
                        </span>
                      </div>
                      <h3 className="font-semibold text-[#26332F] text-base">{req.title}</h3>
                      {req.product_name && (
                        <p className="text-xs text-[#7A827D] mt-1">
                          Product: <span className="font-medium text-[#26332F]">{req.product_name}</span> ({req.sku})
                        </p>
                      )}
                      <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-[#F1EFE8] text-xs">
                        <div>
                          <span className="text-[#7A827D] block">Required Quantity</span>
                          <span className="font-semibold text-[#26332F] tabular-nums">{req.quantity} {req.unit}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Target Unit Price</span>
                          <span className="font-semibold text-[#193C32] font-mono tabular-nums">
                            {req.target_price ? formatCurrency(req.target_price) : 'Open'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Bidding Deadline</span>
                          <span className="font-semibold text-[#26332F]">{formatDate(req.submission_deadline)}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Delivery Deadline</span>
                          <span className="font-semibold text-[#26332F]">{formatDate(req.completion_deadline)}</span>
                        </div>
                      </div>

                      {hasMyBid && (
                        <div className="mt-4 p-3.5 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#193C32]">Your Private Bid:</span>
                            <span className="font-semibold text-[#26332F] tabular-nums">{formatCurrency(req.my_bid.proposed_price)}</span>
                          </div>
                          <span className="capitalize font-medium text-[#475E4B] font-mono block">
                            Status: {req.my_bid.status.replace('_', ' ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F1EFE8] flex flex-col gap-2">
                      {req.status === 'open' && !hasMyBid && (
                        <button
                          onClick={() => {
                            resetBid({
                              proposed_price: req.target_price || '',
                              quantity: req.quantity,
                              estimated_completion_date: req.completion_deadline?.split('T')[0],
                            });
                            setBidModalRequest(req);
                          }}
                          className="btn-primary btn-sm w-full py-2"
                        >
                          Submit Private Bid
                        </button>
                      )}

                      {isAwardedToMe && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => respondAwardMutation.mutate({ requestId: req.id, action: 'accept' })}
                            disabled={respondAwardMutation.isPending}
                            className="btn-primary btn-sm flex-1 py-2"
                          >
                            <IconCheck className="w-3.5 h-3.5" /> Accept Award
                          </button>
                          <button
                            onClick={() => {
                              const reason = window.prompt('Reason for declining award:');
                              if (reason !== null) {
                                respondAwardMutation.mutate({ requestId: req.id, action: 'decline', reason });
                              }
                            }}
                            disabled={respondAwardMutation.isPending}
                            className="btn-danger btn-sm py-2"
                          >
                            Decline
                          </button>
                        </div>
                      )}

                      {isAcceptedByMe && ['accepted', 'in_progress', 'submitted_for_review'].includes(req.status) && (
                        <div className="flex flex-col gap-2">
                          <button
                            onClick={() => {
                              setUploadModalRequest(req);
                              setSelectedFiles([]);
                              setFilePreviews([]);
                              setSubmissionNotes('');
                              setSubmissionQty('');
                              setUploadConsent(false);
                            }}
                            className="btn-primary btn-sm w-full py-2"
                          >
                            <IconUpload className="w-3.5 h-3.5" />
                            Upload Work for Approval
                          </button>

                          <button
                            onClick={() => {
                              resetProgress();
                              setProgressModalRequest(req);
                            }}
                            className="btn-secondary btn-sm w-full py-1.5 text-xs"
                          >
                            Log Unit Progress Only
                          </button>
                        </div>
                      )}

                      <button
                        onClick={() => setSelectedRequestId(req.id)}
                        className="btn-secondary btn-sm w-full py-1.5 text-xs"
                      >
                        Inspect Specifications & Submissions
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── PRODUCTION APPROVALS QUEUE VIEW (Admin / Issuer) ─────────────────── */}
      {activeTab === 'approvals' && isManager && (
        <div className="space-y-5">
          <div className="p-4 sm:p-5 bg-[#FBF6EF] border border-[#C99558]/40 rounded-2xl flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-sm text-[#26332F] flex items-center gap-2">
                <IconShield className="w-4 h-4 text-[#8F6230]" />
                Production Approval Requests Queue
              </p>
              <p className="text-[#8F6230] text-xs mt-1">
                Crocheters upload photo and video proof of their work throughout production. Review each batch below to approve work or request corrections.
              </p>
            </div>
            <span className="font-semibold text-xs px-3 py-1.5 bg-white border border-[#C99558]/40 rounded-full text-[#8F6230] tabular-nums">
              {pendingApprovalsCount} Pending
            </span>
          </div>

          {approvalsLoading ? (
            <Spinner />
          ) : approvalsQueue.length === 0 ? (
            <EmptyState
              icon={<IconCheck className="w-5 h-5" />}
              title="All Caught Up"
              description="There are no pending worker submissions awaiting approval right now."
            />
          ) : (
            <div className="space-y-5">
              {approvalsQueue.map((item) => (
                <div key={item.id} className="card p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F1EFE8] pb-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-[#7A827D]">{item.request_code}</span>
                        <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/40">
                          Pending Approval
                        </span>
                      </div>
                      <h3 className="font-semibold text-[#26332F] text-base mt-1.5">{item.request_title}</h3>
                      {item.product_name && (
                        <p className="text-xs text-[#7A827D] mt-0.5">
                          Product: <span className="font-medium text-[#26332F]">{item.product_name}</span> ({item.product_sku})
                        </p>
                      )}
                    </div>

                    <div className="sm:text-right">
                      <p className="text-xs text-[#7A827D]">Crocheter / Worker</p>
                      <p className="font-semibold text-[#26332F] text-sm">{item.worker_name}</p>
                      <p className="text-xs text-[#7A827D] font-mono">{formatDate(item.created_at)}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs bg-[#FAF9F5] p-4 rounded-xl border border-[#E9E5DB]">
                    <div>
                      <span className="text-[#7A827D] block font-medium">Worker Note</span>
                      <p className="text-[#26332F] mt-1 font-medium">{item.notes || 'No description provided.'}</p>
                    </div>
                    <div>
                      <span className="text-[#7A827D] block font-medium">Reported Completed Quantity</span>
                      <p className="text-[#26332F] mt-1 font-semibold tabular-nums">
                        {item.quantity_completed > 0 ? `${item.quantity_completed} ${item.request_unit || 'pieces'}` : 'Work-in-progress check'}
                      </p>
                    </div>
                  </div>

                  {/* Media Gallery */}
                  <div>
                    <h4 className="text-xs font-semibold text-[#7A827D] uppercase tracking-wider mb-2.5">
                      Uploaded Proof of Work ({item.media?.length || 0} media files)
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                      {item.media?.map((m) => (
                        <div
                          key={m.id}
                          className="group relative rounded-xl overflow-hidden border border-[#E9E5DB] bg-[#142F28] aspect-video flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-[#193C32] transition-all"
                          onClick={() => setLightboxMedia(m)}
                        >
                          {m.file_type === 'video' ? (
                            <div className="relative w-full h-full flex items-center justify-center bg-[#0F241F]">
                              <video src={getMediaUrl(m.file_url)} className="w-full h-full object-cover opacity-80" preload="metadata" />
                              <div className="absolute inset-0 flex items-center justify-center">
                                <span className="w-9 h-9 rounded-full bg-[#193C32]/90 text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform text-sm">
                                  ▶
                                </span>
                              </div>
                              <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-white font-mono">
                                VIDEO
                              </span>
                            </div>
                          ) : (
                            <img
                              src={getMediaUrl(m.file_url)}
                              alt={m.original_name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Review Action Controls */}
                  <div className="pt-4 border-t border-[#F1EFE8] flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                    <div className="flex-1">
                      <input
                        type="text"
                        placeholder="Feedback or instructions for worker (optional)..."
                        value={reviewNotesMap[item.id] || ''}
                        onChange={(e) => setReviewNotesMap((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        className="input input-sm"
                      />
                    </div>
                    <div className="flex gap-2 justify-end shrink-0">
                      <button
                        onClick={() =>
                          reviewSubmissionMutation.mutate({
                            requestId: item.production_request_id,
                            submissionId: item.id,
                            status: 'approved',
                            reviewer_notes: reviewNotesMap[item.id] || '',
                          })
                        }
                        disabled={reviewSubmissionMutation.isPending}
                        className="btn-primary btn-sm"
                      >
                        <IconCheck className="w-3.5 h-3.5" /> Approve Work
                      </button>
                      <button
                        onClick={() =>
                          reviewSubmissionMutation.mutate({
                            requestId: item.production_request_id,
                            submissionId: item.id,
                            status: 'rejected',
                            reviewer_notes: reviewNotesMap[item.id] || '',
                          })
                        }
                        disabled={reviewSubmissionMutation.isPending}
                        className="btn-danger btn-sm"
                      >
                        Request Changes
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── MODAL: CROCHETER UPLOAD WORK FOR APPROVAL ──────── */}
      {uploadModalRequest && (
        <Modal
          title={`Upload Proof of Work — ${uploadModalRequest.request_code}`}
          onClose={() => setUploadModalRequest(null)}
          maxWidth="max-w-xl"
        >
          <div className="space-y-4">
            <div className="p-3.5 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl text-xs space-y-1">
              <p className="font-semibold text-[#193C32]">{uploadModalRequest.title}</p>
              <p className="text-[#7A827D] tabular-nums">Total ordered quantity: {uploadModalRequest.quantity} {uploadModalRequest.unit}</p>
              <p className="text-[#475E4B] font-medium">
                You can submit photo and video updates as many times as you want throughout production.
              </p>
            </div>

            <div>
              <label className="label uppercase tracking-wider">
                Photos & Videos Proof (Max 50MB per file) *
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-4 border-2 border-dashed border-[#E9E5DB] hover:border-[#193C32] rounded-xl text-center cursor-pointer transition-colors bg-[#FAF9F5] hover:bg-[#F3F7F3] flex flex-col items-center justify-center gap-1"
                >
                  <IconUpload className="w-5 h-5 text-[#193C32] mb-1" />
                  <span className="text-sm font-medium text-[#26332F]">Browse Files</span>
                  <span className="text-[11px] text-[#7A827D]">From device gallery or storage</span>
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="p-4 border-2 border-dashed border-[#E9E5DB] hover:border-[#78947D] rounded-xl text-center cursor-pointer transition-colors bg-[#FAF9F5] hover:bg-[#F3F7F3] flex flex-col items-center justify-center gap-1"
                >
                  <span className="text-lg mb-0.5 text-[#193C32]">📷</span>
                  <span className="text-sm font-medium text-[#26332F]">Take Photo / Video</span>
                  <span className="text-[11px] text-[#7A827D]">Capture directly with camera</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                onChange={handleFilesChosen}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*,video/*"
                capture="environment"
                onChange={handleFilesChosen}
                className="hidden"
              />
            </div>

            {filePreviews.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#26332F]">Selected Media ({filePreviews.length} files):</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto p-1">
                  {filePreviews.map((p, idx) => (
                    <div key={idx} className="relative rounded-xl overflow-hidden border border-[#E9E5DB] bg-[#142F28] aspect-video flex items-center justify-center">
                      {p.isVideo ? (
                        <video src={p.url} className="w-full h-full object-cover" />
                      ) : (
                        <img src={p.url} alt={p.name} className="w-full h-full object-cover" />
                      )}
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(idx)}
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center text-xs hover:bg-[#D97757] transition-colors"
                        title="Remove"
                      >
                        ✕
                      </button>
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-white truncate max-w-[80%]">
                        {p.name} ({p.size}MB)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="label uppercase tracking-wider">
                Units Completed in this Batch (Optional)
              </label>
              <input
                type="number"
                min="0"
                max={uploadModalRequest.quantity}
                placeholder="e.g. 10"
                value={submissionQty}
                onChange={(e) => setSubmissionQty(e.target.value)}
                className="input tabular-nums"
              />
              <p className="text-[11px] text-[#7A827D] mt-1">Leave blank if this upload is just a work-in-progress check.</p>
            </div>

            <div>
              <label className="label uppercase tracking-wider">
                Worker Notes & Comments (Optional)
              </label>
              <textarea
                rows="3"
                placeholder="Describe your progress, materials used, or specific areas you want feedback on..."
                value={submissionNotes}
                onChange={(e) => setSubmissionNotes(e.target.value)}
                className="input text-xs"
              />
            </div>

            <div className="p-3.5 bg-[#FBF6EF] border border-[#C99558]/40 rounded-xl">
              <label className="flex items-start gap-2.5 text-xs text-[#8F6230] cursor-pointer">
                <input
                  type="checkbox"
                  checked={uploadConsent}
                  onChange={(e) => setUploadConsent(e.target.checked)}
                  className="rounded accent-[#193C32] mt-0.5"
                />
                <span className="leading-relaxed">
                  I confirm that these photos/videos represent my authentic proof-of-work for this production order and understand they will be submitted for administrative review and audit.
                </span>
              </label>
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button
                type="button"
                onClick={() => setUploadModalRequest(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={selectedFiles.length === 0 || !uploadConsent || uploadSubmissionMutation.isPending}
                onClick={() =>
                  uploadSubmissionMutation.mutate({
                    requestId: uploadModalRequest.id,
                    files: selectedFiles,
                    notes: submissionNotes,
                    quantity_completed: submissionQty,
                  })
                }
                className="btn-primary disabled:opacity-50"
              >
                {uploadSubmissionMutation.isPending ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    <span>Uploading Media...</span>
                  </>
                ) : (
                  <span>Submit for Approval</span>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ─── MODAL: LIGHTBOX / ZOOM MEDIA PREVIEW ──────────────────────────────── */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1B17]/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setLightboxMedia(null)}
              className="absolute -top-10 right-0 text-white hover:text-[#DCE8DC] p-1"
              aria-label="Close preview"
            >
              <IconClose className="w-6 h-6" />
            </button>
            {lightboxMedia.file_type === 'video' ? (
              <video
                src={getMediaUrl(lightboxMedia.file_url)}
                controls
                autoPlay
                className="max-w-full max-h-[80vh] rounded-xl shadow-2xl bg-black"
              />
            ) : (
              <img
                src={getMediaUrl(lightboxMedia.file_url)}
                alt={lightboxMedia.original_name}
                className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl"
              />
            )}
            <p className="text-[#DCE8DC] text-xs mt-3 font-mono">{lightboxMedia.original_name}</p>
          </div>
        </div>
      )}

      {/* ─── CREATE REQUEST MODAL (Issuer only) ─────────────────────────────────── */}
      {showCreateModal && (
        <Modal title="Create Production Request" onClose={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateSubmit((d) => createMutation.mutate(d))} className="space-y-4">
            <div>
              <label className="label">Request Title *</label>
              <input type="text" className="input" placeholder="e.g. 500 Crochet Amigurumi Bears" {...regCreate('title', { required: true })} />
              {errorsCreate.title && <span className="text-xs text-[#D97757]">Title is required</span>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="label">Target Recipient Role *</label>
                <select className="select" {...regCreate('target_role', { required: true })}>
                  {isAdmin && <option value="vendor">Vendor (Primary Supplier)</option>}
                  {(isAdmin || isVendor) && <option value="subvendor">Subvendor (Subcontractor)</option>}
                  <option value="worker">Crocheter (Production Worker)</option>
                </select>
              </div>

              <div>
                <label className="label">Recipient Scope *</label>
                <select className="select" {...regCreate('scope_type', { required: true })}>
                  <option value="all_eligible">Broadcast to All Eligible</option>
                  <option value="specific">Target Specific Recipients</option>
                </select>
              </div>
            </div>

            {isManager && ((Array.isArray(productsData) ? productsData : (productsData?.products || [])).length > 0) && (
              <div>
                <label className="label">Link to Catalog Product (Optional)</label>
                <select className="select" {...regCreate('product_id')}>
                  <option value="">-- No Catalog Product Linked --</option>
                  {(Array.isArray(productsData) ? productsData : (productsData?.products || [])).map(p => (
                    <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                  ))}
                </select>
              </div>
            )}

            {selectedScopeType === 'specific' && (
              <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl space-y-2">
                <p className="text-xs font-semibold text-[#26332F] uppercase tracking-wider">Select Target Recipients</p>
                {selectedTargetRole === 'vendor' && isAdmin && (
                  <select multiple className="input h-24 text-xs" {...regCreate('recipient_ids')}>
                    {(suppliersData?.linked_suppliers || suppliersData?.suppliers || []).map(s => (
                      <option key={s.vendor_tenant_id || s.id} value={s.vendor_tenant_id || s.id}>
                        {s.name} ({s.category || s.contact_person || 'Vendor'})
                      </option>
                    ))}
                  </select>
                )}
                {selectedTargetRole === 'subvendor' && (
                  <select multiple className="input h-24 text-xs" {...regCreate('recipient_ids')}>
                    {(Array.isArray(subvendorsData) ? subvendorsData : (subvendorsData?.subvendors || [])).map(sv => (
                      <option key={sv.id} value={sv.id}>{sv.name}</option>
                    ))}
                  </select>
                )}
                {selectedTargetRole === 'worker' && (
                  <select multiple className="input h-24 text-xs" {...regCreate('recipient_ids')}>
                    {(Array.isArray(crochetersData) ? crochetersData : (crochetersData?.workers || [])).map(w => (
                      <option key={w.id} value={w.id}>{w.name} ({w.email})</option>
                    ))}
                  </select>
                )}
                <p className="text-[11px] text-[#7A827D]">Hold Ctrl / Cmd to select multiple recipients.</p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="label">Quantity *</label>
                <input type="number" min="1" className="input tabular-nums" {...regCreate('quantity', { required: true })} />
              </div>
              <div>
                <label className="label">Unit *</label>
                <input type="text" className="input" placeholder="pieces" {...regCreate('unit', { required: true })} />
              </div>
              <div>
                <label className="label">Target Unit Price (₹)</label>
                <input type="number" step="0.01" className="input tabular-nums" placeholder="e.g. 350" {...regCreate('target_price')} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="label">Bidding Deadline *</label>
                <input type="datetime-local" className="input text-xs" {...regCreate('submission_deadline', { required: true })} />
              </div>
              <div>
                <label className="label">Production Delivery Deadline *</label>
                <input type="datetime-local" className="input text-xs" {...regCreate('completion_deadline', { required: true })} />
              </div>
            </div>

            <div>
              <label className="label">Specifications & Work Instructions</label>
              <textarea rows="3" className="input text-xs" placeholder="Dimensions, stitch counts, tension, color palette..." {...regCreate('specifications')} />
            </div>

            <div>
              <label className="label">Required Raw Materials</label>
              <textarea rows="2" className="input text-xs" placeholder="e.g. 4-ply Cotton Yarn in Pastel Pink, 3mm Crochet Hook, 12mm Safety Eyes" {...regCreate('required_materials')} />
            </div>

            <div>
              <label className="label">Reference Patterns / Attachments (Optional)</label>
              <input
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx"
                onChange={(e) => setAttachmentFiles(Array.from(e.target.files || []))}
                className="input text-xs py-2"
              />
              {attachmentFiles.length > 0 && (
                <p className="text-[11px] text-[#193C32] mt-1 font-medium">
                  {attachmentFiles.length} file(s) ready to attach ({attachmentFiles.map((f) => f.name).join(', ')})
                </p>
              )}
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button type="button" onClick={() => setShowCreateModal(false)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={createMutation.isPending} className="btn-primary">
                {createMutation.isPending ? 'Publishing...' : 'Publish Production Request'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ─── MODAL: SUBMIT BID (Recipient only) ──────────────────────────────────── */}
      {bidModalRequest && (
        <Modal title={`Submit Private Bid — ${bidModalRequest.request_code}`} onClose={() => setBidModalRequest(null)} maxWidth="max-w-md">
          <form onSubmit={handleBidSubmit((d) => submitBidMutation.mutate({ requestId: bidModalRequest.id, data: d }))} className="space-y-4">
            <div className="p-3.5 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl text-xs space-y-1">
              <p className="font-semibold text-[#26332F]">{bidModalRequest.title}</p>
              <p className="text-[#7A827D]">Requested Quantity: {bidModalRequest.quantity} {bidModalRequest.unit}</p>
              {bidModalRequest.target_price && (
                <p className="text-[#193C32] font-medium">Target Price: {formatCurrency(bidModalRequest.target_price)} / unit</p>
              )}
            </div>

            <div>
              <label className="label">Your Proposed Unit Price (₹) *</label>
              <input type="number" step="0.01" min="0.01" className="input text-lg font-semibold tabular-nums" {...regBid('proposed_price', { required: true })} />
              <p className="text-xs text-[#7A827D] mt-1">Your bid price is completely confidential and never visible to competitors.</p>
            </div>

            <div className="grid grid-cols-2 gap-3.5">
              <div>
                <label className="label">Quantity *</label>
                <input type="number" min="1" className="input tabular-nums" {...regBid('quantity', { required: true })} />
              </div>
              <div>
                <label className="label">Est. Completion Date *</label>
                <input type="date" min={today()} className="input text-xs" {...regBid('estimated_completion_date', { required: true })} />
              </div>
            </div>

            <div>
              <label className="label">Proposal Notes / Capacity Statement</label>
              <textarea rows="2" className="input text-xs" placeholder="Delivery guarantees, artisan team size, lead times..." {...regBid('notes')} />
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button type="button" onClick={() => setBidModalRequest(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={submitBidMutation.isPending} className="btn-primary">
                {submitBidMutation.isPending ? 'Submitting...' : 'Submit Confidential Bid'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ─── MODAL: REPORT SIMPLE PROGRESS (Awardee only) ───────────────────────── */}
      {progressModalRequest && (
        <Modal title={`Report Progress — ${progressModalRequest.request_code}`} onClose={() => setProgressModalRequest(null)} maxWidth="max-w-md">
          <form onSubmit={handleProgressSubmit((d) => progressMutation.mutate({ requestId: progressModalRequest.id, data: d }))} className="space-y-4">
            <div>
              <label className="label">Pieces Completed In This Session *</label>
              <input type="number" min="1" max={progressModalRequest.quantity} className="input text-lg font-semibold tabular-nums" {...regProgress('quantity_completed', { required: true })} />
              <p className="text-xs text-[#7A827D] mt-1">Total ordered quantity: {progressModalRequest.quantity} {progressModalRequest.unit}</p>
            </div>

            <div>
              <label className="label">Progress Notes</label>
              <textarea rows="2" className="input text-xs" placeholder="Batch details, quality checks, blockers..." {...regProgress('notes')} />
            </div>

            <div className="p-3.5 bg-[#FBF6EF] border border-[#C99558]/40 rounded-xl">
              <label className="flex items-center gap-2.5 cursor-pointer text-xs font-medium text-[#8F6230]">
                <input type="checkbox" className="rounded accent-[#193C32]" {...regProgress('submit_for_review')} />
                <span>Mark work ready for final supervisor review & approval</span>
              </label>
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button type="button" onClick={() => setProgressModalRequest(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={progressMutation.isPending} className="btn-primary">
                {progressMutation.isPending ? 'Logging...' : 'Save Progress Entry'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ─── MODAL: SUPERVISOR REVIEW COMPLETED WORK ────────────────────────────── */}
      {reviewModalRequest && (
        <Modal title={`Review Completed Work — ${reviewModalRequest.request_code}`} onClose={() => setReviewModalRequest(null)} maxWidth="max-w-md">
          <form onSubmit={handleReviewSubmit((d) => reviewMutation.mutate({ requestId: reviewModalRequest.id, ...d }))} className="space-y-4">
            <div>
              <label className="label">Review Decision *</label>
              <select className="select" {...regReview('decision', { required: true })}>
                <option value="approve">Approve & Mark Completed (Increment Finished Goods Stock)</option>
                <option value="request_correction">Request Corrections / Re-work</option>
              </select>
            </div>

            <div>
              <label className="label">Supervisor Feedback Notes</label>
              <textarea rows="3" className="input text-xs" placeholder="Praise quality, or detail required corrections..." {...regReview('feedback')} />
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E9E5DB]">
              <button type="button" onClick={() => setReviewModalRequest(null)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={reviewMutation.isPending} className="btn-primary">
                {reviewMutation.isPending ? 'Submitting...' : 'Submit Review Decision'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ─── MODAL: INSPECT REQUEST DETAILS, BIDS, & SUBMISSIONS ───────────────── */}
      {selectedRequestId && (
        <Modal title={`Request Details — ${singleRequestData?.request?.request_code || ''}`} onClose={() => setSelectedRequestId(null)}>
          {singleLoading ? (
            <Spinner />
          ) : !singleRequestData?.request ? (
            <p className="text-[#7A827D]">Request details not available.</p>
          ) : (
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-4 p-4 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl">
                <div>
                  <h3 className="font-semibold text-[#26332F] text-base">{singleRequestData.request.title}</h3>
                  <p className="text-xs text-[#7A827D] mt-1">
                    Issued by: <span className="font-medium text-[#26332F]">{singleRequestData.request.issuer_tenant_name || 'Organization'}</span>
                  </p>
                </div>
                <span className={`badge border ${STATUS_BADGES[singleRequestData.request.status]?.bg || 'bg-[#F7F6F1]'}`}>
                  {STATUS_BADGES[singleRequestData.request.status]?.label || singleRequestData.request.status}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {singleRequestData.request.specifications && (
                  <div className="p-3.5 border border-[#E9E5DB] rounded-xl space-y-1.5">
                    <p className="font-semibold text-[#7A827D] uppercase tracking-wider text-[11px]">Specifications</p>
                    <p className="text-[#26332F] whitespace-pre-wrap leading-relaxed">{singleRequestData.request.specifications}</p>
                  </div>
                )}
                {singleRequestData.request.required_materials && (
                  <div className="p-3.5 border border-[#E9E5DB] rounded-xl space-y-1.5">
                    <p className="font-semibold text-[#7A827D] uppercase tracking-wider text-[11px]">Required Materials</p>
                    <p className="text-[#26332F] whitespace-pre-wrap leading-relaxed">{singleRequestData.request.required_materials}</p>
                  </div>
                )}
              </div>

              {(singleRequestData.attachments?.length || 0) > 0 && (
                <div className="p-3.5 border border-[#E9E5DB] rounded-xl space-y-2 bg-[#FAF9F5]">
                  <p className="font-semibold text-[#7A827D] uppercase tracking-wider text-[11px]">
                    Reference Attachments ({singleRequestData.attachments.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {singleRequestData.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={att.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E9E5DB] text-xs font-medium text-[#193C32] hover:bg-[#F3F7F3] transition-colors"
                      >
                        <span>{att.file_name}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Work Submissions Gallery */}
              {(singleRequestData.submissions?.length || 0) > 0 ? (
                <div className="space-y-3 pt-4 border-t border-[#F1EFE8]">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-[#26332F] text-sm flex items-center gap-2">
                      <span>Work Submissions & Proof of Work</span>
                      <span className="badge bg-[#DCE8DC]/70 text-[#193C32]">
                        {singleRequestData.submissions.length} batch(es)
                      </span>
                    </h4>
                  </div>

                  <div className="space-y-3.5 max-h-96 overflow-y-auto pr-1">
                    {singleRequestData.submissions.map((sub, idx) => {
                      const subBadge = SUBMISSION_STATUS_BADGES[sub.status] || { label: sub.status, bg: 'bg-[#F7F6F1] text-[#26332F]' };
                      return (
                        <div key={sub.id} className="p-4 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-semibold text-[#7A827D] uppercase tracking-wider">
                                Batch #{singleRequestData.submissions.length - idx}
                              </span>
                              <p className="text-xs text-[#7A827D]">
                                Submitted by <span className="font-medium text-[#26332F]">{sub.worker_name}</span> on {formatDate(sub.created_at)}
                              </p>
                            </div>
                            <span className={`badge border ${subBadge.bg}`}>
                              {subBadge.label}
                            </span>
                          </div>

                          {sub.notes && (
                            <p className="text-xs text-[#26332F] bg-white p-2.5 rounded-lg border border-[#E9E5DB]">
                              <span className="font-semibold text-[#7A827D]">Note: </span>
                              {sub.notes}
                            </p>
                          )}

                          {sub.quantity_completed > 0 && (
                            <p className="text-xs font-medium text-[#26332F]">
                              Reported Completed: <span className="text-[#193C32] font-semibold tabular-nums">{sub.quantity_completed}</span> {singleRequestData.request.unit}
                            </p>
                          )}

                          {sub.media?.length > 0 && (
                            <div>
                              <p className="text-[11px] font-semibold text-[#7A827D] uppercase tracking-wider mb-1.5">
                                Attached Photos & Videos ({sub.media.length})
                              </p>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {sub.media.map((m) => (
                                  <div
                                    key={m.id}
                                    onClick={() => setLightboxMedia(m)}
                                    className="relative rounded-lg overflow-hidden border border-[#E9E5DB] aspect-video bg-[#142F28] cursor-pointer hover:ring-2 hover:ring-[#193C32] transition-all flex items-center justify-center"
                                  >
                                    {m.file_type === 'video' ? (
                                      <div className="relative w-full h-full flex items-center justify-center">
                                        <video src={getMediaUrl(m.file_url)} className="w-full h-full object-cover opacity-80" />
                                        <span className="absolute w-7 h-7 rounded-full bg-[#193C32]/90 text-white flex items-center justify-center text-xs">
                                          ▶
                                        </span>
                                      </div>
                                    ) : (
                                      <img src={getMediaUrl(m.file_url)} alt={m.original_name} className="w-full h-full object-cover" />
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {sub.reviewer_notes && (
                            <div className="p-2.5 bg-[#F3F7F3] border border-[#DCE8DC] rounded-lg text-xs space-y-0.5">
                              <span className="font-semibold text-[#193C32]">
                                Supervisor Feedback ({sub.reviewer_name || 'Admin'}):
                              </span>
                              <p className="text-[#26332F]">{sub.reviewer_notes}</p>
                            </div>
                          )}

                          {singleRequestData.is_issuer && sub.status === 'pending_approval' && (
                            <div className="pt-2.5 border-t border-[#E9E5DB] flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                              <input
                                type="text"
                                placeholder="Reviewer notes or instructions..."
                                value={reviewNotesMap[sub.id] || ''}
                                onChange={(e) => setReviewNotesMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                                className="input input-sm flex-1"
                              />
                              <div className="flex gap-2">
                                <button
                                  onClick={() =>
                                    reviewSubmissionMutation.mutate({
                                      requestId: singleRequestData.request.id,
                                      submissionId: sub.id,
                                      status: 'approved',
                                      reviewer_notes: reviewNotesMap[sub.id] || '',
                                    })
                                  }
                                  disabled={reviewSubmissionMutation.isPending}
                                  className="btn-primary btn-sm"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() =>
                                    reviewSubmissionMutation.mutate({
                                      requestId: singleRequestData.request.id,
                                      submissionId: sub.id,
                                      status: 'rejected',
                                      reviewer_notes: reviewNotesMap[sub.id] || '',
                                    })
                                  }
                                  disabled={reviewSubmissionMutation.isPending}
                                  className="btn-danger btn-sm"
                                >
                                  Changes
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Bids Section */}
              {singleRequestData.is_issuer ? (
                <div className="pt-4 border-t border-[#F1EFE8]">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="font-semibold text-[#26332F] text-sm">Competitive Bids Received ({singleRequestData.bids?.length || 0})</h4>
                    {singleRequestData.request.status === 'submitted_for_review' && (
                      <button
                        onClick={() => setReviewModalRequest(singleRequestData.request)}
                        className="btn-primary btn-sm"
                      >
                        Supervisor Review
                      </button>
                    )}
                  </div>

                  {(singleRequestData.bids?.length || 0) === 0 ? (
                    <p className="text-xs text-[#7A827D] italic">No bids submitted yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {singleRequestData.bids.map(bid => {
                        const isAwarded = singleRequestData.request.awarded_bid_id === bid.id;
                        return (
                          <div
                            key={bid.id}
                            className={`p-4 rounded-xl border text-xs transition-all ${
                              isAwarded
                                ? 'bg-[#FBF6EF] border-[#C99558] ring-1 ring-[#C99558]/40'
                                : 'bg-[#FAF9F5] border-[#E9E5DB]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#26332F] text-sm">{bid.bidder_user_name || 'Artisan / Supplier'}</span>
                                <span className="text-[#7A827D] block">{bid.bidder_user_email}</span>
                                {bid.notes && <p className="text-[#26332F] mt-1.5 italic">&ldquo;{bid.notes}&rdquo;</p>}
                              </div>

                              <div className="text-right">
                                <span className="text-base font-semibold text-[#193C32] tabular-nums block">{formatCurrency(bid.proposed_price)}</span>
                                <span className="text-[#7A827D] tabular-nums">for {bid.quantity} units</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-[#E9E5DB]">
                              <span className="text-[#7A827D] font-mono">
                                Est. Date: {formatDate(bid.estimated_completion_date)}
                              </span>

                              <div className="flex items-center gap-2.5">
                                <span className="capitalize font-semibold text-[#193C32]">
                                  {bid.status.replace('_', ' ')}
                                </span>
                                {['open', 'declined'].includes(singleRequestData.request.status) && (
                                  <button
                                    onClick={() => {
                                      if (window.confirm(`Award this request to ${bid.bidder_user_name} at ${formatCurrency(bid.proposed_price)} per unit?`)) {
                                        awardMutation.mutate({ requestId: singleRequestData.request.id, bidId: bid.id });
                                      }
                                    }}
                                    disabled={awardMutation.isPending}
                                    className="btn-primary btn-sm"
                                  >
                                    Award Request
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="pt-4 border-t border-[#F1EFE8]">
                  {singleRequestData.my_bid ? (
                    <div className="p-4 bg-[#F3F7F3] border border-[#DCE8DC] rounded-xl space-y-2.5">
                      <p className="text-xs font-semibold text-[#193C32] uppercase tracking-wider">Your Confidential Bid Details</p>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-[#7A827D] block">Quoted Unit Price</span>
                          <span className="font-semibold text-[#26332F] text-sm tabular-nums">{formatCurrency(singleRequestData.my_bid.proposed_price)}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Offered Quantity</span>
                          <span className="font-medium text-[#26332F] tabular-nums">{singleRequestData.my_bid.quantity} units</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Est. Completion</span>
                          <span className="font-medium text-[#26332F]">{formatDate(singleRequestData.my_bid.estimated_completion_date)}</span>
                        </div>
                        <div>
                          <span className="text-[#7A827D] block">Bid Status</span>
                          <span className="font-semibold text-[#193C32] capitalize">{singleRequestData.my_bid.status.replace('_', ' ')}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#7A827D] italic">You have not submitted a bid on this request yet.</p>
                  )}
                </div>
              )}

              {/* Progress History */}
              {(singleRequestData.progress_logs?.length || 0) > 0 && (
                <div className="pt-4 border-t border-[#F1EFE8]">
                  <h4 className="font-semibold text-[#26332F] mb-2.5 text-sm">Progress & Review History</h4>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {singleRequestData.progress_logs.map(log => (
                      <div key={log.id} className="p-3 bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#26332F] tabular-nums">Completed {log.quantity_completed} units</span>
                          <span className="text-[#7A827D] font-mono">{formatDate(log.created_at)}</span>
                        </div>
                        {log.notes && <p className="text-[#7A827D]">Note: {log.notes}</p>}
                        {log.feedback && <p className="text-[#193C32] font-medium">Supervisor Feedback: {log.feedback}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
