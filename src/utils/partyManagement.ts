import {
  PartyRecord,
  PartyCounts,
  PartyFilterTab,
  PartyType,
  NewPartyFormData,
  PartyValidationErrors,
} from '../types/partyManagement';

export const INITIAL_PARTIES: PartyRecord[] = [];

export function calculatePartyCounts(parties: PartyRecord[]): PartyCounts {
  const total = parties.length;
  const customer = parties.filter((p) => p.partyType === 'Customer').length;
  const vendor = parties.filter((p) => p.partyType === 'Vendor').length;
  const both = parties.filter((p) => p.partyType === 'Both').length;
  const active = parties.filter((p) => p.status === 'Active').length;
  const inactive = parties.filter((p) => p.status === 'Inactive').length;

  return {
    total,
    customer,
    vendor,
    both,
    active,
    inactive,
  };
}

export function filterParties(
  parties: PartyRecord[],
  tab: PartyFilterTab,
  search: string
): PartyRecord[] {
  let filtered = parties;

  if (tab === 'Customer' || tab === 'Vendor' || tab === 'Both') {
    filtered = filtered.filter((p) => p.partyType === tab);
  } else if (tab === 'Active') {
    filtered = filtered.filter((p) => p.status === 'Active');
  } else if (tab === 'Inactive') {
    filtered = filtered.filter((p) => p.status === 'Inactive');
  }

  const query = search.trim().toLowerCase();
  if (query) {
    filtered = filtered.filter((p) => {
      const codeMatch = p.code.toLowerCase().includes(query);
      const nameMatch = p.name.toLowerCase().includes(query);
      const typeMatch = p.partyType.toLowerCase().includes(query);
      const gstMatch = p.gstNumber ? p.gstNumber.toLowerCase().includes(query) : false;
      const phoneMatch = p.phoneNumber ? p.phoneNumber.toLowerCase().includes(query) : false;
      return codeMatch || nameMatch || typeMatch || gstMatch || phoneMatch;
    });
  }

  return filtered;
}

export function togglePartyStatus(
  parties: PartyRecord[],
  id: string
): PartyRecord[] {
  return parties.map((p) => {
    if (p.id !== id) return p;
    return {
      ...p,
      status: p.status === 'Active' ? 'Inactive' : 'Active',
      lastUpdated: 'Today',
    };
  });
}

export function validatePartyForm(data: Partial<NewPartyFormData>): PartyValidationErrors {
  const errors: PartyValidationErrors = {};

  if (!data.partyType) {
    errors.partyType = 'Please select a Party Type (Customer, Vendor, or Both).';
  }

  if (!data.code || !data.code.trim()) {
    errors.code = 'Party Code is required.';
  }

  if (!data.name || !data.name.trim()) {
    errors.name = 'Party / Business Legal Name is required.';
  } else if (data.name.trim().length < 2) {
    errors.name = 'Legal Name must be at least 2 characters.';
  }

  if (data.gstNumber && data.gstNumber.trim()) {
    const cleanGst = data.gstNumber.trim().toUpperCase();
    const gstRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
    if (cleanGst.length !== 15) {
      errors.gstNumber = 'GST Number must be exactly 15 characters.';
    } else if (!gstRegex.test(cleanGst)) {
      errors.gstNumber = 'Invalid GSTIN format (e.g. 07AAAAA0000A1Z5).';
    }
  }

  if (data.phoneNumber && data.phoneNumber.trim()) {
    const cleanPhone = data.phoneNumber.trim().replace(/\D/g, '');
    if (cleanPhone.length < 10 || cleanPhone.length > 12) {
      errors.phoneNumber = 'Enter a valid 10-digit mobile or phone number.';
    }
  }

  return errors;
}

export function createParty(
  parties: PartyRecord[],
  newParty: NewPartyFormData
): PartyRecord[] {
  const code =
    newParty.code && newParty.code.trim()
      ? newParty.code.trim().toUpperCase()
      : `VND-${String(parties.length + 1).padStart(3, '0')}`;

  const party: PartyRecord = {
    id: `pty-${Date.now()}`,
    code,
    name: newParty.name.trim(),
    partyType: newParty.partyType,
    gstNumber: newParty.gstNumber?.trim().toUpperCase(),
    phoneNumber: newParty.phoneNumber?.trim(),
    address: newParty.address?.trim(),
    lastUpdated: 'Today',
    status: 'Active',
  };

  return [party, ...parties];
}

export function updateParty(
  parties: PartyRecord[],
  id: string,
  updates: Partial<Pick<PartyRecord, 'name' | 'partyType' | 'gstNumber' | 'phoneNumber' | 'address' | 'status'>>
): PartyRecord[] {
  return parties.map((p) => {
    if (p.id !== id) return p;
    return {
      ...p,
      ...updates,
      name: updates.name !== undefined ? updates.name.trim() : p.name,
      lastUpdated: 'Today',
    };
  });
}

export function deleteParty(parties: PartyRecord[], id: string): PartyRecord[] {
  return parties.filter((p) => p.id !== id);
}

export function generateNextVendorCode(
  parties: PartyRecord[],
  reservedCodes: string[] = ['VND-001', 'VND-002']
): string {
  const existing = new Set<string>(
    [...reservedCodes, ...parties.map((p) => p.code)].map((c) => c.trim().toUpperCase())
  );

  let maxNum = 0;
  for (const code of existing) {
    const match = /^VND-(\d+)$/.exec(code);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }

  let next = maxNum + 1;
  let candidate = `VND-${String(next).padStart(3, '0')}`;
  while (existing.has(candidate)) {
    next += 1;
    candidate = `VND-${String(next).padStart(3, '0')}`;
  }
  return candidate;
}

export function buildQuickVendorParty(
  parties: PartyRecord[],
  input: NewPartyFormData
): { party?: PartyRecord; updatedParties?: PartyRecord[]; errors?: PartyValidationErrors } {
  const normalizedCode = (input.code || '').trim().toUpperCase() || generateNextVendorCode(parties);
  const normalizedName = (input.name || '').trim();
  const payload: NewPartyFormData = {
    ...input,
    partyType: input.partyType || 'Vendor',
    code: normalizedCode,
    name: normalizedName,
  };

  const errors = validatePartyForm(payload);

  if (
    !errors.code &&
    parties.some((p) => p.code.trim().toUpperCase() === normalizedCode)
  ) {
    errors.code = `Party Code ${normalizedCode} already exists.`;
  }

  if (
    !errors.name &&
    parties.some((p) => p.name.trim().toLowerCase() === normalizedName.toLowerCase())
  ) {
    errors.name = `A party named "${normalizedName}" already exists.`;
  }

  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  const updatedParties = createParty(parties, payload);
  return {
    party: updatedParties[0],
    updatedParties,
  };
}

