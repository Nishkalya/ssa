import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_BASE_UNITS,
  calculateConverterStats,
  filterConverters,
  toggleConverterStatus,
  toggleBaseUnitStatus,
  createBaseUnit,
  createConverter,
  updateBaseUnit,
  deleteBaseUnit,
  updateConverter,
  deleteConverter,
} from './uomManagement';
import { UnitConverter } from '../types/uomManagement';

test('Initial base units count is 4 and all active', () => {
  assert.equal(INITIAL_BASE_UNITS.length, 4);
  assert.equal(INITIAL_BASE_UNITS.every((b) => b.status === 'Active'), true);
  const codes = INITIAL_BASE_UNITS.map((b) => b.code);
  assert.deepEqual(codes, ['UOM-ROLL', 'UOM-SHEET', 'UOM-PIECE', 'UOM-KG']);
});

test('calculateConverterStats returns accurate counts', () => {
  const sample: UnitConverter[] = [
    {
      id: 'uc-1',
      code: 'BOX-MTR',
      name: 'Box to Meter',
      baseUnit: 'ROLL',
      converterUnit: 'BOX',
      ratio: '1 ROLL = 10 BOX',
      lastUpdated: 'Today',
      status: 'Active',
    },
    {
      id: 'uc-2',
      code: 'BOX-PCS',
      name: 'Box to Piece',
      baseUnit: 'PIECE',
      converterUnit: 'BOX',
      ratio: '1 PIECE = 50 BOX',
      lastUpdated: 'Today',
      status: 'Inactive',
    },
  ];
  const stats = calculateConverterStats(sample);
  assert.equal(stats.total, 2);
  assert.equal(stats.active, 1);
  assert.equal(stats.inactive, 1);
});

test('createBaseUnit adds new unit and normalizes code', () => {
  const updated = createBaseUnit(INITIAL_BASE_UNITS, {
    code: 'uom-box',
    name: 'Box Unit',
    status: 'Active',
  });
  assert.equal(updated.length, 5);
  const added = updated[updated.length - 1];
  assert.equal(added.code, 'UOM-BOX');
  assert.equal(added.name, 'Box Unit');
  assert.equal(added.status, 'Active');
});

test('createConverter builds proper ratio string and adds converter', () => {
  const updated = createConverter([], {
    code: 'box-mtr',
    name: 'Box to Meter',
    baseUnit: 'ROLL',
    converterUnit: 'BOX',
    baseQty: 2,
    converterQty: 20,
    status: 'Active',
  });
  assert.equal(updated.length, 1);
  assert.equal(updated[0].code, 'BOX-MTR');
  assert.equal(updated[0].ratio, '2 ROLL = 20 BOX');
});

test('toggleBaseUnitStatus toggles active and inactive', () => {
  const toggled = toggleBaseUnitStatus(INITIAL_BASE_UNITS, 'bu-1');
  const target = toggled.find((b) => b.id === 'bu-1');
  assert.equal(target?.status, 'Inactive');

  const toggledBack = toggleBaseUnitStatus(toggled, 'bu-1');
  const targetBack = toggledBack.find((b) => b.id === 'bu-1');
  assert.equal(targetBack?.status, 'Active');
});

test('updateBaseUnit and deleteBaseUnit update and remove base units', () => {
  const updated = updateBaseUnit(INITIAL_BASE_UNITS, 'bu-1', {
    code: 'uom-rl',
    name: 'ROLL SPOOL',
  });
  assert.equal(updated.find((b) => b.id === 'bu-1')?.code, 'UOM-RL');
  assert.equal(updated.find((b) => b.id === 'bu-1')?.name, 'ROLL SPOOL');

  const remaining = deleteBaseUnit(updated, 'bu-1');
  assert.equal(remaining.length, 3);
  assert.equal(remaining.find((b) => b.id === 'bu-1'), undefined);
});

test('updateConverter and deleteConverter update and remove converters', () => {
  const created = createConverter([], {
    code: 'box-mtr',
    name: 'Box to Meter',
    baseUnit: 'ROLL',
    converterUnit: 'BOX',
    baseQty: 1,
    converterQty: 10,
  });
  const id = created[0].id;
  const updated = updateConverter(created, id, {
    name: 'Updated Converter',
    ratio: '1 ROLL = 12 BOX',
  });
  assert.equal(updated[0].name, 'Updated Converter');
  assert.equal(updated[0].ratio, '1 ROLL = 12 BOX');

  const remaining = deleteConverter(updated, id);
  assert.equal(remaining.length, 0);
});
