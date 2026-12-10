import React, { useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Pencil,
  Check,
  CheckCircle2,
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
} from '../utils/uomManagement';

interface UomManagementViewProps {
  onBackToDashboard: () => void;
}

export const UomManagementView: React.FC<UomManagementViewProps> = ({
  onBackToDashboard,
}) => {
  // Navigation mode within UoM
  // 'directory' | 'create-base-unit' | 'create-converter'
  const [viewMode, setViewMode] = useState<
    'directory' | 'create-base-unit' | 'create-converter'
  >('directory');

  // State
  const [baseUnits, setBaseUnits] = useState<BaseUnit[]>(INITIAL_BASE_UNITS);
  const [converters, setConverters] = useState<UnitConverter[]>([]);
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
                <select
                  value={firstBaseUnit}
                  onChange={(e) => setFirstBaseUnit(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                >
                  <option value="">Select base unit</option>
                  {baseUnits.map((u) => (
                    <option key={u.id} value={u.name}>
                      {u.name} ({u.code})
                    </option>
                  ))}
                  <option value="ROLL">ROLL</option>
                  <option value="SHEET">SHEET</option>
                  <option value="PIECE">PIECE</option>
                  <option value="KG">KILOGRAM (KG)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Second converter unit (Converter Unit)
                </label>
                <select
                  value={secondConverterUnit}
                  onChange={(e) => setSecondConverterUnit(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                >
                  <option value="">Select converter unit</option>
                  <option value="BOX">BOX</option>
                  <option value="MTR">METER (MTR)</option>
                  <option value="BUNDLE">BUNDLE</option>
                  <option value="CARTON">CARTON</option>
                  <option value="PACKET">PACKET</option>
                </select>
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

        <div className="flex items-center justify-between">
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            UoM Management
          </h1>

          <div className="flex items-center gap-2.5">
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
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold tracking-wider text-[11px]">
                  <th className="py-2.5 px-5 w-32">Code</th>
                  <th className="py-2.5 px-5">Name</th>
                  <th className="py-2.5 px-5 w-32">Type</th>
                  <th className="py-2.5 px-5 w-32">Last updated</th>
                  <th className="py-2.5 px-5 w-44">Status (Click to Toggle)</th>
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
                        <button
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Converters Table (Matching Image 1) */
          <div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold tracking-wider text-[11px]">
                    <th className="py-2.5 px-5 w-28">Code</th>
                    <th className="py-2.5 px-5">Name</th>
                    <th className="py-2.5 px-5 w-28">Base Unit</th>
                    <th className="py-2.5 px-5 w-28">Converter Unit</th>
                    <th className="py-2.5 px-5 w-32">Conversion Ratio</th>
                    <th className="py-2.5 px-5 w-28">Last updated</th>
                    <th className="py-2.5 px-5 w-44">Status (Click to Toggle)</th>
                    <th className="py-2.5 px-5 w-24 text-right">Actions</th>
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
                          <button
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
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors shadow-2xs">
                            <Pencil className="w-3.5 h-3.5 text-slate-600" />
                            <span>Edit</span>
                          </button>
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
        <div className="px-5 py-3 border-t border-[#e2e8f0] bg-white flex items-center justify-between text-xs text-slate-500">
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
    </div>
  );
};
