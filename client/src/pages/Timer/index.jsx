import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { format, parseISO } from 'date-fns';
import api from '../../api/index';
import { useAuthStore } from '../../store/auth';
import { PageHeader, Spinner, ModalShell } from '../../components/UI/Primitives';

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const audioCtx = new AudioCtx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, audioCtx.currentTime + 0.3);
    gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.8);
  } catch {
    // Ignore autoplay restriction or lack of audio device
  }
}

function formatDuration(totalSeconds) {
  if (!totalSeconds || totalSeconds < 0) return '00:00';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes.toString().padStart(2, '0')}m ${seconds.toString().padStart(2, '0')}s`;
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

const PRESET_MODES = [
  { key: 'focus', label: 'Focus Session', minutes: 25 },
  { key: 'short_break', label: 'Short Break', minutes: 5 },
  { key: 'long_break', label: 'Long Break', minutes: 15 },
  { key: 'custom', label: 'Custom', minutes: 30 },
];

export default function Timer() {
  const qc = useQueryClient();
  const { user } = useAuthStore();
  const isAdmin = ['owner', 'admin', 'super_admin'].includes(user?.role);

  const [mode, setMode] = useState('focus');
  const [targetMinutes, setTargetMinutes] = useState(25);
  const [sessionTitle, setSessionTitle] = useState('Crochet Focus Session');
  const [selectedRequestId, setSelectedRequestId] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [finishNotes, setFinishNotes] = useState('');
  const [showFinishModal, setShowFinishModal] = useState(false);

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const intervalRef = useRef(null);

  const { data: activeData } = useQuery({
    queryKey: ['active-work-session'],
    queryFn: () => api.get('/work-sessions/active').then((r) => r.data),
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ['work-sessions-history'],
    queryFn: () => api.get('/work-sessions').then((r) => r.data),
  });

  const { data: requestsData } = useQuery({
    queryKey: ['my-assigned-requests'],
    queryFn: () => api.get('/production-requests?view=received').then((r) => r.data),
  });

  const { data: ordersData } = useQuery({
    queryKey: ['orders-quick-list'],
    queryFn: () => api.get('/orders').then((r) => r.data),
    enabled: isAdmin,
  });

  const currentSession = activeData?.session;

  useEffect(() => {
    if (!currentSession) {
      setElapsedSeconds(0);
      if (intervalRef.current) clearInterval(intervalRef.current);
      return;
    }

    const computeCurrentElapsed = () => {
      let seconds = currentSession.duration_seconds || 0;
      if (currentSession.status === 'active' && currentSession.last_resumed_at) {
        const diff = Math.floor((Date.now() - new Date(currentSession.last_resumed_at).getTime()) / 1000);
        seconds += Math.max(0, diff);
      }
      return seconds;
    };

    setElapsedSeconds(computeCurrentElapsed());

    if (currentSession.status === 'active') {
      intervalRef.current = setInterval(() => {
        setElapsedSeconds(computeCurrentElapsed());
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [currentSession]);

  const startMutation = useMutation({
    mutationFn: (payload) => api.post('/work-sessions/start', payload).then((r) => r.data),
    onSuccess: (data) => {
      toast.success(data?.message || 'Focus session started!');
      qc.invalidateQueries({ queryKey: ['active-work-session'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to start session'),
  });

  const pauseMutation = useMutation({
    mutationFn: (id) => api.post(`/work-sessions/${id}/pause`).then((r) => r.data),
    onSuccess: () => {
      toast('Session paused');
      qc.invalidateQueries({ queryKey: ['active-work-session'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to pause session'),
  });

  const resumeMutation = useMutation({
    mutationFn: (id) => api.post(`/work-sessions/${id}/resume`).then((r) => r.data),
    onSuccess: () => {
      toast.success('Session resumed!');
      qc.invalidateQueries({ queryKey: ['active-work-session'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to resume session'),
  });

  const finishMutation = useMutation({
    mutationFn: ({ id, notes }) => api.post(`/work-sessions/${id}/finish`, { notes }).then((r) => r.data),
    onSuccess: (data) => {
      playChime();
      const finalSecs = data?.session?.duration_seconds || 0;
      toast.success(`Session complete! Total time: ${formatDuration(finalSecs)}`);
      setShowFinishModal(false);
      setFinishNotes('');
      qc.invalidateQueries({ queryKey: ['active-work-session'] });
      qc.invalidateQueries({ queryKey: ['work-sessions-history'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to complete session'),
  });

  const discardMutation = useMutation({
    mutationFn: (id) => api.post(`/work-sessions/${id}/discard`).then((r) => r.data),
    onSuccess: () => {
      toast('Session cancelled');
      qc.invalidateQueries({ queryKey: ['active-work-session'] });
    },
    onError: (err) => toast.error(err.response?.data?.error || 'Failed to discard session'),
  });

  const targetSeconds = (targetMinutes || 25) * 60;
  const isOvertime = elapsedSeconds > targetSeconds;

  const handleStart = () => {
    startMutation.mutate({
      title: sessionTitle || 'Focus Session',
      request_id: selectedRequestId ? parseInt(selectedRequestId) : null,
      order_id: selectedOrderId ? parseInt(selectedOrderId) : null,
      force_new: true,
    });
  };

  const handlePresetSelect = (preset) => {
    setMode(preset.key);
    setTargetMinutes(preset.minutes);
    if (preset.key === 'focus') setSessionTitle('Crochet Focus Session');
    if (preset.key === 'short_break') setSessionTitle('Short Break');
    if (preset.key === 'long_break') setSessionTitle('Long Break');
  };

  const myRequests = requestsData?.requests || [];
  const allOrders = ordersData?.orders || ordersData || [];
  const historyList = historyData || [];

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <PageHeader
        title="Crochet Focus Timer & Work Tracker"
        subtitle="Pomodoro intervals, background-immune tracking, and project session logging for artisans"
      />

      {/* Main Timer Display Card */}
      <div className="card p-8 text-center rounded-2xl relative overflow-hidden">
        {!currentSession && (
          <div className="tab-group mx-auto mb-8">
            {PRESET_MODES.map((preset) => (
              <button
                key={preset.key}
                onClick={() => handlePresetSelect(preset)}
                className={`tab-btn text-xs py-1.5 px-4 ${mode === preset.key ? 'active' : ''}`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {currentSession ? (
          <div className="space-y-1.5 mb-4">
            <span
              className={`badge ${
                currentSession.status === 'active'
                  ? 'bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/35'
                  : 'bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35'
              }`}
            >
              {currentSession.status === 'active' ? 'Session Active' : 'Session Paused'}
            </span>
            <h2 className="text-xl font-semibold text-[#26332F]">{currentSession.title}</h2>
            {currentSession.request_title && (
              <p className="text-xs text-[#193C32] font-medium">
                Linked Request: {currentSession.request_title}
              </p>
            )}
            {currentSession.order_number && (
              <p className="text-xs text-[#475E4B] font-medium">
                Linked Order: #{currentSession.order_number}
              </p>
            )}
          </div>
        ) : (
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-[#26332F]">{sessionTitle}</h2>
            <p className="text-xs text-[#7A827D] mt-0.5 tabular-nums">Target duration: {targetMinutes} minutes</p>
          </div>
        )}

        <div className="py-6">
          <div className="text-6xl sm:text-7xl md:text-8xl font-semibold font-mono tracking-tight text-[#193C32] select-none tabular-nums">
            {currentSession
              ? formatDuration(elapsedSeconds)
              : formatDuration(targetMinutes * 60)}
          </div>
          {currentSession && (
            <p className="text-xs text-[#7A827D] mt-2 font-mono tabular-nums">
              Target: {formatDuration(targetSeconds)} {isOvertime && '• (Overtime)'}
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-3 flex-wrap mt-2">
          {!currentSession ? (
            <button
              onClick={handleStart}
              disabled={startMutation.isPending}
              className="btn-primary px-8 py-3 text-sm font-semibold"
            >
              {startMutation.isPending ? 'Starting…' : 'Start Focus Session'}
            </button>
          ) : currentSession.status === 'active' ? (
            <>
              <button
                onClick={() => pauseMutation.mutate(currentSession.id)}
                disabled={pauseMutation.isPending}
                className="btn-secondary px-6 py-2.5 text-sm"
              >
                Pause
              </button>
              <button
                onClick={() => setShowFinishModal(true)}
                className="btn-primary px-7 py-2.5 text-sm"
              >
                Finish Session
              </button>
              <button
                onClick={() => {
                  if (window.confirm('Discard this in-progress session? (No time will be logged)')) {
                    discardMutation.mutate(currentSession.id);
                  }
                }}
                className="btn-ghost px-4 py-2.5 text-xs text-[#9E4A30] hover:bg-[#FDF4F0]"
              >
                Discard
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => resumeMutation.mutate(currentSession.id)}
                disabled={resumeMutation.isPending}
                className="btn-primary px-8 py-2.5 text-sm"
              >
                Resume Work
              </button>
              <button
                onClick={() => setShowFinishModal(true)}
                className="btn-secondary px-6 py-2.5 text-sm"
              >
                Finish Session
              </button>
              <button
                onClick={() => {
                  if (window.confirm('Discard this paused session?')) {
                    discardMutation.mutate(currentSession.id);
                  }
                }}
                className="btn-ghost px-4 py-2.5 text-xs text-[#9E4A30] hover:bg-[#FDF4F0]"
              >
                Discard
              </button>
            </>
          )}
        </div>

        {!currentSession && (
          <div className="mt-8 pt-6 border-t border-[#F1EFE8] grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-left">
            <div>
              <label className="label">Session Name</label>
              <input
                type="text"
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                className="input input-sm"
                placeholder="e.g. Cardigan Sleeves"
              />
            </div>
            <div>
              <label className="label">Link Production Request (Optional)</label>
              <select
                value={selectedRequestId}
                onChange={(e) => setSelectedRequestId(e.target.value)}
                className="select-sm"
              >
                <option value="">No linked request (General work)</option>
                {myRequests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title} ({r.request_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Link Order (Optional)</label>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="select-sm"
              >
                <option value="">No linked order</option>
                {allOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    Order #{o.external_order_id || o.id} ({o.product_name || o.platform || 'Customer'})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Session History Log Card */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="section-title">Completed Work Sessions</h3>
          <span className="text-xs font-mono text-[#7A827D] font-medium tabular-nums">
            {historyList.length} logged {historyList.length === 1 ? 'session' : 'sessions'}
          </span>
        </div>

        {historyLoading ? (
          <Spinner />
        ) : historyList.length === 0 ? (
          <div className="text-center py-12 text-[#7A827D] bg-[#FAF9F5] border border-[#E9E5DB] rounded-xl text-xs">
            No completed sessions recorded yet. Start a focus session above to log your hours.
          </div>
        ) : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Session Title</th>
                  <th>Associated Project / Order</th>
                  <th>Duration</th>
                  <th>Date & Time</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {historyList.map((session) => (
                  <tr key={session.id}>
                    <td className="font-medium text-[#26332F]">{session.title}</td>
                    <td className="text-xs">
                      {session.request_title && (
                        <span className="badge bg-[#F3F7F3] text-[#193C32] border border-[#DCE8DC] mr-1.5">
                          {session.request_title}
                        </span>
                      )}
                      {session.order_number && (
                        <span className="badge bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/30">
                          #{session.order_number}
                        </span>
                      )}
                      {!session.request_title && !session.order_number && (
                        <span className="text-[#7A827D] italic">General Focus</span>
                      )}
                    </td>
                    <td className="font-mono font-semibold text-[#193C32] text-xs tabular-nums">
                      {formatDuration(session.duration_seconds)}
                    </td>
                    <td className="text-xs text-[#7A827D] font-mono">
                      {format(parseISO(session.created_at), 'dd MMM yyyy, HH:mm')}
                    </td>
                    <td className="text-xs text-[#7A827D] max-w-xs truncate" title={session.notes || ''}>
                      {session.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Finish Session Confirmation Modal */}
      {showFinishModal && currentSession && (
        <ModalShell title="Finish Focus Session" onClose={() => setShowFinishModal(false)} maxWidth="max-w-md">
          <div className="space-y-4">
            <p className="text-xs text-[#7A827D]">
              Total logged time:{' '}
              <span className="font-semibold text-[#193C32] font-mono text-sm tabular-nums">
                {formatDuration(elapsedSeconds)}
              </span>
            </p>

            <div>
              <label className="label">Session Notes / Work Completed</label>
              <textarea
                rows={3}
                placeholder="e.g. Crocheted 4 floral squares, assembled brim, tension consistent..."
                value={finishNotes}
                onChange={(e) => setFinishNotes(e.target.value)}
                className="input text-xs"
              />
            </div>

            <div className="flex gap-3 pt-3 border-t border-[#E9E5DB]">
              <button
                type="button"
                onClick={() => setShowFinishModal(false)}
                className="btn-secondary flex-1"
              >
                Continue Timer
              </button>
              <button
                type="button"
                onClick={() => finishMutation.mutate({ id: currentSession.id, notes: finishNotes })}
                disabled={finishMutation.isPending}
                className="btn-primary flex-1"
              >
                {finishMutation.isPending ? 'Logging…' : 'Save & Finish'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
