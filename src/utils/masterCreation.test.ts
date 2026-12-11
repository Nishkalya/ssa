import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_MASTER_RECORDS,
  calculateMasterCounts,
  filterMasterRecords,
  toggleRecordStatus,
  updateMasterRecord,
  deleteMasterRecord,
} from './masterCreation';
import { MasterRecord } from '../types/masterCreation';

const SAMPLE_RECORDS: MasterRecord[] = [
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
    name: 'ADHESIVE TAPE CLEAR',
    subText: 'Size: 2 INCH X 65 MTR · ROLL',
    type: 'Items',
    typeLabel: 'Items',
    lastUpdated: 'Today',
    status: 'Active',
  },
];

test('INITIAL_MASTER_RECORDS starts completely empty after permanent data wipe', () => {
  assert.equal(INITIAL_MASTER_RECORDS.length, 0);
  const counts = calculateMasterCounts(INITIAL_MASTER_RECORDS);
  assert.deepEqual(counts, {
    total: 0,
    active: 0,
    items: 0,
    party: 0,
    uom: 0,
    category: 0,
  });
});

test('Filter tabs accurately isolate record types', () => {
  const items = filterMasterRecords(SAMPLE_RECORDS, 'Items', '');
  assert.equal(items.length, 2);

  const party = filterMasterRecords(SAMPLE_RECORDS, 'Party', '');
  assert.equal(party.length, 1);

  const uom = filterMasterRecords(SAMPLE_RECORDS, 'UoM', '');
  assert.equal(uom.length, 1);

  const category = filterMasterRecords(SAMPLE_RECORDS, 'Category', '');
  assert.equal(category.length, 0);

  const all = filterMasterRecords(SAMPLE_RECORDS, 'All', '');
  assert.equal(all.length, 4);
});

test('Search filtering searches code, name, subText and type', () => {
  const codeResult = filterMasterRecords(SAMPLE_RECORDS, 'All', 'VND-001');
  assert.equal(codeResult.length, 1);
  assert.equal(codeResult[0].code, 'VND-001');

  const tapeResult = filterMasterRecords(SAMPLE_RECORDS, 'All', 'Adhesive');
  assert.equal(tapeResult.length, 2);

  const sizeResult = filterMasterRecords(SAMPLE_RECORDS, 'All', '25 MTR');
  assert.equal(sizeResult.length, 1);
});

test('Toggling status updates active counts', () => {
  const initialCounts = calculateMasterCounts(SAMPLE_RECORDS);
  assert.equal(initialCounts.active, 4);

  const updated = toggleRecordStatus(SAMPLE_RECORDS, 'itm-1');
  assert.equal(updated.find((r) => r.id === 'itm-1')?.status, 'Inactive');

  const newCounts = calculateMasterCounts(updated);
  assert.equal(newCounts.active, 3);
  assert.equal(newCounts.total, 4);

  const toggledBack = toggleRecordStatus(updated, 'itm-1');
  assert.equal(toggledBack.find((r) => r.id === 'itm-1')?.status, 'Active');
  assert.equal(calculateMasterCounts(toggledBack).active, 4);
});

test('Updating and deleting master records updates counts and contents accurately', () => {
  const updated = updateMasterRecord(SAMPLE_RECORDS, 'itm-1', {
    name: 'UPDATED TAPE',
    subText: 'Size: 2 INCH X 50 MTR · ROLL',
  });
  const target = updated.find((r) => r.id === 'itm-1');
  assert.equal(target?.name, 'UPDATED TAPE');
  assert.equal(target?.subText, 'Size: 2 INCH X 50 MTR · ROLL');

  const afterDelete = deleteMasterRecord(updated, 'itm-1');
  assert.equal(afterDelete.length, 3);
  assert.equal(afterDelete.find((r) => r.id === 'itm-1'), undefined);
  assert.equal(calculateMasterCounts(afterDelete).items, 1);
});

test('buildUnifiedMasterRecords unifies Items, Parties, UoMs, and Master Records without duplicates', async () => {
  const { buildUnifiedMasterRecords } = await import('./masterCreation');

  const unified = buildUnifiedMasterRecords({
    itemsList: [
      {
        id: 'item-1',
        code: 'ITM-01',
        name: 'Adhesive Tape',
        size: '2 INCH',
        category: 'Tapes',
        uom: 'ROLL',
        lastUpdated: 'Today',
        status: 'Active',
      },
    ],
    partyList: [
      {
        id: 'party-1',
        code: 'VND-01',
        name: 'Apex Traders',
        partyType: 'Vendor',
        gstNumber: '07AAAAA0000A1Z5',
        lastUpdated: 'Today',
        status: 'Active',
      },
    ],
    baseUnits: [
      {
        id: 'uom-base-1',
        code: 'ROLL',
        name: 'Roll',
        status: 'Active',
        lastUpdated: 'Today',
      },
    ],
    converters: [
      {
        id: 'uom-conv-1',
        code: 'BOX-ROLL',
        name: 'Box to Roll',
        baseUnit: 'ROLL',
        converterUnit: 'BOX',
        ratio: '1 BOX = 24 ROLL',
        lastUpdated: 'Today',
        status: 'Active',
      },
    ],
    masterRecords: [
      // Duplicate of ITM-01 by type+code should be deduplicated
      {
        id: 'legacy-dup',
        code: 'ITM-01',
        name: 'Adhesive Tape Legacy',
        type: 'Items',
        typeLabel: 'Items',
        lastUpdated: 'Today',
        status: 'Active',
      },
      // Category record should be kept
      {
        id: 'cat-1',
        code: 'CAT-TAPE',
        name: 'Packaging Tapes',
        type: 'Category',
        typeLabel: 'Category',
        lastUpdated: 'Today',
        status: 'Active',
      },
    ],
  });

  const counts = calculateMasterCounts(unified);
  assert.deepEqual(counts, {
    total: 5,
    active: 5,
    items: 1,
    party: 1,
    uom: 2,
    category: 1,
  });
});
