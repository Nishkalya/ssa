import React, { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Pencil,
  Trash2,
  AlertTriangle,
  Check,
} from 'lucide-react';
import {
  BaseUnit,
  UnitConverter,
  UomFilterTab,
  UomStatus,
} from '../types/uomManagement';
import {
  INITIAL_BASE_UNITS,
  createBaseUnit,
  createConverter,
  toggleBaseUnitStatus,
  toggleConverterStatus,
  updateBaseUnit,
  deleteBaseUnit,
  updateConverter,
  deleteConverter,
} from '../utils/uomManagement';
import { SearchablePicker } from './SearchablePicker';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface UomManagementViewProps {
  currentUser?: ERPUser | null;
  baseUnits?: BaseUnit[];
  converters?: UnitConverter[];
  onUpdateBaseUnits?: (units: BaseUnit[]) => void;
  onUpdateConverters?: (converters: UnitConverter[]) => void;
  onBackToDashboard: () => void;
  onNotify?: (message: string) => void;
}

export const UomManagementView: React.FC<UomManagementViewProps> = ({
  currentUser,
  baseUnits: controlledBaseUnits,
  converters: controlledConverters,
  onUpdateBaseUnits,
  onUpdateConverters,
  onBackToDashboard,
  onNotify,
}) => {
  const canAddUom = !currentUser || hasPermission(currentUser, 'master_creation.uom.add');
  const canEditUom = !currentUser || hasPermission(currentUser, 'master_creation.uom.edit');
  const canDeleteUom = !currentUser || hasPermission(currentUser, 'master_creation.uom.delete');
  // Navigation mode within UoM
  // 'directory' | 'create-base-unit' | 'create-converter'
  const [viewMode, setViewMode] = useState<
    'directory' | 'create-base-unit' | 'create-converter'
  >('directory');

  // State (controlled when lifted into App.tsx for Supabase/localStorage persistence)
  const [internalBaseUnits, setInternalBaseUnits] = useState<BaseUnit[]>(INITIAL_BASE_UNITS);
  const [internalConverters, setInternalConverters] = useState<UnitConverter[]>([]);

  const baseUnits = controlledBaseUnits ?? internalBaseUnits;
  const converters = controlledConverters ?? internalConverters;

  const setBaseUnits = (next: BaseUnit[]) => {
    if (onUpdateBaseUnits) {
      onUpdateBaseUnits(next);
    } else {
      setInternalBaseUnits(next);
    }
  };

  const setConverters = (next: UnitConverter[]) => {
    if (onUpdateConverters) {
      onUpdateConverters(next);
    } else {
      setInternalConverters(next);
    }
  };

  const [activeTab, setActiveTab] = useState<UomFilterTab>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Form: Create Base Unit
  const [baseCode, setBaseCode] = useState('');
  const [baseName, setBaseName] = useState('');
  const [baseStatus, setBaseStatus] = useState<UomStatus>('Active');
  const [baseFormError, setBaseFormError] = useState('');

  // Form: Create Converter
  const [converterName, setConverterName] = useState('');
  const [converterCode, setConverterCode] = useState('');
  const [firstBaseUnit, setFirstBaseUnit] = useState('');
  const [secondConverterUnit, setSecondConverterUnit] = useState('');
  const [baseQty, setBaseQty] = useState('1');
  const [converterQty, setConverterQty] = useState('10');
  const [converterStatus, setConverterStatus] = useState<UomStatus>('Active');
  const [converterFormError, setConverterFormError] = useState('');

  // Edit & Delete Modal States
  const [editingBaseUnit, setEditingBaseUnit] = useState<BaseUnit | null>(null);
  const [editBaseCode, setEditBaseCode] = useState('');
  const [editBaseName, setEditBaseName] = useState('');
  const [editBaseStatus, setEditBaseStatus] = useState<UomStatus>('Active');

  const [editingConverter, setEditingConverter] = useState<UnitConverter | null>(null);
  const [editConvCode, setEditConvCode] = useState('');
  const [editConvName, setEditConvName] = useState('');
  const [editConvRatio, setEditConvRatio] = useState('');
  const [editConvStatus, setEditConvStatus] = useState<UomStatus>('Active');

  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'base'; item: BaseUnit }
    | { kind: 'converter'; item: UnitConverter }
    | null
  >(null);

  // Active / Inactive counts for converters
  const activeConverters = converters.filter((c) => c.status === 'Active').length;
  const inactiveConverters = converters.filter((c) => c.status === 'Inactive').length;

  // Filtered converters
  const filteredConverters = converters.filter((c) => {
    if (activeTab === 'Active' && c.status !== 'Active') return false;
    if (activeTab === 'Inactive' && c.status !== 'Inactive') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.baseUnit.toLowerCase().includes(q) ||
        c.converterUnit.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Handle Create Base Unit
  const handleSaveBaseUnit = (addAnother: boolean = false) => {
    if (!baseCode.trim() || !baseName.trim()) {
      setBaseFormError('Please fill both Code and Name fields.');
      return;
    }
    setBaseFormError('');
    const updated = createBaseUnit(baseUnits, {
      code: baseCode,
      name: baseName,
      status: baseStatus,
    });
    setBaseUnits(updated);

    if (addAnother) {
      setBaseCode('');
      setBaseName('');
    } else {
      setBaseCode('');
      setBaseName('');
      setViewMode('directory');
      setActiveTab('BaseUnits');
    }
  };

  // Handle Create Unit Converter
  const handleSaveConverter = (addAnother: boolean = false) => {
    if (!converterName.trim()) {
      setConverterFormError('Please fill out this field: Converter Name.');
      return;
    }
    if (!converterCode.trim()) {
      setConverterFormError('Please fill out this field: UoM Code / Symbol.');
      return;
    }
    if (!firstBaseUnit) {
      setConverterFormError('Please select a base unit.');
      return;
    }
    if (!secondConverterUnit) {
      setConverterFormError('Please select a converter unit.');
      return;
    }
    setConverterFormError('');

    const updated = createConverter(converters, {
      code: converterCode,
      name: converterName,
      baseUnit: firstBaseUnit,
      converterUnit: secondConverterUnit,
      baseQty,
      converterQty,
      status: converterStatus,
    });
    setConverters(updated);

    if (addAnother) {
      setConverterName('');
      setConverterCode('');
      setFirstBaseUnit('');
      setSecondConverterUnit('');
    } else {
      setConverterName('');
      setConverterCode('');
      setViewMode('directory');
      setActiveTab('All');
    }
  };

  const handleToggleConverterStatus = (id: string) => {
    setConverters(toggleConverterStatus(converters, id));
  };

  const handleToggleBaseUnitStatus = (id: string) => {
    setBaseUnits(toggleBaseUnitStatus(baseUnits, id));
  };

  const handleOpenEditBaseUnit = (unit: BaseUnit) => {
    setEditingBaseUnit(unit);
    setEditBaseCode(unit.code);
    setEditBaseName(unit.name);
    setEditBaseStatus(unit.status);
  };

  const handleSaveEditBaseUnit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBaseUnit || !editBaseCode.trim() || !editBaseName.trim()) return;
    setBaseUnits(
      updateBaseUnit(baseUnits, editingBaseUnit.id, {
        code: editBaseCode,
        name: editBaseName,
        status: editBaseStatus,
      })
    );
    onNotify?.(`Updated base unit ${editBaseCode.trim().toUpperCase()} (${editBaseName.trim()}).`);
    setEditingBaseUnit(null);
  };

  const handleOpenEditConverter = (conv: UnitConverter) => {
    setEditingConverter(conv);
    setEditConvCode(conv.code);
    setEditConvName(conv.name);
    setEditConvRatio(conv.ratio);
    setEditConvStatus(conv.status);
  };

  const handleSaveEditConverter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingConverter || !editConvCode.trim() || !editConvName.trim()) return;
    setConverters(
      updateConverter(converters, editingConverter.id, {
        code: editConvCode,
        name: editConvName,
        ratio: editConvRatio.trim() || editingConverter.ratio,
        status: editConvStatus,
      })
    );
    onNotify?.(`Updated converter ${editConvCode.trim().toUpperCase()} (${editConvName.trim()}).`);
    setEditingConverter(null);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'base') {
      setBaseUnits(deleteBaseUnit(baseUnits, deleteTarget.item.id));
      onNotify?.(`Deleted base unit ${deleteTarget.item.code} (${deleteTarget.item.name}).`);
    } else {
      setConverters(deleteConverter(converters, deleteTarget.item.id));
      onNotify?.(`Deleted converter ${deleteTarget.item.code} (${deleteTarget.item.name}).`);
    }
    setDeleteTarget(null);
  };

  // SCREEN 2: Create New Base Unit (Matching Image 2)
  if (viewMode === 'create-base-unit') {
    return (
      <div className="space-y-6">
        <div>
          <button
            onClick={() => setViewMode('directory')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors font-medium mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to UoM Directory</span>
          </button>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Create New Base Unit
          </h1>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 sm:p-8 shadow-xs">
          {baseFormError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl">
              {baseFormError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Code
              </label>
              <input
                type="text"
                value={baseCode}
                onChange={(e) => setBaseCode(e.target.value)}
                placeholder="e.g. KG, PCS, MTR"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Name
              </label>
              <input
                type="text"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
                placeholder="e.g. Kilogram, Piece, Meter"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Status
              </label>
              <select
                value={baseStatus}
                onChange={(e) => setBaseStatus(e.target.value as UomStatus)}
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <hr className="border-[#e2e8f0] my-6" />

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setViewMode('directory')}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSaveBaseUnit(true)}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save & Add Another</span>
            </button>
            <button
              type="button"
              onClick={() => handleSaveBaseUnit(false)}
              className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Create Base Unit</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 3: Create New Unit Converter (Matching Image 3)
  if (viewMode === 'create-converter') {
    return (
      <div className="space-y-6">
        <div>
          <button
            onClick={() => setViewMode('directory')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 transition-colors font-medium mb-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to UoM Directory</span>
          </button>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Create New Unit Converter
          </h1>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 sm:p-8 shadow-xs">
          {converterFormError && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
              <span className="bg-slate-900 text-white px-2 py-0.5 rounded text-[11px] font-mono">
                Notice
              </span>
              <span>{converterFormError}</span>
            </div>
          )}

          <div className="space-y-5">
            {/* Row 1 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  What is your converter name (Converter Name)
                </label>
                <input
                  type="text"
                  value={converterName}
                  onChange={(e) => setConverterName(e.target.value)}
                  placeholder="e.g. Box to Meter Converter"
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  UoM Code / Symbol
                </label>
                <input
                  type="text"
                  value={converterCode}
                  onChange={(e) => setConverterCode(e.target.value)}
                  placeholder="e.g. BOX-MTR"
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>
            </div>

            {/* Row 2 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  First base unit (Base Unit)
                </label>
                <SearchablePicker
                  value={firstBaseUnit}
                  onChange={(val) => setFirstBaseUnit(val)}
                  options={[
                    ...baseUnits.map((u) => ({
                      value: u.name,
                      label: u.name,
                      code: u.code,
                      group: 'Base Unit',
                    })),
                    ...['ROLL', 'SHEET', 'PIECE', 'KG']
                      .filter((n) => !baseUnits.some((u) => u.name === n))
                      .map((n) => ({
                        value: n,
                        label: n === 'KG' ? 'KILOGRAM (KG)' : n,
                        group: 'Standard',
                      })),
                  ]}
                  emptyOptionLabel="Select base unit"
                  placeholder="Select base unit"
                  searchPlaceholder="Search unit by name or code..."
                  headerLabel="Select Base Unit"
                  allowClear
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Second converter unit (Converter Unit)
                </label>
                <SearchablePicker
                  value={secondConverterUnit}
                  onChange={(val) => setSecondConverterUnit(val)}
                  options={[
                    { value: 'BOX', label: 'BOX', group: 'Converter' },
                    { value: 'MTR', label: 'METER (MTR)', code: 'MTR', group: 'Converter' },
                    { value: 'BUNDLE', label: 'BUNDLE', group: 'Converter' },
                    { value: 'CARTON', label: 'CARTON', group: 'Converter' },
                    { value: 'PACKET', label: 'PACKET', group: 'Converter' },
                  ]}
                  emptyOptionLabel="Select converter unit"
                  placeholder="Select converter unit"
                  searchPlaceholder="Search converter unit..."
                  headerLabel="Select Converter Unit"
                  allowClear
                />
              </div>
            </div>

            {/* Row 3 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Define number first: Base Qty
                </label>
                <input
                  type="number"
                  value={baseQty}
                  onChange={(e) => setBaseQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Converter Qty
                </label>
                <input
                  type="number"
                  value={converterQty}
                  onChange={(e) => setConverterQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Status
                </label>
                <select
                  value={converterStatus}
                  onChange={(e) => setConverterStatus(e.target.value as UomStatus)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
          </div>

          <hr className="border-[#e2e8f0] my-6" />

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setViewMode('directory')}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSaveConverter(true)}
              className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save & Add Another</span>
            </button>
            <button
              type="button"
              onClick={() => handleSaveConverter(false)}
              className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Create Converter</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // SCREEN 1: UoM Directory (Matching Image 1)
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
            UoM Management
          </h1>

          {canAddUom && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => setViewMode('create-base-unit')}
                className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-slate-600" />
                <span>Add Base Unit</span>
              </button>

              <button
                onClick={() => setViewMode('create-converter')}
                className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Unit Converter</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Directory Card */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
        {/* Header with Title, Tabs, and Search */}
        <div className="p-4 sm:p-5 pb-3 border-b border-[#e2e8f0] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
              UoM Directory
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
                All ({converters.length})
              </button>

              <button
                onClick={() => setActiveTab('Active')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Active'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Active ({activeConverters})
              </button>

              <button
                onClick={() => setActiveTab('Inactive')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'Inactive'
                    ? 'bg-slate-100 text-slate-900 border border-slate-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Inactive ({inactiveConverters})
              </button>

              <button
                onClick={() => setActiveTab('BaseUnits')}
                className={`px-3 py-1 rounded-full text-xs transition-all cursor-pointer ${
                  activeTab === 'BaseUnits'
                    ? 'bg-emerald-50 text-[#115e38] border border-emerald-300 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 border border-transparent font-medium'
                }`}
              >
                Base Units ({baseUnits.length})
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
              placeholder="Search converters by code, name or..."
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

        {/* If ActiveTab is BaseUnits */}
        {activeTab === 'BaseUnits' ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[680px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold tracking-wider text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 w-32 whitespace-nowrap">Code</th>
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Name</th>
                  <th className="py-2.5 px-4 sm:px-5 w-32 whitespace-nowrap">Type</th>
                  <th className="py-2.5 px-4 sm:px-5 w-32 whitespace-nowrap">Last updated</th>
                  <th className="py-2.5 px-4 sm:px-5 w-44 whitespace-nowrap">Status (Click to Toggle)</th>
                  <th className="py-2.5 px-4 sm:px-5 w-44 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {baseUnits.map((unit) => {
                  const isActive = unit.status === 'Active';
                  return (
                    <tr key={unit.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 font-mono text-xs text-slate-700">
                        {unit.code}
                      </td>
                      <td className="py-3 px-5 font-bold text-slate-900 text-xs">
                        {unit.name}
                      </td>
                      <td className="py-3 px-5 text-slate-500">
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200/60">
                          Base Unit
                        </span>
                      </td>
                      <td className="py-3 px-5 text-slate-500">{unit.lastUpdated}</td>
                      <td className="py-3 px-5">
                        {canEditUom ? (
                          <button
                            type="button"
                            onClick={() => handleToggleBaseUnitStatus(unit.id)}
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
                            <span>{unit.status}</span>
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
                            <span>{unit.status}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEditUom && (
                            <button
                              type="button"
                              onClick={() => handleOpenEditBaseUnit(unit)}
                              aria-label={`Edit ${unit.code} ${unit.name}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-slate-600" />
                              <span>Edit</span>
                            </button>
                          )}
                          {canDeleteUom && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ kind: 'base', item: unit })}
                              aria-label={`Delete ${unit.code} ${unit.name}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 text-xs font-medium hover:bg-rose-100/80 transition-colors shadow-2xs cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                              <span>Delete</span>
                            </button>
                          )}
                          {!canEditUom && !canDeleteUom && (
                            <span className="text-[11px] text-slate-400">View only</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {baseUnits.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500">
                No base units found.
              </div>
            )}
          </div>
        ) : (
          /* Converters Table (Matching Image 1) */
          <div>
            <div className="overflow-x-auto w-full">
              <table className="w-full min-w-[840px] text-xs text-left">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Code</th>
                    <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Name</th>
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Base Unit</th>
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Converter Unit</th>
                    <th className="py-2.5 px-4 sm:px-5 w-32 whitespace-nowrap">Conversion Ratio</th>
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Last updated</th>
                    <th className="py-2.5 px-4 sm:px-5 w-44 whitespace-nowrap">Status (Click to Toggle)</th>
                    <th className="py-2.5 px-4 sm:px-5 w-44 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredConverters.map((c) => {
                    const isActive = c.status === 'Active';
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-5 font-mono text-xs text-slate-700">
                          {c.code}
                        </td>
                        <td className="py-3 px-5 font-bold text-slate-900 text-xs">
                          {c.name}
                        </td>
                        <td className="py-3 px-5 text-slate-600">{c.baseUnit}</td>
                        <td className="py-3 px-5 text-slate-600">{c.converterUnit}</td>
                        <td className="py-3 px-5 font-mono text-[11px] text-slate-700">
                          {c.ratio}
                        </td>
                        <td className="py-3 px-5 text-slate-500">{c.lastUpdated}</td>
                        <td className="py-3 px-5">
                          {canEditUom ? (
                            <button
                              type="button"
                              onClick={() => handleToggleConverterStatus(c.id)}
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
                              <span>{c.status}</span>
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
                              <span>{c.status}</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canEditUom && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditConverter(c)}
                                aria-label={`Edit ${c.code} ${c.name}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-slate-600" />
                                <span>Edit</span>
                              </button>
                            )}
                            {canDeleteUom && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'converter', item: c })}
                                aria-label={`Delete ${c.code} ${c.name}`}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 text-xs font-medium hover:bg-rose-100/80 transition-colors shadow-2xs cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                <span>Delete</span>
                              </button>
                            )}
                            {!canEditUom && !canDeleteUom && (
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

            {/* Empty State matching Image 1: No unit converters found. */}
            {filteredConverters.length === 0 && (
              <div className="py-16 text-center text-xs text-slate-500">
                No unit converters found.
              </div>
            )}
          </div>
        )}

        {/* Table Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#e2e8f0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            {activeTab === 'BaseUnits' ? (
              <>
                Showing <span className="font-semibold text-slate-800">{baseUnits.length}</span> of{' '}
                <span className="font-semibold text-slate-800">{baseUnits.length}</span> base units
              </>
            ) : (
              <>
                Showing <span className="font-semibold text-slate-800">{filteredConverters.length}</span> of{' '}
                <span className="font-semibold text-slate-800">{converters.length}</span> converters
              </>
            )}
          </div>
          <div className="font-mono text-slate-500">
            {activeTab === 'BaseUnits' ? (
              <span className="text-[#115e38] font-semibold">{baseUnits.filter(b => b.status === 'Active').length} active</span>
            ) : (
              <>
                <span className="text-[#115e38] font-semibold">{activeConverters} active</span> ·{' '}
                <span>{inactiveConverters} inactive</span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Edit Base Unit Modal */}
      {editingBaseUnit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-base-unit-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <h3 id="edit-base-unit-title" className="text-sm font-bold text-slate-900">
                Edit Base Unit: {editingBaseUnit.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBaseUnit(null)}
                aria-label="Close edit base unit modal"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditBaseUnit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Code</label>
                <input
                  type="text"
                  value={editBaseCode}
                  onChange={(e) => setEditBaseCode(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Name</label>
                <input
                  type="text"
                  value={editBaseName}
                  onChange={(e) => setEditBaseName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                <select
                  value={editBaseStatus}
                  onChange={(e) => setEditBaseStatus(e.target.value as UomStatus)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingBaseUnit(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Unit Converter Modal */}
      {editingConverter && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-converter-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <h3 id="edit-converter-title" className="text-sm font-bold text-slate-900">
                Edit Converter: {editingConverter.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingConverter(null)}
                aria-label="Close edit converter modal"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditConverter} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Code</label>
                <input
                  type="text"
                  value={editConvCode}
                  onChange={(e) => setEditConvCode(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Name</label>
                <input
                  type="text"
                  value={editConvName}
                  onChange={(e) => setEditConvName(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Conversion Ratio</label>
                <input
                  type="text"
                  value={editConvRatio}
                  onChange={(e) => setEditConvRatio(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl font-mono text-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Status</label>
                <select
                  value={editConvStatus}
                  onChange={(e) => setEditConvStatus(e.target.value as UomStatus)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditingConverter(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete UoM Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-uom-title"
        >
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-rose-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 id="delete-uom-title" className="text-sm font-bold text-slate-900">
                  Delete {deleteTarget.kind === 'base' ? 'Base Unit' : 'Unit Converter'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                aria-label="Close delete UoM modal"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-white/80 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to delete{' '}
                <span className="font-bold text-slate-900">{deleteTarget.item.name}</span>{' '}
                (<span className="font-mono font-semibold text-slate-800">{deleteTarget.item.code}</span>)?
                This action cannot be undone.
              </p>
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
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
