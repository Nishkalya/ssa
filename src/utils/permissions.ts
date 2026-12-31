import { ERPUser, UserRole } from '../types/erp';
import {
  canAccessDeveloperConfig,
  getDefaultPermissionsForRole,
  getUserModulePermissions,
} from './userManagement';

export type PermissionAction =
  | 'view'
  | 'add'
  | 'edit'
  | 'delete'
  | 'download'
  | 'import'
  | 'sync'
  | 'approve'
  | 'print'
  | 'send_email'
  | 'punch'
  | 'configure'
  | 'settings';

export type ModuleFlagRequirement =
  | 'canRead'
  | 'canCreate'
  | 'canEdit'
  | 'canCreateOrEdit'
  | 'canDelete'
  | 'canApprove'
  | 'managerOrAdmin'
  | 'adminOnly';

export interface PermissionDefinition {
  key: PermissionKey;
  moduleId: string;
  moduleLabel: string;
  subfeature: string;
  action: PermissionAction;
  label: string;
  requiredFlag: ModuleFlagRequirement;
  adminOnly?: boolean;
}

export const PERMISSION_CATALOG = [
  // Approval console (User Management -> Permissions & Approvals)
  {
    key: 'approval.view',
    moduleId: 'user-management',
    moduleLabel: 'Approval Screen',
    subfeature: 'Permissions & Approvals',
    action: 'view',
    label: 'View Permissions & Approvals Screen',
    requiredFlag: 'canApprove',
  },
  {
    key: 'approval.approve',
    moduleId: 'user-management',
    moduleLabel: 'Approval Screen',
    subfeature: 'Permissions & Approvals',
    action: 'approve',
    label: 'Approve & Tune User Privileges',
    requiredFlag: 'canApprove',
  },

  // Executive Dashboard
  {
    key: 'dashboard.overview.view',
    moduleId: 'dashboard',
    moduleLabel: 'Executive Dashboard',
    subfeature: 'Overview',
    action: 'view',
    label: 'View Executive Dashboard',
    requiredFlag: 'canRead',
  },

  // Master Creation (Dashboard, Items, Parties, UOM)
  {
    key: 'master_creation.dashboard.view',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Dashboard',
    action: 'view',
    label: 'View Master Creation Dashboard',
    requiredFlag: 'canRead',
  },
  {
    key: 'master_creation.dashboard.import',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Dashboard',
    action: 'import',
    label: 'Scan & Import Masters from Tally',
    requiredFlag: 'canCreateOrEdit',
  },
  {
    key: 'master_creation.dashboard.edit',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Dashboard',
    action: 'edit',
    label: 'Edit Masters from Dashboard',
    requiredFlag: 'canEdit',
  },
  {
    key: 'master_creation.dashboard.delete',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Dashboard',
    action: 'delete',
    label: 'Delete Masters from Dashboard',
    requiredFlag: 'canDelete',
  },
  {
    key: 'master_creation.items.view',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Items Management',
    action: 'view',
    label: 'View Items Management',
    requiredFlag: 'canRead',
  },
  {
    key: 'master_creation.items.add',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Items Management',
    action: 'add',
    label: 'Add Item',
    requiredFlag: 'canCreate',
  },
  {
    key: 'master_creation.items.edit',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Items Management',
    action: 'edit',
    label: 'Edit / Toggle Status of Item',
    requiredFlag: 'canEdit',
  },
  {
    key: 'master_creation.items.delete',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Items Management',
    action: 'delete',
    label: 'Delete Item',
    requiredFlag: 'canDelete',
  },
  {
    key: 'master_creation.items.import',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Items Management',
    action: 'import',
    label: 'Import Items from Tally',
    requiredFlag: 'canCreateOrEdit',
  },
  {
    key: 'master_creation.parties.view',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Party Management',
    action: 'view',
    label: 'View Party Management',
    requiredFlag: 'canRead',
  },
  {
    key: 'master_creation.parties.add',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Party Management',
    action: 'add',
    label: 'Create Party',
    requiredFlag: 'canCreate',
  },
  {
    key: 'master_creation.parties.edit',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Party Management',
    action: 'edit',
    label: 'Edit / Toggle Status of Party',
    requiredFlag: 'canEdit',
  },
  {
    key: 'master_creation.parties.delete',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'Party Management',
    action: 'delete',
    label: 'Delete Party',
    requiredFlag: 'canDelete',
  },
  {
    key: 'master_creation.uom.view',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'UOM Management',
    action: 'view',
    label: 'View UOM Management',
    requiredFlag: 'canRead',
  },
  {
    key: 'master_creation.uom.add',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'UOM Management',
    action: 'add',
    label: 'Add Base Unit or Converter',
    requiredFlag: 'canCreate',
  },
  {
    key: 'master_creation.uom.edit',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'UOM Management',
    action: 'edit',
    label: 'Edit / Toggle Status of UOM',
    requiredFlag: 'canEdit',
  },
  {
    key: 'master_creation.uom.delete',
    moduleId: 'master-creation',
    moduleLabel: 'Master Creation',
    subfeature: 'UOM Management',
    action: 'delete',
    label: 'Delete UOM or Converter',
    requiredFlag: 'canDelete',
  },

  // Company Detail
  {
    key: 'company_detail.profile.view',
    moduleId: 'company-detail',
    moduleLabel: 'Company Detail',
    subfeature: 'Company Profiles',
    action: 'view',
    label: 'View Company Details',
    requiredFlag: 'canRead',
  },
  {
    key: 'company_detail.profile.add',
    moduleId: 'company-detail',
    moduleLabel: 'Company Detail',
    subfeature: 'Company Profiles',
    action: 'add',
    label: 'Add Company Detail',
    requiredFlag: 'canCreate',
  },
  {
    key: 'company_detail.profile.edit',
    moduleId: 'company-detail',
    moduleLabel: 'Company Detail',
    subfeature: 'Company Profiles',
    action: 'edit',
    label: 'Edit / Set Default Company Detail',
    requiredFlag: 'canEdit',
  },
  {
    key: 'company_detail.profile.delete',
    moduleId: 'company-detail',
    moduleLabel: 'Company Detail',
    subfeature: 'Company Profiles',
    action: 'delete',
    label: 'Delete Company Detail',
    requiredFlag: 'canDelete',
  },

  // Inventory (Item Ledger, Stock Ledger, Inventory Summary)
  {
    key: 'inventory.item_ledger.view',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Item Ledger',
    action: 'view',
    label: 'View Item Ledger',
    requiredFlag: 'canRead',
  },
  {
    key: 'inventory.item_ledger.add',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Item Ledger',
    action: 'add',
    label: 'Record Stock Movement from Item Ledger',
    requiredFlag: 'canCreate',
  },
  {
    key: 'inventory.item_ledger.delete',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Item Ledger',
    action: 'delete',
    label: 'Delete Manual Movement in Item Ledger',
    requiredFlag: 'canDelete',
  },
  {
    key: 'inventory.item_ledger.download',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Item Ledger',
    action: 'download',
    label: 'Download / Export Item Ledger',
    requiredFlag: 'canEdit',
  },
  {
    key: 'inventory.stock_ledger.view',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Stock Ledger',
    action: 'view',
    label: 'View Stock Ledger',
    requiredFlag: 'canRead',
  },
  {
    key: 'inventory.stock_ledger.add',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Stock Ledger',
    action: 'add',
    label: 'Record Stock Movement',
    requiredFlag: 'canCreate',
  },
  {
    key: 'inventory.stock_ledger.delete',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Stock Ledger',
    action: 'delete',
    label: 'Delete Manual Stock Movement',
    requiredFlag: 'canDelete',
  },
  {
    key: 'inventory.stock_ledger.import',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Stock Ledger',
    action: 'import',
    label: 'Import Inventory Masters from Tally',
    requiredFlag: 'canCreateOrEdit',
  },
  {
    key: 'inventory.stock_ledger.download',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Stock Ledger',
    action: 'download',
    label: 'Download / Export Stock Ledger',
    requiredFlag: 'canEdit',
  },
  {
    key: 'inventory.summary.view',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Inventory Summary',
    action: 'view',
    label: 'View Inventory Summary',
    requiredFlag: 'canRead',
  },
  {
    key: 'inventory.summary.add',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Inventory Summary',
    action: 'add',
    label: 'Record Stock Movement from Summary',
    requiredFlag: 'canCreate',
  },
  {
    key: 'inventory.summary.download',
    moduleId: 'inventory',
    moduleLabel: 'Inventory',
    subfeature: 'Inventory Summary',
    action: 'download',
    label: 'Download / Export Inventory Summary',
    requiredFlag: 'canEdit',
  },

  // Purchase Orders
  {
    key: 'purchase_orders.orders.view',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'view',
    label: 'View Purchase Orders',
    requiredFlag: 'canRead',
  },
  {
    key: 'purchase_orders.orders.add',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'add',
    label: 'Create Purchase Order',
    requiredFlag: 'canCreate',
  },
  {
    key: 'purchase_orders.orders.edit',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'edit',
    label: 'Edit Purchase Order',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_orders.orders.delete',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'delete',
    label: 'Delete Purchase Order',
    requiredFlag: 'canDelete',
  },
  {
    key: 'purchase_orders.orders.download',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'download',
    label: 'Download Purchase Order PDF',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_orders.orders.print',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Purchase Orders List',
    action: 'print',
    label: 'Print Purchase Order',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_orders.approval.view',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Pending Approval',
    action: 'view',
    label: 'View Pending Purchase Order Approvals Tab',
    requiredFlag: 'canApprove',
  },
  {
    key: 'purchase_orders.approval.approve',
    moduleId: 'purchase-orders',
    moduleLabel: 'Purchase Orders',
    subfeature: 'Pending Approval',
    action: 'approve',
    label: 'Approve Purchase Order',
    requiredFlag: 'canApprove',
  },

  // Purchase Receiving
  {
    key: 'purchase_receiving.grn.view',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'view',
    label: 'View Purchase Receiving',
    requiredFlag: 'canRead',
  },
  {
    key: 'purchase_receiving.grn.add',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'add',
    label: 'Create Goods Receiving Entry',
    requiredFlag: 'canCreate',
  },
  {
    key: 'purchase_receiving.grn.edit',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'edit',
    label: 'Verify & Edit Receiving Quantities',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_receiving.grn.delete',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'delete',
    label: 'Delete Receiving Record',
    requiredFlag: 'canDelete',
  },
  {
    key: 'purchase_receiving.grn.download',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'download',
    label: 'Download Vendor Bill PDF',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_receiving.grn.print',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'GRN Receiving',
    action: 'print',
    label: 'Print Vendor Bill',
    requiredFlag: 'canEdit',
  },
  {
    key: 'purchase_receiving.approval.view',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'Pending Approvals',
    action: 'view',
    label: 'View Pending Receiving Approvals Tab',
    requiredFlag: 'canApprove',
  },
  {
    key: 'purchase_receiving.approval.approve',
    moduleId: 'purchase-receiving',
    moduleLabel: 'Purchase Receiving',
    subfeature: 'Pending Approvals',
    action: 'approve',
    label: 'Approve & Reconcile Purchase Receiving',
    requiredFlag: 'canApprove',
  },

  // Sale Orders
  {
    key: 'sale_orders.orders.view',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'view',
    label: 'View Sale Orders',
    requiredFlag: 'canRead',
  },
  {
    key: 'sale_orders.orders.add',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'add',
    label: 'Create Sale Order',
    requiredFlag: 'canCreate',
  },
  {
    key: 'sale_orders.orders.edit',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'edit',
    label: 'Edit / Update Status of Sale Order',
    requiredFlag: 'canEdit',
  },
  {
    key: 'sale_orders.orders.delete',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'delete',
    label: 'Delete Sale Order',
    requiredFlag: 'canDelete',
  },
  {
    key: 'sale_orders.orders.download',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'download',
    label: 'Download Sale Order PDF',
    requiredFlag: 'canEdit',
  },
  {
    key: 'sale_orders.orders.print',
    moduleId: 'sale-orders',
    moduleLabel: 'Sale Orders',
    subfeature: 'Sale Orders List',
    action: 'print',
    label: 'Print Sale Order',
    requiredFlag: 'canEdit',
  },

  // Payment
  {
    key: 'payment.ledger.view',
    moduleId: 'payment',
    moduleLabel: 'Payment',
    subfeature: 'Settlement Ledger',
    action: 'view',
    label: 'View Payments & Settlements',
    requiredFlag: 'canRead',
  },
  {
    key: 'payment.ledger.add',
    moduleId: 'payment',
    moduleLabel: 'Payment',
    subfeature: 'Settlement Ledger',
    action: 'add',
    label: 'Record Payment / Receipt / Recovery',
    requiredFlag: 'canCreate',
  },
  {
    key: 'payment.ledger.download',
    moduleId: 'payment',
    moduleLabel: 'Payment',
    subfeature: 'Settlement Ledger',
    action: 'download',
    label: 'Download Payment Receipt PDF',
    requiredFlag: 'canEdit',
  },
  {
    key: 'payment.ledger.print',
    moduleId: 'payment',
    moduleLabel: 'Payment',
    subfeature: 'Settlement Ledger',
    action: 'print',
    label: 'Print Payment Receipt',
    requiredFlag: 'canEdit',
  },

  // Billing & Punch to Tally
  {
    key: 'billing_tally.vouchers.view',
    moduleId: 'billing-tally',
    moduleLabel: 'Billing & Punch to Tally',
    subfeature: 'Voucher Queue',
    action: 'view',
    label: 'View Billing & Tally Queue',
    requiredFlag: 'canRead',
  },
  {
    key: 'billing_tally.vouchers.edit',
    moduleId: 'billing-tally',
    moduleLabel: 'Billing & Punch to Tally',
    subfeature: 'Voucher Queue',
    action: 'edit',
    label: 'Verify Voucher & Sync Cloud ERP',
    requiredFlag: 'canEdit',
  },
  {
    key: 'billing_tally.vouchers.download',
    moduleId: 'billing-tally',
    moduleLabel: 'Billing & Punch to Tally',
    subfeature: 'Voucher Queue',
    action: 'download',
    label: 'Export / Download Tally XML & JSON',
    requiredFlag: 'canEdit',
  },
  {
    key: 'billing_tally.vouchers.punch',
    moduleId: 'billing-tally',
    moduleLabel: 'Billing & Punch to Tally',
    subfeature: 'Voucher Queue',
    action: 'punch',
    label: 'Punch Voucher to TallyPrime',
    requiredFlag: 'managerOrAdmin',
  },
  {
    key: 'billing_tally.connector.configure',
    moduleId: 'billing-tally',
    moduleLabel: 'Billing & Punch to Tally',
    subfeature: 'Connector Settings',
    action: 'configure',
    label: 'Configure Tally Connector Settings',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },

  // Tally Data View
  {
    key: 'tally_data_view.data.view',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'Ledgers, Bills, Stock & Vouchers',
    action: 'view',
    label: 'View Tally Data Tabs',
    requiredFlag: 'canRead',
  },
  {
    key: 'tally_data_view.data.download',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'Ledgers, Bills, Stock & Vouchers',
    action: 'download',
    label: 'Export Tally Data CSV',
    requiredFlag: 'canEdit',
  },
  {
    key: 'tally_data_view.data.import',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'Ledgers, Bills, Stock & Vouchers',
    action: 'import',
    label: 'Trigger Manual Tally Sync Now',
    requiredFlag: 'managerOrAdmin',
  },
  {
    key: 'tally_data_view.dashboard.view',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'Dashboard',
    action: 'view',
    label: 'View Tally vs ERP Reconciliation Dashboard',
    requiredFlag: 'canRead',
  },
  {
    key: 'tally_data_view.history_changes.view',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'History / Changes',
    action: 'view',
    label: 'View Tally History / Changes',
    requiredFlag: 'canRead',
  },
  {
    key: 'tally_data_view.history_changes.sync',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'History / Changes',
    action: 'sync',
    label: 'Run History Sync & Deletion Reconcile',
    requiredFlag: 'managerOrAdmin',
  },
  {
    key: 'tally_data_view.history_changes.download',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'History / Changes',
    action: 'download',
    label: 'Export History / Changes (Excel & PDF)',
    requiredFlag: 'canEdit',
  },
  {
    key: 'tally_data_view.history_changes.settings',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'History / Changes Settings',
    action: 'settings',
    label: 'Configure Tally History & Alert Settings',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },
  {
    key: 'tally_data_view.history_changes.send_email',
    moduleId: 'tally-data-view',
    moduleLabel: 'Tally Data View',
    subfeature: 'History / Changes Settings',
    action: 'send_email',
    label: 'Send Test / Retry Alert Emails',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },

  // Sales Order Sync
  {
    key: 'sales_order_sync.orders.view',
    moduleId: 'sales-order-sync',
    moduleLabel: 'Sales Order Sync',
    subfeature: 'Two-Way Sync Queue',
    action: 'view',
    label: 'View Sales Order Sync & Dry Run',
    requiredFlag: 'canRead',
  },
  {
    key: 'sales_order_sync.orders.add',
    moduleId: 'sales-order-sync',
    moduleLabel: 'Sales Order Sync',
    subfeature: 'Two-Way Sync Queue',
    action: 'add',
    label: 'Create Synced Sales Order',
    requiredFlag: 'canCreate',
  },
  {
    key: 'sales_order_sync.orders.import',
    moduleId: 'sales-order-sync',
    moduleLabel: 'Sales Order Sync',
    subfeature: 'Two-Way Sync Queue',
    action: 'import',
    label: 'Run Live Sync (Tally -> ERP)',
    requiredFlag: 'canCreateOrEdit',
  },
  {
    key: 'sales_order_sync.orders.punch',
    moduleId: 'sales-order-sync',
    moduleLabel: 'Sales Order Sync',
    subfeature: 'Two-Way Sync Queue',
    action: 'punch',
    label: 'Push / Retry Sales Order to Tally',
    requiredFlag: 'managerOrAdmin',
  },

  // Admin Configuration
  {
    key: 'admin_configuration.settings.view',
    moduleId: 'admin-configuration',
    moduleLabel: 'Admin Configuration',
    subfeature: 'System Administration',
    action: 'view',
    label: 'View Admin Configuration',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },
  {
    key: 'admin_configuration.settings.edit',
    moduleId: 'admin-configuration',
    moduleLabel: 'Admin Configuration',
    subfeature: 'System Administration',
    action: 'edit',
    label: 'Modify Admin Configuration & Users',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },
  {
    key: 'admin_configuration.settings.send_email',
    moduleId: 'admin-configuration',
    moduleLabel: 'Admin Configuration',
    subfeature: 'Email & Alerts',
    action: 'send_email',
    label: 'Send Admin Test Emails',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },

  // Debit & Credit Notes
  {
    key: 'debit_credit_notes.notes.view',
    moduleId: 'debit-credit-notes',
    moduleLabel: 'Debit & Credit Notes',
    subfeature: 'Notes Ledger',
    action: 'view',
    label: 'View Debit & Credit Notes',
    requiredFlag: 'canRead',
  },
  {
    key: 'debit_credit_notes.notes.add',
    moduleId: 'debit-credit-notes',
    moduleLabel: 'Debit & Credit Notes',
    subfeature: 'Notes Ledger',
    action: 'add',
    label: 'Create Debit or Credit Note',
    requiredFlag: 'canCreate',
  },
  {
    key: 'debit_credit_notes.notes.delete',
    moduleId: 'debit-credit-notes',
    moduleLabel: 'Debit & Credit Notes',
    subfeature: 'Notes Ledger',
    action: 'delete',
    label: 'Delete Debit or Credit Note',
    requiredFlag: 'canDelete',
  },
  {
    key: 'debit_credit_notes.notes.download',
    moduleId: 'debit-credit-notes',
    moduleLabel: 'Debit & Credit Notes',
    subfeature: 'Notes Ledger',
    action: 'download',
    label: 'Export Debit & Credit Notes CSV',
    requiredFlag: 'canEdit',
  },

  // Report
  {
    key: 'report.analytics.view',
    moduleId: 'report',
    moduleLabel: 'Report',
    subfeature: 'Analytics & Audit Trail',
    action: 'view',
    label: 'View Financial Reports & Audit Trail',
    requiredFlag: 'canRead',
  },
  {
    key: 'report.analytics.download',
    moduleId: 'report',
    moduleLabel: 'Report',
    subfeature: 'Analytics & Audit Trail',
    action: 'download',
    label: 'Download Report & Audit CSVs',
    requiredFlag: 'canEdit',
  },

  // Reminder Tasks
  {
    key: 'reminder_tasks.tasks.view',
    moduleId: 'reminder-tasks',
    moduleLabel: 'Reminder Tasks',
    subfeature: 'Tasks Workspace',
    action: 'view',
    label: 'View Reminder Tasks',
    requiredFlag: 'canRead',
  },
  {
    key: 'reminder_tasks.tasks.add',
    moduleId: 'reminder-tasks',
    moduleLabel: 'Reminder Tasks',
    subfeature: 'Tasks Workspace',
    action: 'add',
    label: 'Create Reminder Task',
    requiredFlag: 'canCreate',
  },
  {
    key: 'reminder_tasks.tasks.edit',
    moduleId: 'reminder-tasks',
    moduleLabel: 'Reminder Tasks',
    subfeature: 'Tasks Workspace',
    action: 'edit',
    label: 'Edit Task, Status, Comments & Attachments',
    requiredFlag: 'canEdit',
  },
  {
    key: 'reminder_tasks.tasks.delete',
    moduleId: 'reminder-tasks',
    moduleLabel: 'Reminder Tasks',
    subfeature: 'Tasks Workspace',
    action: 'delete',
    label: 'Delete Reminder Task',
    requiredFlag: 'canDelete',
  },
  {
    key: 'reminder_tasks.tasks.approve',
    moduleId: 'reminder-tasks',
    moduleLabel: 'Reminder Tasks',
    subfeature: 'Tasks Workspace',
    action: 'approve',
    label: 'Reassign Task to Another Employee',
    requiredFlag: 'canApprove',
  },

  // Private Cash & Inventory
  {
    key: 'private_cash_inventory.workspace.view',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'view',
    label: 'View Private Cash & Inventory',
    requiredFlag: 'canRead',
  },
  {
    key: 'private_cash_inventory.workspace.add',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'add',
    label: 'Record Private Purchase, Sale, Cash & Masters',
    requiredFlag: 'canCreate',
  },
  {
    key: 'private_cash_inventory.workspace.edit',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'edit',
    label: 'Edit Private Masters & Settings',
    requiredFlag: 'canEdit',
  },
  {
    key: 'private_cash_inventory.workspace.delete',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'delete',
    label: 'Delete Private Masters',
    requiredFlag: 'canDelete',
  },
  {
    key: 'private_cash_inventory.workspace.download',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'download',
    label: 'Download Private PDFs & Excel Reports',
    requiredFlag: 'canEdit',
  },
  {
    key: 'private_cash_inventory.workspace.print',
    moduleId: 'private-cash-inventory',
    moduleLabel: 'Private Cash & Inventory',
    subfeature: 'Private Workspace',
    action: 'print',
    label: 'Print Private Invoices & Challans',
    requiredFlag: 'canEdit',
  },

  // User Management
  {
    key: 'user_management.users.view',
    moduleId: 'user-management',
    moduleLabel: 'User Management',
    subfeature: 'Users Directory',
    action: 'view',
    label: 'View User Management Directory',
    requiredFlag: 'canRead',
  },
  {
    key: 'user_management.users.add',
    moduleId: 'user-management',
    moduleLabel: 'User Management',
    subfeature: 'Users Directory',
    action: 'add',
    label: 'Create New User',
    requiredFlag: 'canCreate',
  },
  {
    key: 'user_management.users.edit',
    moduleId: 'user-management',
    moduleLabel: 'User Management',
    subfeature: 'Users Directory',
    action: 'edit',
    label: 'Edit, Lock & Reset Password of Users',
    requiredFlag: 'canEdit',
  },
  {
    key: 'user_management.users.delete',
    moduleId: 'user-management',
    moduleLabel: 'User Management',
    subfeature: 'Users Directory',
    action: 'delete',
    label: 'Delete User',
    requiredFlag: 'canDelete',
  },

  // Marketing Sales
  {
    key: 'marketing_sales.workspace.view',
    moduleId: 'marketing-sales',
    moduleLabel: 'Marketing Sales',
    subfeature: 'Field Sales Workspace',
    action: 'view',
    label: 'View Marketing Sales',
    requiredFlag: 'canRead',
  },
  {
    key: 'marketing_sales.workspace.add',
    moduleId: 'marketing-sales',
    moduleLabel: 'Marketing Sales',
    subfeature: 'Field Sales Workspace',
    action: 'add',
    label: 'Create Invoice, Payment & Allocate Stock',
    requiredFlag: 'canCreate',
  },
  {
    key: 'marketing_sales.workspace.edit',
    moduleId: 'marketing-sales',
    moduleLabel: 'Marketing Sales',
    subfeature: 'Field Sales Workspace',
    action: 'edit',
    label: 'Return Marketing Stock to Warehouse',
    requiredFlag: 'canEdit',
  },

  // Marketing Sales Admin
  {
    key: 'marketing_sales_admin.workspace.view',
    moduleId: 'marketing-sales-admin',
    moduleLabel: 'Marketing Sales Admin',
    subfeature: 'Admin Oversight',
    action: 'view',
    label: 'View Marketing Sales Admin Dashboard',
    requiredFlag: 'canRead',
  },
  {
    key: 'marketing_sales_admin.workspace.add',
    moduleId: 'marketing-sales-admin',
    moduleLabel: 'Marketing Sales Admin',
    subfeature: 'Admin Oversight',
    action: 'add',
    label: 'Record Employee Payment in Marketing Admin',
    requiredFlag: 'canCreate',
  },
  {
    key: 'marketing_sales_admin.workspace.edit',
    moduleId: 'marketing-sales-admin',
    moduleLabel: 'Marketing Sales Admin',
    subfeature: 'Admin Oversight',
    action: 'edit',
    label: 'Return Employee Stock to Warehouse',
    requiredFlag: 'canEdit',
  },
  {
    key: 'marketing_sales_admin.workspace.delete',
    moduleId: 'marketing-sales-admin',
    moduleLabel: 'Marketing Sales Admin',
    subfeature: 'Admin Oversight',
    action: 'delete',
    label: 'Erase All Marketing Sales Data',
    requiredFlag: 'adminOnly',
    adminOnly: true,
  },
] as const;

export type PermissionKey = (typeof PERMISSION_CATALOG)[number]['key'];

const PERMISSION_BY_KEY: Record<string, (typeof PERMISSION_CATALOG)[number]> = {};
for (const entry of PERMISSION_CATALOG) {
  PERMISSION_BY_KEY[entry.key] = entry;
}

export function getPermissionDefinition(
  key: PermissionKey
): (typeof PERMISSION_CATALOG)[number] {
  return PERMISSION_BY_KEY[key];
}

export function getPermissionsForModule(
  moduleId: string
): Array<(typeof PERMISSION_CATALOG)[number]> {
  return PERMISSION_CATALOG.filter((entry) => entry.moduleId === moduleId);
}

/**
 * Evaluates a granular `module.subfeature.action` permission key for an ERP user.
 * - Inactive or missing users are always denied.
 * - Active Admin users receive full access to every permission key.
 * - Admin-only keys are strictly denied to all non-Admin roles.
 * - Explicit per-user `actionPermissions[key]` overrides are respected when the user can read the module.
 * - Otherwise, derived conservatively from the user's module flags (`canRead`, `canCreate`, `canEdit`, `canDelete`, `canApprove`).
 *   View-only users (`canRead: true` and all mutation flags `false`) only receive standard `.view` keys.
 */
export function hasPermission(
  user: ERPUser | null | undefined,
  key: PermissionKey
): boolean {
  if (!user || user.status !== 'Active') {
    return false;
  }

  const def = PERMISSION_BY_KEY[key];
  if (!def) {
    return false;
  }

  if (canAccessDeveloperConfig(user)) {
    return true;
  }

  if ('adminOnly' in def && def.adminOnly) {
    return false;
  }

  const modPerm = getUserModulePermissions(user, def.moduleId);
  if (!modPerm.canRead) {
    return false;
  }

  const override = user.actionPermissions?.[key];
  if (typeof override === 'boolean') {
    return override;
  }

  switch (def.requiredFlag) {
    case 'canRead':
      return modPerm.canRead;
    case 'canCreate':
      return modPerm.canCreate;
    case 'canEdit':
      return modPerm.canEdit;
    case 'canCreateOrEdit':
      return modPerm.canCreate || modPerm.canEdit;
    case 'canDelete':
      return modPerm.canDelete;
    case 'canApprove':
      return modPerm.canApprove;
    case 'managerOrAdmin': {
      const normalizedRole = String(user.role || '').trim().toLowerCase();
      return normalizedRole === 'admin' || normalizedRole === 'manager';
    }
    case 'adminOnly':
      return false;
    default:
      return false;
  }
}

export function hasAnyPermission(
  user: ERPUser | null | undefined,
  keys: readonly PermissionKey[]
): boolean {
  return keys.some((key) => hasPermission(user, key));
}

const KNOWN_ROLES: readonly UserRole[] = [
  'Admin',
  'Operator',
  'Viewer',
  'Staff',
  'Manager',
  'Accountant',
  'Sales Executive',
  'Inventory Head',
];

export function resolveKnownErpRole(rawRole: string | null | undefined): UserRole | null {
  const normalized = String(rawRole || '').trim().toLowerCase();
  if (!normalized) return null;
  for (const role of KNOWN_ROLES) {
    if (role.toLowerCase() === normalized) {
      return role;
    }
  }
  return null;
}

/**
 * Evaluates a granular permission key on the Express/Worker backend from the role header.
 * Fail-closed: unknown or missing roles return false.
 */
export function hasServerRolePermission(
  rawRole: string | null | undefined,
  key: PermissionKey
): boolean {
  const resolvedRole = resolveKnownErpRole(rawRole);
  if (!resolvedRole) return false;
  const syntheticUser: ERPUser = {
    id: `role-${resolvedRole.toLowerCase()}`,
    name: resolvedRole,
    userId: resolvedRole,
    role: resolvedRole,
    status: 'Active',
    permissions: getDefaultPermissionsForRole(resolvedRole),
  };
  return hasPermission(syntheticUser, key);
}

export function getGrantedPermissionsForRole(role: UserRole): PermissionKey[] {
  const syntheticUser: ERPUser = {
    id: `role-${role.toLowerCase()}`,
    name: role,
    userId: role,
    role,
    status: 'Active',
    permissions: getDefaultPermissionsForRole(role),
  };
  return PERMISSION_CATALOG.filter((entry) => hasPermission(syntheticUser, entry.key)).map(
    (entry) => entry.key
  );
}
