import { ERPUser, ERPModule, UserStats, UserRole } from '../types/erp';

export const ERP_MODULES: ERPModule[] = [
  { id: 'dashboard', name: 'Executive Dashboard', iconName: 'LayoutDashboard', description: 'Live sales, purchases, stock alerts & payables overview' },
  { id: 'master-creation', name: 'Master Creation', iconName: 'Database', description: 'Ledgers, items, tax units & master tables' },
  { id: 'company-detail', name: 'Company Detail', iconName: 'Building2', description: 'Billing company profile, GSTIN, address & PO format header' },
  { id: 'inventory', name: 'Inventory', iconName: 'Boxes', description: 'Stock ledger, batch tracking & warehouse counts' },
  { id: 'purchase-orders', name: 'Purchase Orders (PO)', iconName: 'ClipboardList', description: 'Supplier purchase requisitions and approvals' },
  { id: 'purchase-receiving', name: 'Purchase Receiving', iconName: 'ArrowDownToLine', description: 'GRN, inward goods receipt & inspection notes' },
  { id: 'sale-orders', name: 'Sale Orders (SO)', iconName: 'ReceiptText', description: 'Client quotes, order confirmations & dispatch' },
  { id: 'payment', name: 'Payment', iconName: 'Wallet', description: 'Vendor settlements, receipts & voucher clearing' },
  { id: 'billing-tally', name: 'Billing & Punch to Tally', iconName: 'Send', description: 'Automated invoice sync & direct Tally XML export' },
  { id: 'tally-data-view', name: 'Tally Data View', iconName: 'Server', description: 'Live & historical TallyPrime ledgers, bills, stock & cost centers' },
  { id: 'sales-order-sync', name: 'Sales Order Sync', iconName: 'ArrowLeftRight', description: 'Two-way Sales Order sync with TallyPrime, conflicts & dry-run preview' },
  { id: 'admin-configuration', name: 'Admin Configuration', iconName: 'SlidersHorizontal', description: 'Admin-only Tally connection, sync schedule, numbering, SMTP, users & health' },
  { id: 'debit-credit-notes', name: 'Debit & Credit Notes', iconName: 'Scale', description: 'Rate differentials, returns & fiscal reconciliations' },
  { id: 'report', name: 'Report', iconName: 'BarChart3', description: 'Financial summaries, GST reports & P&L analytics' },
  { id: 'reminder-tasks', name: 'Reminder Tasks', iconName: 'CalendarCheck', description: 'Due collections, stock reorder alerts & follow-ups' },
  { id: 'private-cash-inventory', name: 'Private Cash & Inventory', iconName: 'Banknote', description: 'Discretionary petty cash ledger and physical assets' },
  { id: 'user-management', name: 'User Management', iconName: 'ShieldCheck', description: 'Staff credentials, roles & module privileges' },
  { id: 'marketing-sales', name: 'Marketing Sales', iconName: 'Users', description: 'Field sales executive pipelines & dealer visits' },
  { id: 'marketing-sales-admin', name: 'Marketing Sales Admin', iconName: 'ShieldAlert', description: 'Target allocation, commission slabs & route maps' },
];

export type ModulePermissionFlags = {
  canRead: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canApprove: boolean;
};

export type UserPermissionsMap = Record<string, ModulePermissionFlags>;

const FULL_PERMS: ModulePermissionFlags = {
  canRead: true,
  canCreate: true,
  canEdit: true,
  canDelete: true,
  canApprove: true,
};

const NO_PERMS: ModulePermissionFlags = {
  canRead: false,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canApprove: false,
};

const READ_ONLY_PERMS: ModulePermissionFlags = {
  canRead: true,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canApprove: false,
};

const OPS_PERMS: ModulePermissionFlags = {
  canRead: true,
  canCreate: true,
  canEdit: true,
  canDelete: false,
  canApprove: false,
};

const APPROVER_OPS_PERMS: ModulePermissionFlags = {
  canRead: true,
  canCreate: true,
  canEdit: true,
  canDelete: false,
  canApprove: true,
};

/**
 * Builds an explicit 14-module permission map tailored to an ERP role.
 * Admins receive full permissions across all modules; other roles receive scoped defaults
 * that can be further customized per-user in User Management.
 */
export function getDefaultPermissionsForRole(role: UserRole): UserPermissionsMap {
  const perms: UserPermissionsMap = {};

  for (const mod of ERP_MODULES) {
    if (role === 'Admin') {
      perms[mod.id] = { ...FULL_PERMS };
      continue;
    }

    // Admin Configuration is strictly inaccessible to every non-Admin role
    if (mod.id === 'admin-configuration') {
      perms[mod.id] = { ...NO_PERMS };
      continue;
    }

    if (role === 'Operator') {
      if (mod.id === 'user-management' || mod.id === 'private-cash-inventory' || mod.id === 'marketing-sales-admin') {
        perms[mod.id] = { ...NO_PERMS };
      } else {
        perms[mod.id] = { ...OPS_PERMS };
      }
      continue;
    }

    if (role === 'Viewer') {
      if (mod.id === 'user-management' || mod.id === 'private-cash-inventory' || mod.id === 'marketing-sales-admin') {
        perms[mod.id] = { ...NO_PERMS };
      } else {
        perms[mod.id] = { ...READ_ONLY_PERMS };
      }
      continue;
    }

    if (role === 'Manager') {
      if (mod.id === 'user-management' || mod.id === 'private-cash-inventory') {
        perms[mod.id] = { ...NO_PERMS };
      } else {
        perms[mod.id] = { ...APPROVER_OPS_PERMS };
      }
      continue;
    }

    if (role === 'Accountant') {
      if (
        mod.id === 'payment' ||
        mod.id === 'billing-tally' ||
        mod.id === 'debit-credit-notes' ||
        mod.id === 'report'
      ) {
        perms[mod.id] = { ...APPROVER_OPS_PERMS };
      } else if (
        mod.id === 'dashboard' ||
        mod.id === 'tally-data-view' ||
        mod.id === 'company-detail' ||
        mod.id === 'master-creation' ||
        mod.id === 'purchase-orders' ||
        mod.id === 'purchase-receiving' ||
        mod.id === 'sale-orders'
      ) {
        perms[mod.id] = { ...READ_ONLY_PERMS };
      } else if (mod.id === 'reminder-tasks') {
        perms[mod.id] = { ...OPS_PERMS };
      } else {
        perms[mod.id] = { ...NO_PERMS };
      }
      continue;
    }

    if (role === 'Sales Executive') {
      if (mod.id === 'marketing-sales' || mod.id === 'sale-orders' || mod.id === 'reminder-tasks') {
        perms[mod.id] = { ...OPS_PERMS };
      } else if (mod.id === 'inventory') {
        perms[mod.id] = { ...READ_ONLY_PERMS };
      } else {
        perms[mod.id] = { ...NO_PERMS };
      }
      continue;
    }

    if (role === 'Inventory Head') {
      if (
        mod.id === 'inventory' ||
        mod.id === 'purchase-receiving' ||
        mod.id === 'purchase-orders' ||
        mod.id === 'master-creation'
      ) {
        perms[mod.id] = { ...APPROVER_OPS_PERMS };
      } else if (mod.id === 'sale-orders' || mod.id === 'reminder-tasks') {
        perms[mod.id] = { ...OPS_PERMS };
      } else if (mod.id === 'dashboard' || mod.id === 'report') {
        perms[mod.id] = { ...READ_ONLY_PERMS };
      } else {
        perms[mod.id] = { ...NO_PERMS };
      }
      continue;
    }

    // Staff (default minimal scoped workspace)
    if (mod.id === 'master-creation' || mod.id === 'inventory') {
      perms[mod.id] = { ...READ_ONLY_PERMS };
    } else if (mod.id === 'sale-orders' || mod.id === 'reminder-tasks') {
      perms[mod.id] = { ...OPS_PERMS };
    } else {
      perms[mod.id] = { ...NO_PERMS };
    }
  }

  return perms;
}

export function getUserModulePermissions(
  user: ERPUser | null | undefined,
  moduleId: string
): ModulePermissionFlags {
  if (!user || user.status !== 'Active') {
    return { ...NO_PERMS };
  }
  if (moduleId === 'admin-configuration' && !canAccessDeveloperConfig(user)) {
    return { ...NO_PERMS };
  }
  const explicit = user.permissions?.[moduleId];
  if (explicit) {
    return {
      canRead: Boolean(explicit.canRead),
      canCreate: Boolean(explicit.canCreate),
      canEdit: Boolean(explicit.canEdit),
      canDelete: Boolean(explicit.canDelete),
      canApprove: Boolean(explicit.canApprove),
    };
  }
  const roleDefaults = getDefaultPermissionsForRole(user.role);
  return roleDefaults[moduleId] ? { ...roleDefaults[moduleId] } : { ...NO_PERMS };
}

export function canAccessModule(user: ERPUser | null | undefined, moduleId: string): boolean {
  if (!user || user.status !== 'Active') return false;
  if (moduleId === 'admin-configuration' && !canAccessDeveloperConfig(user)) return false;
  return getUserModulePermissions(user, moduleId).canRead;
}

export type EffectiveErpRole = 'Admin' | 'Operator' | 'Viewer';

export function resolveEffectiveErpRole(
  user: { role?: string | null; status?: string | null } | null | undefined
): EffectiveErpRole {
  if (!user) return 'Viewer';
  const r = String(user.role || '').trim().toLowerCase();
  if (r === 'admin') return 'Admin';
  if (r === 'viewer') return 'Viewer';
  return 'Operator';
}

/**
 * Strictly restricts developer/connector configuration settings (e.g., TallyPrime XML
 * proxy, gateway endpoints, and Cloud ERP connector setup) to Active Admin users only.
 * Non-admin roles (Manager, Accountant, Sales Executive, Inventory Head, Staff) are
 * denied regardless of module-level permissions on Billing & Punch to Tally.
 */
export function canAccessDeveloperConfig(
  user: { role?: string | null; status?: string | null } | null | undefined
): boolean {
  if (!user) return false;
  if (user.status !== undefined && user.status !== null && user.status !== 'Active') return false;
  return String(user.role || '').trim().toLowerCase() === 'admin';
}

export function getPermittedModules(
  user: ERPUser | null | undefined,
  modules: ERPModule[] = ERP_MODULES
): ERPModule[] {
  if (!user || user.status !== 'Active') return [];
  return modules.filter((mod) => canAccessModule(user, mod.id));
}

export function getDefaultLandingScreen(user: ERPUser | null | undefined): string {
  const permitted = getPermittedModules(user, ERP_MODULES);
  if (permitted.length === 0) return '';
  if (permitted.some((m) => m.id === 'dashboard')) return 'dashboard';
  if (permitted.some((m) => m.id === 'master-creation')) return 'master-creation';
  return permitted[0].id;
}

export const INITIAL_USERS: ERPUser[] = [
  {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
    createdAt: '2024-01-15',
    permissions: getDefaultPermissionsForRole('Admin'),
  },
];

export function calculateUserStats(users: ERPUser[], modulesCount: number = ERP_MODULES.length): UserStats {
  const total = users.length;
  const active = users.filter((u) => u.status === 'Active').length;
  const locked = users.filter((u) => u.status === 'Locked').length;

  return {
    total,
    active,
    locked,
    modulesCount,
  };
}

export interface NewUserInput {
  name: string;
  userId: string;
  password?: string;
  passwordHash?: string;
  role: UserRole;
  isActive: boolean;
}

export function validateNewUserInput(
  input: NewUserInput,
  existingUsers: ERPUser[],
  options?: { requirePassword?: boolean }
): { valid: boolean; error?: string } {
  if (!input.name || input.name.trim().length === 0) {
    return { valid: false, error: 'Full Name is required' };
  }
  if (!input.userId || input.userId.trim().length === 0) {
    return { valid: false, error: 'User ID / Login ID is required' };
  }

  const cleanUserId = input.userId.trim().toLowerCase();
  const duplicate = existingUsers.some((u) => u.userId.toLowerCase() === cleanUserId);
  if (duplicate) {
    return { valid: false, error: `User ID "${input.userId}" already exists` };
  }

  if (options?.requirePassword) {
    if (!input.password || input.password.trim().length === 0) {
      return { valid: false, error: 'Password is required for new user login' };
    }
    if (input.password.length < 3) {
      return { valid: false, error: 'Password must be at least 3 characters' };
    }
  } else if (input.password !== undefined && input.password.length > 0 && input.password.length < 3) {
    return { valid: false, error: 'Password must be at least 3 characters' };
  }

  return { valid: true };
}

export function createNewUser(input: NewUserInput, _existingUsers: ERPUser[]): ERPUser {
  const newUser: ERPUser = {
    id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    userId: input.userId.trim(),
    ...(input.passwordHash ? { passwordHash: input.passwordHash } : {}),
    role: input.role,
    status: input.isActive ? 'Active' : 'Inactive',
    isCurrentUser: false,
    createdAt: new Date().toISOString().split('T')[0],
    permissions: getDefaultPermissionsForRole(input.role),
  };

  return newUser;
}

export function toggleUserLock(
  users: ERPUser[],
  targetUserId: string,
  actingUserId?: string
): ERPUser[] {
  return users.map((user) => {
    if (user.id !== targetUserId && user.userId !== targetUserId) return user;
    if (actingUserId ? user.id === actingUserId || user.userId === actingUserId : user.isCurrentUser) {
      return user; // Cannot lock oneself
    }
    const newStatus = user.status === 'Locked' ? 'Active' : 'Locked';
    return {
      ...user,
      status: newStatus,
    };
  });
}

export function deleteUser(
  users: ERPUser[],
  targetUserId: string,
  actingUserId?: string
): ERPUser[] {
  return users.filter((user) => {
    if (actingUserId ? user.id === actingUserId || user.userId === actingUserId : user.isCurrentUser) {
      return true; // Protect current logged-in user
    }
    return user.id !== targetUserId && user.userId !== targetUserId;
  });
}

export function updateUser(
  users: ERPUser[],
  targetUserId: string,
  updates: Partial<Omit<ERPUser, 'id' | 'isCurrentUser'>>
): ERPUser[] {
  return users.map((user) => {
    if (user.id !== targetUserId && user.userId !== targetUserId) return user;
    return {
      ...user,
      ...updates,
    };
  });
}

export function filterScreens(modules: ERPModule[], query: string): ERPModule[] {
  if (!query || query.trim() === '') return modules;
  const q = query.toLowerCase().trim();
  return modules.filter(
    (m) => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q)
  );
}

// ============================================================================
// INTERNAL ERP PASSWORD HASHING & DATABASE AUTHENTICATION
// ============================================================================

const PBKDF2_ITERATIONS = 100000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(
  password: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<string> {
  const encoder = new TextEncoder();
  const subtle = globalThis.crypto.subtle;
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

/**
 * Hashes a user password with a 16-byte random salt using PBKDF2-HMAC-SHA256.
 * Never stores plaintext credentials in browser storage or Supabase.
 */
export async function hashPassword(password: string, providedSaltHex?: string): Promise<string> {
  const saltBytes = providedSaltHex
    ? hexToBytes(providedSaltHex)
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const saltHex = bytesToHex(saltBytes);
  const derivedHex = await derivePbkdf2Hex(password, saltBytes, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${saltHex}$${derivedHex}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') {
    return false;
  }
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 1000 || !saltHex || !expectedHex) {
    return false;
  }
  try {
    const derivedHex = await derivePbkdf2Hex(password, hexToBytes(saltHex), iterations);
    return constantTimeEqualHex(derivedHex, expectedHex);
  } catch {
    return false;
  }
}

export type LoginAuthResult =
  | { ok: true; user: ERPUser }
  | {
      ok: false;
      code:
        | 'INVALID_INPUT'
        | 'NOT_FOUND'
        | 'LOCKED'
        | 'INACTIVE'
        | 'NEEDS_PASSWORD_SETUP'
        | 'WRONG_PASSWORD'
        | 'NO_MODULE_ACCESS';
      message: string;
      user?: ERPUser;
    };

/**
 * Validates login credentials directly against the ERP User Management directory.
 * Checks account existence, Active status, PBKDF2 password hash, and module access.
 */
export async function authenticateErpUser(
  users: ERPUser[],
  rawUserId: string,
  rawPassword: string
): Promise<LoginAuthResult> {
  const cleanUserId = rawUserId.trim().toLowerCase();
  if (!cleanUserId) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Please enter your User ID.',
    };
  }

  let matched = users.find((u) => u.userId.trim().toLowerCase() === cleanUserId);
  if (!matched) {
    const nameMatches = users.filter((u) => u.name.trim().toLowerCase() === cleanUserId);
    if (nameMatches.length === 1) {
      matched = nameMatches[0];
    }
  }
  if (!matched) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      message: 'Invalid User ID or password.',
    };
  }

  if (matched.status === 'Locked') {
    return {
      ok: false,
      code: 'LOCKED',
      message: `Account "${matched.userId}" is locked. Contact your Administrator.`,
      user: matched,
    };
  }

  if (matched.status === 'Inactive') {
    return {
      ok: false,
      code: 'INACTIVE',
      message: `Account "${matched.userId}" is inactive. Contact your Administrator.`,
      user: matched,
    };
  }

  if (!matched.passwordHash) {
    return {
      ok: false,
      code: 'NEEDS_PASSWORD_SETUP',
      message: `First-time setup required: choose a password for "${matched.name}" (${matched.userId}) to activate login.`,
      user: matched,
    };
  }

  if (!rawPassword) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Please enter your password.',
    };
  }

  const passwordValid = await verifyPassword(rawPassword, matched.passwordHash);
  if (!passwordValid) {
    return {
      ok: false,
      code: 'WRONG_PASSWORD',
      message: 'Invalid User ID or password.',
    };
  }

  const permitted = getPermittedModules(matched, ERP_MODULES);
  if (permitted.length === 0) {
    return {
      ok: false,
      code: 'NO_MODULE_ACCESS',
      message: `No modules are enabled for "${matched.userId}". Ask an Administrator to assign module permissions.`,
      user: matched,
    };
  }

  return { ok: true, user: matched };
}
