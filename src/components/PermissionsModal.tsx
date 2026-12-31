import React, { useMemo, useState } from 'react';
import { X, ShieldCheck, Save, SlidersHorizontal } from 'lucide-react';
import { ERPUser } from '../types/erp';
import { ERP_MODULES, getDefaultPermissionsForRole } from '../utils/userManagement';
import {
  PERMISSION_CATALOG,
  hasPermission,
  PermissionKey,
} from '../utils/permissions';

interface PermissionsModalProps {
  user: ERPUser;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    userId: string,
    permissions: ERPUser['permissions'],
    actionPermissions?: Record<string, boolean>
  ) => void;
}

export const PermissionsModal: React.FC<PermissionsModalProps> = ({
  user,
  isOpen,
  onClose,
  onSave,
}) => {
  const [modalTab, setModalTab] = useState<'modules' | 'actions'>('modules');
  const [actionFilterModule, setActionFilterModule] = useState<string>('ALL');

  // Initial module permissions resolved from explicit user permissions or role defaults
  const [permissions, setPermissions] = useState<
    Record<
      string,
      {
        canRead: boolean;
        canCreate: boolean;
        canEdit: boolean;
        canDelete: boolean;
        canApprove: boolean;
      }
    >
  >(() => {
    const initial: Record<string, any> = {};
    const roleDefaults = getDefaultPermissionsForRole(user.role);
    ERP_MODULES.forEach((m) => {
      initial[m.id] = user.permissions?.[m.id]
        ? { ...user.permissions[m.id] }
        : {
            ...(roleDefaults[m.id] || {
              canRead: false,
              canCreate: false,
              canEdit: false,
              canDelete: false,
              canApprove: false,
            }),
          };
    });
    return initial;
  });

  // Explicit granular action overrides (module.subfeature.action -> boolean)
  const [actionOverrides, setActionOverrides] = useState<Record<string, boolean>>(() => ({
    ...(user.actionPermissions || {}),
  }));

  const previewUser: ERPUser = useMemo(
    () => ({
      ...user,
      permissions,
      actionPermissions: actionOverrides,
    }),
    [user, permissions, actionOverrides]
  );

  const filteredCatalog = useMemo(() => {
    if (actionFilterModule === 'ALL') return PERMISSION_CATALOG;
    return PERMISSION_CATALOG.filter((p) => p.moduleId === actionFilterModule);
  }, [actionFilterModule]);

  if (!isOpen) return null;

  const togglePerm = (
    moduleId: string,
    type: 'canRead' | 'canCreate' | 'canEdit' | 'canDelete' | 'canApprove'
  ) => {
    setPermissions((prev) => ({
      ...prev,
      [moduleId]: {
        ...prev[moduleId],
        [type]: !prev[moduleId]?.[type],
      },
    }));
  };

  const setAllInModule = (moduleId: string, enable: boolean) => {
    setPermissions((prev) => ({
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

  const toggleActionPermission = (key: PermissionKey) => {
    const currentlyAllowed = hasPermission(previewUser, key);
    setActionOverrides((prev) => ({
      ...prev,
      [key]: !currentlyAllowed,
    }));
  };

  const applyPreset = (preset: 'all' | 'readonly' | 'operations') => {
    const updated: Record<string, any> = {};
    ERP_MODULES.forEach((m) => {
      if (preset === 'all') {
        updated[m.id] = {
          canRead: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canApprove: true,
        };
      } else if (preset === 'readonly') {
        updated[m.id] = {
          canRead: true,
          canCreate: false,
          canEdit: false,
          canDelete: false,
          canApprove: false,
        };
      } else {
        const isSensitive =
          m.id.includes('admin') ||
          m.id === 'user-management' ||
          m.id === 'private-cash-inventory';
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
    setActionOverrides({});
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
                Module &amp; Action Permissions Control
              </h3>
              <p className="text-xs text-slate-500">
                Configure module and granular action privileges for{' '}
                <span className="font-semibold text-slate-800">{user.name}</span> ({user.userId} ·{' '}
                {user.role})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode switch & Quick presets toolbar */}
        <div className="px-6 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setModalTab('modules')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                modalTab === 'modules'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Module Matrix ({ERP_MODULES.length})
            </button>
            <button
              type="button"
              onClick={() => setModalTab('actions')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                modalTab === 'actions'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Granular Actions ({PERMISSION_CATALOG.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 font-medium hidden sm:inline">Quick Presets:</span>
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors cursor-pointer"
            >
              Full Access (Admin)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('operations')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors cursor-pointer"
            >
              Operations Preset
            </button>
            <button
              type="button"
              onClick={() => applyPreset('readonly')}
              className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 font-medium transition-colors cursor-pointer"
            >
              Read Only
            </button>
          </div>
        </div>

        {/* Body */}
        {modalTab === 'modules' ? (
          <div className="flex-1 overflow-y-auto overflow-x-auto px-4 sm:px-6 py-2">
            <table className="w-full min-w-[520px] text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-semibold tracking-wider uppercase text-[11px]">
                  <th className="py-3 px-2">ERP Module ({ERP_MODULES.length} Total)</th>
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
                        <div className="text-[11px] text-slate-400 font-normal">
                          {module.description}
                        </div>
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
                          className="text-[11px] text-emerald-700 hover:text-emerald-900 font-medium mr-2 cursor-pointer"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllInModule(module.id, false)}
                          className="text-[11px] text-slate-400 hover:text-slate-600 font-medium cursor-pointer"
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
        ) : (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                Fine-tune individual sub-features and buttons (Add, Download, Print, Import,
                Approve, Punch, Settings). Defaults inherit from the Module Matrix above.
              </p>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter granular permissions by module"
                  value={actionFilterModule}
                  onChange={(e) => setActionFilterModule(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 cursor-pointer"
                >
                  <option value="ALL">All Modules ({PERMISSION_CATALOG.length})</option>
                  {ERP_MODULES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {Object.keys(actionOverrides).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActionOverrides({})}
                    className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
                  >
                    Reset Overrides ({Object.keys(actionOverrides).length})
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full min-w-[560px] text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold uppercase text-[10px]">
                    <th className="py-2.5 px-3">Permission Key</th>
                    <th className="py-2.5 px-3">Action Description</th>
                    <th className="py-2.5 px-3">Action Type</th>
                    <th className="py-2.5 px-3 text-center w-24">Allowed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCatalog.map((def) => {
                    const allowed = hasPermission(previewUser, def.key);
                    const isOverridden = Object.prototype.hasOwnProperty.call(
                      actionOverrides,
                      def.key
                    );
                    return (
                      <tr key={def.key} className="hover:bg-slate-50/70">
                        <td className="py-2 px-3 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                          {def.key}
                          {isOverridden && (
                            <span className="ml-1.5 px-1.5 py-0.5 text-[9px] font-sans font-semibold rounded bg-amber-50 text-amber-800 border border-amber-200">
                              Custom
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-700">{def.label}</td>
                        <td className="py-2 px-3">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                            {def.action}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Allow ${def.key}`}
                            checked={allowed}
                            onChange={() => toggleActionPermission(def.key)}
                            className="w-4 h-4 text-emerald-800 rounded border-slate-300 focus:ring-emerald-700 accent-emerald-800 cursor-pointer"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const cleanedOverrides =
                Object.keys(actionOverrides).length > 0 ? actionOverrides : undefined;
              onSave(user.id, permissions, cleanedOverrides);
              onClose();
            }}
            className="inline-flex items-center gap-2 px-5 py-2 bg-[#084c35] hover:bg-[#063f2b] text-white rounded-xl text-xs font-semibold transition-colors shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save Permissions
          </button>
        </div>
      </div>
    </div>
  );
};

