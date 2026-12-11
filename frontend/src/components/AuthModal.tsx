import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  X,
  ShieldCheck,
  KeyRound,
  AlertCircle,
  LogOut,
  UserPlus,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  loginWithOAuth,
  loginWithPassword,
  registerUserAccount,
  setStoredToken,
} from '@/services/api';
import type { UserProfile } from '@/types/api';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  onAuthenticated: (user: UserProfile | null) => void;
}

const WORKSPACE_PROFILES = [
  {
    label: 'FinOps Admin',
    email: 'admin@acme.com',
    password: 'FinOpsAdmin2026!',
    role: 'FINOPS_ADMIN',
  },
  {
    label: 'FinOps Engineer',
    email: 'engineer@acme.com',
    password: 'FinOpsEngineer2026!',
    role: 'FINOPS_ENGINEER',
  },
  {
    label: 'Finance Viewer',
    email: 'viewer@acme.com',
    password: 'FinanceViewer2026!',
    role: 'FINANCE_VIEWER',
  },
];

const SHOW_DEMO_PROFILES = import.meta.env.VITE_ENABLE_DEMO_AUTH !== 'false';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthenticated,
}) => {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [fullName, setFullName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [role, setRole] = useState<'FINANCE_VIEWER' | 'FINOPS_ENGINEER' | 'FINOPS_ADMIN'>(
    'FINOPS_ADMIN'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showDemoPresets, setShowDemoPresets] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const refreshTenantQueries = () => {
    queryClient.invalidateQueries();
  };

  const validateForm = (): string | null => {
    if (mode === 'register' && fullName.trim().length < 2) {
      return 'Enter your full name (at least 2 characters).';
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      return 'Enter a valid corporate email address.';
    }
    if (password.length < (mode === 'register' ? 8 : 6)) {
      return mode === 'register'
        ? 'Password must be at least 8 characters.'
        : 'Password must be at least 6 characters.';
    }
    return null;
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerUserAccount({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          role,
          organization_name: organizationName.trim() || undefined,
        });
      }
      const res = await loginWithPassword(email.trim(), password);
      onAuthenticated(res.user);
      refreshTenantQueries();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || err?.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOAuthLogin = async (provider: 'google' | 'github') => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithOAuth(provider);
      onAuthenticated(res.user);
      refreshTenantQueries();
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || err?.message || 'OAuth SSO failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = () => {
    setStoredToken(null);
    onAuthenticated(null);
    refreshTenantQueries();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/40 dark:bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50/70 dark:bg-zinc-900/50">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Workspace Account &amp; Access
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-200 transition p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {currentUser && (
            <div className="p-3 rounded-lg bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs">
              <div className="min-w-0">
                <div className="text-zinc-900 dark:text-zinc-100 font-semibold truncate">
                  {currentUser.full_name}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                  {currentUser.email} · {currentUser.role}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 rounded-md bg-white dark:bg-[#111114] hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 text-[11px] font-medium flex items-center gap-1 transition shrink-0"
              >
                <LogOut className="h-3 w-3" /> Sign Out
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 bg-zinc-100 dark:bg-zinc-800/80 p-1 rounded-lg border border-zinc-200/80 dark:border-zinc-800/90 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`py-1.5 rounded-md font-medium transition ${
                mode === 'signin'
                  ? 'bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-1.5 rounded-md font-medium transition ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 shadow-xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            {mode === 'register' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
                      placeholder="Priya Nair"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
                    >
                      <option value="FINOPS_ADMIN">FinOps Admin</option>
                      <option value="FINOPS_ENGINEER">FinOps Engineer</option>
                      <option value="FINANCE_VIEWER">Finance Viewer</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Company / Workspace Name{' '}
                    <span className="text-zinc-400 font-normal">(creates isolated tenant)</span>
                  </label>
                  <input
                    type="text"
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400"
                    placeholder="e.g. Nebula Cloud Inc."
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Work Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400 font-mono"
                placeholder="name@company.com"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#111114] border border-zinc-300 dark:border-zinc-700 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-900 dark:focus:border-teal-400 font-mono"
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              {mode === 'register' ? (
                <UserPlus className="h-3.5 w-3.5" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              {submitting
                ? mode === 'register'
                  ? 'Provisioning Workspace...'
                  : 'Signing In...'
                : mode === 'register'
                ? 'Create Workspace & Sign In'
                : 'Sign In'}
            </button>
          </form>

          {SHOW_DEMO_PROFILES && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowDemoPresets((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition"
              >
                <span>Sandbox Demo Accounts</span>
                {showDemoPresets ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              {showDemoPresets && (
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {WORKSPACE_PROFILES.map((persona) => (
                    <button
                      key={persona.role}
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setEmail(persona.email);
                        setPassword(persona.password);
                        setErrorMsg(null);
                      }}
                      className="px-2 py-1.5 rounded-md bg-zinc-50 dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-300 font-medium transition truncate"
                    >
                      {persona.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3rd-Party OAuth 2.0 SSO */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 block">
              Single Sign-On (OAuth 2.0)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleOAuthLogin('google')}
                className="py-2 px-3 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 font-medium transition disabled:opacity-50"
              >
                Google Workspace
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleOAuthLogin('github')}
                className="py-2 px-3 rounded-lg bg-white dark:bg-[#111114] hover:bg-zinc-50 dark:hover:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-800 dark:text-zinc-200 font-medium transition disabled:opacity-50"
              >
                GitHub Enterprise
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
