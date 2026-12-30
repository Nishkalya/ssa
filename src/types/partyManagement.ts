export type PartyType = 'Customer' | 'Vendor' | 'Both';

export type PartyStatus = 'Active' | 'Inactive';

export interface PartyRecord {
  id: string;
  code: string;
  name: string;
  partyType: PartyType;
  gstNumber?: string;
  phoneNumber?: string;
  email?: string;
  address?: string;
  parentGroup?: string;
  lastUpdated: string;
  status: PartyStatus;
  tallyGuid?: string;
  source?: 'manual' | 'tally_import';
}

export type PartyFilterTab =
  | 'All'
  | 'Customer'
  | 'Vendor'
  | 'Both'
  | 'Active'
  | 'Inactive';

export interface PartyCounts {
  total: number;
  customer: number;
  vendor: number;
  both: number;
  active: number;
  inactive: number;
}

export interface NewPartyFormData {
  partyType: PartyType;
  code: string;
  name: string;
  gstNumber?: string;
  phoneNumber?: string;
  address?: string;
}

export interface PartyValidationErrors {
  partyType?: string;
  code?: string;
  name?: string;
  gstNumber?: string;
  phoneNumber?: string;
  address?: string;
}
