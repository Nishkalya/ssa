import React, { useState, useEffect } from 'react';
import {
  Users,
  Truck,
  ArrowLeftRight,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  PartyType,
  NewPartyFormData,
  PartyValidationErrors,
} from '../types/partyManagement';
import { validatePartyForm } from '../utils/partyManagement';

interface PartyCreationFormProps {
  initialCode?: string;
  defaultType?: PartyType | null;
  onSubmit: (formData: NewPartyFormData) => void;
  onCancel: () => void;
}

export const PartyCreationForm: React.FC<PartyCreationFormProps> = ({
  initialCode = 'VND-003',
  defaultType = 'Vendor',
  onSubmit,
  onCancel,
}) => {
  const [selectedPartyType, setSelectedPartyType] = useState<PartyType | null>(
    defaultType
  );
  const [partyCode, setPartyCode] = useState(initialCode);
  const [legalName, setLegalName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [address, setAddress] = useState('');

  // Validation errors
  const [errors, setErrors] = useState<PartyValidationErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // Auto-adjust prefix when changing party type if using default code
  const handleSelectType = (type: PartyType) => {
    setSelectedPartyType(type);
    if (!partyCode || partyCode.startsWith('VND-') || partyCode.startsWith('CUS-') || partyCode.startsWith('PTY-')) {
      const num = initialCode.replace(/\D/g, '') || '003';
      if (type === 'Customer') {
        setPartyCode(`CUS-${num.padStart(3, '0')}`);
      } else if (type === 'Vendor') {
        setPartyCode(`VND-${num.padStart(3, '0')}`);
      } else {
        setPartyCode(`PTY-${num.padStart(3, '0')}`);
      }
    }
    // Clear partyType error
    if (errors.partyType) {
      setErrors((prev) => ({ ...prev, partyType: undefined }));
    }
  };

  // Dynamic validation whenever fields change if touched
  useEffect(() => {
    if (Object.keys(touched).length > 0) {
      const currentErrors = validatePartyForm({
        partyType: selectedPartyType || undefined,
        code: partyCode,
        name: legalName,
        gstNumber,
        phoneNumber,
        address,
      });
      setErrors(currentErrors);
    }
  }, [selectedPartyType, partyCode, legalName, gstNumber, phoneNumber, address, touched]);

  const handleBlur = (field: string) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Mark all as touched
    setTouched({
      partyType: true,
      code: true,
      name: true,
      gstNumber: true,
      phoneNumber: true,
      address: true,
    });

    const validationErrors = validatePartyForm({
      partyType: selectedPartyType || undefined,
      code: partyCode,
      name: legalName,
      gstNumber,
      phoneNumber,
      address,
    });

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    if (!selectedPartyType) return;

    onSubmit({
      partyType: selectedPartyType,
      code: partyCode.trim().toUpperCase(),
      name: legalName.trim(),
      gstNumber: gstNumber.trim().toUpperCase() || undefined,
      phoneNumber: phoneNumber.trim() || undefined,
      address: address.trim() || undefined,
    });
  };

  return (
    <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 sm:p-8 shadow-xs">
      {/* Title */}
      <h2 className="text-base sm:text-lg font-bold text-slate-900 mb-6">
        Step 1: Select Party Type
      </h2>

      {/* 3 Interactive Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        {/* 1. Customer */}
        <div
          onClick={() => handleSelectType('Customer')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer flex items-start gap-4 ${
            selectedPartyType === 'Customer'
              ? 'border-[#115e38] bg-emerald-50/20 ring-1 ring-[#115e38]/30 shadow-xs'
              : 'border-[#e2e8f0] bg-white hover:border-[#115e38]/50 hover:shadow-xs'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#115e38] border border-emerald-200/60 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Customer</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Buyer or client you sell products and services to.
            </p>
          </div>
        </div>

        {/* 2. Vendor */}
        <div
          onClick={() => handleSelectType('Vendor')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer flex items-start gap-4 ${
            selectedPartyType === 'Vendor'
              ? 'border-[#115e38] bg-emerald-50/20 ring-1 ring-[#115e38]/30 shadow-xs'
              : 'border-[#e2e8f0] bg-white hover:border-[#115e38]/50 hover:shadow-xs'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#115e38] border border-emerald-200/60 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Vendor</h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Supplier you send Purchase Orders (PO) to.
            </p>
          </div>
        </div>

        {/* 3. Both (Customer & Vendor) */}
        <div
          onClick={() => handleSelectType('Both')}
          className={`p-5 rounded-2xl border transition-all cursor-pointer flex items-start gap-4 ${
            selectedPartyType === 'Both'
              ? 'border-[#115e38] bg-emerald-50/20 ring-1 ring-[#115e38]/30 shadow-xs'
              : 'border-[#e2e8f0] bg-white hover:border-[#115e38]/50 hover:shadow-xs'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#115e38] border border-emerald-200/60 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Both (Customer & Vendor)
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Acts as both a Customer and a Vendor across Sales and Procurement.
            </p>
          </div>
        </div>
      </div>

      {errors.partyType && touched.partyType && (
        <div className="mb-4 text-xs text-red-600 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errors.partyType}</span>
        </div>
      )}

      {/* Dotted Prompt / Selection Box */}
      <div
        onClick={() => {
          if (!selectedPartyType) handleSelectType('Vendor');
        }}
        className={`border-2 border-dashed rounded-2xl p-5 text-center transition-colors cursor-pointer mb-6 ${
          selectedPartyType
            ? 'border-[#115e38] bg-emerald-50/20 text-[#115e38]'
            : 'border-slate-300 bg-slate-50/40 text-slate-500 hover:bg-slate-50'
        }`}
      >
        {selectedPartyType ? (
          <div className="text-xs font-semibold">
            Selected Party Type:{' '}
            <span className="font-bold underline uppercase">
              {selectedPartyType === 'Both' ? 'BOTH (CUSTOMER & VENDOR)' : selectedPartyType}
            </span>{' '}
            · Click below to enter details
          </div>
        ) : (
          <div className="text-xs text-slate-500">
            Drag & drop <strong className="text-slate-800">Customer</strong>,{' '}
            <strong className="text-slate-800">Vendor</strong>, or{' '}
            <strong className="text-slate-800">Both</strong> here, or click any option above.
          </div>
        )}
      </div>

      {/* Comprehensive Input Form */}
      {selectedPartyType && (
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {/* Row 1: Party Code & Legal Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Party Code <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={partyCode}
                onChange={(e) => setPartyCode(e.target.value)}
                onBlur={() => handleBlur('code')}
                className={`w-full px-3.5 py-2.5 text-xs bg-white border rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-1 ${
                  errors.code && touched.code
                    ? 'border-red-300 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                    : 'border-[#e2e8f0] focus:ring-[#115e38] focus:border-[#115e38]'
                }`}
                placeholder="e.g. VND-003"
              />
              {errors.code && touched.code && (
                <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.code}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Party / Business Legal Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                onBlur={() => handleBlur('name')}
                placeholder="e.g. Apex Packaging & Boards"
                className={`w-full px-3.5 py-2.5 text-xs bg-white border rounded-xl text-slate-900 focus:outline-none focus:ring-1 ${
                  errors.name && touched.name
                    ? 'border-red-300 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                    : 'border-[#e2e8f0] focus:ring-[#115e38] focus:border-[#115e38]'
                }`}
              />
              {errors.name && touched.name && (
                <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.name}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: GST Number & Phone Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                GST Number
              </label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                onBlur={() => handleBlur('gstNumber')}
                placeholder="e.g. 07AAAAA0000A1Z5 (15 characters)"
                maxLength={15}
                className={`w-full px-3.5 py-2.5 text-xs bg-white border rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-1 ${
                  errors.gstNumber && touched.gstNumber
                    ? 'border-red-300 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                    : 'border-[#e2e8f0] focus:ring-[#115e38] focus:border-[#115e38]'
                }`}
              />
              {errors.gstNumber && touched.gstNumber ? (
                <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.gstNumber}
                </p>
              ) : (
                <p className="text-[10px] text-slate-400 mt-1">
                  Standard 15-character Goods & Services Tax Identification Number
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Phone Number
              </label>
              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                onBlur={() => handleBlur('phoneNumber')}
                placeholder="e.g. 9811023456"
                className={`w-full px-3.5 py-2.5 text-xs bg-white border rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-1 ${
                  errors.phoneNumber && touched.phoneNumber
                    ? 'border-red-300 focus:ring-red-500 focus:border-red-500 bg-red-50/10'
                    : 'border-[#e2e8f0] focus:ring-[#115e38] focus:border-[#115e38]'
                }`}
              />
              {errors.phoneNumber && touched.phoneNumber && (
                <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {errors.phoneNumber}
                </p>
              )}
            </div>
          </div>

          {/* Row 3: Registered Business Address */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Address
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onBlur={() => handleBlur('address')}
              placeholder="e.g. Plot 42, Industrial Area, Phase II, New Delhi"
              className="w-full px-3.5 py-2 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-3">
            <button
              type="button"
              onClick={onCancel}
              className="px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-6 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                Create {selectedPartyType === 'Both' ? 'Party' : selectedPartyType}
              </span>
            </button>
          </div>
        </form>
      )}

      {!selectedPartyType && (
        <div className="flex items-center justify-end pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
};
