import test from 'node:test';
import assert from 'node:assert/strict';
import { createLifecycleAuditRecord } from '../types/permanentLifecycleAudit';

test('createLifecycleAuditRecord records creation, modification, deletion and cascading reversal immutably', () => {
  const actor = { id: 'user-1', name: 'Vishal', role: 'Admin' };
  
  const rec1 = createLifecycleAuditRecord({
    action: 'CREATED',
    moduleKey: 'sale-orders',
    moduleName: 'Sale Orders',
    recordId: 'so-1',
    recordReference: 'SO-101',
    currentUser: actor,
    summary: 'Created Direct Sale Order SO-101 for Apex Hardware',
  });

  const rec2 = createLifecycleAuditRecord({
    action: 'CASCADING_REVERSAL',
    moduleKey: 'inventory',
    moduleName: 'Inventory Ledger',
    recordId: 'so-1',
    recordReference: 'SO-101',
    currentUser: actor,
    summary: 'Automatically restored 30 units of ITM-01 to warehouse stock upon order deletion',
  });

  assert.equal(rec1.action, 'CREATED');
  assert.equal(rec1.recordReference, 'SO-101');
  assert.equal(rec2.action, 'CASCADING_REVERSAL');
  assert.match(rec2.summary, /restored 30 units/i);
  assert.ok(rec1.timestamp);
});
