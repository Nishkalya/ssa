import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeletionAuditLog } from '../types/deletionAudit';

test('createDeletionAuditLog generates structured permanent audit record with timestamp and actor details', () => {
  const actor = { id: 'user-1', name: 'Vishal', role: 'Admin' };
  const record = createDeletionAuditLog({
    currentUser: actor,
    moduleKey: 'sale-orders',
    moduleName: 'Sale Orders',
    recordId: 'so-123',
    recordTitle: 'SO-101',
    details: 'Deleted Sale Order SO-101 for Customer Apex',
  });

  assert.equal(record.userId, 'user-1');
  assert.equal(record.userName, 'Vishal');
  assert.equal(record.userRole, 'Admin');
  assert.equal(record.moduleKey, 'sale-orders');
  assert.equal(record.recordId, 'so-123');
  assert.equal(record.recordTitle, 'SO-101');
  assert.ok(record.timestamp);
  assert.ok(record.date);
});
