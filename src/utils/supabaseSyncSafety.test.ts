import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExplicitCollectionDiff,
  formatRlsSyncHint,
  isRlsPolicyError,
  isTaskChildStoreKey,
  isSafeSupabaseUpsertPayload,
  mergeRemoteWithLocalHydration,
} from './supabaseSyncSafety';

test('computeExplicitCollectionDiff returns no-op for empty-to-empty or unchanged arrays', () => {
  const emptyDiff = computeExplicitCollectionDiff([], []);
  assert.equal(emptyDiff.shouldDelete, false);
  assert.equal(emptyDiff.shouldUpsert, false);
  assert.deepEqual(emptyDiff.removedIds, []);
  assert.deepEqual(emptyDiff.changedRecords, []);

  const items = [{ id: 'item-1', code: 'ITM-01', name: 'TAPE' }];
  const sameDiff = computeExplicitCollectionDiff(items, [{ ...items[0] }]);
  assert.equal(sameDiff.shouldDelete, false);
  assert.equal(sameDiff.shouldUpsert, false);
  assert.deepEqual(sameDiff.changedRecords, []);
  assert.deepEqual(sameDiff.removedIds, []);
});

test('computeExplicitCollectionDiff isolates ONLY added or edited rows for row-level upsert', () => {
  const existing = [
    { id: 'item-1', code: 'ITM-01', name: 'TAPE' },
    { id: 'item-2', code: 'ITM-02', name: 'BOX' },
  ];

  // Add 1 item
  const added = [...existing, { id: 'item-3', code: 'ITM-03', name: 'ROLL' }];
  const addDiff = computeExplicitCollectionDiff(existing, added);
  assert.equal(addDiff.shouldDelete, false);
  assert.equal(addDiff.shouldUpsert, true);
  assert.deepEqual(addDiff.removedIds, []);
  assert.deepEqual(
    addDiff.changedRecords.map((r) => r.id),
    ['item-3']
  );

  // Edit 1 item
  const edited = [
    existing[0],
    { id: 'item-2', code: 'ITM-02', name: 'CORRUGATED BOX' },
  ];
  const editDiff = computeExplicitCollectionDiff(existing, edited);
  assert.equal(editDiff.shouldDelete, false);
  assert.equal(editDiff.shouldUpsert, true);
  assert.deepEqual(
    editDiff.changedRecords.map((r) => r.id),
    ['item-2']
  );
});

test('computeExplicitCollectionDiff isolates ONLY explicitly deleted IDs without re-upserting remaining rows', () => {
  const existing = [
    { id: 'item-1', code: 'ITM-01', name: 'TAPE' },
    { id: 'item-2', code: 'ITM-02', name: 'BOX' },
  ];
  const remaining = [existing[0]];

  const delDiff = computeExplicitCollectionDiff(existing, remaining);
  assert.equal(delDiff.shouldDelete, true);
  assert.equal(delDiff.shouldUpsert, false);
  assert.deepEqual(delDiff.removedIds, ['item-2']);
  assert.deepEqual(delDiff.changedRecords, []);
});

test('isSafeSupabaseUpsertPayload blocks accidental empty-array overwrites by default', () => {
  assert.equal(isSafeSupabaseUpsertPayload([]), false);
  assert.equal(isSafeSupabaseUpsertPayload(null), false);
  assert.equal(isSafeSupabaseUpsertPayload(undefined), false);
  assert.equal(isSafeSupabaseUpsertPayload([{ id: '1' }]), true);
  assert.equal(isSafeSupabaseUpsertPayload([], true), true);
});

test('mergeRemoteWithLocalHydration preserves remote truth and pending pre-hydration adds', () => {
  const remote = [
    { id: 'item-1', name: 'REMOTE-1' },
    { id: 'item-2', name: 'REMOTE-2' },
  ];
  const localWithPending = [{ id: 'item-3', name: 'LOCAL-NEW' }];
  const merged = mergeRemoteWithLocalHydration(
    remote,
    localWithPending,
    new Set(['item-3'])
  );
  assert.deepEqual(
    merged.map((r) => r.id),
    ['item-3', 'item-1', 'item-2']
  );

  // When remote is empty, keep existing local records intact
  const preserved = mergeRemoteWithLocalHydration([], remote, new Set());
  assert.deepEqual(
    preserved.map((r) => r.id),
    ['item-1', 'item-2']
  );
});

test('identifies task child stores and detects RLS policy violations', () => {
  assert.equal(isTaskChildStoreKey('ssa_task_notifications'), true);
  assert.equal(isTaskChildStoreKey('ssa_task_activity_logs'), true);
  assert.equal(isTaskChildStoreKey('ssa_task_comments'), true);
  assert.equal(isTaskChildStoreKey('ssa_task_attachments'), true);
  assert.equal(isTaskChildStoreKey('ssa_tasks'), false);
  assert.equal(isTaskChildStoreKey('ssa_purchase_orders'), false);

  assert.equal(isRlsPolicyError({ code: '42501', message: 'permission denied' }), true);
  assert.equal(
    isRlsPolicyError({ message: 'new row violates row-level security policy for table "task_notifications"' }),
    true
  );
  assert.equal(isRlsPolicyError({ code: 'PGRST205', message: 'table not found' }), false);
  assert.equal(isRlsPolicyError(null), false);

  const hint = formatRlsSyncHint('task_notifications');
  assert.match(hint, /task_notifications/);
  assert.match(hint, /supabase_schema\.sql/);
});
