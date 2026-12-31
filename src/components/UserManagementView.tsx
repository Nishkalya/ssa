import React, { useState } from 'react';
import {
  Users,
  ShieldCheck,
  UserPlus,
  Eye,
  EyeOff,
  ChevronDown,
  Pencil,
  Lock,
  Unlock,
  KeyRound,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { ERPUser, UserRole, UserStats } from '../types/erp';
import {
  validateNewUserInput,
  createNewUser,
  hashPassword,
  getPermittedModules,
  ERP_MODULES,
} from '../utils/userManagement';

import { hasPermission } from '../utils/permissions';

interface UserManagementViewProps {
  users: ERPUser[];
  currentUserId: string;
  currentUser?: ERPUser | null;
  stats: UserStats;
  activeTab: 'users' | 'permissions';
  onTabChange: (tab: 'users' | 'permissions') => void;
  onCreateUser: (newUser: ERPUser) => void;
  onToggleLock: (userId: string) => void;
  onEditUser: (user: ERPUser) => void;
  onResetPassword: (user: ERPUser) => void;
  onDeleteUser: (user: ERPUser) => void;
  onOpenPermissions: (user: ERPUser) => void;
}

export const UserManagementView: React.FC<UserManagementViewProps> = ({
  users,
  currentUserId,
  currentUser,
  stats,
  activeTab,
  onTabChange,
  onCreateUser,
  onToggleLock,
  onEditUser,
  onResetPassword,
  onDeleteUser,
  onOpenPermissions,
}) => {
  const actorUser = currentUser || users.find((u) => u.id === currentUserId) || null;
  const canAddUser = actorUser ? hasPermission(actorUser, 'user_management.users.add') : false;
  const canEditUser = actorUser ? hasPermission(actorUser, 'user_management.users.edit') : false;
  const canDeleteUser = actorUser ? hasPermission(actorUser, 'user_management.users.delete') : false;
  const canViewApprovals = actorUser ? hasPermission(actorUser, 'approval.view') : false;
  const canApprovePrivileges = actorUser ? hasPermission(actorUser, 'approval.approve') : false;
  const hasAnyRowAction = canApprovePrivileges || canEditUser || canDeleteUser;

  const [fullName, setFullName] = useState('');
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('Staff');
  const [isActive, setIsActive] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;

    const result = validateNewUserInput(
      {
        name: fullName,
        userId: userId,
        password: password,
        role: role,
        isActive: isActive,
      },
      users,
      { requirePassword: true }
    );

    if (!result.valid) {
      setValidationError(result.error || 'Please fill required fields properly');
      return;
    }

    setValidationError(null);
    setIsCreating(true);
    try {
      const passwordHash = await hashPassword(password);
      const newUser = createNewUser(
        {
          name: fullName,
          userId: userId,
          passwordHash,
          role: role,
          isActive: isActive,
        },
        users
      );

      onCreateUser(newUser);

      setFullName('');
      setUserId('');
      setPassword('');
      setRole('Staff');
      setIsActive(true);
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Unable to hash password and create user.'
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold text-slate-900 tracking-tight leading-tight">
            User Management
          </h1>
          <div className="text-xs text-slate-500 font-normal mt-1 flex items-center gap-1.5 flex-wrap tabular-nums">
            <span>{stats.total} total</span>
            <span>·</span>
            <span>{stats.active} active</span>
            <span>·</span>
            <span>{stats.locked} locked</span>
            <span>·</span>
            <span>{stats.modulesCount} modules</span>
          </div>
        </div>

        {/* Tab switch at top right */}
        <div className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 bg-slate-100/90 border border-slate-200/90 rounded-xl self-start sm:self-auto w-full sm:w-auto shadow-2xs">
          <button
            type="button"
            onClick={() => onTabChange('users')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'users'
                ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Users (Create & List)</span>
          </button>
          {canViewApprovals && (
            <button
              type="button"
              onClick={() => onTabChange('permissions')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                activeTab === 'permissions'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Permissions & Approvals</span>
            </button>
          )}
        </div>
      </div>

      <hr className="border-slate-200/90" />

      {/* Card 1: Create New User */}
      {canAddUser && (
      <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 mb-5">
          <UserPlus className="w-4 h-4 text-emerald-800" />
          <span>Create New User</span>
        </div>

        {validationError && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        <form onSubmit={handleCreateSubmit}>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            {/* Field 1: Full Name */}
            <div>
              <label
                htmlFor="create-user-name"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Full Name
              </label>
              <input
                id="create-user-name"
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g. Ravi Sharma"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-700 focus:border-emerald-700 transition-shadow"
              />
            </div>

            {/* Field 2: User ID / Login ID */}
            <div>
              <label
                htmlFor="create-user-login-id"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                User ID / Login ID
              </label>
              <input
                id="create-user-login-id"
                type="text"
                value={userId}
                onChange={(e) => {
                  setUserId(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g. ravi"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-700 focus:border-emerald-700 font-mono transition-shadow"
              />
            </div>

            {/* Field 3: Password */}
            <div>
              <label
                htmlFor="create-user-password"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="create-user-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="Enter password (min 3 chars)"
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-700 focus:border-emerald-700 transition-shadow"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 text-slate-500" />
                  ) : (
                    <Eye className="w-4 h-4 text-slate-400" />
                  )}
                </button>
              </div>
            </div>

            {/* Field 4: Role / Department */}
            <div>
              <label
                htmlFor="create-user-role"
                className="block text-xs font-semibold text-slate-800 mb-1.5"
              >
                Role / Department
              </label>
              <div className="relative">
                <select
                  id="create-user-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full appearance-none px-3.5 py-2.5 pr-9 text-xs bg-white border border-slate-200 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-700 focus:border-emerald-700 cursor-pointer"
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
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Form Bottom Row: Toggle & Create User Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex items-center gap-3 select-none">
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                onClick={() => setIsActive(!isActive)}
                className={`w-11 h-6 rounded-full relative transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-700/30 cursor-pointer ${
                  isActive ? 'bg-[#084c35]' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`w-5 h-5 bg-white rounded-full block shadow-xs transition-transform absolute top-0.5 ${
                    isActive ? 'left-5.5' : 'left-0.5'
                  }`}
                />
              </button>
              <span className="text-xs font-medium text-slate-700">
                Account Status:{' '}
                <span
                  className={`font-semibold ${
                    isActive ? 'text-[#084c35]' : 'text-slate-500'
                  }`}
                >
                  {isActive ? 'Active' : 'Inactive'}
                </span>
              </span>
            </div>

            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center justify-center gap-2 bg-[#084c35] hover:bg-[#063f2b] disabled:opacity-60 active:scale-[0.99] text-white px-5 py-2.5 rounded-xl text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{isCreating ? 'Creating User...' : 'Create User'}</span>
            </button>
          </div>
        </form>
      </section>
      )}

      {/* Card 2: All ERP Users Table */}
      <section className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
        {/* Table Card Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900 tracking-tight">
            All ERP Users
          </h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {users.length} {users.length === 1 ? 'account' : 'accounts'}
          </span>
        </div>

        {/* Responsive Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[820px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200/80 bg-white text-slate-400 font-semibold tracking-wider uppercase text-[11px]">
                <th className="py-3 px-4 sm:px-6 whitespace-nowrap">NAME</th>
                <th className="py-3 px-4 sm:px-6 whitespace-nowrap">USER ID</th>
                <th className="py-3 px-4 sm:px-6 whitespace-nowrap">ROLE & ACCESS</th>
                <th className="py-3 px-4 sm:px-6 whitespace-nowrap">STATUS</th>
                {hasAnyRowAction && (
                  <th className="py-3 px-4 sm:px-6 text-right whitespace-nowrap">ACTIONS</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => {
                const isLocked = user.status === 'Locked';
                const isActiveUser = user.status === 'Active';
                const isSelf = user.id === currentUserId;
                const permittedCount = getPermittedModules(user, ERP_MODULES).length;

                return (
                  <tr
                    key={user.id}
                    className="hover:bg-slate-50/70 transition-colors group"
                  >
                    {/* Column 1: NAME */}
                    <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                      <span className="font-semibold text-slate-900 text-[13px]">
                        {user.name}
                      </span>
                      {isSelf && (
                        <span className="text-slate-400 text-xs font-normal ml-1.5">
                          (You)
                        </span>
                      )}
                    </td>

                    {/* Column 2: USER ID */}
                    <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                      <span className="font-mono text-slate-700 text-xs">
                        {user.userId}
                      </span>
                    </td>

                    {/* Column 3: ROLE & ACCESS */}
                    <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                      <div className="text-slate-800 font-medium">{user.role}</div>
                      <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                        {permittedCount}/{ERP_MODULES.length} modules ·{' '}
                        {user.authUserId || user.authEmail
                          ? 'Supabase Auth linked'
                          : user.passwordHash
                          ? 'Password active'
                          : 'Setup on first login'}
                      </div>
                    </td>

                    {/* Column 4: STATUS */}
                    <td className="py-3.5 px-4 sm:px-6 whitespace-nowrap">
                      {isActiveUser ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ecfdf5] text-[#065f46] border border-emerald-200/60">
                          Active
                        </span>
                      ) : isLocked ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          Locked
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                          Inactive
                        </span>
                      )}
                    </td>

                    {/* Column 5: ACTIONS */}
                    {hasAnyRowAction && (
                    <td className="py-3.5 px-4 sm:px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        {/* 1. Permissions Button */}
                        {canApprovePrivileges && (
                          <button
                            type="button"
                            onClick={() => onOpenPermissions(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-600/70 text-teal-800 text-xs font-medium hover:bg-teal-50/70 transition-colors shadow-2xs cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                            <span>Permissions</span>
                          </button>
                        )}

                        {/* 2. Edit Button */}
                        {canEditUser && (
                          <button
                            type="button"
                            onClick={() => onEditUser(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-600" />
                            <span>Edit</span>
                          </button>
                        )}

                        {/* 3. Lock / Unlock Button */}
                        {canEditUser && (
                          <button
                            type="button"
                            onClick={() => onToggleLock(user.id)}
                            title={isLocked ? 'Unlock this user' : 'Lock this user'}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors shadow-2xs cursor-pointer ${
                              isLocked
                                ? 'border-emerald-600 text-emerald-800 hover:bg-emerald-50'
                                : 'border-amber-500 text-amber-600 hover:bg-amber-50'
                            }`}
                          >
                            {isLocked ? (
                              <>
                                <Unlock className="w-3.5 h-3.5" />
                                <span>Unlock</span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" />
                                <span>Lock</span>
                              </>
                            )}
                          </button>
                        )}

                        {/* 4. Reset Password Button */}
                        {canEditUser && (
                          <button
                            type="button"
                            onClick={() => onResetPassword(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-slate-600" />
                            <span>Reset Password</span>
                          </button>
                        )}

                        {/* 5. Delete Button (Not shown for self) */}
                        {canDeleteUser && !isSelf && (
                          <button
                            type="button"
                            onClick={() => onDeleteUser(user)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50 hover:border-red-300 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {users.length === 0 && (
          <div className="py-12 text-center text-xs text-slate-400">
            No users registered in ERP database.
          </div>
        )}
      </section>
    </div>
  );
};
