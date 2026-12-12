import React from 'react';
import { ArrowLeft, ExternalLink, ShieldCheck, CheckCircle2, Clock, Database } from 'lucide-react';
import { ERP_MODULES } from '../utils/userManagement';

interface ModuleScreenViewProps {
  moduleId: string;
  homeModuleName?: string;
  onBackToUserManagement: () => void;
}

export const ModuleScreenView: React.FC<ModuleScreenViewProps> = ({
  moduleId,
  homeModuleName = 'Master Creation',
  onBackToUserManagement,
}) => {
  const mod = ERP_MODULES.find((m) => m.id === moduleId) || ERP_MODULES[0];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Workspace Screen
              </span>
              <span className="text-xs text-slate-400 font-mono">ID: {mod.id}</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{mod.name}</h1>
            <p className="text-xs text-slate-500 mt-1">{mod.description}</p>
          </div>

          <button
            type="button"
            onClick={onBackToUserManagement}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#115e38] text-white rounded-xl text-xs font-semibold hover:bg-[#0d4a2c] transition-colors shadow-xs shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to {homeModuleName}
          </button>
        </div>
      </div>

      {/* Screen Overview Content */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-xs text-slate-400 uppercase font-semibold">Active Module Status</div>
          <div className="text-xl font-bold text-slate-900 mt-2 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Operational
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Synchronized with Shobhit Sales Agencies main database.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-xs text-slate-400 uppercase font-semibold">Access Control</div>
          <div className="text-xl font-bold text-slate-900 mt-2 font-mono">
            Role Scoped
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Configured through User Management & RBAC rules.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="text-xs text-slate-400 uppercase font-semibold">Last Audit Sync</div>
          <div className="text-xl font-bold text-slate-900 mt-2 flex items-center gap-2">
            <Clock className="w-5 h-5 text-slate-400" />
            Real-time
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Direct ledger sync with Tally export pipeline.
          </p>
        </div>
      </div>

      {/* Quick Action Prompt */}
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center">
        <h3 className="text-sm font-bold text-slate-900">
          {homeModuleName} is available in your permitted workspace
        </h3>
        <p className="text-xs text-slate-500 max-w-lg mx-auto mt-1 mb-4">
          You are currently viewing {mod.name}. Use the sidebar or button below to switch to another module permitted for your role.
        </p>
        <button
          type="button"
          onClick={onBackToUserManagement}
          className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-slate-800 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors shadow-2xs cursor-pointer"
        >
          <Database className="w-4 h-4 text-[#115e38]" />
          Switch to {homeModuleName}
        </button>
      </div>
    </div>
  );
};
