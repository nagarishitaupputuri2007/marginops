import React, { useState } from 'react';
import { X, ShieldCheck, KeyRound, AlertCircle, LogOut, UserPlus } from 'lucide-react';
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

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'FINANCE_VIEWER' | 'FINOPS_ENGINEER' | 'FINOPS_ADMIN'>('FINOPS_ENGINEER');
  const [email, setEmail] = useState('admin@acme.com');
  const [password, setPassword] = useState('FinOpsAdmin2026!');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const validateForm = (): string | null => {
    if (mode === 'register' && fullName.trim().length < 2) {
      return 'Enter your full name (at least 2 characters).';
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      return 'Enter a valid corporate email address.';
    }
    if (password.length < 6) {
      return 'Password must be at least 6 characters.';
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
        });
      }
      const res = await loginWithPassword(email.trim(), password);
      onAuthenticated(res.user);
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
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-zinc-800 bg-[#0d0e15] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Enterprise Identity & RBAC Session
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-200 transition p-1 rounded"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {currentUser && (
            <div className="p-3 rounded-lg bg-zinc-900/70 border border-zinc-800 flex items-center justify-between text-xs">
              <div>
                <div className="text-zinc-200 font-medium">{currentUser.full_name}</div>
                <div className="text-[11px] text-zinc-400 font-mono">
                  {currentUser.email} • {currentUser.role}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-medium flex items-center gap-1 transition"
              >
                <LogOut className="h-3 w-3" /> Sign Out
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-1 bg-[#12141e] p-1 rounded-lg border border-zinc-800 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setErrorMsg(null);
              }}
              className={`py-1.5 rounded-md font-medium transition ${
                mode === 'signin'
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setEmail('');
                setPassword('');
                setErrorMsg(null);
              }}
              className={`py-1.5 rounded-md font-medium transition ${
                mode === 'register'
                  ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handlePasswordSubmit} className="space-y-3.5">
            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
                    placeholder="Priya Nair"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">RBAC Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
                  >
                    <option value="FINOPS_ENGINEER">FinOps Engineer</option>
                    <option value="FINANCE_VIEWER">Finance Viewer</option>
                    <option value="FINOPS_ADMIN">FinOps Admin</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">
                Corporate Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600 font-mono"
                placeholder="name@company.com"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#12141e] border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600 font-mono"
                placeholder="••••••••"
                required
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-900 text-xs font-semibold flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              {mode === 'register' ? <UserPlus className="h-3.5 w-3.5" /> : <KeyRound className="h-3.5 w-3.5" />}
              {submitting
                ? mode === 'register'
                  ? 'Provisioning PostgreSQL Identity...'
                  : 'Verifying JWT Credentials...'
                : mode === 'register'
                ? 'Register & Issue JWT Session'
                : 'Sign In with JWT & bcrypt'}
            </button>
          </form>

          {/* Workspace Role Profiles */}
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 block">
              Workspace Role Profiles (Acme Cloud AI)
            </span>
            <div className="grid grid-cols-3 gap-2">
              {WORKSPACE_PROFILES.map((persona) => (
                <button
                  key={persona.role}
                  type="button"
                  onClick={() => {
                    setEmail(persona.email);
                    setPassword(persona.password);
                    setErrorMsg(null);
                  }}
                  className="px-2 py-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 font-medium transition truncate"
                >
                  {persona.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3rd-Party OAuth 2.0 SSO */}
          <div className="pt-3 border-t border-zinc-800/80 space-y-2">
            <span className="text-[11px] font-medium text-zinc-400 block">
              Federated Enterprise SSO (OAuth 2.0)
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleOAuthLogin('google')}
                className="py-2 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 font-medium transition disabled:opacity-50"
              >
                Google Workspace
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleOAuthLogin('github')}
                className="py-2 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-200 font-medium transition disabled:opacity-50"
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
