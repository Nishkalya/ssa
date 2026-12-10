import React, { useState, useMemo } from 'react';
import {
  Package,
  Building2,
  Ruler,
  FolderTree,
  ChevronRight,
  Search,
  X,
  CheckCircle2,
  SlidersHorizontal,
  Plus,
} from 'lucide-react';
import {
  MasterRecord,
  MasterFilterTab,
  MasterRecordType,
} from '../types/masterCreation';
import {
  calculateMasterCounts,
  filterMasterRecords,
} from '../utils/masterCreation';

interface MasterCreationDashboardProps {
  records: MasterRecord[];
  onToggleStatus: (id: string) => void;
  onOpenItemsView?: () => void;
  onOpenPartyView?: () => void;
  onOpenUomView?: () => void;
}

export const MasterCreationDashboard: React.FC<MasterCreationDashboardProps> = ({
  records,
  onToggleStatus,
  onOpenItemsView,
  onOpenPartyView,
  onOpenUomView,
}) => {
  const [activeTab, setActiveTab] = useState<MasterFilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Calculate live counts
  const counts = useMemo(() => calculateMasterCounts(records), [records]);

  // Filter records based on selected tab and search query
  const filteredRecords = useMemo(
    () => filterMasterRecords(records, activeTab, searchQuery),
    [records, activeTab, searchQuery]
  );

  const handleCardClick = (tab: MasterFilterTab) => {
    if (tab === 'Items' && onOpenItemsView) {
      onOpenItemsView();
      return;
    }
    if (tab === 'Party' && onOpenPartyView) {
      onOpenPartyView();
      return;
    }
    if (tab === 'UoM' && onOpenUomView) {
      onOpenUomView();
      return;
    }
    setActiveTab((prev) => (prev === tab ? 'All' : tab));
  };

  return (
    <div className="space-y-6">
      {/* 1. Page Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Master Creation Dashboard
          </h1>
          <p className="text-xs text-slate-500 font-normal mt-0.5">
            Configure items, suppliers, units of measurement, and catalog taxonomy
          </p>
        </div>

        {/* Right Summary Counters */}
        <div className="flex items-center gap-3 self-start sm:self-auto shrink-0 bg-white border border-[#e2e8f0] px-3.5 py-1.5 rounded-xl shadow-2xs text-xs font-medium">
          <div className="flex items-center gap-1.5 text-slate-600">
            <span>Total:</span>
            <span className="font-bold text-slate-900 font-mono">
              {counts.total}
            </span>
          </div>
          <span className="text-slate-300">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-600">Active:</span>
            <span className="font-bold text-[#115e38] bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md font-mono">
              {counts.active}
            </span>
          </div>
        </div>
      </div>

      {/* 2. Horizontal 4-Card Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Card 1: Items */}
        <button
          onClick={() => handleCardClick('Items')}
          className={`flex items-center justify-between p-4 bg-white rounded-2xl border transition-all text-left shadow-2xs group hover:border-[#115e38]/50 hover:shadow-xs cursor-pointer ${
            activeTab === 'Items'
              ? 'border-[#115e38] ring-1 ring-[#115e38]/30 bg-emerald-50/20'
              : 'border-[#e2e8f0]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#115e38] border border-emerald-200/60 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                Items ({counts.items})
              </div>
              <div className="text-[11px] text-slate-400 font-normal truncate">
                Inventory SKUs & Specs
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              activeTab === 'Items' ? 'text-[#115e38] translate-x-0.5' : 'group-hover:translate-x-0.5'
            }`}
          />
        </button>

        {/* Card 2: Party */}
        <button
          onClick={() => handleCardClick('Party')}
          className={`flex items-center justify-between p-4 bg-white rounded-2xl border transition-all text-left shadow-2xs group hover:border-[#115e38]/50 hover:shadow-xs cursor-pointer ${
            activeTab === 'Party'
              ? 'border-[#115e38] ring-1 ring-[#115e38]/30 bg-emerald-50/20'
              : 'border-[#e2e8f0]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-200/60 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                Party ({counts.party})
              </div>
              <div className="text-[11px] text-slate-400 font-normal truncate">
                Vendors & Clients
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              activeTab === 'Party' ? 'text-[#115e38] translate-x-0.5' : 'group-hover:translate-x-0.5'
            }`}
          />
        </button>

        {/* Card 3: UoM */}
        <button
          onClick={() => handleCardClick('UoM')}
          className={`flex items-center justify-between p-4 bg-white rounded-2xl border transition-all text-left shadow-2xs group hover:border-[#115e38]/50 hover:shadow-xs cursor-pointer ${
            activeTab === 'UoM'
              ? 'border-[#115e38] ring-1 ring-[#115e38]/30 bg-emerald-50/20'
              : 'border-[#e2e8f0]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <Ruler className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                UoM ({counts.uom})
              </div>
              <div className="text-[11px] text-slate-400 font-normal truncate">
                Units of Measure
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              activeTab === 'UoM' ? 'text-[#115e38] translate-x-0.5' : 'group-hover:translate-x-0.5'
            }`}
          />
        </button>

        {/* Card 4: Category */}
        <button
          onClick={() => handleCardClick('Category')}
          className={`flex items-center justify-between p-4 bg-white rounded-2xl border transition-all text-left shadow-2xs group hover:border-[#115e38]/50 hover:shadow-xs cursor-pointer ${
            activeTab === 'Category'
              ? 'border-[#115e38] ring-1 ring-[#115e38]/30 bg-emerald-50/20'
              : 'border-[#e2e8f0]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 border border-purple-200/60 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <FolderTree className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                Category ({counts.category})
              </div>
              <div className="text-[11px] text-slate-400 font-normal truncate">
                Taxonomy Folders
              </div>
            </div>
          </div>
          <ChevronRight
            className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
              activeTab === 'Category' ? 'text-[#115e38] translate-x-0.5' : 'group-hover:translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* 3. "All Master Records" Directory Card & Table */}
      <section className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        {/* Card Header Row */}
        <div className="p-5 sm:p-6 pb-4 border-b border-[#e2e8f0]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                All Master Records
              </h2>
              <p className="text-xs text-slate-500 font-normal mt-0.5">
                Centralized master registry for products, parties, units, and categories
              </p>
            </div>

            {/* Search Bar on Right */}
            <div className="relative w-full lg:w-96">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search all records by code, name, size, or type"
                className="w-full pl-9 pr-9 py-2 text-xs bg-slate-50/50 hover:bg-white focus:bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Filter Tabs Row */}
          <div className="flex items-center gap-2 mt-4 overflow-x-auto pb-1 pt-1 no-scrollbar">
            <button
              onClick={() => setActiveTab('All')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                activeTab === 'All'
                  ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              All ({counts.total})
            </button>
            <button
              onClick={() => setActiveTab('Items')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                activeTab === 'Items'
                  ? 'bg-emerald-50 text-[#115e38] border border-emerald-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              Items ({counts.items})
            </button>
            <button
              onClick={() => setActiveTab('Party')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                activeTab === 'Party'
                  ? 'bg-blue-50 text-blue-800 border border-blue-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              Party ({counts.party})
            </button>
            <button
              onClick={() => setActiveTab('UoM')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                activeTab === 'UoM'
                  ? 'bg-amber-50 text-amber-800 border border-amber-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              UoM ({counts.uom})
            </button>
            <button
              onClick={() => setActiveTab('Category')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 cursor-pointer ${
                activeTab === 'Category'
                  ? 'bg-purple-50 text-purple-800 border border-purple-300 font-semibold shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent'
              }`}
            >
              Category ({counts.category})
            </button>
          </div>
        </div>

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#e2e8f0] bg-slate-50/60 text-slate-400 font-semibold tracking-wider uppercase text-[11px]">
                <th className="py-3 px-6 w-32">CODE</th>
                <th className="py-3 px-6">NAME</th>
                <th className="py-3 px-6 w-36">TYPE</th>
                <th className="py-3 px-6 w-32">LAST UPDATED</th>
                <th className="py-3 px-6 w-32 text-right">STATUS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((record) => {
                const isActive = record.status === 'Active';

                return (
                  <tr
                    key={record.id}
                    className="hover:bg-slate-50/80 transition-colors group"
                  >
                    {/* 1. Code */}
                    <td className="py-3 px-6 whitespace-nowrap">
                      <span className="font-mono text-[11px] font-semibold text-slate-800 bg-slate-100/80 px-2 py-0.5 rounded border border-slate-200">
                        {record.code}
                      </span>
                    </td>

                    {/* 2. Name & Size/Specs */}
                    <td className="py-3 px-6">
                      <div className="font-bold text-slate-900 text-[13px] leading-snug">
                        {record.name}
                      </div>
                      {record.subText && (
                        <div className="text-[11px] text-slate-400 font-normal leading-normal mt-0.5">
                          {record.subText}
                        </div>
                      )}
                    </td>

                    {/* 3. Type */}
                    <td className="py-3 px-6 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                          record.type === 'Items'
                            ? 'bg-emerald-50/60 text-emerald-800 border-emerald-200/60'
                            : record.type === 'Party'
                            ? 'bg-blue-50/60 text-blue-800 border-blue-200/60'
                            : record.type === 'UoM'
                            ? 'bg-amber-50/60 text-amber-800 border-amber-200/60'
                            : 'bg-purple-50/60 text-purple-800 border-purple-200/60'
                        }`}
                      >
                        {record.typeLabel}
                      </span>
                    </td>

                    {/* 4. Last Updated */}
                    <td className="py-3 px-6 whitespace-nowrap">
                      <span className="text-slate-500 font-medium">
                        {record.lastUpdated}
                      </span>
                    </td>

                    {/* 5. Status (Interactive Toggle) */}
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <button
                        onClick={() => onToggleStatus(record.id)}
                        title={`Click to mark as ${isActive ? 'Inactive' : 'Active'}`}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all cursor-pointer shadow-2xs ${
                          isActive
                            ? 'bg-emerald-50 text-[#115e38] border-emerald-200 hover:bg-emerald-100/70'
                            : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200/60'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isActive ? 'bg-[#115e38]' : 'bg-slate-400'
                          }`}
                        />
                        <span>{record.status}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Empty State */}
        {filteredRecords.length === 0 && (
          <div className="py-16 text-center px-4">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <Search className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">
              No matching records found
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              No items match your current filter "{activeTab}" or search query "{searchQuery}".
            </p>
            <button
              onClick={() => {
                setActiveTab('All');
                setSearchQuery('');
              }}
              className="mt-3 text-xs text-[#115e38] hover:underline font-semibold"
            >
              Reset filters & search
            </button>
          </div>
        )}

        {/* Table Footer */}
        <div className="px-6 py-3.5 border-t border-[#e2e8f0] bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800 font-mono">{filteredRecords.length}</span> of{' '}
            <span className="font-semibold text-slate-800 font-mono">{counts.total}</span> records
          </div>
          <div className="text-[11px] text-slate-400">
            Click status pill to toggle Active / Inactive
          </div>
        </div>
      </section>
    </div>
  );
};
