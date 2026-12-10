export type MasterRecordType = 'Items' | 'Party' | 'UoM' | 'Category';

export type MasterRecordStatus = 'Active' | 'Inactive';

export interface MasterRecord {
  id: string;
  code: string;
  name: string;
  subText?: string;
  type: MasterRecordType;
  typeLabel: string;
  lastUpdated: string;
  status: MasterRecordStatus;
}

export type MasterFilterTab = 'All' | 'Items' | 'Party' | 'UoM' | 'Category';

export interface MasterCounts {
  total: number;
  active: number;
  items: number;
  party: number;
  uom: number;
  category: number;
}
