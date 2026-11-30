import { IconClose } from './Icons';

export function Spinner({ size = 'md', label }) {
  const dim = size === 'sm' ? 'w-5 h-5 border-2' : 'w-7 h-7 border-[3px]';
  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <div className={`${dim} border-[#DCE8DC] border-t-[#193C32] rounded-full animate-spin`} />
      {label && <p className="text-xs font-medium text-[#7A827D]">{label}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, badge }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="page-title">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="card text-center py-14 px-6 flex flex-col items-center justify-center">
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-[#F7F6F1] border border-[#E9E5DB] flex items-center justify-center text-[#193C32] mb-4">
          {icon}
        </div>
      )}
      <p className="text-sm font-semibold text-[#26332F]">{title}</p>
      {description && <p className="text-xs text-[#7A827D] mt-1.5 max-w-md leading-relaxed">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ModalShell({ title, subtitle, onClose, children, maxWidth = 'max-w-xl' }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#142F28]/45 backdrop-blur-sm animate-fade-in">
      <div
        className={`bg-white rounded-2xl border border-[#E9E5DB] shadow-modal w-full ${maxWidth} max-h-[90vh] flex flex-col overflow-hidden animate-scale-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E9E5DB] bg-[#FAF9F5] shrink-0">
          <div className="min-w-0 pr-4">
            <h3 className="font-semibold text-[#26332F] text-base truncate">{title}</h3>
            {subtitle && <p className="text-xs text-[#7A827D] mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg text-[#7A827D] hover:text-[#26332F] hover:bg-[#EFECE3] flex items-center justify-center transition-colors shrink-0"
          >
            <IconClose className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {children}
        </div>
      </div>
    </div>
  );
}
