import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateUserStats,
  validateNewUserInput,
  createNewUser,
  toggleUserLock,
  deleteUser,
  filterScreens,
  INITIAL_USERS,
  ERP_MODULES,
  hashPassword,
  verifyPassword,
  getDefaultPermissionsForRole,
  canAccessModule,
  canAccessDeveloperConfig,
  getPermittedModules,
  getDefaultLandingScreen,
  authenticateErpUser,
} from './userManagement';
import { mapErpUserToRow, mapRowToErpUser } from './supabaseMapper';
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

  const emptyName = validateNewUserInput({ name: '', userId: 'ravi', role: 'Staff', isActive: true }, existing);
  assert.equal(emptyName.valid, false);
  assert.match(emptyName.error || '', /Full Name is required/);

  const emptyId = validateNewUserInput({ name: 'Ravi', userId: '', role: 'Staff', isActive: true }, existing);
  assert.equal(emptyId.valid, false);
  assert.match(emptyId.error || '', /User ID \/ Login ID is required/);

  const dup = validateNewUserInput({ name: 'Vishal 2', userId: 'vishal', role: 'Staff', isActive: true }, existing);
  assert.equal(dup.valid, false);
  assert.match(dup.error || '', /already exists/);

  const missingPwd = validateNewUserInput(
    { name: 'Ravi Sharma', userId: 'ravi', password: '', role: 'Staff', isActive: true },
    existing,
    { requirePassword: true }
  );
  assert.equal(missingPwd.valid, false);
  assert.match(missingPwd.error || '', /Password is required/);

  const valid = validateNewUserInput(
    { name: 'Ravi Sharma', userId: 'ravi', password: 'secret', role: 'Staff', isActive: true },
    existing,
    { requirePassword: true }
  );
  assert.equal(valid.valid, true);
});

test('createNewUser generates proper user object with role defaults and optional passwordHash', () => {
  const newUser = createNewUser(
    { name: 'Ravi Sharma', userId: 'ravi', passwordHash: 'pbkdf2$100000$aa$bb', role: 'Sales Executive', isActive: true },
    INITIAL_USERS
  );
  assert.equal(newUser.name, 'Ravi Sharma');
  assert.equal(newUser.userId, 'ravi');
  assert.equal(newUser.role, 'Sales Executive');
  assert.equal(newUser.status, 'Active');
  assert.equal(newUser.passwordHash, 'pbkdf2$100000$aa$bb');
  assert.equal(newUser.isCurrentUser, false);
  assert.ok(newUser.id.startsWith('user-'));
  assert.equal(canAccessModule(newUser, 'marketing-sales'), true);
  assert.equal(canAccessModule(newUser, 'user-management'), false);
});

test('toggleUserLock and deleteUser protect current acting user', () => {
  const users: ERPUser[] = [
    { id: '1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active', isCurrentUser: true },
    { id: '2', name: 'Mahesh', userId: 'Mahesh', role: 'Admin', status: 'Active', isCurrentUser: false },
  ];

  const lockedMahesh = toggleUserLock(users, '2', '1');
  assert.equal(lockedMahesh[1].status, 'Locked');

  const unlocked = toggleUserLock(lockedMahesh, '2', '1');
  assert.equal(unlocked[1].status, 'Active');

  const lockedSelf = toggleUserLock(users, '1', '1');
  assert.equal(lockedSelf[0].status, 'Active');

  const keepSelf = deleteUser(users, '1', '1');
  assert.equal(keepSelf.length, 2);

  const deleted = deleteUser(users, '2', '1');
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].userId, 'Vishal');
});

test('filterScreens matches screens by query', () => {
  const filtered = filterScreens(ERP_MODULES, 'inventory');
  assert.ok(filtered.length >= 2);
  assert.ok(filtered.some((m) => m.name === 'Inventory'));

  const emptyFilter = filterScreens(ERP_MODULES, '');
  assert.equal(emptyFilter.length, 17);
  assert.equal(emptyFilter[0].id, 'dashboard');
});

test('hashPassword and verifyPassword securely validate credentials', async () => {
  const hash = await hashPassword('ravi123');
  assert.ok(hash.startsWith('pbkdf2$100000$'));
  assert.equal(await verifyPassword('ravi123', hash), true);
  assert.equal(await verifyPassword('wrongpass', hash), false);
  assert.equal(await verifyPassword('', hash), false);
});

test('authenticateErpUser enforces status, password hash, legacy setup, and module access', async () => {
  const raviHash = await hashPassword('ravi123');
  const users: ERPUser[] = [
    {
      id: 'u-admin',
      name: 'Vishal',
      userId: 'Vishal',
      role: 'Admin',
      status: 'Active',
      // No passwordHash yet -> legacy first-time setup
    },
    {
      id: 'u-ravi',
      name: 'Ravi Sharma',
      userId: 'ravi',
      passwordHash: raviHash,
      role: 'Sales Executive',
      status: 'Active',
      permissions: {
        ...getDefaultPermissionsForRole('Sales Executive'),
        'marketing-sales': { canRead: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false },
        'sale-orders': { canRead: true, canCreate: true, canEdit: false, canDelete: false, canApprove: false },
        inventory: { canRead: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false },
        'reminder-tasks': { canRead: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false },
      },
    },
    {
      id: 'u-locked',
      name: 'Karan',
      userId: 'karan',
      passwordHash: raviHash,
      role: 'Staff',
      status: 'Locked',
    },
    {
      id: 'u-inactive',
      name: 'Neha',
      userId: 'neha',
      passwordHash: raviHash,
      role: 'Staff',
      status: 'Inactive',
    },
  ];

  // Legacy setup check
  const setupRes = await authenticateErpUser(users, 'vishal', '');
  assert.equal(setupRes.ok, false);
  if (!setupRes.ok) assert.equal(setupRes.code, 'NEEDS_PASSWORD_SETUP');

  // Wrong password
  const badPwd = await authenticateErpUser(users, 'ravi', 'nope');
  assert.equal(badPwd.ok, false);
  if (!badPwd.ok) assert.equal(badPwd.code, 'WRONG_PASSWORD');

  // Locked & Inactive
  const lockedRes = await authenticateErpUser(users, 'karan', 'ravi123');
  assert.equal(lockedRes.ok, false);
  if (!lockedRes.ok) assert.equal(lockedRes.code, 'LOCKED');

  const inactiveRes = await authenticateErpUser(users, 'neha', 'ravi123');
  assert.equal(inactiveRes.ok, false);
  if (!inactiveRes.ok) assert.equal(inactiveRes.code, 'INACTIVE');

  // Successful case-insensitive User ID login & strict module filtering
  const successRes = await authenticateErpUser(users, 'RAVI', 'ravi123');
  assert.equal(successRes.ok, true);
  if (successRes.ok) {
    const permitted = getPermittedModules(successRes.user);
    assert.deepEqual(
      permitted.map((m) => m.id),
      ['sale-orders', 'marketing-sales']
    );
    assert.equal(getDefaultLandingScreen(successRes.user), 'sale-orders');
    assert.equal(canAccessModule(successRes.user, 'user-management'), false);
    assert.equal(canAccessModule(successRes.user, 'master-creation'), false);
  }

  // Unique name fallback also resolves account accurately
  const byNameRes = await authenticateErpUser(users, 'Ravi Sharma', 'ravi123');
  assert.equal(byNameRes.ok, true);
});

test('Supabase user row mapper round-trips passwordHash, custom roles, and Inactive status cleanly', () => {
  const row = mapErpUserToRow(
    {
      id: 'u-sales',
      name: 'Ravi Sharma',
      userId: 'ravi',
      passwordHash: 'pbkdf2$100000$abcd$ef01',
      role: 'Sales Executive',
      status: 'Inactive',
      permissions: {
        'marketing-sales': { canRead: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false },
      },
    },
    '2026-12-12T00:00:00.000Z'
  );

  const hydrated = mapRowToErpUser(row);
  assert.equal(hydrated.role, 'Sales Executive');
  assert.equal(hydrated.status, 'Inactive');
  assert.equal(hydrated.passwordHash, 'pbkdf2$100000$abcd$ef01');
  assert.equal((hydrated.permissions as Record<string, unknown>).__passwordHash, undefined);
  assert.equal(hydrated.permissions?.['marketing-sales']?.canRead, true);
});

test('canAccessDeveloperConfig restricts developer/connector configuration strictly to Active Admin users', () => {
  assert.equal(canAccessDeveloperConfig(null), false);
  assert.equal(canAccessDeveloperConfig(undefined), false);

  const activeAdmin: ERPUser = {
    id: 'u-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
  };
  assert.equal(canAccessDeveloperConfig(activeAdmin), true);

  const lockedAdmin: ERPUser = { ...activeAdmin, status: 'Locked' };
  const inactiveAdmin: ERPUser = { ...activeAdmin, status: 'Inactive' };
  assert.equal(canAccessDeveloperConfig(lockedAdmin), false);
  assert.equal(canAccessDeveloperConfig(inactiveAdmin), false);

  const nonAdminRoles: ERPUser['role'][] = [
    'Manager',
    'Accountant',
    'Sales Executive',
    'Inventory Head',
    'Staff',
  ];
  for (const role of nonAdminRoles) {
    const staffUser: ERPUser = {
      id: `u-${role}`,
      name: `${role} User`,
      userId: role.toLowerCase(),
      role,
      status: 'Active',
      permissions: {
        'billing-tally': {
          canRead: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canApprove: true,
        },
        'tally-data-view': {
          canRead: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canApprove: true,
        },
      },
    };
    assert.equal(canAccessDeveloperConfig(staffUser), false, `Role ${role} must not access developer config`);
  }
});

