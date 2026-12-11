import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateUserStats,
  validateNewUserInput,
  createNewUser,
  toggleUserLock,
  deleteUser,
  updateUser,
  filterScreens,
  INITIAL_USERS,
  ERP_MODULES,
} from './userManagement';
import { ERPUser } from '../types/erp';

test('INITIAL_USERS retains only the primary Administrator account (Vishal)', () => {
  assert.equal(INITIAL_USERS.length, 1);
  assert.equal(INITIAL_USERS[0].name, 'Vishal');
  assert.equal(INITIAL_USERS[0].role, 'Admin');
  assert.equal(INITIAL_USERS[0].status, 'Active');
  assert.equal(INITIAL_USERS[0].isCurrentUser, true);
});

test('calculateUserStats counts total, active, locked and modules accurately', () => {
  const users: ERPUser[] = [
    { id: '1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active', isCurrentUser: true },
    { id: '2', name: 'Mahesh', userId: 'Mahesh', role: 'Admin', status: 'Active', isCurrentUser: false },
  ];
  const stats = calculateUserStats(users, 14);
  assert.equal(stats.total, 2);
  assert.equal(stats.active, 2);
  assert.equal(stats.locked, 0);
  assert.equal(stats.modulesCount, 14);
});

test('validateNewUserInput enforces required fields and prevents duplicates', () => {
  const existing = [...INITIAL_USERS];

  // Missing name
  const emptyName = validateNewUserInput({ name: '', userId: 'ravi', role: 'Staff', isActive: true }, existing);
  assert.equal(emptyName.valid, false);
  assert.match(emptyName.error || '', /Full Name is required/);

  // Missing userId
  const emptyId = validateNewUserInput({ name: 'Ravi', userId: '', role: 'Staff', isActive: true }, existing);
  assert.equal(emptyId.valid, false);
  assert.match(emptyId.error || '', /User ID \/ Login ID is required/);

  // Duplicate userId
  const dup = validateNewUserInput({ name: 'Vishal 2', userId: 'vishal', role: 'Staff', isActive: true }, existing);
  assert.equal(dup.valid, false);
  assert.match(dup.error || '', /already exists/);

  // Valid input
  const valid = validateNewUserInput({ name: 'Ravi Sharma', userId: 'ravi', role: 'Staff', isActive: true }, existing);
  assert.equal(valid.valid, true);
});

test('createNewUser generates proper user object', () => {
  const newUser = createNewUser(
    { name: 'Ravi Sharma', userId: 'ravi', role: 'Staff', isActive: true },
    INITIAL_USERS
  );
  assert.equal(newUser.name, 'Ravi Sharma');
  assert.equal(newUser.userId, 'ravi');
  assert.equal(newUser.role, 'Staff');
  assert.equal(newUser.status, 'Active');
  assert.equal(newUser.isCurrentUser, false);
  assert.ok(newUser.id.startsWith('user-'));
});

test('toggleUserLock locks and unlocks non-current users', () => {
  const users: ERPUser[] = [
    { id: '1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active', isCurrentUser: true },
    { id: '2', name: 'Mahesh', userId: 'Mahesh', role: 'Admin', status: 'Active', isCurrentUser: false },
  ];

  // Lock Mahesh
  const lockedMahesh = toggleUserLock(users, '2');
  assert.equal(lockedMahesh[1].status, 'Locked');

  // Verify stats when one user is locked
  const stats = calculateUserStats(lockedMahesh);
  assert.equal(stats.total, 2);
  assert.equal(stats.active, 1);
  assert.equal(stats.locked, 1);

  // Unlock Mahesh
  const unlocked = toggleUserLock(lockedMahesh, '2');
  assert.equal(unlocked[1].status, 'Active');

  // Self cannot be locked
  const lockedSelf = toggleUserLock(users, '1');
  assert.equal(lockedSelf[0].status, 'Active');
});

test('deleteUser safely removes users but prevents self-deletion', () => {
  const users: ERPUser[] = [
    { id: '1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active', isCurrentUser: true },
    { id: '2', name: 'Mahesh', userId: 'Mahesh', role: 'Admin', status: 'Active', isCurrentUser: false },
  ];

  // Try to delete current user
  const keepSelf = deleteUser(users, '1');
  assert.equal(keepSelf.length, 2);

  // Delete Mahesh
  const deleted = deleteUser(users, '2');
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].userId, 'Vishal');
});

test('filterScreens matches screens by query', () => {
  const filtered = filterScreens(ERP_MODULES, 'inventory');
  assert.ok(filtered.length >= 2); // 'Inventory' and 'Private Cash & Inventory'
  assert.ok(filtered.some(m => m.name === 'Inventory'));

  const emptyFilter = filterScreens(ERP_MODULES, '');
  assert.equal(emptyFilter.length, 14);
});
