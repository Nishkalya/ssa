import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, LogIn, AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { ERPUser } from '../types/erp';
import { LoginAuthResult } from '../utils/userManagement';

interface LoginPageProps {
  onLogin: (userId: string, password: string) => Promise<LoginAuthResult>;
  onSetupInitialPassword: (
    userId: string,
    newPassword: string
  ) => Promise<{ ok: boolean; error?: string }>;
  isHydratingUsers?: boolean;
  initialNotice?: { type: 'info' | 'warning' | 'success'; message: string } | null;
  onClearNotice?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLogin,
  onSetupInitialPassword,
  isHydratingUsers: _isHydratingUsers = false,
  initialNotice = null,
  onClearNotice,
}) => {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Inline first-time password activation for legacy/seeded accounts without passwordHash yet
  const [pendingSetupUser, setPendingSetupUser] = useState<ERPUser | null>(null);
  const [setupPassword, setSetupPassword] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    onClearNotice?.();
    setError(null);
    setIsSubmitting(true);

    try {
      const result = await onLogin(userId, password);
      if (!result.ok) {
        if (result.code === 'NEEDS_PASSWORD_SETUP' && result.user) {
          setPendingSetupUser(result.user);
          setSetupPassword(password.length >= 3 ? password : '');
          setConfirmSetupPassword('');
          setError(null);
        } else {
          setError(result.message);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify credentials. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSetupUser || isSubmitting) return;
    setError(null);

    if (setupPassword.length < 3) {
      setError('Password must be at least 3 characters.');
      return;
    }
    if (setupPassword !== confirmSetupPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await onSetupInitialPassword(pendingSetupUser.id, setupPassword);
      if (!res.ok) {
        setError(res.error || 'Could not save password. Please try again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save initial password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelSetup = () => {
    setPendingSetupUser(null);
    setSetupPassword('');
    setConfirmSetupPassword('');
    setError(null);
  };

  return (
    <div className="min-h-dvh w-full bg-[#fafbfc] text-slate-800 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-[400px]">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-9 h-9 bg-slate-950 rounded-lg flex items-center justify-center text-white font-bold text-xs tracking-tight shrink-0">
            SA
          </div>
          <span className="text-sm font-bold text-slate-900 tracking-wide uppercase whitespace-nowrap">
            Shobhit Sales Agencies
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7">
          {!pendingSetupUser ? (
            <>
              <div className="flex items-center gap-2.5 mb-6">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-[#084c35] shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                  Sign In
                </h1>
              </div>

              {initialNotice && !error && (
                <div
                  role="status"
                  className={`mb-4 p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    initialNotice.type === 'warning'
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : initialNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{initialNotice.message}</span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-user-id"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Username / User ID
                  </label>
                  <input
                    id="login-user-id"
                    name="userId"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    value={userId}
                    onChange={(e) => {
                      setUserId(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Enter username or linked email"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35] transition-shadow"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter password"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35] transition-shadow"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#084c35] hover:bg-[#063f2b] disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isSubmitting ? 'Signing In...' : 'Sign In'}</span>
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-5">
                <button
                  type="button"
                  onClick={handleCancelSetup}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-lg font-bold text-slate-900 tracking-tight truncate">
                      Set Password
                    </h1>
                    <p className="text-xs text-slate-500 truncate">
                      {pendingSetupUser.name} · <span className="font-mono text-slate-700">{pendingSetupUser.userId}</span>
                    </p>
                  </div>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSetupSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="setup-new-password"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="setup-new-password"
                      type={showSetupPassword ? 'text' : 'password'}
                      autoFocus
                      value={setupPassword}
                      onChange={(e) => {
                        setSetupPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="New password"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSetupPassword((v) => !v)}
                      aria-label={showSetupPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                    >
                      {showSetupPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="setup-confirm-password"
                    className="block text-xs font-semibold text-slate-800 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="setup-confirm-password"
                    type={showSetupPassword ? 'text' : 'password'}
                    value={confirmSetupPassword}
                    onChange={(e) => {
                      setConfirmSetupPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Confirm password"
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#084c35]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#084c35] hover:bg-[#063f2b] disabled:opacity-60 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isSubmitting ? 'Saving...' : 'Save & Sign In'}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
