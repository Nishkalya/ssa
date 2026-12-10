import { BaseUnit, UnitConverter, UomStatus, UomFilterTab } from '../types/uomManagement';

export const INITIAL_BASE_UNITS: BaseUnit[] = [
  { id: 'bu-1', code: 'UOM-ROLL', name: 'ROLL', status: 'Active', lastUpdated: 'Today' },
  { id: 'bu-2', code: 'UOM-SHEET', name: 'SHEET', status: 'Active', lastUpdated: 'Today' },
  { id: 'bu-3', code: 'UOM-PIECE', name: 'PIECE', status: 'Active', lastUpdated: 'Today' },
  { id: 'bu-4', code: 'UOM-KG', name: 'KILOGRAM (KG)', status: 'Active', lastUpdated: 'Today' },
];

export function calculateConverterStats(converters: UnitConverter[]) {
  const total = converters.length;
  const active = converters.filter((c) => c.status === 'Active').length;
  const inactive = converters.filter((c) => c.status === 'Inactive').length;
  return { total, active, inactive };
}

export function filterConverters(
  converters: UnitConverter[],
  tab: UomFilterTab,
  query: string
): UnitConverter[] {
  return converters.filter((c) => {
    if (tab === 'Active' && c.status !== 'Active') return false;
    if (tab === 'Inactive' && c.status !== 'Inactive') return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.baseUnit.toLowerCase().includes(q) ||
        c.converterUnit.toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export function toggleConverterStatus(
  converters: UnitConverter[],
  id: string
): UnitConverter[] {
  return converters.map((c) =>
    c.id === id
      ? {
          ...c,
          status: c.status === 'Active' ? 'Inactive' : 'Active',
          lastUpdated: 'Today',
        }
      : c
  );
}

export function toggleBaseUnitStatus(
  baseUnits: BaseUnit[],
  id: string
): BaseUnit[] {
  return baseUnits.map((b) =>
    b.id === id
      ? {
          ...b,
          status: b.status === 'Active' ? 'Inactive' : 'Active',
          lastUpdated: 'Today',
        }
      : b
  );
}

export function createBaseUnit(
  baseUnits: BaseUnit[],
  data: { code: string; name: string; status?: UomStatus }
): BaseUnit[] {
  const newUnit: BaseUnit = {
    id: `bu-${Date.now()}`,
    code: data.code.trim().toUpperCase(),
    name: data.name.trim(),
    status: data.status || 'Active',
    lastUpdated: 'Today',
  };
  return [...baseUnits, newUnit];
}

export function createConverter(
  converters: UnitConverter[],
  data: {
    code: string;
    name: string;
    baseUnit: string;
    converterUnit: string;
    baseQty?: string | number;
    converterQty?: string | number;
    status?: UomStatus;
  }
): UnitConverter[] {
  const bQty = data.baseQty ?? 1;
  const cQty = data.converterQty ?? 10;
  const newConverter: UnitConverter = {
    id: `uc-${Date.now()}`,
    code: data.code.trim().toUpperCase(),
    name: data.name.trim(),
    baseUnit: data.baseUnit,
    converterUnit: data.converterUnit,
    ratio: `${bQty} ${data.baseUnit} = ${cQty} ${data.converterUnit}`,
    lastUpdated: 'Today',
    status: data.status || 'Active',
  };
  return [...converters, newConverter];
}

export function updateBaseUnit(
  baseUnits: BaseUnit[],
  id: string,
  updates: Partial<Pick<BaseUnit, 'code' | 'name' | 'status'>>
): BaseUnit[] {
  return baseUnits.map((b) =>
    b.id === id
      ? {
          ...b,
          ...updates,
          code: updates.code !== undefined ? updates.code.trim().toUpperCase() : b.code,
          name: updates.name !== undefined ? updates.name.trim() : b.name,
          lastUpdated: 'Today',
        }
      : b
  );
}

export function deleteBaseUnit(baseUnits: BaseUnit[], id: string): BaseUnit[] {
  return baseUnits.filter((b) => b.id !== id);
}

export function updateConverter(
  converters: UnitConverter[],
  id: string,
  updates: {
    code?: string;
    name?: string;
    baseUnit?: string;
    converterUnit?: string;
    ratio?: string;
    status?: UomStatus;
  }
): UnitConverter[] {
  return converters.map((c) =>
    c.id === id
      ? {
          ...c,
          ...updates,
          code: updates.code !== undefined ? updates.code.trim().toUpperCase() : c.code,
          name: updates.name !== undefined ? updates.name.trim() : c.name,
          lastUpdated: 'Today',
        }
      : c
  );
}

export function deleteConverter(
  converters: UnitConverter[],
  id: string
): UnitConverter[] {
  return converters.filter((c) => c.id !== id);
}
