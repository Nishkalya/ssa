import React, { useState } from 'react';
import { X, Pencil } from 'lucide-react';
import { ERPUser, UserRole, UserStatus } from '../types/erp';
import { getDefaultPermissionsForRole } from '../utils/userManagement';

interface EditUserModalProps {
  user: ERPUser;
  currentUserId: string;
  isOpen: boolean;
  onClose: () => void;
  onSave: (userId: string, updates: Partial<ERPUser>) => void;
}

export const EditUserModal: React.FC<EditUserModalProps> = ({
  user,
  currentUserId,
  isOpen,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<UserRole>(user.role);
  const [status, setStatus] = useState<UserStatus>(user.status);
  const [applyRoleDefaults, setApplyRoleDefaults] = useState(true);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const isSelf = user.id === currentUserId;
  const roleChanged = role !== user.role;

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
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
