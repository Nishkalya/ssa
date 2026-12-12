import React, { useState } from 'react';
import { X, ShieldCheck, Check, Save } from 'lucide-react';
import { ERPUser } from '../types/erp';
import { ERP_MODULES, getDefaultPermissionsForRole } from '../utils/userManagement';

interface PermissionsModalProps {
  user: ERPUser;
  isOpen: boolean;
  onClose: () => void;
  onSave: (userId: string, permissions: ERPUser['permissions']) => void;
}

export const PermissionsModal: React.FC<PermissionsModalProps> = ({
  user,
  isOpen,
  onClose,
  onSave,
}) => {
  // Initial module permissions resolved from explicit user permissions or role defaults
  const [permissions, setPermissions] = useState<Record<string, {
    canRead: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canApprove: boolean;
  }>>(() => {
    const initial: Record<string, any> = {};
    const roleDefaults = getDefaultPermissionsForRole(user.role);
    ERP_MODULES.forEach((m) => {
      initial[m.id] = user.permissions?.[m.id]
        ? { ...user.permissions[m.id] }
        : { ...(roleDefaults[m.id] || { canRead: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false }) };
    });
    return initial;
  });

  if (!isOpen) return null;

  const togglePerm = (moduleId: string, type: 'canRead' | 'canCreate' | 'canEdit' | 'canDelete' | 'canApprove') => {
    setPermissions(prev => ({
      ...prev,
      [moduleId]: {
        ...prev[moduleId],
        [type]: !prev[moduleId]?.[type],
      },
    }));
  };

  const setAllInModule = (moduleId: string, enable: boolean) => {
    setPermissions(prev => ({
      ...prev,
      [moduleId]: {
        canRead: enable,
        canCreate: enable,
        canEdit: enable,
        canDelete: enable,
        canApprove: enable,
      },
    }));
  };

  const applyPreset = (preset: 'all' | 'readonly' | 'operations') => {
    const updated: Record<string, any> = {};
    ERP_MODULES.forEach((m) => {
      if (preset === 'all') {
        updated[m.id] = { canRead: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true };
      } else if (preset === 'readonly') {
        updated[m.id] = { canRead: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false };
      } else {
        // operations
        const isSensitive = m.id.includes('admin') || m.id === 'user-management' || m.id === 'private-cash-inventory';
        updated[m.id] = {
          canRead: true,
          canCreate: !isSensitive,
          canEdit: !isSensitive,
          canDelete: false,
          canApprove: !isSensitive,
        };
      }
    });
    setPermissions(updated);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-50 text-teal-800 border border-teal-200/60">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Module Permissions & Access Control
              </h3>
              <p className="text-xs text-slate-500">
                Configure module privileges for <span className="font-semibold text-slate-800">{user.name}</span> ({user.userId} · {user.role})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick presets toolbar */}
        <div className="px-6 py-3 border-b border-slate-200 bg-white flex items-center justify-between text-xs">
          <span className="text-slate-500 font-medium">Quick Presets:</span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => applyPreset('all')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
            >
              Full Access (Admin)
            </button>
            <button
              onClick={() => applyPreset('operations')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
            >
              Operations Preset
            </button>
            <button
              onClick={() => applyPreset('readonly')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors"
            >
              Read Only
            </button>
          </div>
        </div>

        {/* Table of 14 modules */}
        <div className="flex-1 overflow-y-auto overflow-x-auto px-4 sm:px-6 py-2">
          <table className="w-full min-w-[520px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold tracking-wider uppercase text-[11px]">
                <th className="py-3 px-2">ERP Module (14 Total)</th>
                <th className="py-3 px-2 text-center w-20">Read</th>
                <th className="py-3 px-2 text-center w-20">Create</th>
                <th className="py-3 px-2 text-center w-20">Edit</th>
                <th className="py-3 px-2 text-center w-20">Delete</th>
                <th className="py-3 px-2 text-center w-20">Approve</th>
                <th className="py-3 px-2 text-right w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ERP_MODULES.map((module) => {
                const current = permissions[module.id] || {
                  canRead: false,
                  canCreate: false,
                  canEdit: false,
                  canDelete: false,
                  canApprove: false,
                };
                return (
                  <tr key={module.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-2">
                      <div className="font-semibold text-slate-900">{module.name}</div>
                      <div className="text-[11px] text-slate-400 font-normal">{module.description}</div>
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={current.canRead}
                        onChange={() => togglePerm(module.id, 'canRead')}
                        className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={current.canCreate}
                        onChange={() => togglePerm(module.id, 'canCreate')}
                        className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={current.canEdit}
                        onChange={() => togglePerm(module.id, 'canEdit')}
                        className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={current.canDelete}
                        onChange={() => togglePerm(module.id, 'canDelete')}
                        className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={current.canApprove}
                        onChange={() => togglePerm(module.id, 'canApprove')}
                        className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setAllInModule(module.id, true)}
                        className="text-[11px] text-emerald-700 hover:text-emerald-900 font-medium mr-2"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setAllInModule(module.id, false)}
                        className="text-[11px] text-slate-400 hover:text-slate-600 font-medium"
                      >
                        Clear
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onSave(user.id, permissions);
              onClose();
            }}
            className="inline-flex items-center gap-2 px-5 py-2 bg-[#084c35] hover:bg-[#063f2b] text-white rounded-xl text-xs font-semibold transition-colors shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            Save Module Permissions
          </button>
        </div>
      </div>
    </div>
  );
};
