import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedAuditTrail,
  filterAuditTrailRecords,
  generateAuditTrailCsv,
  mergeImmutableAuditLogs,
  normalizeAuditActionCategory,
} from './auditTrail';
import { createLifecycleAuditRecord } from '../types/permanentLifecycleAudit';
import { createDeletionAuditLog } from '../types/deletionAudit';

const ADMIN = { id: 'user-1', name: 'Vishal', role: 'Admin' };
const STAFF = { id: 'user-2', name: 'Priya', role: 'Manager' };

test('mergeImmutableAuditLogs is strictly append-only and never drops or overwrites prior records', () => {
  const rec1 = {
    id: 'audit-1',
    timestamp: '2026-12-10T10:00:00.000Z',
    summary: 'Original PO-101 creation',
  };
  const rec2 = {
    id: 'audit-2',
    timestamp: '2026-12-11T10:00:00.000Z',
    summary: 'Deleted PO-101',
  };

  // Attempting to pass a modified rec1 with the same ID must NOT overwrite original rec1
  const tamperedRec1 = {
    id: 'audit-1',
    timestamp: '2026-12-10T10:00:00.000Z',
    summary: 'TAMPERED',
  };

  const merged = mergeImmutableAuditLogs([rec1], [tamperedRec1, rec2]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'audit-2'); // newest first
  assert.equal(merged[1].id, 'audit-1');
  assert.equal(merged[1].summary, 'Original PO-101 creation');
});

test('buildUnifiedAuditTrail preserves deleted PO snapshot permanently and filters across all parameters', () => {
  const poSnapshot = { id: 'po-1', poNumber: 'PO-101', vendorName: 'Shree Masala', grandTotal: 10500 };

  const createdLog = {
    ...createLifecycleAuditRecord({
      action: 'CREATED',
      moduleKey: 'purchase-orders',
      moduleName: 'Purchase Orders (PO)',
      recordId: 'po-1',
      recordReference: 'PO-101',
      currentUser: STAFF,
      summary: 'Created PO-101 for Shree Masala',
      snapshot: poSnapshot,
    }),
    date: '2026-12-18',
    timestamp: '2026-12-18T09:00:00.000Z',
  };

  const paymentLog = {
    ...createLifecycleAuditRecord({
      action: 'PAYMENT_RECEIPT',
      moduleKey: 'payment',
      moduleName: 'Payment',
      recordId: 'tx-1',
      recordReference: 'BILL-001',
      currentUser: ADMIN,
      summary: 'Recorded ₹6,000 payment for BILL-001',
    }),
    date: '2026-12-19',
    timestamp: '2026-12-19T11:30:00.000Z',
  };

  const deletedLog = {
    ...createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'purchase-orders',
      moduleName: 'Purchase Orders (PO)',
      recordId: 'po-1',
      recordReference: 'PO-101',
      currentUser: ADMIN,
      summary: 'Deleted PO-101 with cascade reversal',
      snapshot: poSnapshot,
    }),
    date: '2026-12-20',
    timestamp: '2026-12-20T08:00:00.000Z',
  };

  const cascadeLog = {
    ...createLifecycleAuditRecord({
      action: 'CASCADING_REVERSAL',
      moduleKey: 'inventory',
      moduleName: 'Inventory & Purchase Receiving',
      recordId: 'po-1',
      recordReference: 'PO-101',
      currentUser: ADMIN,
      summary: 'Reversed 20 KGS Black Pepper from RCV-001',
    }),
    date: '2026-12-20',
    timestamp: '2026-12-20T08:00:01.000Z',
  };

  const legacyDeletion = {
    ...createDeletionAuditLog({
      currentUser: ADMIN,
      moduleKey: 'sale-orders',
      moduleName: 'Sale Orders (SO)',
      recordId: 'so-9',
      recordTitle: 'SO-009',
      details: 'Deleted legacy Sale Order SO-009',
    }),
    date: '2026-12-15',
    timestamp: '2026-12-15T12:00:00.000Z',
  };

  const unified = buildUnifiedAuditTrail(
    [createdLog, paymentLog, deletedLog, cascadeLog],
    [legacyDeletion]
  );

  assert.equal(unified.length, 5);
  assert.equal(normalizeAuditActionCategory('PAYMENT_RECEIPT'), 'Payment Receipt');
  assert.equal(normalizeAuditActionCategory('CASCADING_REVERSAL'), 'Cascade Reversed');

  // Preserved snapshot survives deletion
  const deletedEntry = unified.find((u) => u.action === 'DELETED' && u.recordReference === 'PO-101');
  assert.ok(deletedEntry);
  assert.equal(deletedEntry.parsedSnapshot?.poNumber, 'PO-101');
  assert.equal(deletedEntry.parsedSnapshot?.grandTotal, 10500);

  // Filter by actionCategory = 'Cascade Reversed'
  const onlyCascades = filterAuditTrailRecords(
    unified,
    { search: '', period: 'all', moduleName: 'ALL', actionCategory: 'Cascade Reversed', actorName: 'ALL' },
    new Date('2026-12-20T10:00:00.000Z')
  );
  assert.equal(onlyCascades.length, 1);
  assert.equal(onlyCascades[0].recordReference, 'PO-101');

  // Filter by actorName = 'Priya'
  const onlyPriya = filterAuditTrailRecords(
    unified,
    { search: '', period: 'all', moduleName: 'ALL', actionCategory: 'ALL', actorName: 'Priya' },
    new Date('2026-12-20T10:00:00.000Z')
  );
  assert.equal(onlyPriya.length, 1);
  assert.equal(onlyPriya[0].actionCategory, 'Created');

  // Filter by period = 'today'
  const onlyToday = filterAuditTrailRecords(
    unified,
    { search: '', period: 'today', moduleName: 'ALL', actionCategory: 'ALL', actorName: 'ALL' },
    new Date('2026-12-20T10:00:00.000Z')
  );
  assert.equal(onlyToday.length, 2);

  // CSV export includes headers, actor, action type, and preserved snapshot
  const csv = generateAuditTrailCsv(unified);
  assert.ok(csv.startsWith('Timestamp,Date,Action Type,Module,Record Reference'));
  assert.ok(csv.includes('PO-101'));
  assert.ok(csv.includes('Vishal'));
  assert.ok(csv.includes('Cascade Reversed'));
});
