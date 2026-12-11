import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ITEMS,
  addItem,
  updateItem,
  deleteItem,
  calculateItemCounts,
} from './itemManagement';

test('INITIAL_ITEMS starts empty and addItem, updateItem, deleteItem work cleanly', () => {
  assert.equal(INITIAL_ITEMS.length, 0);
  assert.deepEqual(calculateItemCounts(INITIAL_ITEMS), {
    total: 0,
    active: 0,
    inactive: 0,
  });

  const added = addItem(INITIAL_ITEMS, {
    code: 'ITM-99',
    name: 'CUSTOM STRAP',
    size: '10 MM',
    category: 'Packaging',
    uom: 'ROLL',
    status: 'Active',
  });
  assert.equal(added.length, 1);
  const newId = added[0].id;

  const edited = updateItem(added, newId, { name: 'CUSTOM STRAP HEAVY' });
  assert.equal(edited.find((i) => i.id === newId)?.name, 'CUSTOM STRAP HEAVY');

  const afterDelete = deleteItem(edited, newId);
  assert.equal(afterDelete.length, 0);
  assert.equal(calculateItemCounts(afterDelete).total, 0);
});
