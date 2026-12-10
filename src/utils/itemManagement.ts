import { ItemRecord, ItemCounts, ItemFilterTab } from '../types/itemManagement';

export const INITIAL_ITEMS: ItemRecord[] = [
  {
    id: 'item-1',
    code: 'TEST',
    name: 'Test Item',
    size: '—',
    category: '—',
    uom: '—',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-2',
    code: 'TEST3',
    name: 'Test Item 3',
    size: '—',
    category: '—',
    uom: '—',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-3',
    code: 'ITM-01',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-4',
    code: 'ITM-02',
    name: 'MUDA BOARD',
    size: '2.9 MM - 31X41 INCH',
    category: '—',
    uom: 'SHEET',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-5',
    code: 'ITM-03',
    name: 'MUDA BOARD',
    size: '2.4 MM - 31X41 INCH',
    category: '—',
    uom: 'SHEET',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-6',
    code: 'ITM-04',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-7',
    code: 'ITM-05',
    name: 'MUDA BOARD',
    size: '2.4 MM - 25X36 INCH',
    category: '—',
    uom: 'SHEET',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-8',
    code: 'ITM-06',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-9',
    code: 'ITM-07',
    name: 'MUDA BOARD',
    size: '2.4 MM - 25X36 INCH',
    category: '—',
    uom: 'SHEET',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-10',
    code: 'ITM-08',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-11',
    code: 'ITM-09',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-12',
    code: 'ITM-10',
    name: 'AIR CUSHION POUCH',
    size: '200 X 150 MM',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-13',
    code: 'ITM-11',
    name: 'MAGNET - CIRCULAR DISC NEODYMIUM',
    size: '10 MM DIA X 2 MM THICK',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-14',
    code: 'ITM-12',
    name: 'MAGNET - RECTANGULAR STRIP',
    size: '25 X 10 X 3 MM',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-15',
    code: 'ITM-13',
    name: 'SELF ADHESIVE REINFORCING PAPER',
    size: '70 GSM · 50 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-16',
    code: 'ITM-14',
    name: 'POLY STRAPPING BAND PP',
    size: '12 MM X 0.6 MM · 1000 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-17',
    code: 'ITM-15',
    name: 'MANUAL METAL STRAP SEALS',
    size: '12 MM TIN PLATED',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-18',
    code: 'ITM-16',
    name: 'EDGE PROTECTOR CORNER ANGLE',
    size: '50 X 50 X 4 MM X 1 MTR',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-19',
    code: 'ITM-17',
    name: 'JELLY GLUE - BINDING GRADE',
    size: 'HOT MELT CAKE 25 KG',
    category: '—',
    uom: 'KG',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-20',
    code: 'ITM-18',
    name: 'PVA COLD GLUE ADHESIVE',
    size: 'GRADE D3 FAST SETTING',
    category: '—',
    uom: 'KG',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-21',
    code: 'ITM-19',
    name: 'HOT MELT GLUE STICKS',
    size: '11 MM DIA X 300 MM',
    category: '—',
    uom: 'KG',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-22',
    code: 'ITM-20',
    name: 'SILICA GEL DESICCANT POUCH',
    size: '5 GRAM POUCHES',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-23',
    code: 'ITM-21',
    name: 'FOAM PADDING SHEET EPE',
    size: '2 MM X 1 MTR X 250 MTR',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-24',
    code: 'ITM-22',
    name: 'AIR BUBBLE BAG ENVELOPE',
    size: '9 X 12 INCH SELF-SEAL',
    category: '—',
    uom: 'PIECE',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-25',
    code: 'ITM-23',
    name: 'TAMPER EVIDENT SECURITY TAPE',
    size: '50 MM X 50 MTR RED VOID',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-26',
    code: 'ITM-24',
    name: 'FIBERGLASS REINFORCED TAPE',
    size: '48 MM CROSS-WEAVE HEAVY',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'item-27',
    code: 'ITM-25',
    name: 'HEAT SHRINK POLY TUBE',
    size: '300 MM WIDTH X 30 MIC',
    category: '—',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
  },
];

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
