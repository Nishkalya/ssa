import { CompanyDetailFormInput, CompanyDetailProfile } from '../types/companyDetails';

export const COMPANY_DETAILS_STORAGE_KEY = 'ssa_company_details';

export const DEFAULT_COMPANY_PROFILES: CompanyDetailProfile[] = [
  {
    id: 'company-default-1',
    companyName: 'SHOBHIT SALES AGENCIES',
    tradeName: 'Shobhit Enterprises',
    gstNumber: '08AABCS1429B1Z5',
    panNumber: 'AABCS1429B',
    phoneNumber: '+91 98290 00000',
    email: 'accounts@shobhitsales.in',
    website: '',
    billingAddress: 'Main Warehouse, Jaipur Distribution Hub',
    shippingAddress: 'Main Warehouse, Jaipur Distribution Hub',
    city: 'Jaipur',
    state: 'Rajasthan',
    stateCode: '08',
    pincode: '302001',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    branchName: '',
    billingTerms:
      'Mention PO Number on challan and tax invoice. Goods subject to quality & weight verification at Purchase Receiving.',
    isDefault: true,
    createdBy: 'Admin',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function validateCompanyDetailInput(
  input: CompanyDetailFormInput,
  existing: CompanyDetailProfile[],
  editingId?: string | null
): { valid: boolean; error?: string } {
  const name = input.companyName.trim();
  if (!name) {
    return { valid: false, error: 'Company Name (Billing Format Name) is required.' };
  }
  if (name.length < 2) {
    return { valid: false, error: 'Company Name must be at least 2 characters.' };
  }

  const dup = existing.some(
    (c) => c.id !== editingId && c.companyName.trim().toLowerCase() === name.toLowerCase()
  );
  if (dup) {
    return { valid: false, error: `Company "${name}" already exists.` };
  }

  const gst = input.gstNumber.trim().toUpperCase();
  if (gst && !/^[0-9A-Z]{15}$/.test(gst)) {
    return {
      valid: false,
      error: 'GSTIN must be 15 alphanumeric characters (or leave blank if unregistered).',
    };
  }

  if (!input.billingAddress.trim()) {
    return { valid: false, error: 'Billing Address is required.' };
  }

  return { valid: true };
}

export function createCompanyDetailRecord(
  input: CompanyDetailFormInput,
  existing: CompanyDetailProfile[],
  actorName: string
): { companies: CompanyDetailProfile[]; created: CompanyDetailProfile } {
  const nowIso = new Date().toISOString();
  const makeDefault = input.isDefault || existing.length === 0;
  const billingAddress = input.billingAddress.trim();
  const shippingAddress = input.shippingAddress.trim() || billingAddress;

  const created: CompanyDetailProfile = {
    id: `company-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    companyName: input.companyName.trim(),
    tradeName: input.tradeName?.trim() || undefined,
    gstNumber: input.gstNumber.trim().toUpperCase(),
    panNumber: input.panNumber?.trim().toUpperCase() || undefined,
    phoneNumber: input.phoneNumber.trim(),
    email: input.email.trim(),
    website: input.website?.trim() || undefined,
    billingAddress,
    shippingAddress,
    city: input.city.trim(),
    state: input.state.trim(),
    stateCode: input.stateCode?.trim() || undefined,
    pincode: input.pincode?.trim() || undefined,
    bankName: input.bankName?.trim() || undefined,
    accountNumber: input.accountNumber?.trim() || undefined,
    ifscCode: input.ifscCode?.trim().toUpperCase() || undefined,
    branchName: input.branchName?.trim() || undefined,
    billingTerms: input.billingTerms?.trim() || undefined,
    isDefault: makeDefault,
    createdBy: actorName,
    createdAt: nowIso,
    updatedBy: actorName,
    updatedAt: nowIso,
  };

  const base = makeDefault
    ? existing.map((c) => ({ ...c, isDefault: false }))
    : [...existing];

  return {
    companies: [created, ...base],
    created,
  };
}

export function updateCompanyDetailRecord(
  existing: CompanyDetailProfile[],
  targetId: string,
  input: CompanyDetailFormInput,
  actorName: string
): { companies: CompanyDetailProfile[]; updated: CompanyDetailProfile | null } {
  const found = existing.find((c) => c.id === targetId);
  if (!found) return { companies: existing, updated: null };

  const nowIso = new Date().toISOString();
  const billingAddress = input.billingAddress.trim();
  const shippingAddress = input.shippingAddress.trim() || billingAddress;
  const shouldBeDefault = input.isDefault || (found.isDefault && existing.length === 1);

  let updatedRecord: CompanyDetailProfile | null = null;
  let next = existing.map((c) => {
    if (c.id === targetId) {
      updatedRecord = {
        ...c,
        companyName: input.companyName.trim(),
        tradeName: input.tradeName?.trim() || undefined,
        gstNumber: input.gstNumber.trim().toUpperCase(),
        panNumber: input.panNumber?.trim().toUpperCase() || undefined,
        phoneNumber: input.phoneNumber.trim(),
        email: input.email.trim(),
        website: input.website?.trim() || undefined,
        billingAddress,
        shippingAddress,
        city: input.city.trim(),
        state: input.state.trim(),
        stateCode: input.stateCode?.trim() || undefined,
        pincode: input.pincode?.trim() || undefined,
        bankName: input.bankName?.trim() || undefined,
        accountNumber: input.accountNumber?.trim() || undefined,
        ifscCode: input.ifscCode?.trim().toUpperCase() || undefined,
        branchName: input.branchName?.trim() || undefined,
        billingTerms: input.billingTerms?.trim() || undefined,
        isDefault: shouldBeDefault,
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      return updatedRecord;
    }
    return shouldBeDefault ? { ...c, isDefault: false } : c;
  });

  // Guarantee at least one default company remains if any exist
  if (next.length > 0 && !next.some((c) => c.isDefault)) {
    next = next.map((c, idx) => (idx === 0 ? { ...c, isDefault: true } : c));
  }

  return { companies: next, updated: updatedRecord };
}

export function setDefaultCompanyProfile(
  existing: CompanyDetailProfile[],
  targetId: string,
  actorName: string
): CompanyDetailProfile[] {
  if (!existing.some((c) => c.id === targetId)) return existing;
  const nowIso = new Date().toISOString();
  return existing.map((c) => ({
    ...c,
    isDefault: c.id === targetId,
    ...(c.id === targetId ? { updatedBy: actorName, updatedAt: nowIso } : {}),
  }));
}

export function deleteCompanyDetailRecord(
  existing: CompanyDetailProfile[],
  targetId: string
): { companies: CompanyDetailProfile[]; deleted: CompanyDetailProfile | null } {
  const deleted = existing.find((c) => c.id === targetId) || null;
  if (!deleted) return { companies: existing, deleted: null };

  let remaining = existing.filter((c) => c.id !== targetId);
  if (remaining.length > 0 && !remaining.some((c) => c.isDefault)) {
    remaining = remaining.map((c, idx) => (idx === 0 ? { ...c, isDefault: true } : c));
  }
  return { companies: remaining, deleted };
}

export function getActiveCompanyProfile(
  companies: CompanyDetailProfile[] | null | undefined,
  preferredCompanyId?: string
): CompanyDetailProfile {
  const list = Array.isArray(companies) ? companies : [];
  if (preferredCompanyId) {
    const matched = list.find((c) => c.id === preferredCompanyId);
    if (matched) return matched;
  }
  const active = list.find((c) => c.isDefault) || list[0];
  return active || DEFAULT_COMPANY_PROFILES[0];
}

export function formatCompanyFullAddress(company: CompanyDetailProfile): string {
  const parts = [
    company.billingAddress,
    company.city,
    company.state ? `${company.state}${company.stateCode ? ` (${company.stateCode})` : ''}` : '',
    company.pincode,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}
