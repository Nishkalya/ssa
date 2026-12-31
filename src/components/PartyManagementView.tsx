import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Pencil,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import {
  PartyRecord,
  PartyFilterTab,
  PartyType,
} from '../types/partyManagement';
import {
  calculatePartyCounts,
  filterParties,
  createParty,
  updateParty,
  deleteParty,
} from '../utils/partyManagement';
import { PartyCreationForm } from './PartyCreationForm';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface PartyManagementViewProps {
  currentUser?: ERPUser | null;
  parties: PartyRecord[];
  onBackToDashboard: () => void;
  onToggleStatus: (id: string) => void;
  onUpdateParties: (newParties: PartyRecord[]) => void;
  onNotify?: (message: string) => void;
}

export const PartyManagementView: React.FC<PartyManagementViewProps> = ({
  currentUser,
  parties,
  onBackToDashboard,
  onToggleStatus,
  onUpdateParties,
  onNotify,
}) => {
  const canAddParty = !currentUser || hasPermission(currentUser, 'master_creation.parties.add');
  const canEditParty = !currentUser || hasPermission(currentUser, 'master_creation.parties.edit');
  const canDeleteParty = !currentUser || hasPermission(currentUser, 'master_creation.parties.delete');
  const [activeTab, setActiveTab] = useState<PartyFilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Creation Wizard Mode
  const [isCreatingParty, setIsCreatingParty] = useState(false);

  // Edit & Delete State
  const [editingParty, setEditingParty] = useState<PartyRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState<PartyType>('Customer');
  const [deletingParty, setDeletingParty] = useState<PartyRecord | null>(null);

  // Counts
  const counts = useMemo(() => calculatePartyCounts(parties), [parties]);

  // Filtered
  const filteredParties = useMemo(
    () => filterParties(parties, activeTab, searchQuery),
    [parties, activeTab, searchQuery]
  );

  const handleStartCreate = () => {
    setIsCreatingParty(true);
  };

  const handleOpenEdit = (p: PartyRecord) => {
    setEditingParty(p);
    setEditName(p.name);
    setEditType(p.partyType);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingParty || !editName.trim()) return;

    const updated = updateParty(parties, editingParty.id, {
      name: editName.trim(),
      partyType: editType,
    });
    onUpdateParties(updated);
    onNotify?.(`Updated party ${editingParty.code} (${editName.trim()}).`);
    setEditingParty(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingParty) return;
    const updated = deleteParty(parties, deletingParty.id);
    onUpdateParties(updated);
    onNotify?.(`Deleted party ${deletingParty.code} (${deletingParty.name}).`);
    setDeletingParty(null);
  };

  // If in Create Party Wizard Step 1 (Matching Image 1 and prompt)
  if (isCreatingParty) {
    return (
      <div className="space-y-6">
        {/* Breadcrumb */}
        <button
          onClick={() => setIsCreatingParty(false)}
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors font-medium cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Party Directory</span>
        </button>

        <PartyCreationForm
          initialCode={`VND-${String(parties.length + 1).padStart(3, '0')}`}
          defaultType="Vendor"
          onSubmit={(formData) => {
            const updated = createParty(parties, formData);
            onUpdateParties(updated);
            setIsCreatingParty(false);
          }}
          onCancel={() => setIsCreatingParty(false)}
        />
      </div>
    );
  }

  // Party Directory Main View (Matching Image 2)
  return (
    <div className="space-y-4">
      {/* Top Breadcrumb & Heading */}
      <div>
        <button
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors font-medium mb-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Dashboard</span>
        </button>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Party Management
          </h1>

          {canAddParty && (
            <button
              onClick={handleStartCreate}
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Party</span>
            </button>
          )}
        </div>
      </div>

      {/* Directory Card */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
        {/* Header with Title, Tabs, and Search */}
        <div className="p-4 sm:p-5 pb-3 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Party Directory
            </h2>

            {/* Pill Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setActiveTab('All')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'All'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                All ({counts.total})
              </button>

              <button
                onClick={() => setActiveTab('Customer')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Customer'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Customer ({counts.customer})
              </button>

              <button
                onClick={() => setActiveTab('Vendor')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Vendor'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Vendor ({counts.vendor})
              </button>

              <button
                onClick={() => setActiveTab('Both')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Both'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Both ({counts.both})
              </button>

              <button
                onClick={() => setActiveTab('Active')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Active'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Active ({counts.active})
              </button>

              <button
                onClick={() => setActiveTab('Inactive')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Inactive'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Inactive ({counts.inactive})
              </button>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search party by code, name, Customer..."
              className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-[#e2e8f0] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[760px] text-xs text-left">
            <thead>
              <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold tracking-wider text-[11px]">
                <th className="py-2.5 px-5 w-28">Code</th>
                <th className="py-2.5 px-5">Name</th>
                <th className="py-2.5 px-5 w-32">Party Type</th>
                <th className="py-2.5 px-5 w-32">Last updated</th>
                <th className="py-2.5 px-5 w-44">Status (Click to Toggle)</th>
                <th className="py-2.5 px-5 w-44 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredParties.map((party) => {
                const isActive = party.status === 'Active';

                return (
                  <tr
                    key={party.id}
                    className="hover:bg-slate-50/70 transition-colors group"
                  >
                    {/* Code */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span className="font-mono text-xs font-normal text-slate-700">
                        {party.code}
                      </span>
                    </td>

                    {/* Name */}
                    <td className="py-3 px-5">
                      <div className="font-bold text-slate-900 text-xs">
                        {party.name}
                      </div>
                    </td>

                    {/* Party Type Badge */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        {party.partyType}
                      </span>
                    </td>

                    {/* Last updated */}
                    <td className="py-3 px-5 whitespace-nowrap text-slate-500 text-xs">
                      {party.lastUpdated}
                    </td>

                    {/* Status (Click to Toggle for Edit roles) */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      {canEditParty ? (
                        <button
                          onClick={() => onToggleStatus(party.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer shadow-2xs ${
                            isActive
                              ? 'bg-[#ecfdf5] text-[#065f46] border-emerald-200/70 hover:bg-emerald-100/70'
                              : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200/60'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? 'bg-[#115e38]' : 'bg-slate-400'
                            }`}
                          />
                          <span>{party.status}</span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isActive
                              ? 'bg-[#ecfdf5] text-[#065f46] border-emerald-200/70'
                              : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isActive ? 'bg-[#115e38]' : 'bg-slate-400'
                            }`}
                          />
                          <span>{party.status}</span>
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canEditParty && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(party)}
                            aria-label={`Edit ${party.code} ${party.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-600" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDeleteParty && (
                          <button
                            type="button"
                            onClick={() => setDeletingParty(party)}
                            aria-label={`Delete ${party.code} ${party.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 text-xs font-medium hover:bg-rose-100/80 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                            <span>Delete</span>
                          </button>
                        )}
                        {!canEditParty && !canDeleteParty && (
                          <span className="text-[11px] text-slate-400">View only</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredParties.length === 0 && (
          <div className="py-12 text-center text-xs text-slate-400">
            No party records found matching current filters.
          </div>
        )}

        {/* Table Footer */}
        <div className="px-5 py-3 border-t border-[#e2e8f0] bg-white flex items-center justify-between text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredParties.length}</span> of{' '}
            <span className="font-semibold text-slate-800">{counts.total}</span> records
          </div>
          <div className="font-mono text-slate-500">
            <span className="text-[#115e38] font-semibold">{counts.active} active</span> ·{' '}
            <span>{counts.inactive} inactive</span>
          </div>
        </div>
      </section>

      {/* Edit Party Modal */}
      {editingParty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900">
                Edit Party: {editingParty.code}
              </h3>
              <button
                onClick={() => setEditingParty(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Party Code (Read-only)
                </label>
                <input
                  type="text"
                  disabled
                  value={editingParty.code}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Party Name
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Party Type
                </label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value as PartyType)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                >
                  <option value="Customer">Customer</option>
                  <option value="Vendor">Vendor</option>
                  <option value="Both">Both (Customer & Vendor)</option>
                </select>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingParty(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Party Confirmation Modal */}
      {deletingParty && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-party-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 id="delete-party-title" className="text-sm font-bold text-slate-900">
                  Delete Party
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingParty(null)}
                aria-label="Close delete party modal"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-bold text-slate-900">{deletingParty.name}</span>{' '}
                (<span className="font-mono font-semibold text-slate-800">{deletingParty.code}</span>)?
                This action cannot be undone.
              </p>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeletingParty(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
