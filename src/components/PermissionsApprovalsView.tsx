import React from 'react';
import { ShieldCheck, CheckCircle2, Lock, ArrowLeft, SlidersHorizontal, AlertCircle } from 'lucide-react';
import { ERPUser } from '../types/erp';
import { ERP_MODULES } from '../utils/userManagement';

interface PermissionsApprovalsViewProps {
  users: ERPUser[];
  onOpenUserPermissions: (user: ERPUser) => void;
  onBackToUsers: () => void;
}

export const PermissionsApprovalsView: React.FC<PermissionsApprovalsViewProps> = ({
  users,
  onOpenUserPermissions,
  onBackToUsers,
}) => {
  return (
    <div className="space-y-6">
      {/* Overview Info Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200/60">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                14 Enterprise Workspace Modules & Approval Policy
              </h2>
              <p className="text-xs text-slate-500">
                Centralized RBAC permissions, fiscal audit locks, and multi-tier transaction authorization
              </p>
            </div>
          </div>
          <button
            onClick={onBackToUsers}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shrink-0"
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
                    const isAdmin = u.role === 'Admin';
                    return (
                      <td key={u.id} className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            isAdmin
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/50'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isAdmin ? 'Full Access' : 'Restricted'}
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
        {users.map((u) => (
          <div key={u.id} className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">{u.name}</span>
                {u.isCurrentUser && (
                  <span className="text-xs text-slate-400 font-normal">(You)</span>
                )}
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700">
                  {u.status}
                </span>
              </div>
              <div className="text-xs text-slate-500 mt-1 break-words">
                Login ID: <span className="font-mono text-slate-700">{u.userId}</span> · Department: {u.role}
              </div>
            </div>
            <button
              onClick={() => onOpenUserPermissions(u)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-teal-600/70 text-teal-800 text-xs font-semibold hover:bg-teal-50 transition-colors shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Tune Privileges
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
