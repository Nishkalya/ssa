import test from 'node:test';
import assert from 'node:assert/strict';
import { ERPUser, UserRole } from '../types/erp';
import { getDefaultPermissionsForRole } from './userManagement';
import {
  PERMISSION_CATALOG,
  PermissionKey,
  getGrantedPermissionsForRole,
  getPermissionsForModule,
  hasAnyPermission,
  hasPermission,
  hasServerRolePermission,
  resolveKnownErpRole,
} from './permissions';
import {
  canCommentOnTask,
  canCreateTask,
  canDeleteTask,
  canEditTaskDetails,
  canReassignTask,
  canUpdateTaskStatus,
} from './taskManagement';
import { TaskRecord } from '../types/taskManagement';

function makeUser(role: UserRole, overrides?: Partial<ERPUser>): ERPUser {
  return {
    id: `u-${role.toLowerCase().replace(/\s+/g, '-')}`,
    name: `Test ${role}`,
    userId: role.toLowerCase().replace(/\s+/g, '_'),
    role,
    status: 'Active',
    permissions: getDefaultPermissionsForRole(role),
    ...overrides,
  };
}

test('PERMISSION_CATALOG has unique, well-formed module.subfeature.action keys', () => {
  assert.ok(PERMISSION_CATALOG.length >= 100, `Expected >= 100 granular keys, got ${PERMISSION_CATALOG.length}`);
  const seen = new Set<string>();
  for (const def of PERMISSION_CATALOG) {
    assert.match(def.key, /^[a-z_]+(\.[a-z_]+){1,2}$/, `Invalid key format: ${def.key}`);
    assert.ok(!seen.has(def.key), `Duplicate permission key: ${def.key}`);
    seen.add(def.key);
  }
});

test('Admin role receives every granular permission in PERMISSION_CATALOG', () => {
  const admin = makeUser('Admin');
  for (const def of PERMISSION_CATALOG) {
    assert.equal(
      hasPermission(admin, def.key),
      true,
      `Admin should have ${def.key}`
    );
  }
  assert.equal(getGrantedPermissionsForRole('Admin').length, PERMISSION_CATALOG.length);
});

test('Viewer (view-only) role gets ONLY standard .view permissions and zero write/download/approval/print/import/punch controls', () => {
  const viewer = makeUser('Viewer');

  for (const def of PERMISSION_CATALOG) {
    const allowed = hasPermission(viewer, def.key);
    if (def.action !== 'view') {
      assert.equal(
        allowed,
        false,
        `Viewer must NOT have non-view permission ${def.key} (action=${def.action})`
      );
    }
  }

  // Sensitive / Approval screens must be hidden for Viewer
  const strictlyForbiddenForViewer: PermissionKey[] = [
    'purchase_orders.approval.view',
    'purchase_orders.approval.approve',
    'purchase_receiving.approval.view',
    'purchase_receiving.approval.approve',
    'approval.view',
    'approval.approve',
    'user_management.users.view',
    'admin_configuration.settings.view',
    'private_cash_inventory.workspace.view',
    'marketing_sales_admin.workspace.view',
    'tally_data_view.history_changes.settings',
    'tally_data_view.history_changes.send_email',
    'tally_data_view.data.download',
    'tally_data_view.data.import',
    'report.analytics.download',
    'purchase_orders.orders.add',
    'purchase_orders.orders.download',
    'purchase_orders.orders.print',
    'sale_orders.orders.add',
    'sale_orders.orders.download',
    'sale_orders.orders.print',
    'payment.ledger.add',
    'payment.ledger.download',
    'payment.ledger.print',
    'billing_tally.vouchers.punch',
    'billing_tally.vouchers.download',
    'sales_order_sync.orders.add',
    'sales_order_sync.orders.punch',
    'sales_order_sync.orders.import',
    'debit_credit_notes.notes.add',
    'debit_credit_notes.notes.download',
    'inventory.summary.add',
    'inventory.stock_ledger.import',
    'master_creation.items.add',
    'master_creation.items.import',
  ];

  for (const key of strictlyForbiddenForViewer) {
    assert.equal(hasPermission(viewer, key), false, `Viewer must be denied ${key}`);
  }

  // Viewer CAN view operational read-only modules
  const allowedViewsForViewer: PermissionKey[] = [
    'dashboard.overview.view',
    'inventory.summary.view',
    'inventory.item_ledger.view',
    'inventory.stock_ledger.view',
    'tally_data_view.data.view',
    'tally_data_view.dashboard.view',
    'tally_data_view.history_changes.view',
    'report.analytics.view',
    'sales_order_sync.orders.view',
  ];
  for (const key of allowedViewsForViewer) {
    assert.equal(hasPermission(viewer, key), true, `Viewer should be allowed ${key}`);
  }
});

test('Operational roles enforce separation of duties across approvals, deletes, and admin settings', () => {
  const operator = makeUser('Operator');
  const manager = makeUser('Manager');
  const accountant = makeUser('Accountant');
  const salesExec = makeUser('Sales Executive');
  const invHead = makeUser('Inventory Head');
  const staff = makeUser('Staff');

  // Non-admins never access Admin Configuration or User Management approvals
  for (const user of [operator, manager, accountant, salesExec, invHead, staff]) {
    assert.equal(hasPermission(user, 'admin_configuration.settings.view'), false);
    assert.equal(hasPermission(user, 'admin_configuration.settings.edit'), false);
    assert.equal(hasPermission(user, 'admin_configuration.settings.send_email'), false);
    assert.equal(hasPermission(user, 'approval.approve'), false);
    assert.equal(hasPermission(user, 'purchase_orders.orders.delete'), false);
    assert.equal(hasPermission(user, 'sale_orders.orders.delete'), false);
  }

  // Manager can approve PO & GRN
  assert.equal(hasPermission(manager, 'purchase_orders.approval.view'), true);
  assert.equal(hasPermission(manager, 'purchase_orders.approval.approve'), true);
  assert.equal(hasPermission(manager, 'purchase_receiving.approval.approve'), true);

  // Staff cannot approve PO or GRN and cannot add POs or export reports
  assert.equal(hasPermission(staff, 'purchase_orders.approval.view'), false);
  assert.equal(hasPermission(staff, 'purchase_orders.approval.approve'), false);
  assert.equal(hasPermission(staff, 'purchase_orders.orders.add'), false);
  assert.equal(hasPermission(staff, 'report.analytics.download'), false);

  // Accountant can manage payments, debit/credit notes, and download reports,
  // but Punch to Tally is restricted to Manager and Admin only.
  assert.equal(hasPermission(accountant, 'payment.ledger.add'), true);
  assert.equal(hasPermission(accountant, 'payment.ledger.download'), true);
  assert.equal(hasPermission(accountant, 'debit_credit_notes.notes.add'), true);
  assert.equal(hasPermission(accountant, 'billing_tally.vouchers.punch'), false);
  assert.equal(hasPermission(accountant, 'sales_order_sync.orders.punch'), false);
  assert.equal(hasPermission(accountant, 'report.analytics.download'), true);

  // Operator cannot Punch to Tally or trigger manual Tally Data View Sync Now
  assert.equal(hasPermission(operator, 'billing_tally.vouchers.punch'), false);
  assert.equal(hasPermission(operator, 'sales_order_sync.orders.punch'), false);
  assert.equal(hasPermission(operator, 'tally_data_view.data.import'), false);
  assert.equal(hasPermission(operator, 'tally_data_view.history_changes.sync'), false);

  // Manager CAN Punch to Tally and trigger manual Tally Data View Sync Now
  assert.equal(hasPermission(manager, 'billing_tally.vouchers.punch'), true);
  assert.equal(hasPermission(manager, 'sales_order_sync.orders.punch'), true);
  assert.equal(hasPermission(manager, 'tally_data_view.data.import'), true);
  assert.equal(hasPermission(manager, 'tally_data_view.history_changes.sync'), true);

  // Sales Executive can create Sale Orders and Marketing Sales invoices, but NOT Purchase Orders
  assert.equal(hasPermission(salesExec, 'sale_orders.orders.add'), true);
  assert.equal(hasPermission(salesExec, 'marketing_sales.workspace.add'), true);
  assert.equal(hasPermission(salesExec, 'purchase_orders.orders.add'), false);

  // Inventory Head can import Tally stock and approve GRNs, but NOT manage payments
  assert.equal(hasPermission(invHead, 'inventory.stock_ledger.import'), true);
  assert.equal(hasPermission(invHead, 'purchase_receiving.approval.approve'), true);
  assert.equal(hasPermission(invHead, 'payment.ledger.add'), false);
});

test('Explicit actionPermissions overrides take precedence over role/module defaults', () => {
  const viewerWithCsv = makeUser('Viewer', {
    actionPermissions: {
      'report.analytics.download': true,
    },
  });
  assert.equal(hasPermission(viewerWithCsv, 'report.analytics.download'), true);
  assert.equal(hasPermission(viewerWithCsv, 'tally_data_view.data.download'), false);

  const operatorNoPunch = makeUser('Operator', {
    actionPermissions: {
      'billing_tally.vouchers.punch': false,
    },
  });
  assert.equal(hasPermission(operatorNoPunch, 'billing_tally.vouchers.punch'), false);
  assert.equal(hasPermission(operatorNoPunch, 'billing_tally.vouchers.view'), true);
  assert.equal(
    hasAnyPermission(operatorNoPunch, ['billing_tally.vouchers.punch', 'billing_tally.vouchers.view']),
    true
  );
});

test('hasServerRolePermission fails closed on empty/unknown roles and enforces backend matrix', () => {
  assert.equal(resolveKnownErpRole(undefined), null);
  assert.equal(resolveKnownErpRole(''), null);
  assert.equal(resolveKnownErpRole('hacker'), null);
  assert.equal(resolveKnownErpRole('admin'), 'Admin');
  assert.equal(resolveKnownErpRole('VIEWER'), 'Viewer');
  assert.equal(resolveKnownErpRole('sales executive'), 'Sales Executive');

  // Fail closed when role header is missing or unknown
  assert.equal(hasServerRolePermission(undefined, 'sales_order_sync.orders.view'), false);
  assert.equal(hasServerRolePermission('', 'master_creation.dashboard.import'), false);
  assert.equal(hasServerRolePermission('unknown_role', 'billing_tally.vouchers.punch'), false);

  // Viewer denied all server write/sync/import/punch endpoints
  assert.equal(hasServerRolePermission('Viewer', 'master_creation.dashboard.import'), false);
  assert.equal(hasServerRolePermission('Viewer', 'inventory.stock_ledger.import'), false);
  assert.equal(hasServerRolePermission('Viewer', 'tally_data_view.history_changes.sync'), false);
  assert.equal(hasServerRolePermission('Viewer', 'sales_order_sync.orders.add'), false);
  assert.equal(hasServerRolePermission('Viewer', 'sales_order_sync.orders.punch'), false);
  assert.equal(hasServerRolePermission('Viewer', 'sales_order_sync.orders.import'), false);
  assert.equal(hasServerRolePermission('Viewer', 'billing_tally.vouchers.punch'), false);
  assert.equal(hasServerRolePermission('Viewer', 'purchase_receiving.grn.add'), false);
  assert.equal(hasServerRolePermission('Viewer', 'admin_configuration.settings.edit'), false);

  // Viewer allowed read-only server views
  assert.equal(hasServerRolePermission('Viewer', 'sales_order_sync.orders.view'), true);
  assert.equal(hasServerRolePermission('Viewer', 'tally_data_view.history_changes.view'), true);

  // Operator allowed Sales Order creation, but denied Punch to Tally & Tally Data View manual sync
  assert.equal(hasServerRolePermission('Operator', 'sales_order_sync.orders.add'), true);
  assert.equal(hasServerRolePermission('Operator', 'billing_tally.vouchers.punch'), false);
  assert.equal(hasServerRolePermission('Operator', 'sales_order_sync.orders.punch'), false);
  assert.equal(hasServerRolePermission('Operator', 'tally_data_view.data.import'), false);
  assert.equal(hasServerRolePermission('Operator', 'tally_data_view.history_changes.sync'), false);

  // Accountant denied Punch to Tally on server
  assert.equal(hasServerRolePermission('Accountant', 'billing_tally.vouchers.punch'), false);
  assert.equal(hasServerRolePermission('Accountant', 'sales_order_sync.orders.punch'), false);

  // Manager & Admin allowed Punch to Tally and manual Tally sync
  assert.equal(hasServerRolePermission('Manager', 'billing_tally.vouchers.punch'), true);
  assert.equal(hasServerRolePermission('Manager', 'sales_order_sync.orders.punch'), true);
  assert.equal(hasServerRolePermission('Manager', 'tally_data_view.data.import'), true);
  assert.equal(hasServerRolePermission('Manager', 'tally_data_view.history_changes.sync'), true);
  assert.equal(hasServerRolePermission('Admin', 'billing_tally.vouchers.punch'), true);
  assert.equal(hasServerRolePermission('Admin', 'admin_configuration.settings.edit'), true);
  assert.equal(hasServerRolePermission('Admin', 'master_creation.dashboard.import'), true);
});

test('getPermissionsForModule returns non-empty catalog subsets and taskManagement helpers obey granular keys', () => {
  assert.ok(getPermissionsForModule('purchase-orders').length >= 6);
  assert.ok(getPermissionsForModule('tally-data-view').length >= 6);

  const sampleTask: TaskRecord = {
    id: 'task-1',
    title: 'Follow up with vendor',
    description: 'Check dispatch',
    startDate: '2026-12-30',
    dueDate: '2026-12-31',
    priority: 'Medium',
    status: 'Pending',
    assignedEmployeeId: 'u-viewer',
    assignedEmployeeName: 'Test Viewer',
    department: 'Operations',
    createdById: 'u-admin',
    createdByName: 'Test Admin',
    sortOrder: 0,
    completedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const viewer = makeUser('Viewer');
  assert.equal(canCreateTask(viewer), false);
  assert.equal(canEditTaskDetails(viewer, sampleTask), false);
  assert.equal(canDeleteTask(viewer), false);
  assert.equal(canUpdateTaskStatus(viewer, sampleTask), false);
  assert.equal(canReassignTask(viewer), false);
  assert.equal(canCommentOnTask(viewer, sampleTask), false);

  const admin = makeUser('Admin');
  assert.equal(canCreateTask(admin), true);
  assert.equal(canEditTaskDetails(admin, sampleTask), true);
  assert.equal(canDeleteTask(admin), true);
  assert.equal(canUpdateTaskStatus(admin, sampleTask), true);
  assert.equal(canReassignTask(admin), true);
  assert.equal(canCommentOnTask(admin, sampleTask), true);
});
