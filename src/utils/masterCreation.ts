import {
  MasterRecord,
  MasterCounts,
  MasterFilterTab,
} from '../types/masterCreation';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { BaseUnit, UnitConverter } from '../types/uomManagement';

export const INITIAL_MASTER_RECORDS: MasterRecord[] = [];

export interface UnifiedMasterInputs {
  masterRecords: MasterRecord[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  baseUnits?: BaseUnit[];
  converters?: UnitConverter[];
}

/**
 * Unifies explicit `masterRecords` (e.g. Categories or directly inserted `ssa_master_records` rows)
 * with domain-specific master tables (`ssa_items`, `ssa_parties`, Base Units, and Unit Converters)
 * so every record present in Supabase is automatically displayed and accurately counted on the
 * Master Creation Dashboard without duplicates.
 */
export function buildUnifiedMasterRecords({
  masterRecords,
  itemsList,
  partyList,
  baseUnits = [],
  converters = [],
}: UnifiedMasterInputs): MasterRecord[] {
  const unified: MasterRecord[] = [];
  const seenIds = new Set<string>();
  const seenTypeCode = new Set<string>();

  const register = (record: MasterRecord, dedupeByCode = false) => {
    const idKey = record.id ? record.id.trim() : '';
    const typeCodeKey = `${record.type}::${record.code.trim().toUpperCase()}`;
    if (idKey && seenIds.has(idKey)) return;
    if ((dedupeByCode || !idKey) && record.code.trim() && seenTypeCode.has(typeCodeKey)) return;
    if (idKey) seenIds.add(idKey);
    if (record.code.trim()) seenTypeCode.add(typeCodeKey);
    unified.push(record);
  };

  for (const item of itemsList) {
    const subParts = [
      item.size ? `Size: ${item.size}` : '',
      item.category || '',
      item.uom || '',
    ].filter((part) => part.trim() !== '');
    register({
      id: item.id,
      code: item.code,
      name: item.name,
      subText: subParts.length > 0 ? subParts.join(' · ') : undefined,
      type: 'Items',
      typeLabel: 'Items',
      lastUpdated: item.lastUpdated || 'Today',
      status: item.status,
    });
  }

  for (const party of partyList) {
    const subParts = [
      party.gstNumber ? `GST: ${party.gstNumber}` : '',
      party.phoneNumber || '',
      party.address || '',
    ].filter((part) => part.trim() !== '');
    register({
      id: party.id,
      code: party.code,
      name: party.name,
      subText: subParts.length > 0 ? subParts.join(' · ') : undefined,
      type: 'Party',
      typeLabel: `Party · ${party.partyType || 'Vendor'}`,
      lastUpdated: party.lastUpdated || 'Today',
      status: party.status,
    });
  }

  for (const unit of baseUnits) {
    register({
      id: unit.id,
      code: unit.code,
      name: unit.name,
      subText: 'Base Unit',
      type: 'UoM',
      typeLabel: 'UoM · Base Unit',
      lastUpdated: unit.lastUpdated || 'Today',
      status: unit.status,
    });
  }

  for (const conv of converters) {
    register({
      id: conv.id,
      code: conv.code,
      name: conv.name,
      subText: conv.ratio || `${conv.baseUnit} → ${conv.converterUnit}`,
      type: 'UoM',
      typeLabel: 'UoM · Converter',
      lastUpdated: conv.lastUpdated || 'Today',
      status: conv.status,
    });
  }

  for (const record of masterRecords) {
    register(record, true);
  }

  return unified;
}

export function calculateMasterCounts(records: MasterRecord[]): MasterCounts {
  const total = records.length;
  const active = records.filter((r) => r.status === 'Active').length;
  const items = records.filter((r) => r.type === 'Items').length;
  const party = records.filter((r) => r.type === 'Party').length;
  const uom = records.filter((r) => r.type === 'UoM').length;
  const category = records.filter((r) => r.type === 'Category').length;

  return {
    total,
    active,
    items,
    party,
    uom,
    category,
  };
}

export function filterMasterRecords(
  records: MasterRecord[],
  tab: MasterFilterTab,
  search: string
): MasterRecord[] {
  let filtered = records;

  // Tab filter
  if (tab !== 'All') {
    filtered = filtered.filter((r) => r.type === tab);
  }

  // Search filter
  const query = search.trim().toLowerCase();
  if (query) {
    filtered = filtered.filter((r) => {
      const codeMatch = r.code.toLowerCase().includes(query);
      const nameMatch = r.name.toLowerCase().includes(query);
      const subMatch = r.subText ? r.subText.toLowerCase().includes(query) : false;
      const typeMatch = r.typeLabel.toLowerCase().includes(query);
      return codeMatch || nameMatch || subMatch || typeMatch;
    });
  }

  return filtered;
}

export function toggleRecordStatus(
  records: MasterRecord[],
  id: string
): MasterRecord[] {
  return records.map((record) => {
    if (record.id !== id) return record;
    return {
      ...record,
      status: record.status === 'Active' ? 'Inactive' : 'Active',
      lastUpdated: 'Today',
    };
  });
}

export function updateMasterRecord(
  records: MasterRecord[],
  id: string,
  updates: Partial<Pick<MasterRecord, 'code' | 'name' | 'subText' | 'type' | 'typeLabel' | 'status'>>
): MasterRecord[] {
  return records.map((record) => {
    if (record.id !== id) return record;
    const nextType = updates.type ?? record.type;
    const nextTypeLabel =
      updates.typeLabel ??
      (updates.type && updates.type !== record.type
        ? updates.type === 'Party'
          ? 'Party · Vendor'
          : updates.type
        : record.typeLabel);
    return {
      ...record,
      ...updates,
      code: updates.code !== undefined ? updates.code.trim().toUpperCase() : record.code,
      name: updates.name !== undefined ? updates.name.trim() : record.name,
      subText: updates.subText !== undefined ? updates.subText.trim() || undefined : record.subText,
      type: nextType,
      typeLabel: nextTypeLabel,
      lastUpdated: 'Today',
    };
  });
}

export function deleteMasterRecord(
  records: MasterRecord[],
  id: string
): MasterRecord[] {
  return records.filter((record) => record.id !== id);
}
