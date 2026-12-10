import { ERPUser, ERPModule, UserStats, UserRole } from '../types/erp';

export const ERP_MODULES: ERPModule[] = [
  { id: 'master-creation', name: 'Master Creation', iconName: 'Database', description: 'Ledgers, items, tax units & master tables' },
  { id: 'inventory', name: 'Inventory', iconName: 'Boxes', description: 'Stock ledger, batch tracking & warehouse counts' },
  { id: 'purchase-orders', name: 'Purchase Orders (PO)', iconName: 'ClipboardList', description: 'Supplier purchase requisitions and approvals' },
  { id: 'purchase-receiving', name: 'Purchase Receiving', iconName: 'ArrowDownToLine', description: 'GRN, inward goods receipt & inspection notes' },
  { id: 'sale-orders', name: 'Sale Orders (SO)', iconName: 'ReceiptText', description: 'Client quotes, order confirmations & dispatch' },
  { id: 'payment', name: 'Payment', iconName: 'Wallet', description: 'Vendor settlements, receipts & voucher clearing' },
  { id: 'billing-tally', name: 'Billing & Punch to Tally', iconName: 'Send', description: 'Automated invoice sync & direct Tally XML export' },
  { id: 'debit-credit-notes', name: 'Debit & Credit Notes', iconName: 'Scale', description: 'Rate differentials, returns & fiscal reconciliations' },
  { id: 'report', name: 'Report', iconName: 'BarChart3', description: 'Financial summaries, GST reports & P&L analytics' },
  { id: 'reminder-tasks', name: 'Reminder Tasks', iconName: 'CalendarCheck', description: 'Due collections, stock reorder alerts & follow-ups' },
  { id: 'private-cash-inventory', name: 'Private Cash & Inventory', iconName: 'Banknote', description: 'Discretionary petty cash ledger and physical assets' },
  { id: 'user-management', name: 'User Management', iconName: 'ShieldCheck', description: 'Staff credentials, roles & module privileges' },
  { id: 'marketing-sales', name: 'Marketing Sales', iconName: 'Users', description: 'Field sales executive pipelines & dealer visits' },
  { id: 'marketing-sales-admin', name: 'Marketing Sales Admin', iconName: 'ShieldAlert', description: 'Target allocation, commission slabs & route maps' },
];

export const INITIAL_USERS: ERPUser[] = [
  {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
    createdAt: '2024-01-15',
  },
  {
    id: 'user-2',
    name: 'Mahesh',
    userId: 'Mahesh',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: false,
    createdAt: '2024-02-01',
  },
];

export function calculateUserStats(users: ERPUser[], modulesCount: number = ERP_MODULES.length): UserStats {
  const total = users.length;
  const active = users.filter(u => u.status === 'Active').length;
  const locked = users.filter(u => u.status === 'Locked').length;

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
  role: UserRole;
  isActive: boolean;
}

export function validateNewUserInput(
  input: NewUserInput,
  existingUsers: ERPUser[]
): { valid: boolean; error?: string } {
  if (!input.name || input.name.trim().length === 0) {
    return { valid: false, error: 'Full Name is required' };
  }
  if (!input.userId || input.userId.trim().length === 0) {
    return { valid: false, error: 'User ID / Login ID is required' };
  }
  
  const cleanUserId = input.userId.trim().toLowerCase();
  const duplicate = existingUsers.some(u => u.userId.toLowerCase() === cleanUserId);
  if (duplicate) {
    return { valid: false, error: `User ID "${input.userId}" already exists` };
  }

  if (input.password !== undefined && input.password.length > 0 && input.password.length < 3) {
    return { valid: false, error: 'Password must be at least 3 characters' };
  }

  return { valid: true };
}

export function createNewUser(input: NewUserInput, existingUsers: ERPUser[]): ERPUser {
  const newUser: ERPUser = {
    id: `user-${Date.now()}`,
    name: input.name.trim(),
    userId: input.userId.trim(),
    role: input.role,
    status: input.isActive ? 'Active' : 'Inactive',
    isCurrentUser: false,
    createdAt: new Date().toISOString().split('T')[0],
  };

  return newUser;
}

export function toggleUserLock(users: ERPUser[], targetUserId: string): ERPUser[] {
  return users.map(user => {
    if (user.id !== targetUserId && user.userId !== targetUserId) return user;
    if (user.isCurrentUser) return user; // Cannot lock oneself
    const newStatus = user.status === 'Locked' ? 'Active' : 'Locked';
    return {
      ...user,
      status: newStatus,
    };
  });
}

export function deleteUser(users: ERPUser[], targetUserId: string): ERPUser[] {
  return users.filter(user => {
    if (user.isCurrentUser) return true; // Protect current user
    return user.id !== targetUserId && user.userId !== targetUserId;
  });
}

export function updateUser(
  users: ERPUser[],
  targetUserId: string,
  updates: Partial<Omit<ERPUser, 'id' | 'isCurrentUser'>>
): ERPUser[] {
  return users.map(user => {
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
    m => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q)
  );
}
