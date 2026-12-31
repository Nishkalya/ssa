import test from 'node:test';
import assert from 'node:assert/strict';
import { ERPUser } from '../types/erp';
import {
  buildLinkedUserPatch,
  buildUnlinkedUserPatch,
  findErpUserByLoginInput,
  findErpUserBySupabaseSession,
  isAdminUserForStage2,
  isEmailLike,
  isUserLinkedToSupabaseAuth,
  mapSupabaseAuthErrorMessage,
  resolveSupabaseEmailForLogin,
  shortenAuthUid,
} from './supabaseAuth';

const SAMPLE_USERS: ERPUser[] = [
  {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    authUserId: '11111111-2222-3333-4444-555555555555',
    authEmail: 'admin@example.com',
  },
  {
    id: 'user-2',
    name: 'Ramesh',
    userId: 'ramesh',
    role: 'Operator',
    status: 'Active',
  },
  {
    id: 'user-3',
    name: 'Inactive Admin',
    userId: 'oldadmin',
    role: 'Admin',
    status: 'Inactive',
  },
];

test('isEmailLike validates basic email addresses cleanly', () => {
  assert.equal(isEmailLike('admin@example.com'), true);
  assert.equal(isEmailLike('  USER@Domain.co.in '), true);
  assert.equal(isEmailLike('Vishal'), false);
  assert.equal(isEmailLike('not-an-email@'), false);
});

test('isAdminUserForStage2 allows only Active Admin accounts', () => {
  assert.equal(isAdminUserForStage2(SAMPLE_USERS[0]), true);
  assert.equal(isAdminUserForStage2(SAMPLE_USERS[1]), false);
  assert.equal(isAdminUserForStage2(SAMPLE_USERS[2]), false);
  assert.equal(isAdminUserForStage2(null), false);
});

test('findErpUserByLoginInput matches userId, linked email, or unique name', () => {
  assert.equal(findErpUserByLoginInput(SAMPLE_USERS, 'vishal')?.id, 'user-1');
  assert.equal(findErpUserByLoginInput(SAMPLE_USERS, 'ADMIN@EXAMPLE.COM')?.id, 'user-1');
  assert.equal(findErpUserByLoginInput(SAMPLE_USERS, 'Ramesh')?.id, 'user-2');
  assert.equal(findErpUserByLoginInput(SAMPLE_USERS, 'unknown'), null);
});

test('resolveSupabaseEmailForLogin maps linked username to authEmail and leaves unlinked null', () => {
  assert.equal(
    resolveSupabaseEmailForLogin('Vishal', SAMPLE_USERS[0]),
    'admin@example.com'
  );
  assert.equal(resolveSupabaseEmailForLogin('ramesh', SAMPLE_USERS[1]), null);
  assert.equal(
    resolveSupabaseEmailForLogin('typed@example.com', SAMPLE_USERS[1]),
    'typed@example.com'
  );
});

test('findErpUserBySupabaseSession prioritizes authUserId before email', () => {
  assert.equal(
    findErpUserBySupabaseSession(
      SAMPLE_USERS,
      '11111111-2222-3333-4444-555555555555',
      'other@example.com'
    )?.id,
    'user-1'
  );
  assert.equal(
    findErpUserBySupabaseSession(SAMPLE_USERS, 'unmatched-uid', 'admin@example.com')?.id,
    'user-1'
  );
  assert.equal(findErpUserBySupabaseSession(SAMPLE_USERS, 'x', 'nobody@example.com'), null);
});

test('buildLinkedUserPatch and buildUnlinkedUserPatch are non-destructive and clear cleanly', () => {
  const linked = buildLinkedUserPatch('  uid-123  ', '  Admin@Example.com  ', '2026-12-31T00:00:00.000Z');
  assert.deepEqual(linked, {
    authUserId: 'uid-123',
    authEmail: 'admin@example.com',
    authLinkedAt: '2026-12-31T00:00:00.000Z',
  });
  assert.equal(isUserLinkedToSupabaseAuth(linked), true);

  const unlinked = buildUnlinkedUserPatch();
  assert.deepEqual(unlinked, {
    authUserId: undefined,
    authEmail: undefined,
    authLinkedAt: undefined,
  });
  assert.equal(isUserLinkedToSupabaseAuth(unlinked), false);
});

test('shortenAuthUid and mapSupabaseAuthErrorMessage return clean strings', () => {
  assert.equal(shortenAuthUid('11111111-2222-3333-4444-555555555555'), '11111111...5555');
  assert.equal(shortenAuthUid('short'), 'short');
  assert.match(mapSupabaseAuthErrorMessage('Invalid login credentials'), /not found in Supabase Auth/i);
  assert.match(mapSupabaseAuthErrorMessage('Email not confirmed'), /confirmation link/i);
  assert.match(mapSupabaseAuthErrorMessage('Failed to fetch'), /existing ERP login remains available/i);
});

test('mergeHydratedRecords preserves Supabase Auth link metadata from snapshot when relational row lacks columns', async () => {
  const { mergeHydratedRecords } = await import('./supabaseMapper');
  const merged = mergeHydratedRecords<ERPUser>(
    [{ id: 'user-1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active' }],
    [
      {
        id: 'user-1',
        name: 'Vishal',
        userId: 'Vishal',
        role: 'Admin',
        status: 'Active',
        authUserId: '11111111-2222-3333-4444-555555555555',
        authEmail: 'admin@example.com',
        authLinkedAt: '2026-12-31T00:00:00.000Z',
      },
    ]
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].authUserId, '11111111-2222-3333-4444-555555555555');
  assert.equal(merged[0].authEmail, 'admin@example.com');
  assert.equal(merged[0].authLinkedAt, '2026-12-31T00:00:00.000Z');
});
