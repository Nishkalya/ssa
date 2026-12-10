import {
  MasterRecord,
  MasterCounts,
  MasterFilterTab,
} from '../types/masterCreation';

export const INITIAL_MASTER_RECORDS: MasterRecord[] = [
  // 4 UoM Records
  {
    id: 'uom-1',
    code: 'UOM-ROLL',
    name: 'ROLL',
    subText: 'Standard Continuous Spool / Roll',
    type: 'UoM',
    typeLabel: 'UoM',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'uom-2',
    code: 'UOM-SHEET',
    name: 'SHEET',
    subText: 'Flat Cut Caliper Sheet Spec',
    type: 'UoM',
    typeLabel: 'UoM',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'uom-3',
    code: 'UOM-PIECE',
    name: 'PIECE',
    subText: 'Discrete Unit Pack Piece',
    type: 'UoM',
    typeLabel: 'UoM',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'uom-4',
    code: 'UOM-KG',
    name: 'KILOGRAM (KG)',
    subText: 'Metric Net Weight · 1000g Basis',
    type: 'UoM',
    typeLabel: 'UoM',
    lastUpdated: 'Today',
    status: 'Active',
  },

  // 2 Party Records
  {
    id: 'vnd-1',
    code: 'VND-001',
    name: 'Apex Packaging & Boards',
    subText: 'Supplier Code: APX-992 · Raw Board & Corrugated Sheets',
    type: 'Party',
    typeLabel: 'Party · Vendor',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'vnd-2',
    code: 'VND-002',
    name: 'National Adhesives & Tapes',
    subText: 'Supplier Code: NAT-410 · Industrial Solvent & Hot Melts',
    type: 'Party',
    typeLabel: 'Party · Vendor',
    lastUpdated: 'Today',
    status: 'Active',
  },

  // 27 Items Records
  {
    id: 'itm-1',
    code: 'ITM-01',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    subText: 'Size: 1 INCH X 25 MTR · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-2',
    code: 'ITM-02',
    name: 'MUDA BOARD - PREMIUM RIGID',
    subText: 'Size: 32 X 40 INCH · 2.5 MM · SHEET',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-3',
    code: 'ITM-03',
    name: 'KRAFT LINER BOARD',
    subText: 'Size: 250 GSM · REEL 48 INCH · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-4',
    code: 'ITM-04',
    name: 'BOPP PACKAGING TAPE CLEAR',
    subText: 'Size: 2 INCH X 65 MTR · 45 MIC · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-5',
    code: 'ITM-05',
    name: 'BOPP PACKAGING TAPE BROWN',
    subText: 'Size: 2 INCH X 65 MTR · 48 MIC · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-6',
    code: 'ITM-06',
    name: 'CORRUGATED BOX 3-PLY',
    subText: 'Size: 12 X 9 X 6 INCH · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-7',
    code: 'ITM-07',
    name: 'CORRUGATED BOX 5-PLY HEAVY',
    subText: 'Size: 18 X 14 X 10 INCH · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-8',
    code: 'ITM-08',
    name: 'STRETCH FILM WRAP INDUSTRIAL',
    subText: 'Size: 500 MM X 23 MIC · 3 KG · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-9',
    code: 'ITM-09',
    name: 'BUBBLE WRAP ROLL AIR CUSHION',
    subText: 'Size: 1 MTR X 100 MTR · 10 MM BUBBLE · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-10',
    code: 'ITM-10',
    name: 'AIR CUSHION POUCH',
    subText: 'Size: 200 X 150 MM · 100/PKT · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-11',
    code: 'ITM-11',
    name: 'MAGNET - CIRCULAR DISC NEODYMIUM',
    subText: 'Size: 10 MM DIA X 2 MM THICK · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-12',
    code: 'ITM-12',
    name: 'MAGNET - RECTANGULAR STRIP',
    subText: 'Size: 25 X 10 X 3 MM · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-13',
    code: 'ITM-13',
    name: 'SELF ADHESIVE REINFORCING PAPER',
    subText: 'Size: 70 GSM · 50 MTR ROLL · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-14',
    code: 'ITM-14',
    name: 'POLY STRAPPING BAND PP',
    subText: 'Size: 12 MM X 0.6 MM · 1000 MTR · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-15',
    code: 'ITM-15',
    name: 'MANUAL METAL STRAP SEALS',
    subText: 'Size: 12 MM TIN PLATED · 1000/BOX · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-16',
    code: 'ITM-16',
    name: 'EDGE PROTECTOR CORNER ANGLE',
    subText: 'Size: 50 X 50 X 4 MM X 1 MTR · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-17',
    code: 'ITM-17',
    name: 'JELLY GLUE - BINDING GRADE',
    subText: 'Size: HOT MELT CAKE 25 KG · KG',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-18',
    code: 'ITM-18',
    name: 'PVA COLD GLUE ADHESIVE',
    subText: 'Size: GRADE D3 FAST SETTING · 50 KG DRUM · KG',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-19',
    code: 'ITM-19',
    name: 'HOT MELT GLUE STICKS',
    subText: 'Size: 11 MM DIA X 300 MM · 1 KG PKT · KG',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-20',
    code: 'ITM-20',
    name: 'SILICA GEL DESICCANT POUCH',
    subText: 'Size: 5 GRAM POUCHES · 500/PKT · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-21',
    code: 'ITM-21',
    name: 'FOAM PADDING SHEET EPE',
    subText: 'Size: 2 MM X 1 MTR X 250 MTR · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-22',
    code: 'ITM-22',
    name: 'AIR BUBBLE BAG ENVELOPE',
    subText: 'Size: 9 X 12 INCH SELF-SEAL · PIECE',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-23',
    code: 'ITM-23',
    name: 'TAMPER EVIDENT SECURITY TAPE',
    subText: 'Size: 50 MM X 50 MTR RED VOID · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-24',
    code: 'ITM-24',
    name: 'FIBERGLASS REINFORCED TAPE',
    subText: 'Size: 48 MM CROSS-WEAVE HEAVY · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-25',
    code: 'ITM-25',
    name: 'HEAT SHRINK POLY TUBE',
    subText: 'Size: 300 MM WIDTH X 30 MIC · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-26',
    code: 'ITM-26',
    name: 'GREY BOARD PAPER',
    subText: 'Size: 1200 GSM · 30 X 40 INCH · SHEET',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'itm-27',
    code: 'ITM-27',
    name: 'DUPLEX BOARD COATED',
    subText: 'Size: 300 GSM LWC · 31 X 41 INCH · SHEET',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
];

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
