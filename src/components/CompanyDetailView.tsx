import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { CompanyDetailFormInput, CompanyDetailProfile } from '../types/companyDetails';
import { ERP_SHORTCUT_EVENT, ErpShortcutEventDetail } from '../utils/keyboardShortcuts';
import {
  formatCompanyFullAddress,
  getActiveCompanyProfile,
  validateCompanyDetailInput,
} from '../utils/companyDetails';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface CompanyDetailViewProps {
  companies: CompanyDetailProfile[];
  currentUser: ERPUser;
  canDeleteCompany: boolean;
  onCreateCompany: (input: CompanyDetailFormInput) => void;
  onUpdateCompany: (id: string, input: CompanyDetailFormInput) => void;
  onSetDefaultCompany: (id: string) => void;
  onDeleteCompany: (id: string) => void;
}

const EMPTY_FORM: CompanyDetailFormInput = {
  companyName: '',
  tradeName: '',
  gstNumber: '',
  panNumber: '',
  phoneNumber: '',
  email: '',
  website: '',
  billingAddress: '',
  shippingAddress: '',
  city: '',
  state: '',
  stateCode: '',
  pincode: '',
  bankName: '',
  accountNumber: '',
  ifscCode: '',
  branchName: '',
  billingTerms: '',
  isDefault: true,
};

export const CompanyDetailView: React.FC<CompanyDetailViewProps> = ({
  companies,
  currentUser,
  canDeleteCompany,
  onCreateCompany,
  onUpdateCompany,
  onSetDefaultCompany,
  onDeleteCompany,
}) => {
  const canAddCompany = hasPermission(currentUser, 'company_detail.profile.add');
  const canEditCompany = hasPermission(currentUser, 'company_detail.profile.edit');
  const allowDelete = canDeleteCompany && hasPermission(currentUser, 'company_detail.profile.delete');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formState, setFormState] = useState<CompanyDetailFormInput>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CompanyDetailProfile | null>(null);

  const activeCompany = useMemo(() => getActiveCompanyProfile(companies), [companies]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) => {
      const hay = `${c.companyName} ${c.tradeName || ''} ${c.gstNumber} ${c.city} ${c.state} ${c.phoneNumber} ${c.email}`.toLowerCase();
      return hay.includes(q);
    });
  }, [companies, searchQuery]);

  const handleOpenAdd = () => {
    setEditingId(null);
    setFormError(null);
    setFormState({ ...EMPTY_FORM, isDefault: true });
    setShowForm(true);
  };

  const handleOpenEdit = (company: CompanyDetailProfile) => {
    setEditingId(company.id);
    setFormError(null);
    setFormState({
      companyName: company.companyName,
      tradeName: company.tradeName || '',
      gstNumber: company.gstNumber,
      panNumber: company.panNumber || '',
      phoneNumber: company.phoneNumber,
      email: company.email,
      website: company.website || '',
      billingAddress: company.billingAddress,
      shippingAddress: company.shippingAddress,
      city: company.city,
      state: company.state,
      stateCode: company.stateCode || '',
      pincode: company.pincode || '',
      bankName: company.bankName || '',
      accountNumber: company.accountNumber || '',
      ifscCode: company.ifscCode || '',
      branchName: company.branchName || '',
      billingTerms: company.billingTerms || '',
      isDefault: company.isDefault,
    });
    setShowForm(true);
  };

  const handleCloseForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCompanyDetailInput(formState, companies, editingId);
    if (!validation.valid) {
      setFormError(validation.error || 'Please check the company details.');
      return;
    }

    if (editingId) {
      onUpdateCompany(editingId, formState);
    } else {
      onCreateCompany(formState);
    }
    handleCloseForm();
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget || !canDeleteCompany) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    onDeleteCompany(id);
  };

  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    const onShortcut = (evt: Event) => {
      const custom = evt as CustomEvent<ErpShortcutEventDetail>;
      const action = custom.detail?.action;
      if (!action) return;

      if (action === 'escape') {
        if (deleteTarget) {
          custom.preventDefault();
          setDeleteTarget(null);
        } else if (showForm) {
          custom.preventDefault();
          handleCloseForm();
        }
      } else if ((action === 'save' || action === 'ctrl-enter') && showForm && formRef.current) {
        custom.preventDefault();
        formRef.current.requestSubmit();
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  return (
    <div className="space-y-4 w-full min-w-0" data-testid="company-detail-view">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#115e38] text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
              Company Detail
            </h1>
            <div className="text-[11px] text-slate-500 truncate">
              Active Billing &amp; PO Profile:{' '}
              <span className="font-semibold text-slate-800">{activeCompany.companyName}</span>
            </div>
          </div>
        </div>

        {canAddCompany && (
          <button
            type="button"
            data-testid="add-company-btn"
            onClick={handleOpenAdd}
            className="h-9 inline-flex items-center justify-center gap-1.5 px-3.5 bg-[#115e38] hover:bg-[#0d4d2e] text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Company Detail</span>
          </button>
        )}
      </div>

      {/* Active Billing & PO Profile Summary Strip */}
      <div
        className="grid grid-cols-1 md:grid-cols-3 gap-3"
        data-testid="active-company-summary"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Billing Company
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-[#115e38] border border-emerald-200 text-[10px] font-bold">
              <CheckCircle2 className="w-3 h-3" />
              Active
            </span>
          </div>
          <div
            className="text-sm font-bold text-slate-900 truncate"
            data-testid="active-company-name"
          >
            {activeCompany.companyName}
          </div>
          <div className="text-xs text-slate-600 font-mono">
            GSTIN: {activeCompany.gstNumber || 'Unregistered'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Billing &amp; Shipping Address
          </span>
          <div className="text-xs font-medium text-slate-800 line-clamp-2">
            {formatCompanyFullAddress(activeCompany) || '—'}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            Ship To: {activeCompany.shippingAddress || activeCompany.billingAddress || '—'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Contact &amp; Profiles
          </span>
          <div className="text-xs font-mono text-slate-800 truncate">
            {activeCompany.phoneNumber || '—'} · {activeCompany.email || '—'}
          </div>
          <div className="text-[11px] text-slate-500">
            Total Saved Profiles:{' '}
            <strong className="font-mono text-slate-800">{companies.length}</strong>
          </div>
        </div>
      </div>

      {/* Add / Edit Company Form Card */}
      {showForm && (
        <form
          ref={formRef}
          data-kb-form="true"
          onSubmit={handleSubmit}
          data-testid="company-detail-form"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {editingId ? 'Edit Company Detail' : 'Add New Company Detail'}
            </h2>
            <button
              type="button"
              onClick={handleCloseForm}
              aria-label="Close form"
              className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-4">
            {formError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            {/* Section 1: Legal & Tax Identity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Company Name (Billing Format Name) *
                </label>
                <input
                  type="text"
                  required
                  data-testid="input-company-name"
                  value={formState.companyName}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, companyName: e.target.value }))
                  }
                  placeholder="e.g. SHOBHIT ENTERPRISES PVT LTD"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Trade / Short Name
                </label>
                <input
                  type="text"
                  data-testid="input-trade-name"
                  value={formState.tradeName || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, tradeName: e.target.value }))
                  }
                  placeholder="Optional trade name"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  GSTIN / Tax ID
                </label>
                <input
                  type="text"
                  maxLength={15}
                  data-testid="input-gst-number"
                  value={formState.gstNumber}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      gstNumber: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="08AABCS1429B1Z5"
                  className="w-full h-9 px-3 text-xs font-mono uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  PAN Number
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={formState.panNumber || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      panNumber: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="AABCS1429B"
                  className="w-full h-9 px-3 text-xs font-mono uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Phone / Mobile
                </label>
                <input
                  type="text"
                  data-testid="input-phone"
                  value={formState.phoneNumber}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, phoneNumber: e.target.value }))
                  }
                  placeholder="+91 98290 00000"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  data-testid="input-email"
                  value={formState.email}
                  onChange={(e) => setFormState((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="billing@company.in"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Website
                </label>
                <input
                  type="text"
                  value={formState.website || ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, website: e.target.value }))}
                  placeholder="https://company.in"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>
            </div>

            {/* Section 2: Billing & Shipping Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Registered / Billing Address *
                </label>
                <input
                  type="text"
                  required
                  data-testid="input-billing-address"
                  value={formState.billingAddress}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, billingAddress: e.target.value }))
                  }
                  placeholder="Plot / Street / Industrial Area"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Shipping / Warehouse Address
                </label>
                <input
                  type="text"
                  data-testid="input-shipping-address"
                  value={formState.shippingAddress}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, shippingAddress: e.target.value }))
                  }
                  placeholder="Leave blank to use Billing Address"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  City
                </label>
                <input
                  type="text"
                  data-testid="input-city"
                  value={formState.city}
                  onChange={(e) => setFormState((prev) => ({ ...prev, city: e.target.value }))}
                  placeholder="Jaipur"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  State
                </label>
                <input
                  type="text"
                  data-testid="input-state"
                  value={formState.state}
                  onChange={(e) => setFormState((prev) => ({ ...prev, state: e.target.value }))}
                  placeholder="Rajasthan"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  State Code
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={formState.stateCode || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, stateCode: e.target.value }))
                  }
                  placeholder="08"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Pincode
                </label>
                <input
                  type="text"
                  maxLength={10}
                  value={formState.pincode || ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, pincode: e.target.value }))}
                  placeholder="302001"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>
            </div>

            {/* Section 3: Bank & PO Terms */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={formState.bankName || ''}
                  onChange={(e) => setFormState((prev) => ({ ...prev, bankName: e.target.value }))}
                  placeholder="HDFC Bank"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  value={formState.accountNumber || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, accountNumber: e.target.value }))
                  }
                  placeholder="50200012345678"
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  IFSC Code
                </label>
                <input
                  type="text"
                  maxLength={11}
                  value={formState.ifscCode || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({
                      ...prev,
                      ifscCode: e.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="HDFC0000123"
                  className="w-full h-9 px-3 text-xs font-mono uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Branch
                </label>
                <input
                  type="text"
                  value={formState.branchName || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, branchName: e.target.value }))
                  }
                  placeholder="MI Road, Jaipur"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Default PO / Billing Terms &amp; Notes
                </label>
                <input
                  type="text"
                  value={formState.billingTerms || ''}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, billingTerms: e.target.value }))
                  }
                  placeholder="Terms printed on Purchase Orders & Invoices"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
                />
              </div>
            </div>

            {/* Footer Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formState.isDefault}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, isDefault: e.target.checked }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-[#115e38] focus:ring-[#115e38]"
                />
                <span>Use as Active Default Company in Purchase Orders &amp; Billing Formats</span>
              </label>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCloseForm}
                  className="h-9 px-3.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="save-company-btn"
                  className="h-9 inline-flex items-center gap-1.5 px-4 bg-[#115e38] hover:bg-[#0d4d2e] text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{editingId ? 'Update Company' : 'Save Company'}</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Saved Companies Directory */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved companies..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {filteredCompanies.length} of {companies.length} company profile(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse" data-testid="company-detail-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Company Name</th>
                <th className="py-2.5 px-3">GSTIN / PAN</th>
                <th className="py-2.5 px-3">Billing &amp; Shipping Address</th>
                <th className="py-2.5 px-3">Contact</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredCompanies.map((company) => (
                <tr key={company.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-slate-900">{company.companyName}</div>
                    {company.tradeName && (
                      <div className="text-[11px] text-slate-500">{company.tradeName}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div className="text-slate-800 font-semibold">
                      {company.gstNumber || '—'}
                    </div>
                    {company.panNumber && (
                      <div className="text-slate-500">PAN: {company.panNumber}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 max-w-xs">
                    <div className="text-slate-800 truncate">
                      {formatCompanyFullAddress(company) || '—'}
                    </div>
                    {company.shippingAddress &&
                      company.shippingAddress !== company.billingAddress && (
                        <div className="text-[11px] text-slate-500 truncate">
                          Ship: {company.shippingAddress}
                        </div>
                      )}
                  </td>
                  <td className="py-2.5 px-3 text-[11px]">
                    <div className="font-mono text-slate-800">{company.phoneNumber || '—'}</div>
                    <div className="text-slate-500 truncate max-w-[160px]">
                      {company.email || '—'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {company.isDefault ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-[#115e38] border border-emerald-200 text-[11px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Active Default
                      </span>
                    ) : canEditCompany ? (
                      <button
                        type="button"
                        onClick={() => onSetDefaultCompany(company.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-emerald-50 hover:border-emerald-200 hover:text-[#115e38] text-slate-600 text-[11px] font-medium cursor-pointer"
                      >
                        <Star className="w-3 h-3" />
                        Set Active
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">Secondary</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {canEditCompany && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(company)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      {allowDelete && (
                        <button
                          type="button"
                          data-testid={`delete-company-${company.id}`}
                          onClick={() => setDeleteTarget(company)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg text-[11px] font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )}
                      {!canEditCompany && !allowDelete && (
                        <span className="text-[11px] text-slate-400">View only</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}

              {filteredCompanies.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    No company details found. Click &quot;Add Company Detail&quot; to add one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin-only Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900">Delete Company Profile?</h3>
                <p className="text-xs text-slate-600 mt-1">
                  Remove <strong className="text-slate-900">{deleteTarget.companyName}</strong> from
                  saved Company Details. This action is logged permanently in the Audit Trail.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-9 px-3.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-delete-company-btn"
                onClick={handleConfirmDelete}
                className="h-9 px-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                Delete Company
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
