export type ItemStatus = 'Active' | 'Inactive';

export interface ItemRecord {
  id: string;
  code: string;
  name: string;
  size: string;
  category: string;
  uom: string;
  lastUpdated: string;
  status: ItemStatus;
  tallyGuid?: string;
  source?: 'manual' | 'tally_import';
}

export type ItemFilterTab = 'All' | 'Active' | 'Inactive';

export interface ItemCounts {
  total: number;
  active: number;
  inactive: number;
}
