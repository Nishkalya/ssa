import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PICKER_RENDER_LIMIT,
  filterPickerOptions,
  getNextActiveIndex,
  getVisibleOptionSlice,
  normalizePickerText,
  type SearchablePickerOption,
} from './searchablePicker';

const SAMPLE_ITEMS: SearchablePickerOption[] = [
  { value: 'SKU-0001', label: 'Turmeric Powder 100g', code: 'SKU-0001', group: 'Spices' },
  { value: 'SKU-0002', label: 'Red Chilli Powder 200g', code: 'SKU-0002', group: 'Spices' },
  { value: 'SKU-0010', label: 'Coriander Seeds 500g', code: 'SKU-0010', group: 'Whole Grains' },
  { value: 'SKU-0025', label: 'Corrugated Box 12x10', code: 'SKU-0025', group: 'Packaging' },
];

test('normalizePickerText trims, lowercases, and collapses extra spaces', () => {
  assert.equal(normalizePickerText('   SKU-0001   Turmeric  '), 'sku-0001 turmeric');
});

test('filterPickerOptions matches by name, code, and group ignoring case and extra spaces', () => {
  // Match by code with extra spaces and lowercase
  assert.deepEqual(
    filterPickerOptions(SAMPLE_ITEMS, '  sku-0001  ').map((o) => o.value),
    ['SKU-0001']
  );

  // Match by code without hyphen
  assert.deepEqual(
    filterPickerOptions(SAMPLE_ITEMS, 'sku 0001').map((o) => o.value),
    ['SKU-0001']
  );

  // Match by compact code
  assert.deepEqual(
    filterPickerOptions(SAMPLE_ITEMS, 'sku0002').map((o) => o.value),
    ['SKU-0002']
  );

  // Match by group
  assert.deepEqual(
    filterPickerOptions(SAMPLE_ITEMS, '  WHOLE   grains ').map((o) => o.value),
    ['SKU-0010']
  );

  // Multi-token across name + group
  assert.deepEqual(
    filterPickerOptions(SAMPLE_ITEMS, 'powder   spices').map((o) => o.value),
    ['SKU-0001', 'SKU-0002']
  );

  // No match returns empty array
  assert.deepEqual(filterPickerOptions(SAMPLE_ITEMS, 'zzzz-nonexistent'), []);
});

test('getVisibleOptionSlice caps DOM rendering on large 441-item catalogs', () => {
  const bigList = Array.from({ length: 441 }, (_, i) => ({
    value: `SKU-${String(i + 1).padStart(4, '0')}`,
    label: `Item ${i + 1}`,
    code: `SKU-${String(i + 1).padStart(4, '0')}`,
    group: 'General',
  }));

  const initial = getVisibleOptionSlice(bigList, DEFAULT_PICKER_RENDER_LIMIT);
  assert.equal(initial.visible.length, DEFAULT_PICKER_RENDER_LIMIT);
  assert.ok(initial.visible.length >= 8);
  assert.ok(initial.visible.length < 441);
  assert.equal(initial.hasMore, true);
  assert.equal(initial.remaining, 441 - DEFAULT_PICKER_RENDER_LIMIT);
});

test('getNextActiveIndex moves cleanly with wrap-around', () => {
  assert.equal(getNextActiveIndex(-1, 1, 5), 0);
  assert.equal(getNextActiveIndex(-1, -1, 5), 4);
  assert.equal(getNextActiveIndex(0, 1, 5), 1);
  assert.equal(getNextActiveIndex(4, 1, 5), 0);
  assert.equal(getNextActiveIndex(0, -1, 5), 4);
  assert.equal(getNextActiveIndex(0, 1, 0), -1);
});
