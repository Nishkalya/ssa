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

test('Master records have exactly 33 items matching specified breakdown', () => {
  assert.equal(INITIAL_MASTER_RECORDS.length, 33);
  const counts = calculateMasterCounts(INITIAL_MASTER_RECORDS);
  assert.equal(counts.total, 33);
  assert.equal(counts.active, 33);
  assert.equal(counts.items, 27);
  assert.equal(counts.party, 2);
  assert.equal(counts.uom, 4);
  assert.equal(counts.category, 0);
});

test('Filter tabs accurately isolate record types', () => {
  const items = filterMasterRecords(INITIAL_MASTER_RECORDS, 'Items', '');
  assert.equal(items.length, 27);

  const party = filterMasterRecords(INITIAL_MASTER_RECORDS, 'Party', '');
  assert.equal(party.length, 2);

  const uom = filterMasterRecords(INITIAL_MASTER_RECORDS, 'UoM', '');
  assert.equal(uom.length, 4);

  const category = filterMasterRecords(INITIAL_MASTER_RECORDS, 'Category', '');
  assert.equal(category.length, 0);

  const all = filterMasterRecords(INITIAL_MASTER_RECORDS, 'All', '');
  assert.equal(all.length, 33);
});

test('Search filtering searches code, name, subText and type', () => {
  // Search code
  const codeResult = filterMasterRecords(INITIAL_MASTER_RECORDS, 'All', 'VND-001');
  assert.equal(codeResult.length, 1);
  assert.equal(codeResult[0].code, 'VND-001');

  // Search name
  const tapeResult = filterMasterRecords(INITIAL_MASTER_RECORDS, 'All', 'Adhesive');
  assert.ok(tapeResult.length >= 2);

  // Search size
  const sizeResult = filterMasterRecords(INITIAL_MASTER_RECORDS, 'All', '25 MTR');
  assert.ok(sizeResult.length >= 1);
});

test('Toggling status updates active counts', () => {
  const initialCounts = calculateMasterCounts(INITIAL_MASTER_RECORDS);
  assert.equal(initialCounts.active, 33);

  const updated = toggleRecordStatus(INITIAL_MASTER_RECORDS, 'itm-1');
  assert.equal(updated.find(r => r.id === 'itm-1')?.status, 'Inactive');

  const newCounts = calculateMasterCounts(updated);
  assert.equal(newCounts.active, 32);
  assert.equal(newCounts.total, 33);

  // Toggle back
  const toggledBack = toggleRecordStatus(updated, 'itm-1');
  assert.equal(toggledBack.find(r => r.id === 'itm-1')?.status, 'Active');
  assert.equal(calculateMasterCounts(toggledBack).active, 33);
});

test('Updating and deleting master records updates counts and contents accurately', () => {
  const updated = updateMasterRecord(INITIAL_MASTER_RECORDS, 'itm-1', {
    name: 'UPDATED TAPE',
    subText: 'Size: 2 INCH X 50 MTR · ROLL',
  });
  const target = updated.find((r) => r.id === 'itm-1');
  assert.equal(target?.name, 'UPDATED TAPE');
  assert.equal(target?.subText, 'Size: 2 INCH X 50 MTR · ROLL');

  const afterDelete = deleteMasterRecord(updated, 'itm-1');
  assert.equal(afterDelete.length, 32);
  assert.equal(afterDelete.find((r) => r.id === 'itm-1'), undefined);
  assert.equal(calculateMasterCounts(afterDelete).items, 26);
});
