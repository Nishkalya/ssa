export type UomStatus = 'Active' | 'Inactive';

export interface BaseUnit {
  id: string;
  code: string;
  name: string;
  status: UomStatus;
  lastUpdated: string;
}

export interface UnitConverter {
  id: string;
  code: string;
  name: string;
  baseUnit: string;
  converterUnit: string;
  ratio: string;
  lastUpdated: string;
  status: UomStatus;
}

export type UomFilterTab = 'All' | 'Active' | 'Inactive' | 'BaseUnits';
