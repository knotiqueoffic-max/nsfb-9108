import { Link } from 'react-router-dom';
import { IconClose, IconLock } from './UI/Icons';

export default function UpgradePrompt({ onClose, title, message, limitKey, currentLimit }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#142F28]/45 backdrop-blur-sm animate-fade-in">
      <div className="bg-white rounded-2xl shadow-modal border border-[#E9E5DB] max-w-md w-full p-7 overflow-hidden relative animate-scale-in">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 w-8 h-8 rounded-lg text-[#7A827D] hover:text-[#26332F] hover:bg-[#F7F6F1] flex items-center justify-center transition-colors"
          >
            <IconClose className="w-4 h-4" />
          </button>
        )}

        <div className="w-11 h-11 bg-[#FBF6EF] border border-[#C99558]/30 rounded-xl flex items-center justify-center text-[#8F6230] mb-4">
          <IconLock className="w-5 h-5" />
        </div>

        <h3 className="text-lg font-semibold text-[#26332F]">
          {title || 'Upgrade Plan Required'}
        </h3>

        <p className="text-[#7A827D] text-sm mt-2 leading-relaxed">
          {message || 'You have reached the limit of your current subscription tier. Upgrade your plan to unlock full capabilities.'}
        </p>

        {limitKey && currentLimit !== undefined && (
          <div className="mt-4 p-3.5 bg-[#FAF9F5] rounded-xl border border-[#E9E5DB] flex items-center justify-between text-xs font-medium text-[#26332F]">
            <span className="capitalize">{limitKey} Limit</span>
            <span className="bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/30 px-2.5 py-0.5 rounded-full font-semibold tabular-nums">
              {currentLimit} Max
            </span>
          </div>
        )}

        <div className="mt-6 space-y-2.5">
          <Link
            to="/pricing"
            onClick={onClose}
            className="btn-primary w-full justify-center py-2.5 text-sm text-center"
          >
            Explore Plans & Pricing
          </Link>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary w-full justify-center py-2.5 text-sm text-center"
            >
              Maybe Later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
