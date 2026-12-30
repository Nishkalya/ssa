import { ItemRecord, ItemCounts, ItemFilterTab } from '../types/itemManagement';
import {
  TALLY_OFFLINE_MESSAGE,
  TallyMasterScanResponse,
  mergeTallyStockItemsByGuid,
} from './tallyMasterScanEngine';

export const INITIAL_ITEMS: ItemRecord[] = [];

export function calculateItemCounts(items: ItemRecord[]): ItemCounts {
  const total = items.length;
  const active = items.filter((i) => i.status === 'Active').length;
  const inactive = items.filter((i) => i.status === 'Inactive').length;

  return {
    total,
    active,
    inactive,
  };
}

export function filterItems(
  items: ItemRecord[],
  tab: ItemFilterTab,
  search: string
): ItemRecord[] {
  let filtered = items;

  // Filter by tab
  if (tab === 'Active') {
    filtered = filtered.filter((i) => i.status === 'Active');
  } else if (tab === 'Inactive') {
    filtered = filtered.filter((i) => i.status === 'Inactive');
  }

  // Filter by search query
  const query = search.trim().toLowerCase();
  if (query) {
    filtered = filtered.filter((i) => {
      const codeMatch = i.code.toLowerCase().includes(query);
      const nameMatch = i.name.toLowerCase().includes(query);
      const sizeMatch = i.size.toLowerCase().includes(query);
      const categoryMatch = i.category.toLowerCase().includes(query);
      const uomMatch = i.uom.toLowerCase().includes(query);
      return codeMatch || nameMatch || sizeMatch || categoryMatch || uomMatch;
    });
  }

  return filtered;
}

export function toggleItemStatus(items: ItemRecord[], id: string): ItemRecord[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    return {
      ...item,
      status: item.status === 'Active' ? 'Inactive' : 'Active',
      lastUpdated: 'Today',
    };
  });
}

export function addItem(
  items: ItemRecord[],
  newItem: Omit<ItemRecord, 'id' | 'lastUpdated'>
): ItemRecord[] {
  const item: ItemRecord = {
    ...newItem,
    id: `item-${Date.now()}`,
    lastUpdated: 'Today',
  };
  return [item, ...items];
}

export function updateItem(
  items: ItemRecord[],
  id: string,
  updates: Partial<ItemRecord>
): ItemRecord[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    return {
      ...item,
      ...updates,
      lastUpdated: 'Today',
    };
  });
}

export function deleteItem(items: ItemRecord[], id: string): ItemRecord[] {
  return items.filter((item) => item.id !== id);
}

export async function scanAndImportTallyStockItems(
  currentItems: ItemRecord[],
  onProgress?: (progress: number, statusText: string) => void
): Promise<{
  updatedItems: ItemRecord[];
  summary: { found: number; created: number; updated: number; errors: number; errorDetails: string[] };
  error?: string;
}> {
  onProgress?.(15, 'Connecting to TallyPrime server (read-only)...');
  let scanData: TallyMasterScanResponse | null = null;
  try {
    const res = await fetch('/api/tally/scan-masters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'items' }),
    });
    if (!res.ok) {
      return {
        updatedItems: currentItems,
        summary: { found: 0, created: 0, updated: 0, errors: 0, errorDetails: [] },
        error: TALLY_OFFLINE_MESSAGE,
      };
    }
    scanData = (await res.json()) as TallyMasterScanResponse;
  } catch {
    return {
      updatedItems: currentItems,
      summary: { found: 0, created: 0, updated: 0, errors: 0, errorDetails: [] },
      error: TALLY_OFFLINE_MESSAGE,
    };
  }

  if (!scanData || !scanData.ok || scanData.offline) {
    return {
      updatedItems: currentItems,
      summary: { found: 0, created: 0, updated: 0, errors: 0, errorDetails: [] },
      error: scanData?.error || TALLY_OFFLINE_MESSAGE,
    };
  }

  onProgress?.(60, `Matching ${scanData.stockItems.length} stock item(s) by Tally GUID...`);
  const merged = mergeTallyStockItemsByGuid(currentItems, scanData.stockItems || []);
  onProgress?.(100, 'Import completed successfully.');
  return {
    updatedItems: merged.nextItems,
    summary: merged.summary,
  };
}

