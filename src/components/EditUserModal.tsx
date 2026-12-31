import React, { useState } from 'react';
import { X, Pencil, ShieldCheck, Unlink, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { ERPUser, UserRole, UserStatus } from '../types/erp';
import { getDefaultPermissionsForRole } from '../utils/userManagement';
import {
  isAdminUserForStage2,
  isEmailLike,
  isUserLinkedToSupabaseAuth,
  shortenAuthUid,
} from '../utils/supabaseAuth';

interface AuthLinkActionResult {
  ok: boolean;
  message?: string;
  error?: string;
  updatedUser?: ERPUser;
}

interface EditUserModalProps {
  user: ERPUser;
  currentUserId: string;
  isOpen: boolean;
  isSupabaseConfigured?: boolean;
  onClose: () => void;
  onSave: (userId: string, updates: Partial<ERPUser>) => void;
  onLinkSupabaseAuth?: (
    erpUserId: string,
    email: string,
    password: string,
    mode: 'link' | 'create'
  ) => Promise<AuthLinkActionResult>;
  onUnlinkSupabaseAuth?: (erpUserId: string) => Promise<AuthLinkActionResult>;
}

export const EditUserModal: React.FC<EditUserModalProps> = ({
  user,
  currentUserId,
  isOpen,
  isSupabaseConfigured = false,
  onClose,
  onSave,
  onLinkSupabaseAuth,
  onUnlinkSupabaseAuth,
}) => {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<UserRole>(user.role);
  const [status, setStatus] = useState<UserStatus>(user.status);
  const [applyRoleDefaults, setApplyRoleDefaults] = useState(true);
  const [error, setError] = useState('');

  // Stage 2: Admin-only Supabase Auth link state
  const [linkEmail, setLinkEmail] = useState(user.authEmail || '');
  const [linkPassword, setLinkPassword] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkStatus, setLinkStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [linkedInfo, setLinkedInfo] = useState<{
    authUserId?: string;
    authEmail?: string;
  }>({
    authUserId: user.authUserId,
    authEmail: user.authEmail,
  });

  if (!isOpen) return null;

  const isSelf = user.id === currentUserId;
  const roleChanged = role !== user.role;
  const isStage2Admin = isAdminUserForStage2(user);
  const isLinked = isUserLinkedToSupabaseAuth(linkedInfo);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Full Name is required');
      return;
    }
    const updates: Partial<ERPUser> = {
      name: name.trim(),
      role,
      status: isSelf ? user.status : status,
    };
    if (roleChanged && applyRoleDefaults) {
      updates.permissions = getDefaultPermissionsForRole(role);
    }
    onSave(user.id, updates);
    onClose();
  };

  const handleAuthLink = async (mode: 'link' | 'create') => {
    if (!onLinkSupabaseAuth || isLinking) return;
    setLinkStatus(null);
    if (!isEmailLike(linkEmail)) {
      setLinkStatus({ type: 'error', text: 'Enter a valid email address for Supabase Auth.' });
      return;
    }
    if (!linkPassword || (mode === 'create' && linkPassword.length < 6)) {
      setLinkStatus({
        type: 'error',
        text:
          mode === 'create'
            ? 'Supabase Auth password must be at least 6 characters.'
            : 'Enter the Supabase Auth password to verify and link this account.',
      });
      return;
    }
    setIsLinking(true);
    try {
      const res = await onLinkSupabaseAuth(user.id, linkEmail, linkPassword, mode);
      if (res.ok) {
        setLinkedInfo({
          authUserId: res.updatedUser?.authUserId || linkedInfo.authUserId,
          authEmail: res.updatedUser?.authEmail || linkEmail.trim().toLowerCase(),
        });
        setLinkPassword('');
        setLinkStatus({
          type: 'success',
          text: res.message || 'Supabase Auth linked to this Admin account.',
        });
      } else {
        setLinkStatus({
          type: 'error',
          text: res.error || 'Could not link Supabase Auth.',
        });
      }
    } finally {
      setIsLinking(false);
    }
  };

  const handleAuthUnlink = async () => {
    if (!onUnlinkSupabaseAuth || isLinking) return;
    setLinkStatus(null);
    setIsLinking(true);
    try {
      const res = await onUnlinkSupabaseAuth(user.id);
      if (res.ok) {
        setLinkedInfo({ authUserId: undefined, authEmail: undefined });
        setLinkStatus({
          type: 'success',
          text: res.message || 'Supabase Auth unlinked. Legacy login remains active.',
        });
      } else {
        setLinkStatus({
          type: 'error',
          text: res.error || 'Could not unlink Supabase Auth.',
        });
      }
    } finally {
      setIsLinking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-slate-100 text-slate-700">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Edit User Details</h3>
              <p className="text-xs text-slate-500">Updating account profile for {user.userId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit user modal"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div role="alert" className="p-3 text-xs bg-red-50 text-red-700 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="edit-user-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Name
            </label>
            <input
              id="edit-user-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            />
          </div>

          <div>
            <label htmlFor="edit-user-id" className="block text-xs font-semibold text-slate-700 mb-1.5">
              User ID / Login ID (Read-only)
            </label>
            <input
              id="edit-user-id"
              type="text"
              disabled
              value={user.userId}
              className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-500 font-mono cursor-not-allowed"
            />
          </div>

          <div>
            <label htmlFor="edit-user-role" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Role / Department
            </label>
            <select
              id="edit-user-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700"
            >
              <option value="Staff">Staff</option>
              <option value="Viewer">Viewer</option>
              <option value="Operator">Operator</option>
              <option value="Admin">Admin</option>
              <option value="Manager">Manager</option>
              <option value="Accountant">Accountant</option>
              <option value="Sales Executive">Sales Executive</option>
              <option value="Inventory Head">Inventory Head</option>
            </select>
          </div>

          {roleChanged && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={applyRoleDefaults}
                onChange={(e) => setApplyRoleDefaults(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#084c35] rounded cursor-pointer"
              />
              <span>
                Update module permissions to <strong className="text-slate-900">{role}</strong> role defaults
              </span>
            </label>
          )}

          {!isSelf && (
            <div>
              <label htmlFor="edit-user-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Account Status
              </label>
              <select
                id="edit-user-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as UserStatus)}
                className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700"
              >
                <option value="Active">Active</option>
                <option value="Locked">Locked</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          )}

          {/* Stage 2: Supabase Auth Linking (Admin account only) */}
          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <ShieldCheck className="w-3.5 h-3.5 text-[#084c35]" />
                <span>Supabase Auth Login (Stage 2)</span>
              </div>
              {isStage2Admin && (
                <span
                  className={`text-[11px] font-semibold ${
                    isLinked ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {isLinked ? 'Linked' : 'Not linked'}
                </span>
              )}
            </div>

            {!isStage2Admin ? (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Stage 2 links the Active Admin account only. Staff accounts continue using the existing login until approved.
              </p>
            ) : !isSupabaseConfigured ? (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Supabase is not configured in this environment. Existing ERP login remains active.
              </p>
            ) : (
              <div className="space-y-2.5">
                {linkStatus && (
                  <div
                    role={linkStatus.type === 'error' ? 'alert' : 'status'}
                    className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                      linkStatus.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {linkStatus.type === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-700" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600" />
                    )}
                    <span>{linkStatus.text}</span>
                  </div>
                )}

                {isLinked ? (
                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-emerald-900 truncate">
                        {linkedInfo.authEmail || 'Linked email'}
                      </div>
                      <div className="text-[11px] text-emerald-700 font-mono">
                        UID: {shortenAuthUid(linkedInfo.authUserId)}
                      </div>
                    </div>
                    {onUnlinkSupabaseAuth && (
                      <button
                        type="button"
                        disabled={isLinking}
                        onClick={handleAuthUnlink}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-50 text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        <Unlink className="w-3 h-3" />
                        <span>Unlink</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      Link this Admin account to Supabase Auth. Your existing username/password login stays active as a fallback.
                    </p>
                    <div>
                      <label htmlFor="link-supabase-email" className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Supabase Auth Email
                      </label>
                      <input
                        id="link-supabase-email"
                        type="email"
                        value={linkEmail}
                        onChange={(e) => {
                          setLinkEmail(e.target.value);
                          setLinkStatus(null);
                        }}
                        placeholder="Enter Admin email"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700"
                      />
                    </div>
                    <div>
                      <label htmlFor="link-supabase-password" className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Supabase Auth Password
                      </label>
                      <input
                        id="link-supabase-password"
                        type="password"
                        value={linkPassword}
                        onChange={(e) => {
                          setLinkPassword(e.target.value);
                          setLinkStatus(null);
                        }}
                        placeholder="Enter password (min 6 chars to create)"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={isLinking || !onLinkSupabaseAuth}
                        onClick={() => handleAuthLink('link')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#084c35] hover:bg-[#063f2b] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {isLinking ? <Loader2 className="w-3 h-3 animate-spin" /> : <ShieldCheck className="w-3 h-3" />}
                        <span>Link Existing Login</span>
                      </button>
                      <button
                        type="button"
                        disabled={isLinking || !onLinkSupabaseAuth}
                        onClick={() => handleAuthLink('create')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        <span>Create Supabase Account</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#084c35] hover:bg-[#063f2b] text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
