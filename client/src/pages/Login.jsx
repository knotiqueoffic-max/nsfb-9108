import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/index.js';
import { useAuthStore } from '../store/auth';
import GoogleSignInButton from '../components/GoogleSignInButton';
import {
  KnotiqueMark,
  IconOrders,
  IconProduction,
  IconReports,
  IconMaterials,
  IconWorkers,
  IconTodos,
  IconLock,
} from '../components/UI/Icons';

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuthStore();
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm();

  const mutation = useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/auth/login', data);
      const resData = res?.data;
      if (!resData || typeof resData !== 'object' || !resData.token || !resData.user || !resData.user.id) {
        throw new Error('Server returned an invalid authentication response.');
      }
      return resData;
    },
    onSuccess: ({ token, user }) => {
      const ok = login(token, user);
      if (ok) {
        toast.success(`Welcome back, ${user.name}!`);
        navigate('/');
      } else {
        toast.error('Failed to establish session. Please try again.');
      }
    },
    onError: (err) => {
      const msg = !err.response && err.message
        ? `Cannot reach backend server. Please check connection (${err.message})`
        : (err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Invalid email or password.');
      toast.error(msg);
    },
  });

  const onSubmit = (data) => mutation.mutate(data);

  return (
    <div className="min-h-screen flex bg-[#F7F6F1]">
      {/* Left — Brand Panel */}
      <div className="hidden lg:flex lg:w-1/2 bg-[#142F28] flex-col items-center justify-center p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{
          backgroundImage: 'radial-gradient(#DCE8DC 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }} />

        <div className="relative z-10 text-center max-w-md w-full">
          <div className="w-16 h-16 rounded-2xl bg-[#193C32] border border-[#DCE8DC]/20 flex items-center justify-center text-[#DCE8DC] mx-auto mb-6 shadow-sm">
            <KnotiqueMark className="w-9 h-9" />
          </div>

          <h1 className="text-4xl font-semibold text-white tracking-tight mb-2">Knotique</h1>
          <p className="text-[#A8BEA9] text-base font-medium mb-10">Business Management Portal</p>

          <div className="grid grid-cols-3 gap-3.5 text-center">
            {[
              { label: 'Orders', icon: IconOrders },
              { label: 'Production', icon: IconProduction },
              { label: 'Analytics', icon: IconReports },
              { label: 'Materials', icon: IconMaterials },
              { label: 'Workers', icon: IconWorkers },
              { label: 'Reports', icon: IconTodos },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="bg-[#193C32]/70 rounded-2xl p-4 border border-white/10 flex flex-col items-center gap-2">
                  <Icon className="w-5 h-5 text-[#DCE8DC]" />
                  <div className="text-xs text-[#C7D3CA] font-medium">{item.label}</div>
                </div>
              );
            })}
          </div>

          <p className="text-[#8FA894] text-xs mt-10 leading-relaxed max-w-xs mx-auto">
            Manage your handmade crochet business — from raw materials and artisan production to delivered orders.
          </p>
        </div>
      </div>

      {/* Right — Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-10 bg-[#F7F6F1]">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="flex items-center gap-3 mb-8 lg:hidden">
            <div className="w-10 h-10 rounded-xl bg-[#142F28] text-[#DCE8DC] flex items-center justify-center">
              <KnotiqueMark className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[#26332F]">Knotique</h1>
              <p className="text-[#7A827D] text-xs">Business Management Portal</p>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-card border border-[#E9E5DB] p-7 sm:p-9">
            <div className="mb-7">
              <h2 className="text-2xl font-semibold text-[#26332F] tracking-tight">Sign in</h2>
              <p className="text-[#7A827D] text-sm mt-1">Enter your credentials to continue to your workspace</p>
            </div>

            <div className="mb-5">
              <GoogleSignInButton />
            </div>

            <div className="relative flex py-3 items-center mb-3">
              <div className="flex-grow border-t border-[#E9E5DB]"></div>
              <span className="flex-shrink mx-3 text-[#7A827D] text-[10px] font-semibold uppercase tracking-widest">or sign in with email</span>
              <div className="flex-grow border-t border-[#E9E5DB]"></div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              {/* Email */}
              <div>
                <label className="label" htmlFor="email">Email address</label>
                <div className="relative">
                  <svg className="w-4 h-4 text-[#7A827D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                    <rect x="2" y="4" width="20" height="16" rx="2" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    className={`input pl-10 ${errors.email ? 'border-[#D97757] focus:ring-[#D97757]/25 focus:border-[#D97757]' : ''}`}
                    {...register('email', {
                      required: 'Email is required',
                      pattern: { value: /^\S+@\S+$/i, message: 'Enter a valid email' },
                    })}
                    autoComplete="email"
                  />
                </div>
                {errors.email && <p className="text-[#D97757] text-xs mt-1">{errors.email.message}</p>}
              </div>

              {/* Password */}
              <div>
                <label className="label" htmlFor="password">Password</label>
                <div className="relative">
                  <IconLock className="w-4 h-4 text-[#7A827D] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="••••••••"
                    className={`input pl-10 pr-11 ${errors.password ? 'border-[#D97757] focus:ring-[#D97757]/25 focus:border-[#D97757]' : ''}`}
                    {...register('password', {
                      required: 'Password is required',
                      minLength: { value: 4, message: 'Password must be at least 4 characters' },
                    })}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7A827D] hover:text-[#26332F] focus:outline-none p-1 rounded-md transition-colors cursor-pointer"
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                      </svg>
                    ) : (
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    )}
                  </button>
                </div>
                {errors.password && <p className="text-[#D97757] text-xs mt-1">{errors.password.message}</p>}
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={mutation.isPending}
                className="btn-primary w-full justify-center py-3 text-sm mt-2"
              >
                {mutation.isPending ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    <span>Sign in</span>
                    <span>→</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <p className="text-center text-sm text-[#7A827D] mt-6">
            New to Knotique?{' '}
            <Link to="/signup" className="text-[#193C32] hover:text-[#142F28] font-semibold underline underline-offset-2">
              Create a free workspace
            </Link>
          </p>

          <p className="text-center text-xs text-[#969D98] mt-5">
            Knotique — Crafted for handmade & crochet businesses
          </p>
        </div>
      </div>
    </div>
  );
}
