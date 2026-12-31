import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Pencil,
  Trash2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { ItemRecord, ItemFilterTab } from '../types/itemManagement';
import {
  calculateItemCounts,
  filterItems,
  addItem,
  updateItem,
  deleteItem,
} from '../utils/itemManagement';
import { scanAndImportTallyMasters } from '../utils/tallyMasterScanClient';
import { TallyMasterScanListSummary } from '../utils/tallyMasterScanEngine';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface ItemsManagementViewProps {
  currentUser?: ERPUser | null;
  items: ItemRecord[];
  actorName?: string;
  onBackToDashboard: () => void;
  onToggleStatus: (id: string) => void;
  onUpdateItems: (newItems: ItemRecord[]) => void;
  onCommitScannedItems?: (newItems: ItemRecord[]) => void;
  onNotify?: (message: string, type?: 'success' | 'error' | 'warning' | 'info') => void;
}

export const ItemsManagementView: React.FC<ItemsManagementViewProps> = ({
  currentUser,
  items,
  actorName,
  onBackToDashboard,
  onToggleStatus,
  onUpdateItems,
  onCommitScannedItems,
  onNotify,
}) => {
  const canImportItems = !currentUser || hasPermission(currentUser, 'master_creation.items.import');
  const canAddItem = !currentUser || hasPermission(currentUser, 'master_creation.items.add');
  const canEditItem = !currentUser || hasPermission(currentUser, 'master_creation.items.edit');
  const canDeleteItem = !currentUser || hasPermission(currentUser, 'master_creation.items.delete');
  const [activeTab, setActiveTab] = useState<ItemFilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItemRecord | null>(null);
  const [deletingItem, setDeletingItem] = useState<ItemRecord | null>(null);

  // Tally Import states
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importStatusText, setImportStatusText] = useState('');
  const [importSummary, setImportSummary] = useState<TallyMasterScanListSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const handleImportFromTally = async () => {
    setIsImporting(true);
    setImportProgress(10);
    setImportStatusText('Connecting to Tally (read-only)...');
    setImportError(null);
    setImportSummary(null);

    const result = await scanAndImportTallyMasters({
      scope: 'items',
      currentItems: items,
      currentParties: [],
      actor: actorName || currentUser?.name || 'Admin',
      user: currentUser,
      onProgress: (prog, text) => {
        setImportProgress(prog);
        setImportStatusText(text);
      },
    });

    setIsImporting(false);
    if (!result.ok || result.error) {
      const errMsg =
        result.error || 'Tally not reachable. Open the company in Tally and try again.';
      setImportError(errMsg);
      onNotify?.(errMsg, 'error');
      return;
    }

    if (result.itemsSaved) {
      if (onCommitScannedItems) {
        onCommitScannedItems(result.updatedItems);
      } else {
        onUpdateItems(result.updatedItems);
      }
    }
    setImportSummary(result.itemsSummary);
    onNotify?.(
      `Tally stock import completed: ${result.itemsSummary.found} found, ${result.itemsSummary.created} created, ${result.itemsSummary.updated} updated, ${result.itemsSummary.errors} errors.`
    );
  };

  // Form states
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formSize, setFormSize] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formUom, setFormUom] = useState('ROLL');

  // Counts
  const counts = useMemo(() => calculateItemCounts(items), [items]);

  // Filtered
  const filteredItems = useMemo(
    () => filterItems(items, activeTab, searchQuery),
    [items, activeTab, searchQuery]
  );

  const handleOpenAdd = () => {
    setFormCode(`ITM-${String(items.length + 1).padStart(2, '0')}`);
    setFormName('');
    setFormSize('');
    setFormCategory('—');
    setFormUom('ROLL');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (item: ItemRecord) => {
    setEditingItem(item);
    setFormCode(item.code);
    setFormName(item.name);
    setFormSize(item.size === '—' ? '' : item.size);
    setFormCategory(item.category);
    setFormUom(item.uom === '—' ? 'ROLL' : item.uom);
  };

  const handleSaveAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const updated = addItem(items, {
      code: formCode.trim() || `ITM-${Date.now()}`,
      name: formName.trim().toUpperCase(),
      size: formSize.trim() ? formSize.trim() : '—',
      category: formCategory.trim() || '—',
      uom: formUom || '—',
      status: 'Active',
    });

    onUpdateItems(updated);
    setIsAddModalOpen(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !formName.trim()) return;

    const updated = updateItem(items, editingItem.id, {
      name: formName.trim().toUpperCase(),
      size: formSize.trim() ? formSize.trim() : '—',
      category: formCategory.trim() || '—',
      uom: formUom || '—',
    });

    onUpdateItems(updated);
    onNotify?.(`Updated item ${editingItem.code} (${formName.trim().toUpperCase()}).`);
    setEditingItem(null);
  };

  const handleConfirmDelete = () => {
    if (!deletingItem) return;
    const updated = deleteItem(items, deletingItem.id);
    onUpdateItems(updated);
    onNotify?.(`Deleted item ${deletingItem.code} (${deletingItem.name}).`);
    setDeletingItem(null);
  };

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
            Items Management
          </h1>

          {(canImportItems || canAddItem) && (
            <div className="flex items-center gap-2.5 flex-wrap">
              {canImportItems && (
                <button
                  onClick={handleImportFromTally}
                  disabled={isImporting}
                  className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isImporting ? 'animate-spin text-[#115e38]' : ''}`} />
                  <span>{isImporting ? 'Scanning Tally...' : 'Import from Tally'}</span>
                </button>
              )}
              {canAddItem && (
                <button
                  onClick={handleOpenAdd}
                  className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Item</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Progress bar banner */}
        {isImporting && (
          <div
            role="progressbar"
            aria-valuenow={importProgress}
            aria-valuemin={0}
            aria-valuemax={100}
            className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl space-y-1.5 mt-3"
          >
            <div className="flex justify-between text-xs font-semibold text-emerald-900">
              <span>{importStatusText}</span>
              <span>{importProgress}%</span>
            </div>
            <div className="w-full bg-emerald-200 h-2 rounded-full overflow-hidden">
              <div className="bg-[#115e38] h-full transition-all duration-300" style={{ width: `${importProgress}%` }} />
            </div>
          </div>
        )}

        {/* Error banner */}
        {importError && (
          <div role="alert" className="bg-red-50 border border-red-200 p-3 rounded-xl flex items-center justify-between gap-3 text-xs text-red-800 mt-3">
            <span>{importError}</span>
            <button type="button" onClick={() => setImportError(null)} className="font-bold shrink-0 cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Summary banner */}
        {importSummary && (
          <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl space-y-1 text-xs text-emerald-900 mt-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <strong>Tally Stock Import Summary:</strong> Found: {importSummary.found} · Created: {importSummary.created} · Updated: {importSummary.updated} · Errors: {importSummary.errors}
              </div>
              <button type="button" onClick={() => setImportSummary(null)} className="font-bold text-[#115e38] shrink-0 cursor-pointer">
                Close
              </button>
            </div>
            {importSummary.errorDetails.length > 0 && (
              <ul className="text-[11px] text-red-700 list-disc pl-4 pt-1">
                {importSummary.errorDetails.slice(0, 10).map((detail, idx) => (
                  <li key={idx}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Main Directory Card */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
        {/* Header with Title, Tabs, and Search */}
        <div className="p-4 sm:p-5 pb-3 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Items Directory
            </h2>

            {/* Pill Tabs */}
            <div className="flex items-center gap-1.5">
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
                onClick={() => setActiveTab('Active')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Active'
                    ? 'bg-emerald-50 text-[#115e38] border border-emerald-300 font-semibold shadow-2xs'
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
              placeholder="Search by code, name, size, group..."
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
                <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Code</th>
                <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Name / Size</th>
                <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Group</th>
                <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">UoM</th>
                <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Last updated</th>
                <th className="py-2.5 px-4 sm:px-5 w-44 whitespace-nowrap">Status (Click to Toggle)</th>
                <th className="py-2.5 px-4 sm:px-5 w-44 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map((item) => {
                const isActive = item.status === 'Active';

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/70 transition-colors group"
                  >
                    {/* Code */}
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      <span className="font-mono text-xs font-normal text-slate-700">
                        {item.code}
                      </span>
                    </td>

                    {/* Name / Size */}
                    <td className="py-2.5 px-5">
                      <div className="font-bold text-slate-900 text-xs">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Size: {item.size}
                      </div>
                    </td>

                    {/* Category */}
                    <td className="py-2.5 px-5 whitespace-nowrap text-slate-500 text-xs">
                      {item.category}
                    </td>

                    {/* UoM */}
                    <td className="py-2.5 px-5 whitespace-nowrap text-slate-600 font-medium text-xs">
                      {item.uom}
                    </td>

                    {/* Last updated */}
                    <td className="py-2.5 px-5 whitespace-nowrap text-slate-500 text-xs">
                      {item.lastUpdated}
                    </td>

                    {/* Status (Click to Toggle for Edit roles) */}
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      {canEditItem ? (
                        <button
                          onClick={() => onToggleStatus(item.id)}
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
                          <span>{item.status}</span>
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
                          <span>{item.status}</span>
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canEditItem && (
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(item)}
                            aria-label={`Edit ${item.code} ${item.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5 text-slate-600" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canDeleteItem && (
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            aria-label={`Delete ${item.code} ${item.name}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 text-xs font-medium hover:bg-rose-100/80 transition-colors shadow-2xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                            <span>Delete</span>
                          </button>
                        )}
                        {!canEditItem && !canDeleteItem && (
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

        {/* Empty State */}
        {filteredItems.length === 0 && (
          <div className="py-12 text-center text-xs text-slate-400">
            No items found matching current filters.
          </div>
        )}

        {/* Table Footer */}
        <div className="px-5 py-3 border-t border-[#e2e8f0] bg-white flex items-center justify-between text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredItems.length}</span> of{' '}
            <span className="font-semibold text-slate-800">{counts.total}</span> records
          </div>
          <div className="font-mono text-slate-500">
            <span className="text-[#115e38] font-semibold">{counts.active} active</span> ·{' '}
            <span>{counts.inactive} inactive</span>
          </div>
        </div>
      </section>

      {/* Add Item Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900">Add New Master Item</h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAdd} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Item Code
                </label>
                <input
                  type="text"
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Item Name
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. ADHESIVE TAPE - ABRO MASKING"
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Size / Specification
                </label>
                <input
                  type="text"
                  value={formSize}
                  onChange={(e) => setFormSize(e.target.value)}
                  placeholder="e.g. 1 INCH X 25 MTR"
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Unit of Measure (UoM)
                  </label>
                  <select
                    value={formUom}
                    onChange={(e) => setFormUom(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="ROLL">ROLL</option>
                    <option value="SHEET">SHEET</option>
                    <option value="PIECE">PIECE</option>
                    <option value="KG">KG</option>
                    <option value="—">—</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Group
                  </label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                    placeholder="—"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  Create Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <h3 className="text-sm font-bold text-slate-900">Edit Item: {editingItem.code}</h3>
              <button
                onClick={() => setEditingItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Item Code (Read-only)
                </label>
                <input
                  type="text"
                  disabled
                  value={formCode}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Item Name
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Size / Specification
                </label>
                <input
                  type="text"
                  value={formSize}
                  onChange={(e) => setFormSize(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Unit of Measure (UoM)
                  </label>
                  <select
                    value={formUom}
                    onChange={(e) => setFormUom(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  >
                    <option value="ROLL">ROLL</option>
                    <option value="SHEET">SHEET</option>
                    <option value="PIECE">PIECE</option>
                    <option value="KG">KG</option>
                    <option value="—">—</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Group
                  </label>
                  <input
                    type="text"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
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

      {/* Delete Item Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-item-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 id="delete-item-title" className="text-sm font-bold text-slate-900">
                  Delete Item
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeletingItem(null)}
                aria-label="Close delete item modal"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-bold text-slate-900">{deletingItem.name}</span>{' '}
                (<span className="font-mono font-semibold text-slate-800">{deletingItem.code}</span>)?
                This action cannot be undone.
              </p>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeletingItem(null)}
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
