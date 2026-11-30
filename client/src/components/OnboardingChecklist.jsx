import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/index';
import { useAuthStore } from '../store/auth';
import { IconCheck } from './UI/Icons';

export default function OnboardingChecklist() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, updateUser } = useAuthStore();
  const [dismissing, setDismissing] = useState(false);

  // Load counts for checking progress
  const { data: usageData, isLoading } = useQuery({
    queryKey: ['tenant-usage-onboarding'],
    queryFn: () => api.get('/tenants/me/usage').then(r => r.data),
    enabled: !!user && !user.onboarding_dismissed,
  });

  const dismissMutation = useMutation({
    mutationFn: () => api.put('/tenants/me', { onboarding_dismissed: true }).then(r => r.data),
    onSuccess: () => {
      updateUser({ onboarding_dismissed: true });
      qc.invalidateQueries({ queryKey: ['tenant-usage'] });
      toast.success('Onboarding checklist dismissed.');
    },
    onError: () => {
      setDismissing(false);
      toast.error('Failed to dismiss onboarding.');
    },
  });

  if (user?.onboarding_dismissed || isLoading || !usageData) {
    return null;
  }

  const { usage } = usageData;

  const tasks = [
    {
      id: 'materials',
      title: 'Add your first raw material',
      description: 'Log threads, buttons, or accessories to track inventory and costs.',
      completed: (usage?.products?.used || 0) > 0,
      actionLabel: 'Go to Materials',
      path: '/materials',
    },
    {
      id: 'products',
      title: 'Create your first product',
      description: 'Define your products, Bunch Size, and build their Bill of Materials (BOM).',
      completed: (usage?.products?.used || 0) > 0,
      actionLabel: 'Add Product',
      path: '/products',
    },
    {
      id: 'workers',
      title: 'Add your first team worker',
      description: 'Add team members with piece-rate, hourly, or daily wage contracts.',
      completed: (usage?.workers?.used || 0) > 0,
      actionLabel: 'Invite Worker',
      path: '/workers',
    },
    {
      id: 'production',
      title: 'Record your first production entry',
      description: 'Log work completed by team members to update finished stock and compute payouts.',
      completed: (usage?.platforms?.used || 0) > 0,
      actionLabel: 'Log Production',
      path: '/production',
    },
  ];

  // Preserve exact completion checks
  tasks[0].completed = (usage?.products?.used > 0);
  tasks[1].completed = (usage?.products?.used > 0);
  tasks[2].completed = (usage?.workers?.used > 0);
  tasks[3].completed = (usage?.platforms?.used > 0);

  const completedCount = tasks.filter(t => t.completed).length;
  const progressPercent = Math.round((completedCount / tasks.length) * 100);

  const handleDismiss = () => {
    setDismissing(true);
    dismissMutation.mutate();
  };

  return (
    <div className="card p-6 sm:p-7 border-[#E9E5DB] bg-white">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-[#E9E5DB] pb-5 mb-5">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] bg-[#DCE8DC]/70 text-[#193C32] font-semibold px-2.5 py-0.5 rounded-full uppercase tracking-wider">
            Getting Started
          </span>
          <h3 className="text-lg font-semibold mt-2 text-[#26332F]">Set up your Knotique Workspace</h3>
          <p className="text-[#7A827D] text-xs mt-1">Complete these quick tasks to configure your operations.</p>
        </div>

        <div className="flex items-center gap-4 self-stretch md:self-auto justify-between md:justify-end">
          <div className="text-left md:text-right">
            <p className="text-[11px] text-[#7A827D] font-medium uppercase tracking-wider">Progress</p>
            <p className="text-sm font-semibold text-[#26332F] tabular-nums mt-0.5">
              {completedCount} of {tasks.length} Done
            </p>
          </div>
          <div className="w-12 h-12 rounded-full bg-[#F7F6F1] border border-[#E9E5DB] flex items-center justify-center shrink-0">
            <span className="text-xs font-semibold text-[#193C32] tabular-nums">{progressPercent}%</span>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 bg-[#F1EFE8] rounded-full overflow-hidden mb-5">
        <div
          className="h-full bg-[#193C32] rounded-full transition-all duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Task list */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {tasks.map((task) => (
          <div
            key={task.id}
            onClick={() => !task.completed && navigate(task.path)}
            className={`p-4 rounded-xl border transition-all flex items-start gap-3.5 ${
              task.completed
                ? 'border-[#DCE8DC] bg-[#F3F7F3]/70 text-[#7A827D]'
                : 'border-[#E9E5DB] bg-[#FAF9F5] hover:border-[#78947D] hover:bg-white cursor-pointer'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                task.completed
                  ? 'bg-[#193C32] text-white'
                  : 'bg-white text-[#7A827D] border border-[#E9E5DB]'
              }`}
            >
              {task.completed && <IconCheck className="w-3.5 h-3.5" />}
            </div>

            <div className="flex-1 min-w-0">
              <h4 className={`font-medium text-sm ${task.completed ? 'line-through text-[#7A827D]' : 'text-[#26332F]'}`}>
                {task.title}
              </h4>
              <p className="text-xs text-[#7A827D] mt-1 leading-relaxed truncate">{task.description}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex justify-end mt-5 pt-3 border-t border-[#F1EFE8]">
        <button
          type="button"
          onClick={handleDismiss}
          disabled={dismissing}
          className="text-[#7A827D] hover:text-[#26332F] text-xs font-medium underline underline-offset-2 transition-colors"
        >
          {dismissing ? 'Hiding…' : 'Dismiss Checklist'}
        </button>
      </div>
    </div>
  );
}
