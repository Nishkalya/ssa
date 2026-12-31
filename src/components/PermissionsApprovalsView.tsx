import React from 'react';
import { ShieldCheck, CheckCircle2, ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { ERPUser } from '../types/erp';
import {
  ERP_MODULES,
  getPermittedModules,
  getUserModulePermissions,
} from '../utils/userManagement';

import { hasPermission } from '../utils/permissions';

interface PermissionsApprovalsViewProps {
  users: ERPUser[];
  currentUserId: string;
  currentUser?: ERPUser | null;
  onOpenUserPermissions: (user: ERPUser) => void;
  onBackToUsers: () => void;
}

export const PermissionsApprovalsView: React.FC<PermissionsApprovalsViewProps> = ({
  users,
  currentUserId,
  currentUser,
  onOpenUserPermissions,
  onBackToUsers,
}) => {
  const actorUser = currentUser || users.find((u) => u.id === currentUserId) || null;
  const canEditApprovals = actorUser
    ? hasPermission(actorUser, 'approval.approve')
    : false;
  return (
    <div className="space-y-6">
      {/* Function & Module Access Explanation Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-[#115e38] text-white rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-white/10 border border-white/20 text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Function-Level &amp; Module Access Control Guide
            </h2>
            <p className="text-xs text-slate-300">
              Granular security governance powering every action and workspace module in Shobhit Sales Agencies ERP.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 pt-2">
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              1. Read (View)
            </span>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              Allows viewing records, dashboards, ledger statements, and searching directory tables.
            </p>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              2. Create (Add)
            </span>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              Enables creating new Purchase Orders, Sales Orders, GRNs, items, parties, and vouchers.
            </p>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              3. Edit (Modify)
            </span>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              Grants permission to update draft documents, modify quantities, and adjust profile master details.
            </p>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              4. Delete (Remove)
            </span>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              Strictly restricted to Admin users for cascading record deletions, audit logs, and safety reversals.
            </p>
          </div>
          <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              5. Approve (Sign-off)
            </span>
            <p className="text-[11px] text-slate-200 leading-relaxed">
              Authorizes workflow approval, Tally syncing sign-offs, and high-value payment authorizations.
            </p>
          </div>
        </div>
      </div>

      {/* Overview Info Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200/60">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {ERP_MODULES.length} Enterprise Workspace Modules &amp; Approval Policy
              </h2>
              <p className="text-xs text-slate-500">
                Live RBAC module matrix enforced upon user sign-in
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBackToUsers}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to User List
          </button>
        </div>

        {/* Matrix Grid */}
        <div className="mt-5 overflow-x-auto w-full">
          <table className="w-full min-w-[680px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 font-semibold tracking-wider uppercase text-[11px]">
                <th className="py-2.5 px-3 whitespace-nowrap">Module</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Approval Rule</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Access Level</th>
                {users.map((u) => (
                  <th key={u.id} className="py-2.5 px-3 text-center whitespace-nowrap">
                    {u.name} ({u.role})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ERP_MODULES.map((mod) => (
                <tr key={mod.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{mod.name}</div>
                    <div className="text-[11px] text-slate-400">{mod.description}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md font-mono">
                      {mod.id.includes('purchase') || mod.id.includes('payment')
                        ? 'Admin Signoff > ₹25,000'
                        : mod.id.includes('billing')
                        ? 'Tally Realtime Sync'
                        : 'Standard RBAC'}
                    </span>
                  </td>
                  <td className="py-3 px-3">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      Active (Protected)
                    </span>
                  </td>
                  {users.map((u) => {
                    const perms = getUserModulePermissions(u, mod.id);
                    const hasAll =
                      perms.canRead &&
                      perms.canCreate &&
                      perms.canEdit &&
                      perms.canDelete &&
                      perms.canApprove;
                    const hasAnyWrite = perms.canCreate || perms.canEdit || perms.canApprove;
                    const label = !perms.canRead
                      ? 'No Access'
                      : hasAll
                      ? 'Full Access'
                      : hasAnyWrite
                      ? 'Read & Write'
                      : 'Read Only';
                    const badgeClass = !perms.canRead
                      ? 'bg-slate-100 text-slate-400'
                      : hasAll
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/50'
                      : hasAnyWrite
                      ? 'bg-teal-50 text-teal-800 border border-teal-200/50'
                      : 'bg-amber-50 text-amber-800 border border-amber-200/50';

                    return (
                      <td key={u.id} className="py-3 px-3 text-center whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${badgeClass}`}>
                          {label}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Quick Config Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {users.map((u) => {
          const permittedCount = getPermittedModules(u, ERP_MODULES).length;
          const isSelf = u.id === currentUserId;
          return (
            <div
              key={u.id}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{u.name}</span>
                  {isSelf && <span className="text-xs text-slate-400 font-normal">(You)</span>}
                  <span className="text-[11px] font-medium text-emerald-700">{u.status}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1 break-words tabular-nums">
                  Login ID: <span className="font-mono text-slate-700">{u.userId}</span> · Department:{' '}
                  {u.role} · {permittedCount}/{ERP_MODULES.length} modules
                </div>
              </div>
              {canEditApprovals && (
                <button
                  type="button"
                  onClick={() => onOpenUserPermissions(u)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-teal-600/70 text-teal-800 text-xs font-semibold hover:bg-teal-50 transition-colors shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Tune Privileges
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
