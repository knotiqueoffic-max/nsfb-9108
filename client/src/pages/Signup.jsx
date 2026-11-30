import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api/index.js';
import { useAuthStore } from '../store/auth';
import GoogleSignInButton from '../components/GoogleSignInButton';
import {
  KnotiqueMark,
  IconCheck,
  IconAlert,
  IconShield,
  IconWorkers,
  IconReports,
} from '../components/UI/Icons';

const ROLES_LIST = [
  {
    id: 'admin',
    name: 'Admin',
    tagline: 'Brand Owner & Workshop Manager',
    description: 'Full workspace control. Manage inventory, materials, production batches, issue orders, invite vendors/workers, and process payouts.',
    badge: 'Workspace Owner',
  },
  {
    id: 'vendor',
    name: 'Vendor',
    tagline: 'Supply & Production Contractor',
    description: 'Receive production requests from admins, submit competitive bids, delegate to sub-vendors or worker teams, and manage invoices.',
    badge: 'B2B Partner',
  },
  {
    id: 'subvendor',
    name: 'Sub-Vendor',
    tagline: 'Regional Production Coordinator',
    description: 'Coordinate artisan teams and manage piece-rate crocheters. Submit quotes, monitor daily piece counts, and upload proof of work.',
    badge: 'Production Team',
  },
];

const CATEGORIES = [
  'Crochet & Knitting',
  'Embroidery & Sewing',
  'Jewelry & Beading',
  'Woodworking & Pottery',
  'Art & Painting',
  'Home Decor & Candles',
  'Other Handmade Crafts',
];

export default function Signup() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialRoleParam = searchParams.get('role');
  const validInitialRole = ['admin', 'vendor', 'subvendor'].includes(initialRoleParam)
    ? initialRoleParam
    : 'admin';

  const { login } = useAuthStore();
  const [step, setStep] = useState(1);
  const [selectedRole, setSelectedRole] = useState(validInitialRole);
  const [roleConfirmed, setRoleConfirmed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors },
  } = useForm({
    defaultValues: {
      name: '',
      email: '',
      password: '',
      company_name: '',
      business_category: 'Crochet & Knitting',
    },
  });

  const mutation = useMutation({
    mutationFn: async (data) => {
      const res = await api.post('/auth/signup', data);
      const resData = res?.data;
      if (!resData || typeof resData !== 'object' || !resData.token || !resData.user || !resData.user.id) {
        throw new Error('Server returned an invalid registration response.');
      }
      return resData;
    },
    onSuccess: ({ token, user }) => {
      const ok = login(token, user);
      if (ok) {
        toast.success(`Welcome to Knotique, ${user.name}! Your ${user.role} workspace is ready.`);
        navigate('/choose-plan');
      } else {
        toast.error('Account created, but session could not be established. Please sign in.');
        navigate('/login');
      }
    },
    onError: (err) => {
      const msg = err?.response?.data?.error || err?.message || 'Registration failed. Please try again.';
      toast.error(msg);
    },
  });

  const handleNextStep = async () => {
    if (step === 1) {
      if (!roleConfirmed) {
        toast.error('Please verify and confirm your permanent role selection before proceeding.');
        return;
      }
      const isValid = await trigger(['name', 'email', 'password']);
      if (isValid) {
        setStep(2);
      }
    }
  };

  const handlePrevStep = () => {
    setStep(1);
  };

  const onSubmit = (data) => {
    if (!roleConfirmed) {
      toast.error('Please verify and confirm your permanent role selection.');
      setStep(1);
      return;
    }

    mutation.mutate({
      ...data,
      role: selectedRole,
      plan_id: 'free_trial',
    });
  };

  const activeRoleObj = ROLES_LIST.find((r) => r.id === selectedRole) || ROLES_LIST[0];

  return (
    <div className="min-h-screen flex bg-[#F7F6F1]">
      {/* Left Panel — Information & Branding */}
      <div className="hidden lg:flex lg:w-1/3 bg-[#142F28] flex-col justify-between p-10 xl:p-12 text-white relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.04]" style={{
          backgroundImage: 'radial-gradient(#DCE8DC 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }} />

        <div className="relative z-10">
          <Link to="/" className="flex items-center gap-3 mb-12">
            <div className="w-10 h-10 rounded-xl bg-[#193C32] border border-[#DCE8DC]/20 flex items-center justify-center text-[#DCE8DC]">
              <KnotiqueMark className="w-5 h-5" />
            </div>
            <span className="text-xl font-semibold tracking-tight">Knotique</span>
          </Link>

          <h2 className="text-3xl font-semibold mb-8 leading-snug tracking-tight">
            Scale your handmade workshop with calm precision
          </h2>

          <div className="space-y-6">
            <div className="flex gap-3.5 items-start">
              <div className="w-9 h-9 rounded-xl bg-[#193C32] border border-white/10 flex items-center justify-center text-[#DCE8DC] shrink-0">
                <IconShield className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-semibold text-white text-sm">Hierarchical Workspaces</h4>
                <p className="text-[#A8BEA9] text-xs mt-1 leading-relaxed">
                  Admins, Vendors, and Sub-Vendors coordinate private bids, requests, and piece-rate execution.
                </p>
              </div>
            </div>

            <div className="flex gap-3.5 items-start">
              <div className="w-9 h-9 rounded-xl bg-[#193C32] border border-white/10 flex items-center justify-center text-[#DCE8DC] shrink-0">
                <IconWorkers className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-semibold text-white text-sm">Worker & Crocheter Management</h4>
                <p className="text-[#A8BEA9] text-xs mt-1 leading-relaxed">
                  Assign work batches, verify photo/video submissions, and automate piece-rate payouts.
                </p>
              </div>
            </div>

            <div className="flex gap-3.5 items-start">
              <div className="w-9 h-9 rounded-xl bg-[#193C32] border border-white/10 flex items-center justify-center text-[#DCE8DC] shrink-0">
                <IconReports className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-semibold text-white text-sm">COGS & Margin Analytics</h4>
                <p className="text-[#A8BEA9] text-xs mt-1 leading-relaxed">
                  Track raw yarn and materials costs per unit, analyze real-time profit margins, and export reports.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 border-t border-white/10 pt-6">
          <p className="text-[#C7D3CA] text-sm italic leading-relaxed">
            &ldquo;Knotique unified our entire network of 40+ crocheters and vendors with complete privacy and zero payroll errors.&rdquo;
          </p>
          <p className="text-[#8FA894] text-xs font-medium mt-2">— Artisan Craft Collective</p>
        </div>
      </div>

      {/* Right Panel — Signup Form */}
      <div className="w-full lg:w-2/3 flex flex-col justify-center items-center p-6 sm:p-10 lg:p-12 overflow-y-auto">
        <div className="w-full max-w-2xl">
          {/* Mobile Logo */}
          <div className="flex items-center gap-3 mb-8 lg:hidden">
            <div className="w-9 h-9 rounded-xl bg-[#142F28] text-[#DCE8DC] flex items-center justify-center">
              <KnotiqueMark className="w-5 h-5" />
            </div>
            <span className="text-xl font-semibold text-[#26332F]">Knotique</span>
          </div>

          {/* Stepper Header */}
          <div className="mb-8">
            <div className="flex items-center justify-between max-w-md mx-auto mb-6">
              {[
                { number: 1, label: 'Role & Account' },
                { number: 2, label: 'Workspace Setup' },
                { number: 3, label: 'Plan Selection' },
              ].map((s) => (
                <div key={s.number} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center font-semibold text-xs transition-all duration-300 ${
                        step >= s.number
                          ? 'bg-[#193C32] text-white shadow-sm'
                          : 'bg-[#EFECE3] text-[#7A827D] border border-[#E9E5DB]'
                      }`}
                    >
                      {step > s.number ? <IconCheck className="w-4 h-4" /> : s.number}
                    </div>
                    <span
                      className={`text-xs mt-2 font-medium whitespace-nowrap ${
                        step >= s.number ? 'text-[#193C32]' : 'text-[#7A827D]'
                      }`}
                    >
                      {s.label}
                    </span>
                  </div>
                  {s.number < 3 && (
                    <div
                      className={`flex-1 h-0.5 mx-3 transition-all duration-500 ${
                        step > s.number ? 'bg-[#193C32]' : 'bg-[#E9E5DB]'
                      }`}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="text-center">
              <h2 className="text-2xl font-semibold text-[#26332F] tracking-tight">
                {step === 1 && 'Create your Knotique account'}
                {step === 2 && 'Set up your workspace'}
              </h2>
              <p className="text-[#7A827D] text-sm mt-1">
                {step === 1 && 'Select your permanent account role and enter your personal details'}
                {step === 2 && 'Give your organization a name and business category'}
              </p>
            </div>
          </div>

          {/* Form Card */}
          <div className="bg-white rounded-2xl shadow-card border border-[#E9E5DB] p-6 sm:p-8">
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
              {/* Step 1: Role Selection & Account Info */}
              {step === 1 && (
                <div className="space-y-6 animate-fade-in">
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wider text-[#26332F] mb-1.5 block">
                      1. Select Your Account Role *
                    </label>
                    <p className="text-xs text-[#7A827D] mb-3.5">
                      Choose how you operate in Knotique. Your role determines your tools, bidding permissions, and workspace structure.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      {ROLES_LIST.map((roleItem) => {
                        const isSelected = selectedRole === roleItem.id;
                        return (
                          <div
                            key={roleItem.id}
                            onClick={() => setSelectedRole(roleItem.id)}
                            className={`relative cursor-pointer rounded-xl p-4 border-2 transition-all duration-150 flex flex-col justify-between ${
                              isSelected
                                ? 'border-[#193C32] bg-[#F3F7F3] shadow-sm'
                                : 'border-[#E9E5DB] bg-white hover:border-[#78947D] hover:bg-[#FAF9F5]'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between mb-2.5">
                                <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                  isSelected ? 'bg-[#DCE8DC] text-[#193C32]' : 'bg-[#F7F6F1] text-[#7A827D]'
                                }`}>
                                  {roleItem.badge}
                                </span>
                                {isSelected && (
                                  <span className="h-5 w-5 rounded-full bg-[#193C32] text-white flex items-center justify-center">
                                    <IconCheck className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <h4 className="font-semibold text-[#26332F] text-sm">{roleItem.name}</h4>
                              <p className="text-[11px] font-medium text-[#193C32] mt-0.5">{roleItem.tagline}</p>
                              <p className="text-[11px] text-[#7A827D] mt-2 leading-relaxed">{roleItem.description}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Role Selection Badge */}
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF9F5] border border-[#E9E5DB]">
                    <span className="text-xs text-[#7A827D] font-medium">Selected Account Role:</span>
                    <span className="badge bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30 font-semibold uppercase tracking-wide">
                      {activeRoleObj.name}
                    </span>
                  </div>

                  {/* Warning Banner */}
                  <div className="p-4 rounded-xl bg-[#FBF6EF] border border-[#C99558]/40 text-[#8F6230] text-xs space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold text-sm text-[#26332F]">
                      <IconAlert className="w-4 h-4 text-[#C99558] shrink-0" />
                      <span>Important — Permanent Role Selection</span>
                    </div>
                    <p className="leading-relaxed">
                      Your account role (<strong>{activeRoleObj.name}</strong>) defines your workspace permissions, access levels, and production workflows. <strong>This role is permanent and cannot be changed after you sign up.</strong> Please verify your selection before continuing.
                    </p>
                  </div>

                  {/* Required Confirmation Checkbox */}
                  <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#E9E5DB] bg-[#FAF9F5] hover:bg-white cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={roleConfirmed}
                      onChange={(e) => setRoleConfirmed(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#193C32] border-[#E9E5DB] cursor-pointer"
                    />
                    <span className="text-xs text-[#26332F] font-medium leading-relaxed">
                      I understand and confirm that my selected account role (<strong className="uppercase text-[#193C32]">{activeRoleObj.name}</strong>) is permanent and cannot be altered or transferred after registration.
                    </span>
                  </label>

                  {/* Worker / Crocheter Informational Notice */}
                  <div className="p-3.5 rounded-xl bg-[#EEF3F0] border border-[#DCE8DC] text-[#26332F] text-xs flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[#DCE8DC] text-[#193C32] flex items-center justify-center text-[11px] font-bold shrink-0">i</span>
                    <div className="leading-relaxed">
                      <span className="font-semibold text-[#193C32]">Are you a Crocheter or Production Worker?</span>
                      <p className="mt-0.5 text-[#7A827D]">
                        Workers cannot self-register. Please ask your Admin, Vendor, or Sub-Vendor to create or invite your worker account directly from their dashboard.
                      </p>
                    </div>
                  </div>

                  {/* Google Sign-In with Role */}
                  <div className="pt-1">
                    <div className={!roleConfirmed ? 'opacity-50 pointer-events-none' : ''}>
                      <GoogleSignInButton role={selectedRole} redirectUrl="/choose-plan" />
                    </div>
                    {!roleConfirmed && (
                      <p className="text-[11px] text-[#8F6230] text-center font-medium mt-2">
                        ↑ Please check the permanent role confirmation checkbox above to proceed with Google Sign-In.
                      </p>
                    )}
                  </div>

                  {/* Divider */}
                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-[#E9E5DB]"></div>
                    <span className="flex-shrink mx-3 text-[#7A827D] text-[10px] font-semibold uppercase tracking-widest">
                      or sign up with email
                    </span>
                    <div className="flex-grow border-t border-[#E9E5DB]"></div>
                  </div>

                  {/* Account Inputs */}
                  <div>
                    <label className="label" htmlFor="name">Full Name *</label>
                    <input
                      id="name"
                      type="text"
                      placeholder="Jane Doe"
                      className={`input ${errors.name ? 'border-[#D97757]' : ''}`}
                      {...register('name', { required: 'Full name is required' })}
                    />
                    {errors.name && <p className="text-[#D97757] text-xs mt-1">{errors.name.message}</p>}
                  </div>

                  <div>
                    <label className="label" htmlFor="email">Email address *</label>
                    <input
                      id="email"
                      type="email"
                      placeholder="jane@example.com"
                      className={`input ${errors.email ? 'border-[#D97757]' : ''}`}
                      {...register('email', {
                        required: 'Email is required',
                        pattern: { value: /^\S+@\S+$/i, message: 'Enter a valid email' },
                      })}
                    />
                    {errors.email && <p className="text-[#D97757] text-xs mt-1">{errors.email.message}</p>}
                  </div>

                  <div>
                    <label className="label" htmlFor="password">Password *</label>
                    <div className="relative">
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Min 6 characters"
                        className={`input pr-11 ${errors.password ? 'border-[#D97757]' : ''}`}
                        {...register('password', {
                          required: 'Password is required',
                          minLength: { value: 6, message: 'Password must be at least 6 characters' },
                        })}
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
                </div>
              )}

              {/* Step 2: Company Setup */}
              {step === 2 && (
                <div className="space-y-5 animate-fade-in">
                  <div className="p-4 rounded-xl bg-[#F3F7F3] border border-[#DCE8DC] flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-semibold text-[#475E4B] uppercase tracking-widest block">
                        Account Configuration
                      </span>
                      <p className="text-xs text-[#26332F] font-medium mt-0.5">
                        Signing up as: <span className="font-semibold uppercase text-[#193C32]">{activeRoleObj.name}</span>
                      </p>
                    </div>
                    <span className="badge bg-white text-[#193C32] border border-[#DCE8DC]">{activeRoleObj.badge}</span>
                  </div>

                  <div>
                    <label className="label" htmlFor="company_name">Company / Workshop / Business Name *</label>
                    <input
                      id="company_name"
                      type="text"
                      placeholder={selectedRole === 'vendor' ? 'Apex Textile Supplies' : selectedRole === 'subvendor' ? 'Regional Crochet Hub' : 'My Artisan Studio'}
                      className={`input ${errors.company_name ? 'border-[#D97757]' : ''}`}
                      {...register('company_name', { required: 'Business name is required' })}
                    />
                    {errors.company_name && (
                      <p className="text-[#D97757] text-xs mt-1">{errors.company_name.message}</p>
                    )}
                    <p className="text-xs text-[#7A827D] mt-1.5">
                      This is used to customize your workspace, invoices, packing slips, and public URL slug.
                    </p>
                  </div>

                  <div>
                    <label className="label" htmlFor="business_category">Business Category *</label>
                    <select
                      id="business_category"
                      className="select"
                      {...register('business_category', { required: true })}
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Navigation buttons */}
              <div className="flex gap-3 pt-4 border-t border-[#E9E5DB]">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    className="btn-secondary py-3 flex-1 justify-center"
                  >
                    Back
                  </button>
                )}

                {step === 1 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="btn-primary py-3 flex-1 justify-center"
                  >
                    Continue to Workspace Setup →
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={mutation.isPending}
                    className="btn-primary py-3 flex-1 justify-center"
                  >
                    {mutation.isPending ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        Creating {activeRoleObj.name} Workspace…
                      </>
                    ) : (
                      'Create Account & Choose Plan →'
                    )}
                  </button>
                )}
              </div>
            </form>
          </div>

          <p className="text-center text-sm text-[#7A827D] mt-8">
            Already have an account?{' '}
            <Link to="/login" className="text-[#193C32] hover:text-[#142F28] font-semibold underline underline-offset-2">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
