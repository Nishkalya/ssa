import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ITEMS,
  addItem,
  updateItem,
  deleteItem,
  calculateItemCounts,
} from './itemManagement';

test('deleteItem removes matching item and updates counts', () => {
  const initialLength = INITIAL_ITEMS.length;
  const updated = deleteItem(INITIAL_ITEMS, 'item-1');
  assert.equal(updated.length, initialLength - 1);
  assert.equal(updated.find((i) => i.id === 'item-1'), undefined);
  assert.equal(calculateItemCounts(updated).total, initialLength - 1);
});

test('addItem and updateItem work together cleanly', () => {
  const added = addItem(INITIAL_ITEMS, {
    code: 'ITM-99',
    name: 'CUSTOM STRAP',
    size: '10 MM',
    category: 'Packaging',
    uom: 'ROLL',
    status: 'Active',
  });
  assert.equal(added.length, INITIAL_ITEMS.length + 1);
  const newId = added[0].id;

  const edited = updateItem(added, newId, { name: 'CUSTOM STRAP HEAVY' });
  assert.equal(edited.find((i) => i.id === newId)?.name, 'CUSTOM STRAP HEAVY');
});
