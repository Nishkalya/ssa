import React, {
  Suspense,
  lazy,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useTransition,
} from 'react';
import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  CreditCard,
  Database,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  Menu,
  ReceiptText,
  RefreshCw,
  Users,
  X,
} from 'lucide-react';
import { ERPUser } from './types/erp';
import {
  INITIAL_USERS,
  ERP_MODULES,
  calculateUserStats,
  toggleUserLock,
  deleteUser,
  updateUser,
  authenticateErpUser,
  canAccessDeveloperConfig,
  canAccessModule,
  getDefaultLandingScreen,
  getPermittedModules,
  getUserModulePermissions,
  hashPassword,
} from './utils/userManagement';
import { LoginPage } from './components/LoginPage';
import { Sidebar } from './components/Sidebar';
import { Toast, ToastMessage } from './components/Toast';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import {
  dispatchErpShortcut,
  focusFirstDateInput,
  isActionShortcut,
  isSearchField,
  moveFocusToNextFormControl,
  resolveGlobalShortcut,
  shouldIgnoreKeyEvent,
} from './utils/keyboardShortcuts';
import { MasterCreationDashboard } from './components/MasterCreationDashboard';
import {
  INITIAL_MASTER_RECORDS,
  buildUnifiedMasterRecords,
  toggleRecordStatus,
  updateMasterRecord,
  deleteMasterRecord,
} from './utils/masterCreation';
import { MasterRecord } from './types/masterCreation';
import { ItemRecord } from './types/itemManagement';
import {
  INITIAL_ITEMS,
  toggleItemStatus,
  updateItem,
  deleteItem,
} from './utils/itemManagement';
import { PartyRecord } from './types/partyManagement';
import {
  INITIAL_PARTIES,
  togglePartyStatus,
  updateParty,
  deleteParty,
} from './utils/partyManagement';
import { BaseUnit, UnitConverter } from './types/uomManagement';
import {
  INITIAL_BASE_UNITS,
  toggleBaseUnitStatus,
  toggleConverterStatus,
  updateBaseUnit,
  deleteBaseUnit,
  updateConverter,
  deleteConverter,
} from './utils/uomManagement';
import type { GRNRecord, VendorBillRecord } from './components/PurchaseReceivingView';
import type { StagedAttachment } from './components/TaskFormModal';

// Lazy-loaded module views & modals for ultra-fast mobile initial load
const loadExecutiveDashboardView = () => import('./components/ExecutiveDashboardView');
const loadItemsView = () => import('./components/ItemsManagementView');
const loadPartyView = () => import('./components/PartyManagementView');
const loadUomView = () => import('./components/UomManagementView');
const loadUserMgmtView = () => import('./components/UserManagementView');
const loadPermsView = () => import('./components/PermissionsApprovalsView');
const loadModuleScreenView = () => import('./components/ModuleScreenView');
const loadPurchaseOrdersView = () => import('./components/PurchaseOrdersView');
const loadPurchaseReceivingView = () => import('./components/PurchaseReceivingView');
const loadSaleOrdersView = () => import('./components/SaleOrdersView');
const loadPaymentView = () => import('./components/PaymentView');
const loadTaskMgmtView = () => import('./components/TaskManagementView');
const loadPrivateCashView = () => import('./components/PrivateCashInventoryView');
const loadMarketingSalesView = () => import('./components/MarketingSalesView');
const loadMarketingAdminView = () => import('./components/MarketingSalesAdminView');
const loadReportView = () => import('./components/ReportView');
const loadInventoryView = () => import('./components/InventoryView');
const loadDebitCreditLedgerView = () => import('./components/DebitCreditLedgerView');
const loadBillingTallyView = () => import('./components/BillingTallyView');
const loadTallyDataView = () => import('./components/TallyDataView');
const loadCompanyDetailView = () => import('./components/CompanyDetailView');
const loadAdminConfigurationView = () => import('./components/AdminConfigurationView');
const loadSalesOrderSyncView = () => import('./components/SalesOrderSyncView');

const ItemsManagementView = lazy(() =>
  loadItemsView().then((m) => ({ default: m.ItemsManagementView }))
);
const PartyManagementView = lazy(() =>
  loadPartyView().then((m) => ({ default: m.PartyManagementView }))
);
const UomManagementView = lazy(() =>
  loadUomView().then((m) => ({ default: m.UomManagementView }))
);
const UserManagementView = lazy(() =>
  loadUserMgmtView().then((m) => ({ default: m.UserManagementView }))
);
const PermissionsApprovalsView = lazy(() =>
  loadPermsView().then((m) => ({ default: m.PermissionsApprovalsView }))
);
const ModuleScreenView = lazy(() =>
  loadModuleScreenView().then((m) => ({ default: m.ModuleScreenView }))
);
const PurchaseOrdersView = lazy(() =>
  loadPurchaseOrdersView().then((m) => ({ default: m.PurchaseOrdersView }))
);
const PurchaseReceivingView = lazy(() =>
  loadPurchaseReceivingView().then((m) => ({ default: m.PurchaseReceivingView }))
);
const SaleOrdersView = lazy(() =>
  loadSaleOrdersView().then((m) => ({ default: m.SaleOrdersView }))
);
const PaymentView = lazy(() =>
  loadPaymentView().then((m) => ({ default: m.PaymentView }))
);
const TaskManagementView = lazy(() =>
  loadTaskMgmtView().then((m) => ({ default: m.TaskManagementView }))
);
const PrivateCashInventoryView = lazy(() =>
  loadPrivateCashView().then((m) => ({ default: m.PrivateCashInventoryView }))
);
const MarketingSalesView = lazy(() =>
  loadMarketingSalesView().then((m) => ({ default: m.MarketingSalesView }))
);
const MarketingSalesAdminView = lazy(() =>
  loadMarketingAdminView().then((m) => ({ default: m.MarketingSalesAdminView }))
);
const ReportView = lazy(() =>
  loadReportView().then((m) => ({ default: m.ReportView }))
);
const ExecutiveDashboardView = lazy(() =>
  loadExecutiveDashboardView().then((m) => ({ default: m.ExecutiveDashboardView }))
);
const InventoryView = lazy(() =>
  loadInventoryView().then((m) => ({ default: m.InventoryView }))
);
const DebitCreditLedgerView = lazy(() =>
  loadDebitCreditLedgerView().then((m) => ({ default: m.DebitCreditLedgerView }))
);
const BillingTallyView = lazy(() =>
  loadBillingTallyView().then((m) => ({ default: m.BillingTallyView }))
);
const TallyDataView = lazy(() =>
  loadTallyDataView().then((m) => ({ default: m.TallyDataView }))
);
const CompanyDetailView = lazy(() =>
  loadCompanyDetailView().then((m) => ({ default: m.CompanyDetailView }))
);
const AdminConfigurationView = lazy(() =>
  loadAdminConfigurationView().then((m) => ({ default: m.AdminConfigurationView }))
);
const SalesOrderSyncView = lazy(() =>
  loadSalesOrderSyncView().then((m) => ({ default: m.SalesOrderSyncView }))
);

const PermissionsModal = lazy(() =>
  import('./components/PermissionsModal').then((m) => ({ default: m.PermissionsModal }))
);
const EditUserModal = lazy(() =>
  import('./components/EditUserModal').then((m) => ({ default: m.EditUserModal }))
);
const ResetPasswordModal = lazy(() =>
  import('./components/ResetPasswordModal').then((m) => ({ default: m.ResetPasswordModal }))
);
const DeleteConfirmModal = lazy(() =>
  import('./components/DeleteConfirmModal').then((m) => ({ default: m.DeleteConfirmModal }))
);

const SCREEN_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  dashboard: loadExecutiveDashboardView,
  inventory: loadInventoryView,
  'user-management': loadUserMgmtView,
  'purchase-orders': loadPurchaseOrdersView,
  'purchase-receiving': loadPurchaseReceivingView,
  'sale-orders': loadSaleOrdersView,
  payment: loadPaymentView,
  'reminder-tasks': loadTaskMgmtView,
  'private-cash-inventory': loadPrivateCashView,
  'marketing-sales': loadMarketingSalesView,
  'marketing-sales-admin': loadMarketingAdminView,
  report: loadReportView,
  'debit-credit-notes': loadDebitCreditLedgerView,
  'billing-tally': loadBillingTallyView,
  'tally-data-view': loadTallyDataView,
  'company-detail': loadCompanyDetailView,
  'admin-configuration': loadAdminConfigurationView,
  'sales-order-sync': loadSalesOrderSyncView,
};

const ModuleLoadingSkeleton: React.FC = () => (
  <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading module">
    <div className="h-20 rounded-2xl bg-slate-200/70" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <div className="h-24 rounded-xl bg-slate-200/60" />
      <div className="h-24 rounded-xl bg-slate-200/60" />
      <div className="h-24 rounded-xl bg-slate-200/60" />
      <div className="h-24 rounded-xl bg-slate-200/60" />
    </div>
    <div className="h-56 rounded-2xl bg-slate-200/50" />
  </div>
);
import {
  CreateMarketingInvoiceInput,
  IssueStockInput,
  MarketingInvoice,
  MarketingPaymentRecord,
  MarketingStockIssue,
  RecordMarketingPaymentInput,
} from './types/marketingSales';
import {
  buildMarketingInvoiceAndInitialPayment,
  buildMarketingPaymentRecord,
  buildStockIssueBatch,
  buildStockIssueRecord,
  computeAdminMarketingMetrics,
  computeEmployeeStockBalances,
  enrichMarketingInvoices,
  formatMarketingINR,
  getTodayIsoDate,
  validateMarketingInvoiceInput,
  validateMarketingPayment,
  validateStockIssue,
  validateStockIssueBatch,
} from './utils/marketingSales';
import { PurchaseOrder } from './types/purchaseOrders';
import { INITIAL_PURCHASE_ORDERS } from './utils/purchaseOrders';
import {
  executeGrnCascadeDelete,
  executePurchaseOrderCascadeDelete,
  previewGrnCascadeImpact,
  previewPurchaseOrderCascadeImpact,
} from './utils/poCascadeEngine';
import {
  createDeletionAuditLog,
  DeletionAuditLogRecord,
} from './types/deletionAudit';
import {
  createLifecycleAuditRecord,
  PermanentLifecycleAuditRecord,
  TransactionLifecycleAction,
} from './types/permanentLifecycleAudit';
import { recordLoginAudit } from './utils/adminAndSalesSyncClient';
import {
  buildLinkedUserPatch,
  buildUnlinkedUserPatch,
  ErpAuthMethod,
  findErpUserByLoginInput,
  findErpUserBySupabaseSession,
  isAdminUserForStage2,
  isEmailLike,
  resolveSupabaseEmailForLogin,
} from './utils/supabaseAuth';
import {
  deleteErpUserProfileBestEffort,
  getActiveSupabaseAuthUser,
  signInWithSupabasePassword,
  signOutSupabaseAuth,
  signUpSupabaseAuthUser,
  upsertErpUserProfileBestEffort,
} from './lib/supabaseAuthClient';
import {
  DELETION_AUDIT_STORAGE_KEY,
  mergeImmutableAuditLogs,
  PERMANENT_AUDIT_STORAGE_KEY,
} from './utils/auditTrail';
import { DebitCreditNoteRecord } from './types/debitCredit';
import {
  BillingReconciliationRow,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  TallyPunchRecord,
} from './types/billingTally';
import {
  CLOUD_ERP_CONFIG_STORAGE_KEY,
  CLOUD_ERP_RECORDS_STORAGE_KEY,
  DEFAULT_CLOUD_ERP_CONFIG,
  findExistingTallyVoucher,
  formatDuplicateTallyMessage,
  TALLY_PUNCH_STORAGE_KEY,
} from './utils/billingTally';
import { migrateLegacyShobhitConfig } from './utils/tallyConnector';
import { CompanyDetailFormInput, CompanyDetailProfile } from './types/companyDetails';
import {
  COMPANY_DETAILS_STORAGE_KEY,
  createCompanyDetailRecord,
  DEFAULT_COMPANY_PROFILES,
  deleteCompanyDetailRecord,
  getActiveCompanyProfile,
  setDefaultCompanyProfile,
  updateCompanyDetailRecord,
} from './utils/companyDetails';
import { SaleOrder } from './types/saleOrders';
import {
  INITIAL_SALE_ORDERS,
  createDirectSaleOrder,
  updateSaleOrder,
  deleteSaleOrder,
  upsertAutoLinkedSaleOrderFromGRN,
  CreateDirectSOInput,
} from './utils/saleOrders';
import { CreateManualMovementInput, ManualStockMovement } from './types/inventory';
import {
  buildInventoryLedgerSnapshot,
  createManualStockMovementRecord,
  DEFAULT_INVENTORY_STORE,
  normalizeInventorySku,
  validateManualMovementInput,
} from './utils/inventoryLedger';
import {
  PaymentLedgerRow,
  PaymentTransaction,
  RecordPaymentFormInput,
} from './types/payment';
import {
  INITIAL_PAYMENT_TRANSACTIONS,
  createPaymentTransaction,
} from './utils/paymentLedger';
import {
  TaskActivityLog,
  TaskAttachment,
  TaskComment,
  TaskFormInput,
  TaskNotification,
  TaskRecord,
  TaskStatus,
} from './types/taskManagement';
import {
  appendTaskComment,
  canCommentOnTask,
  canCreateTask,
  canDeleteTask,
  canEditTaskDetails,
  canReassignTask,
  canUpdateTaskStatus,
  createTaskWithAudit,
  generateDueDateNotifications,
  getBusinessTodayIso,
  mergeDeduplicatedNotifications,
  reorderTasksWithinGroup,
  transitionTaskStatus,
} from './utils/taskManagement';
import {
  fetchErpStoreFromSupabase,
  syncErpStoreToSupabase,
  deleteRecordsFromSupabase,
  subscribeSupabaseErrors,
  isSupabaseConfigured,
} from './lib/supabase';
import {
  computeExplicitCollectionDiff,
  mergeRemoteWithLocalHydration,
} from './utils/supabaseSyncSafety';

/**
 * Hydration-safe state hook for Supabase-backed ERP collections.
 * - Initial mount & page refresh are 100% READ-ONLY (zero Supabase writes/deletes).
 * - `hydrate(remote)` merges cloud records without ever writing back to Supabase.
 * - `setWithSync(updater)` is called ONLY by explicit user mutations:
 *   upserts added/updated records and explicitly deletes ONLY the exact removed IDs.
 */
function useSupabaseCollection<T extends { id?: string }>(
  storeKey: string,
  defaultValue: T[],
  options?: { requireNonEmptyLocal?: boolean }
) {
  const [items, setItemsRaw] = useState<T[]>(() => {
    try {
      const saved = localStorage.getItem(storeKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          if (!options?.requireNonEmptyLocal || parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch {
      // fallback
    }
    return defaultValue;
  });

  const currentRef = useRef<T[]>(items);
  currentRef.current = items;

  const localPendingIdsRef = useRef<Set<string>>(new Set());

  const setLocalOnly = useCallback((updater: React.SetStateAction<T[]>) => {
    const prev = currentRef.current;
    const next = typeof updater === 'function' ? (updater as (p: T[]) => T[])(prev) : updater;
    currentRef.current = next;
    setItemsRaw(next);
  }, []);

  const hydrate = useCallback(
    (remote: T[] | null) => {
      if (!Array.isArray(remote)) return;
      if (options?.requireNonEmptyLocal && remote.length === 0) return;

      const merged = mergeRemoteWithLocalHydration(
        remote,
        currentRef.current,
        localPendingIdsRef.current
      );

      // Clear pending IDs that are now confirmed present in remote
      if (localPendingIdsRef.current.size > 0) {
        const remoteIds = new Set(remote.map((r) => (r?.id ? String(r.id) : '')).filter(Boolean));
        for (const id of Array.from(localPendingIdsRef.current)) {
          if (remoteIds.has(id)) {
            localPendingIdsRef.current.delete(id);
          }
        }
      }

      currentRef.current = merged;
      setItemsRaw(merged);
      try {
        localStorage.setItem(storeKey, JSON.stringify(merged));
      } catch {
        // ignore localStorage quota errors
      }
    },
    [storeKey, options?.requireNonEmptyLocal]
  );

  const setWithSync = useCallback(
    (updater: React.SetStateAction<T[]>) => {
      const prev = currentRef.current;
      const next = typeof updater === 'function' ? (updater as (p: T[]) => T[])(prev) : updater;
      const diff = computeExplicitCollectionDiff(prev, next);

      // Track newly added IDs so an in-flight hydration never drops them
      const prevIds = new Set(prev.map((p) => (p?.id ? String(p.id) : '')).filter(Boolean));
      for (const item of next) {
        const id = item?.id ? String(item.id) : '';
        if (id && !prevIds.has(id)) {
          localPendingIdsRef.current.add(id);
        }
      }
      for (const removedId of diff.removedIds) {
        localPendingIdsRef.current.delete(removedId);
      }

      currentRef.current = next;
      setItemsRaw(next);

      try {
        localStorage.setItem(storeKey, JSON.stringify(next));
      } catch {
        // ignore localStorage quota errors
      }

      if (diff.shouldDelete) {
        void deleteRecordsFromSupabase(storeKey, diff.removedIds, next);
      }
      if (diff.shouldUpsert) {
        void syncErpStoreToSupabase(storeKey, next, {
          changedRecords: diff.changedRecords,
        });
      }
    },
    [storeKey]
  );

  return [items, setWithSync, hydrate, setLocalOnly] as const;
}

export default function App() {
  // Master Creation sub-view ('dashboard' | 'items' | 'party' | 'uom')
  const [masterSubView, setMasterSubView] = useState<'dashboard' | 'items' | 'party' | 'uom'>('dashboard');

  // Master Creation records state (read-only hydration on load; explicit mutation sync)
  const [masterRecords, setMasterRecords, hydrateMasterRecords] =
    useSupabaseCollection<MasterRecord>('ssa_master_records', INITIAL_MASTER_RECORDS);

  // Items list state
  const [itemsList, setItemsList, hydrateItemsList, setItemsListLocalOnly] =
    useSupabaseCollection<ItemRecord>('ssa_items_list', INITIAL_ITEMS);

  // Party list state
  const [partyList, setPartyList, hydratePartyList, setPartyListLocalOnly] =
    useSupabaseCollection<PartyRecord>('ssa_parties_list', INITIAL_PARTIES);

  // Base Units & Unit Converters state
  const [baseUnits, setBaseUnits, hydrateBaseUnits] =
    useSupabaseCollection<BaseUnit>('ssa_base_units', INITIAL_BASE_UNITS);

  const [converters, setConverters, hydrateConverters] =
    useSupabaseCollection<UnitConverter>('ssa_unit_converters', []);

  // Purchase Orders state
  const [purchaseOrders, setPurchaseOrders, hydratePurchaseOrders] =
    useSupabaseCollection<PurchaseOrder>('ssa_purchase_orders', INITIAL_PURCHASE_ORDERS);

  // Sale Orders state (Direct + Auto-Linked Party-to-Party)
  const [saleOrders, setSaleOrders, hydrateSaleOrders] =
    useSupabaseCollection<SaleOrder>('ssa_sale_orders', INITIAL_SALE_ORDERS);

  // Manual Inventory Movements state (Stock IN, Stock OUT, Indent Clearance, Stock Adjustment)
  const [manualStockMovements, setManualStockMovements, hydrateManualStockMovements] =
    useSupabaseCollection<ManualStockMovement>('ssa_stock_movements', []);

  // Vendor Bills state (synced across PurchaseReceivingView, Payment AP ledger, and PO cascade engine)
  const [vendorBills, setVendorBills, hydrateVendorBills] =
    useSupabaseCollection<VendorBillRecord>('ssa_vendor_bills', []);

  // GRN Records state (synced across PurchaseReceivingView, Inventory Ledger, Reports, and PO cascade engine)
  const [grnRecords, setGrnRecords, hydrateGrnRecords] =
    useSupabaseCollection<GRNRecord>('ssa_grn_records', []);

  // Payment Transactions state (AP + AR settlements)
  const [paymentTransactions, setPaymentTransactions, hydratePaymentTransactions] =
    useSupabaseCollection<PaymentTransaction>(
      'ssa_payment_transactions',
      INITIAL_PAYMENT_TRANSACTIONS
    );

  // Debit & Credit Notes state
  const [debitCreditNotes, setDebitCreditNotes, hydrateDebitCreditNotes] =
    useSupabaseCollection<DebitCreditNoteRecord>('ssa_debit_credit_notes', []);

  // Billing & Punch to Tally state (Tally sync log + Cloud ERP imported records + connector config)
  const [
    tallyPunchRecords,
    setTallyPunchRecords,
    hydrateTallyPunchRecords,
    setLocalOnlyTallyPunchRecords,
  ] = useSupabaseCollection<TallyPunchRecord>(TALLY_PUNCH_STORAGE_KEY, []);
  const tallyPunchRecordsRef = useRef<TallyPunchRecord[]>(tallyPunchRecords);
  tallyPunchRecordsRef.current = tallyPunchRecords;

  const [cloudErpRecords, setCloudErpRecords, hydrateCloudErpRecords] =
    useSupabaseCollection<CloudErpVoucherRecord>(CLOUD_ERP_RECORDS_STORAGE_KEY, []);

  // Company Detail profiles (used across Purchase Orders, Billing Formats & PDF exports)
  const [companyProfiles, setCompanyProfiles, hydrateCompanyProfiles] =
    useSupabaseCollection<CompanyDetailProfile>(
      COMPANY_DETAILS_STORAGE_KEY,
      DEFAULT_COMPANY_PROFILES,
      { requireNonEmptyLocal: true }
    );
  const activeCompanyProfile = useMemo(
    () => getActiveCompanyProfile(companyProfiles),
    [companyProfiles]
  );

  const normalizeCloudErpConfig = useCallback(
    (raw: Partial<CloudErpConnectionConfig>) => migrateLegacyShobhitConfig(raw),
    []
  );

  const [cloudErpConfig, setCloudErpConfig] = useState<CloudErpConnectionConfig>(() => {
    try {
      const saved = localStorage.getItem(CLOUD_ERP_CONFIG_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const { config, migrated } = migrateLegacyShobhitConfig(parsed);
          if (migrated) {
            localStorage.setItem(CLOUD_ERP_CONFIG_STORAGE_KEY, JSON.stringify(config));
          }
          return config;
        }
      }
    } catch {
      // fallback
    }
    return DEFAULT_CLOUD_ERP_CONFIG;
  });

  // Hydrate Tally/Cloud ERP connector config from Supabase ssa_erp_store on mount
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    void fetchErpStoreFromSupabase<CloudErpConnectionConfig>(CLOUD_ERP_CONFIG_STORAGE_KEY)
      .then((remote) => {
        if (!active || !remote || typeof remote !== 'object') return;
        const { config, migrated } = normalizeCloudErpConfig(remote);
        setCloudErpConfig(config);
        try {
          localStorage.setItem(CLOUD_ERP_CONFIG_STORAGE_KEY, JSON.stringify(config));
        } catch {
          // ignore storage quota errors
        }
        if (migrated) {
          void syncErpStoreToSupabase(CLOUD_ERP_CONFIG_STORAGE_KEY, config);
        }
      })
      .catch(() => {
        // non-blocking
      });
    return () => {
      active = false;
    };
  }, [normalizeCloudErpConfig]);

  // Permanent, Append-Only Immutable Audit Trail state (NEVER overwritten or erased)
  const [permanentAuditLogs, setPermanentAuditLogs] = useState<PermanentLifecycleAuditRecord[]>(() => {
    try {
      const saved = localStorage.getItem(PERMANENT_AUDIT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [deletionAuditLogs, setDeletionAuditLogs] = useState<DeletionAuditLogRecord[]>(() => {
    try {
      const saved = localStorage.getItem(DELETION_AUDIT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [mastersLoadError, setMastersLoadError] = useState<string | null>(null);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);

  // Task Management state
  const [tasks, setTasks, hydrateTasks] = useSupabaseCollection<TaskRecord>('ssa_tasks', []);

  const [taskComments, setTaskComments, hydrateTaskComments] =
    useSupabaseCollection<TaskComment>('ssa_task_comments', []);

  const [taskAttachments, setTaskAttachments, hydrateTaskAttachments] =
    useSupabaseCollection<TaskAttachment>('ssa_task_attachments', []);

  const [taskActivityLogs, setTaskActivityLogs, hydrateTaskActivityLogs] =
    useSupabaseCollection<TaskActivityLog>('ssa_task_activity_logs', []);

  const [
    taskNotifications,
    setTaskNotifications,
    hydrateTaskNotifications,
    setTaskNotificationsLocal,
  ] = useSupabaseCollection<TaskNotification>('ssa_task_notifications', []);

  // Marketing Sales state (Stock Issues, Invoices, Payments)
  const [marketingStockIssues, setMarketingStockIssues, hydrateMarketingStockIssues] =
    useSupabaseCollection<MarketingStockIssue>('ssa_marketing_stock_issues', []);

  const [marketingInvoices, setMarketingInvoices, hydrateMarketingInvoices] =
    useSupabaseCollection<MarketingInvoice>('ssa_marketing_invoices', []);

  const [marketingPayments, setMarketingPayments, hydrateMarketingPayments] =
    useSupabaseCollection<MarketingPaymentRecord>('ssa_marketing_payments', []);

  // Initialize users from localStorage or default administrator account
  const [users, setUsers, hydrateUsers] = useSupabaseCollection<ERPUser>(
    'ssa_erp_users',
    INITIAL_USERS,
    { requireNonEmptyLocal: true }
  );

  // Active authenticated user session (stored in sessionStorage for tab-refresh continuity; cleared on Sign Out)
  const ACTIVE_SESSION_STORAGE_KEY = 'ssa_erp_active_user_id';
  const AUTH_METHOD_STORAGE_KEY = 'ssa_erp_auth_method';
  const [activeSessionUserId, setActiveSessionUserId] = useState<string | null>(() => {
    try {
      const saved = sessionStorage.getItem('ssa_erp_active_user_id');
      return saved && saved.trim() ? saved.trim() : null;
    } catch {
      return null;
    }
  });
  const [activeAuthMethod, setActiveAuthMethod] = useState<ErpAuthMethod | null>(() => {
    try {
      const saved = sessionStorage.getItem('ssa_erp_auth_method');
      return saved === 'supabase' || saved === 'legacy' ? saved : null;
    } catch {
      return null;
    }
  });

  // Active authenticated user (null when logged out -> renders LoginPage)
  const sessionUser = useMemo<ERPUser | null>(() => {
    if (!activeSessionUserId) return null;
    const found = users.find((u) => u.id === activeSessionUserId);
    if (!found || found.status !== 'Active') return null;
    return found;
  }, [activeSessionUserId, users]);

  const currentUser: ERPUser = sessionUser || INITIAL_USERS[0];

  const [isHydratingUsers, setIsHydratingUsers] = useState<boolean>(true);
  const [hasCompletedInitialUserHydration, setHasCompletedInitialUserHydration] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<{
    type: 'info' | 'warning' | 'success';
    message: string;
  } | null>(null);

  const lastHydrateAtRef = useRef<number>(0);

  // STRICT READ-ONLY staged hydration: fetches core masters first for fast mobile TTI,
  // then hydrates operational collections without saturating mobile connections.
  const hydrateFromSupabase = useCallback(
    async (immediateAll = false) => {
      try {
        // Stage 1: Core Masters & Users (needed immediately for fast initial render)
        const [
          remoteMaster,
          remoteItems,
          remoteParties,
          remoteBaseUnits,
          remoteConverters,
          remoteUsers,
        ] = await Promise.all([
          fetchErpStoreFromSupabase<MasterRecord[]>('ssa_master_records'),
          fetchErpStoreFromSupabase<ItemRecord[]>('ssa_items_list'),
          fetchErpStoreFromSupabase<PartyRecord[]>('ssa_parties_list'),
          fetchErpStoreFromSupabase<BaseUnit[]>('ssa_base_units'),
          fetchErpStoreFromSupabase<UnitConverter[]>('ssa_unit_converters'),
          fetchErpStoreFromSupabase<ERPUser[]>('ssa_erp_users'),
        ]);

        hydrateMasterRecords(remoteMaster);
        hydrateItemsList(remoteItems);
        hydratePartyList(remoteParties);
        hydrateBaseUnits(remoteBaseUnits);
        hydrateConverters(remoteConverters);
        hydrateUsers(remoteUsers);

        setMastersLoadError(null);
        setSupabaseError(null);

        const loadOperationalData = async () => {
          const [
            remotePOs,
            remoteSOs,
            remoteGrns,
            remoteBills,
            remotePayments,
            remoteTasks,
            remoteTaskComments,
            remoteTaskAttachments,
            remoteTaskLogs,
            remoteTaskNotifications,
            remoteMarketingIssues,
            remoteMarketingInvoices,
            remoteMarketingPayments,
            remoteStockMovements,
            remoteDebitCreditNotes,
            remoteTallyPunchRecords,
            remoteCloudErpRecords,
            remoteCompanyProfiles,
            remoteLifecycleAudit,
            remoteDeletionAudit,
          ] = await Promise.all([
            fetchErpStoreFromSupabase<PurchaseOrder[]>('ssa_purchase_orders'),
            fetchErpStoreFromSupabase<SaleOrder[]>('ssa_sale_orders'),
            fetchErpStoreFromSupabase<GRNRecord[]>('ssa_grn_records'),
            fetchErpStoreFromSupabase<VendorBillRecord[]>('ssa_vendor_bills'),
            fetchErpStoreFromSupabase<PaymentTransaction[]>('ssa_payment_transactions'),
            fetchErpStoreFromSupabase<TaskRecord[]>('ssa_tasks'),
            fetchErpStoreFromSupabase<TaskComment[]>('ssa_task_comments'),
            fetchErpStoreFromSupabase<TaskAttachment[]>('ssa_task_attachments'),
            fetchErpStoreFromSupabase<TaskActivityLog[]>('ssa_task_activity_logs'),
            fetchErpStoreFromSupabase<TaskNotification[]>('ssa_task_notifications'),
            fetchErpStoreFromSupabase<MarketingStockIssue[]>('ssa_marketing_stock_issues'),
            fetchErpStoreFromSupabase<MarketingInvoice[]>('ssa_marketing_invoices'),
            fetchErpStoreFromSupabase<MarketingPaymentRecord[]>('ssa_marketing_payments'),
            fetchErpStoreFromSupabase<ManualStockMovement[]>('ssa_stock_movements'),
            fetchErpStoreFromSupabase<DebitCreditNoteRecord[]>('ssa_debit_credit_notes'),
            fetchErpStoreFromSupabase<TallyPunchRecord[]>(TALLY_PUNCH_STORAGE_KEY),
            fetchErpStoreFromSupabase<CloudErpVoucherRecord[]>(CLOUD_ERP_RECORDS_STORAGE_KEY),
            fetchErpStoreFromSupabase<CompanyDetailProfile[]>(COMPANY_DETAILS_STORAGE_KEY),
            fetchErpStoreFromSupabase<PermanentLifecycleAuditRecord[]>(PERMANENT_AUDIT_STORAGE_KEY),
            fetchErpStoreFromSupabase<DeletionAuditLogRecord[]>(DELETION_AUDIT_STORAGE_KEY),
          ]);

          hydratePurchaseOrders(remotePOs);
          hydrateSaleOrders(remoteSOs);
          hydrateGrnRecords(remoteGrns);
          hydrateVendorBills(remoteBills);
          hydratePaymentTransactions(remotePayments);
          hydrateTasks(remoteTasks);
          hydrateTaskComments(remoteTaskComments);
          hydrateTaskAttachments(remoteTaskAttachments);
          hydrateTaskActivityLogs(remoteTaskLogs);
          hydrateTaskNotifications(remoteTaskNotifications);
          hydrateMarketingStockIssues(remoteMarketingIssues);
          hydrateMarketingInvoices(remoteMarketingInvoices);
          hydrateMarketingPayments(remoteMarketingPayments);
          hydrateManualStockMovements(remoteStockMovements);
          hydrateDebitCreditNotes(remoteDebitCreditNotes);
          hydrateTallyPunchRecords(remoteTallyPunchRecords);
          hydrateCloudErpRecords(remoteCloudErpRecords);
          hydrateCompanyProfiles(remoteCompanyProfiles);

          // Strictly append-only merge for permanent audit logs (never overwrite with empty/partial remote)
          if (Array.isArray(remoteLifecycleAudit) && remoteLifecycleAudit.length > 0) {
            setPermanentAuditLogs((prev) => {
              const merged = mergeImmutableAuditLogs(prev, remoteLifecycleAudit);
              try {
                localStorage.setItem(PERMANENT_AUDIT_STORAGE_KEY, JSON.stringify(merged));
              } catch {
                // ignore quota errors
              }
              return merged;
            });
          }
          if (Array.isArray(remoteDeletionAudit) && remoteDeletionAudit.length > 0) {
            setDeletionAuditLogs((prev) => {
              const merged = mergeImmutableAuditLogs(prev, remoteDeletionAudit);
              try {
                localStorage.setItem(DELETION_AUDIT_STORAGE_KEY, JSON.stringify(merged));
              } catch {
                // ignore quota errors
              }
              return merged;
            });
          }
        };

        if (immediateAll) {
          await loadOperationalData();
        } else {
          // Defer secondary operational hydration slightly so mobile paint & interaction stay instant
          window.setTimeout(() => {
            void loadOperationalData();
          }, 180);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to reload master records from cloud storage. Using cached local data.';
        setMastersLoadError(msg);
        setSupabaseError(msg);
      } finally {
        lastHydrateAtRef.current = Date.now();
        setIsHydratingUsers(false);
        setHasCompletedInitialUserHydration(true);
      }
    },
    [
      hydrateMasterRecords,
      hydrateItemsList,
      hydratePartyList,
      hydrateBaseUnits,
      hydrateConverters,
      hydratePurchaseOrders,
      hydrateGrnRecords,
      hydrateVendorBills,
      hydrateUsers,
      hydrateSaleOrders,
      hydratePaymentTransactions,
      hydrateTasks,
      hydrateTaskComments,
      hydrateTaskAttachments,
      hydrateTaskActivityLogs,
      hydrateTaskNotifications,
      hydrateMarketingStockIssues,
      hydrateMarketingInvoices,
      hydrateMarketingPayments,
      hydrateManualStockMovements,
      hydrateDebitCreditNotes,
      hydrateTallyPunchRecords,
      hydrateCloudErpRecords,
      hydrateCompanyProfiles,
    ]
  );

  // Unified real-time Inventory Ledger Snapshot (Single Source of Truth across GRNs, Sale Orders, Marketing Sales, Manual Movements & Reports)
  const inventorySnapshot = useMemo(
    () =>
      buildInventoryLedgerSnapshot({
        itemsList,
        grnRecords,
        saleOrders,
        marketingStockIssues,
        manualMovements: manualStockMovements,
        purchaseOrders,
        vendorBills,
      }),
    [
      itemsList,
      grnRecords,
      saleOrders,
      marketingStockIssues,
      manualStockMovements,
      purchaseOrders,
      vendorBills,
    ]
  );

  const warehouseStock = inventorySnapshot.warehouseStock;

  // Automatically evaluate deduplicated Due Today and Overdue reminders locally (never writes on mount)
  useEffect(() => {
    if (tasks.length === 0) return;
    const todayIso = getBusinessTodayIso();
    setTaskNotificationsLocal((prev) => generateDueDateNotifications(tasks, prev, todayIso));
  }, [tasks, setTaskNotificationsLocal]);

  useEffect(() => {
    try {
      localStorage.setItem('ssa_warehouse_stock', JSON.stringify(warehouseStock));
    } catch {
      // ignore storage quota errors
    }
  }, [warehouseStock]);

  const appendImmutableAuditRecords = useCallback(
    (
      deletionLog: DeletionAuditLogRecord | null,
      lifecycleLogs: PermanentLifecycleAuditRecord[]
    ) => {
      try {
        if (deletionLog) {
          setDeletionAuditLogs((prev) => {
            const existingRaw = localStorage.getItem(DELETION_AUDIT_STORAGE_KEY);
            let stored: DeletionAuditLogRecord[] = [];
            try {
              const parsed = existingRaw ? JSON.parse(existingRaw) : [];
              if (Array.isArray(parsed)) stored = parsed;
            } catch {
              stored = [];
            }
            const next = mergeImmutableAuditLogs(
              mergeImmutableAuditLogs(prev, stored),
              [deletionLog]
            );
            localStorage.setItem(DELETION_AUDIT_STORAGE_KEY, JSON.stringify(next));
            void syncErpStoreToSupabase(DELETION_AUDIT_STORAGE_KEY, next);
            return next;
          });
        }
        if (lifecycleLogs.length > 0) {
          setPermanentAuditLogs((prev) => {
            const existingRaw = localStorage.getItem(PERMANENT_AUDIT_STORAGE_KEY);
            let stored: PermanentLifecycleAuditRecord[] = [];
            try {
              const parsed = existingRaw ? JSON.parse(existingRaw) : [];
              if (Array.isArray(parsed)) stored = parsed;
            } catch {
              stored = [];
            }
            const next = mergeImmutableAuditLogs(
              mergeImmutableAuditLogs(prev, stored),
              lifecycleLogs
            );
            localStorage.setItem(PERMANENT_AUDIT_STORAGE_KEY, JSON.stringify(next));
            void syncErpStoreToSupabase(PERMANENT_AUDIT_STORAGE_KEY, next);
            return next;
          });
        }
      } catch {
        // Never allow storage quota errors to block cascade consistency
      }
    },
    []
  );

  const logAuditEvent = useCallback(
    (params: {
      action: TransactionLifecycleAction;
      moduleKey: string;
      moduleName: string;
      recordId: string;
      recordReference: string;
      summary: string;
      snapshot?: unknown;
    }) => {
      const record = createLifecycleAuditRecord({
        action: params.action,
        moduleKey: params.moduleKey,
        moduleName: params.moduleName,
        recordId: params.recordId,
        recordReference: params.recordReference,
        currentUser: {
          id: currentUser.id,
          name: currentUser.name,
          role: currentUser.role,
        },
        summary: params.summary,
        snapshot: params.snapshot,
      });
      appendImmutableAuditRecords(null, [record]);
    },
    [appendImmutableAuditRecords, currentUser.id, currentUser.name, currentUser.role]
  );

  const handleCreateCompany = (input: CompanyDetailFormInput) => {
    const { companies: next, created } = createCompanyDetailRecord(
      input,
      companyProfiles,
      currentUser.name
    );
    setCompanyProfiles(next);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'company-detail',
      moduleName: 'Company Detail',
      recordId: created.id,
      recordReference: created.companyName,
      summary: `Added Company Detail "${created.companyName}" (GSTIN: ${created.gstNumber || 'N/A'})${created.isDefault ? ' as Active Default' : ''}.`,
      snapshot: created,
    });
    addToast('success', `Saved company "${created.companyName}" for PO & billing formats.`);
  };

  const handleUpdateCompany = (id: string, input: CompanyDetailFormInput) => {
    const { companies: next, updated } = updateCompanyDetailRecord(
      companyProfiles,
      id,
      input,
      currentUser.name
    );
    if (!updated) return;
    setCompanyProfiles(next);
    logAuditEvent({
      action: 'UPDATED',
      moduleKey: 'company-detail',
      moduleName: 'Company Detail',
      recordId: updated.id,
      recordReference: updated.companyName,
      summary: `Updated Company Detail "${updated.companyName}" (GSTIN: ${updated.gstNumber || 'N/A'}).`,
      snapshot: updated,
    });
    addToast('success', `Updated company "${updated.companyName}".`);
  };

  const handleSetDefaultCompany = (id: string) => {
    const target = companyProfiles.find((c) => c.id === id);
    if (!target) return;
    const next = setDefaultCompanyProfile(companyProfiles, id, currentUser.name);
    setCompanyProfiles(next);
    logAuditEvent({
      action: 'UPDATED',
      moduleKey: 'company-detail',
      moduleName: 'Company Detail',
      recordId: target.id,
      recordReference: target.companyName,
      summary: `Set "${target.companyName}" as active billing & PO company profile.`,
      snapshot: target,
    });
    addToast('success', `"${target.companyName}" is now active for Purchase Orders & Billing.`);
  };

  const handleDeleteCompany = (id: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'company-detail').canDelete;
    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete Company Details.');
      return;
    }
    const { companies: next, deleted } = deleteCompanyDetailRecord(companyProfiles, id);
    if (!deleted) return;
    setCompanyProfiles(next);
    const delLog = createDeletionAuditLog({
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      moduleKey: 'company-detail',
      moduleName: 'Company Detail',
      recordId: deleted.id,
      recordTitle: deleted.companyName,
      details: `Deleted Company Detail "${deleted.companyName}" (GSTIN: ${deleted.gstNumber || 'N/A'}).`,
    });
    const lifecycleLog = createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'company-detail',
      moduleName: 'Company Detail',
      recordId: deleted.id,
      recordReference: deleted.companyName,
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      summary: `Deleted Company Detail "${deleted.companyName}".`,
      snapshot: deleted,
    });
    appendImmutableAuditRecords(delLog, [lifecycleLog]);
    addToast('success', `Deleted company "${deleted.companyName}" and logged audit record.`);
  };

  const handleCreatePO = (newPO: PurchaseOrder) => {
    const attributedPO: PurchaseOrder = {
      ...newPO,
      createdBy: newPO.createdBy || currentUser.name,
      createdByRole: newPO.createdByRole || currentUser.role,
    };
    setPurchaseOrders((prev) => [attributedPO, ...prev]);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'purchase-orders',
      moduleName: 'Purchase Orders (PO)',
      recordId: attributedPO.id,
      recordReference: attributedPO.poNumber,
      summary: `Created PO ${attributedPO.poNumber} for ${attributedPO.vendorName} (₹${attributedPO.grandTotal.toFixed(2)}, ${attributedPO.items.length} item(s)).`,
      snapshot: attributedPO,
    });
    addToast(
      'success',
      `Purchase Order ${attributedPO.poNumber} created successfully for ${attributedPO.vendorName}.`
    );
  };

  const handlePreviewDeletePO = useCallback(
    (poId: string) =>
      previewPurchaseOrderCascadeImpact(
        {
          purchaseOrders,
          grnRecords,
          vendorBills,
          paymentTransactions,
          manualStockMovements,
          saleOrders,
        },
        poId
      ),
    [
      purchaseOrders,
      grnRecords,
      vendorBills,
      paymentTransactions,
      manualStockMovements,
      saleOrders,
    ]
  );

  const handleDeletePO = (poId: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'purchase-orders').canDelete;

    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete Purchase Orders.');
      return;
    }

    const result = executePurchaseOrderCascadeDelete(
      {
        purchaseOrders,
        grnRecords,
        vendorBills,
        paymentTransactions,
        manualStockMovements,
        saleOrders,
      },
      poId,
      {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      }
    );

    if (!result.found || !result.deletedPo || !result.summary) return;

    // Simultaneously commit all cascading updates & deletions across every ERP module
    setPurchaseOrders(result.nextState.purchaseOrders);
    setGrnRecords(result.nextState.grnRecords);
    setVendorBills(result.nextState.vendorBills);
    setPaymentTransactions(result.nextState.paymentTransactions);
    setManualStockMovements(result.nextState.manualStockMovements);
    setSaleOrders(result.nextState.saleOrders);

    // Permanently append immutable deletion & cascading reversal audit records
    appendImmutableAuditRecords(result.deletionAuditLog, result.lifecycleAuditLogs);

    const s = result.summary;
    const cascadeBits: string[] = [];
    if (s.removedGrnIds.length > 0 || s.recalculatedGrnIds.length > 0) {
      cascadeBits.push(
        `${s.removedGrnIds.length} GRN(s) removed${
          s.recalculatedGrnIds.length > 0 ? `, ${s.recalculatedGrnIds.length} updated` : ''
        }`
      );
    }
    if (s.totalReversedUnits > 0) {
      cascadeBits.push(`${s.totalReversedUnits} stock unit(s) reversed`);
    }
    if (s.removedVendorBillIds.length > 0 || s.recalculatedVendorBillIds.length > 0) {
      cascadeBits.push(
        `${s.removedVendorBillIds.length} bill(s) removed${
          s.recalculatedVendorBillIds.length > 0
            ? `, ${s.recalculatedVendorBillIds.length} updated`
            : ''
        }`
      );
    }
    if (s.removedPaymentIds.length > 0) {
      cascadeBits.push(`${s.removedPaymentIds.length} payment(s) reversed`);
    }
    if (s.removedSaleOrderIds.length > 0) {
      cascadeBits.push(`${s.removedSaleOrderIds.length} linked SO(s) removed`);
    }

    addToast(
      'success',
      cascadeBits.length > 0
        ? `Deleted PO ${s.poNumber} and cascaded reversals: ${cascadeBits.join(' · ')}.`
        : `Deleted PO ${s.poNumber} and recorded immutable audit log.`
    );
  };

  // GRN Cascade Delete (Admin-only, preserves existing GRN -> PO auto-sync logic completely untouched)
  const handlePreviewDeleteGRN = useCallback(
    (grnId: string) =>
      previewGrnCascadeImpact(
        {
          purchaseOrders,
          grnRecords,
          vendorBills,
          paymentTransactions,
          manualStockMovements,
          saleOrders,
        },
        grnId
      ),
    [
      purchaseOrders,
      grnRecords,
      vendorBills,
      paymentTransactions,
      manualStockMovements,
      saleOrders,
    ]
  );

  const handleDeleteGRN = (grnId: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'purchase-receiving').canDelete;

    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete Goods Receipts (GRN).');
      return;
    }

    const result = executeGrnCascadeDelete(
      {
        purchaseOrders,
        grnRecords,
        vendorBills,
        paymentTransactions,
        manualStockMovements,
        saleOrders,
      },
      grnId,
      {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
      }
    );

    if (!result.found || !result.deletedGrn || !result.summary) return;

    setPurchaseOrders(result.nextState.purchaseOrders);
    setGrnRecords(result.nextState.grnRecords);
    setVendorBills(result.nextState.vendorBills);
    setPaymentTransactions(result.nextState.paymentTransactions);
    setManualStockMovements(result.nextState.manualStockMovements);
    setSaleOrders(result.nextState.saleOrders);

    appendImmutableAuditRecords(result.deletionAuditLog, result.lifecycleAuditLogs);

    const s = result.summary;
    const bits: string[] = [];
    if (s.totalReversedUnits > 0) bits.push(`${s.totalReversedUnits} stock unit(s) reversed`);
    if (s.removedVendorBillNumbers.length > 0) {
      bits.push(`${s.removedVendorBillNumbers.length} bill(s) removed (${s.removedVendorBillNumbers.join(', ')})`);
    }
    if (s.removedPaymentIds.length > 0) {
      bits.push(`${s.removedPaymentIds.length} payment(s) reversed`);
    }
    if (s.reopenedPoNumbers.length > 0) {
      bits.push(`reopened ${s.reopenedPoNumbers.join(', ')}`);
    }
    if (s.removedSaleOrderNumbers.length > 0) {
      bits.push(`removed ${s.removedSaleOrderNumbers.join(', ')}`);
    }

    addToast(
      'success',
      bits.length > 0
        ? `Deleted GRN ${s.rcvNumber} and cascaded cleanup: ${bits.join(' · ')}.`
        : `Deleted GRN ${s.rcvNumber} and logged permanent audit record.`
    );
  };

  // Sale Order handlers (Inventory Ledger & Warehouse Stock update automatically from saleOrders)
  const handleCreateDirectSO = (input: CreateDirectSOInput) => {
    const { orders: nextOrdersRaw, created: createdRaw } = createDirectSaleOrder(saleOrders, input);
    const created: SaleOrder = {
      ...createdRaw,
      createdBy: currentUser.name,
      createdByRole: currentUser.role,
    };
    const nextOrders = nextOrdersRaw.map((o) => (o.id === created.id ? created : o));
    setSaleOrders(nextOrders);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'sale-orders',
      moduleName: 'Sale Orders (SO)',
      recordId: created.id,
      recordReference: created.soNumber,
      summary: `Created Direct Sale Order ${created.soNumber} for ${created.customerName} (₹${created.grandTotal.toFixed(2)}).`,
      snapshot: created,
    });
    addToast(
      'success',
      `Direct Sale Order ${created.soNumber} created for ${created.customerName} (Inventory Ledger updated).`
    );
  };

  const handleUpdateSO = (
    orderId: string,
    updates: Partial<
      Pick<
        SaleOrder,
        | 'soNumber'
        | 'orderDate'
        | 'customerId'
        | 'customerName'
        | 'deliveryAddress'
        | 'status'
        | 'items'
        | 'remarks'
      >
    >
  ) => {
    const { orders: nextOrdersRaw, previous, updated: updatedRaw } = updateSaleOrder(
      saleOrders,
      orderId,
      updates
    );
    const nowIso = new Date().toISOString();
    const updated = updatedRaw
      ? {
          ...updatedRaw,
          updatedBy: currentUser.name,
          updatedAt: nowIso,
        }
      : null;
    const nextOrders = updated
      ? nextOrdersRaw.map((o) => (o.id === updated.id ? updated : o))
      : nextOrdersRaw;
    setSaleOrders(nextOrders);
    if (previous && updated) {
      logAuditEvent({
        action: 'UPDATED',
        moduleKey: 'sale-orders',
        moduleName: 'Sale Orders (SO)',
        recordId: updated.id,
        recordReference: updated.soNumber,
        summary: `Updated Sale Order ${updated.soNumber} (${updated.customerName}, status: ${updated.status}, total ₹${updated.grandTotal.toFixed(2)}).`,
        snapshot: updated,
      });
      addToast('success', `Sale Order ${updated.soNumber} updated and Inventory Ledger synced.`);
    }
  };

  const handleDeleteSO = (orderId: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'sale-orders').canDelete;
    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete Sale Orders.');
      return;
    }

    const { orders: nextOrders, deleted } = deleteSaleOrder(saleOrders, orderId);
    if (!deleted) return;

    // Also reverse any AR payment transactions linked to this Sale Order
    const linkedPayments = paymentTransactions.filter(
      (tx) => tx.entryType === 'Sale Order' && tx.docId === deleted.id
    );
    const nextPayments =
      linkedPayments.length > 0
        ? paymentTransactions.filter(
            (tx) => !(tx.entryType === 'Sale Order' && tx.docId === deleted.id)
          )
        : paymentTransactions;

    setSaleOrders(nextOrders);
    if (linkedPayments.length > 0) {
      setPaymentTransactions(nextPayments);
    }

    const delLog = createDeletionAuditLog({
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      moduleKey: 'sale-orders',
      moduleName: 'Sale Orders (SO)',
      recordId: deleted.id,
      recordTitle: deleted.soNumber,
      details: `Deleted ${deleted.orderType} Sale Order ${deleted.soNumber} (${deleted.customerName}, ₹${deleted.grandTotal.toFixed(2)})${
        linkedPayments.length > 0 ? ` and reversed ${linkedPayments.length} customer receipt(s)` : ''
      }.`,
    });
    const lifecycleLogs: PermanentLifecycleAuditRecord[] = [
      createLifecycleAuditRecord({
        action: 'DELETED',
        moduleKey: 'sale-orders',
        moduleName: 'Sale Orders (SO)',
        recordId: deleted.id,
        recordReference: deleted.soNumber,
        currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
        summary: `Deleted ${deleted.orderType} Sale Order ${deleted.soNumber} for ${deleted.customerName} (₹${deleted.grandTotal.toFixed(2)}).`,
        snapshot: deleted,
      }),
    ];
    if (linkedPayments.length > 0) {
      lifecycleLogs.push(
        createLifecycleAuditRecord({
          action: 'CASCADING_REVERSAL',
          moduleKey: 'payment',
          moduleName: 'Payment & Receipts',
          recordId: deleted.id,
          recordReference: deleted.soNumber,
          currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
          summary: `Reversed ${linkedPayments.length} receipt(s) totaling ₹${linkedPayments
            .reduce((s, p) => s + p.amount, 0)
            .toFixed(2)} following deletion of ${deleted.soNumber}.`,
          snapshot: linkedPayments,
        })
      );
    }
    appendImmutableAuditRecords(delLog, lifecycleLogs);

    addToast(
      'success',
      deleted.affectsWarehouseStock
        ? `Deleted Sale Order ${deleted.soNumber} and restored reserved Warehouse stock.`
        : `Deleted Party-to-Party Sale Order ${deleted.soNumber}.`
    );
  };

  const handleAutoLinkSaleOrderFromGRN = (grn: GRNRecord): string | void => {
    const { orders: nextOrdersRaw, linkedOrder: linkedRaw, isNew } = upsertAutoLinkedSaleOrderFromGRN(
      saleOrders,
      grn
    );
    if (!linkedRaw) return;
    const linkedOrder: SaleOrder = {
      ...linkedRaw,
      createdBy: linkedRaw.createdBy || currentUser.name,
      createdByRole: linkedRaw.createdByRole || currentUser.role,
    };
    const nextOrders = nextOrdersRaw.map((o) => (o.id === linkedOrder.id ? linkedOrder : o));
    setSaleOrders(nextOrders);
    logAuditEvent({
      action: isNew ? 'CREATED' : 'UPDATED',
      moduleKey: 'sale-orders',
      moduleName: 'Sale Orders (SO)',
      recordId: linkedOrder.id,
      recordReference: linkedOrder.soNumber,
      summary: isNew
        ? `Auto-linked Sale Order ${linkedOrder.soNumber} generated from Direct Shipment GRN ${grn.rcvNumber}.`
        : `Auto-linked Sale Order ${linkedOrder.soNumber} synced with GRN ${grn.rcvNumber}.`,
      snapshot: linkedOrder,
    });
    addToast(
      'success',
      isNew
        ? `Auto-linked Sale Order ${linkedOrder.soNumber} generated from Direct Shipment GRN ${grn.rcvNumber} (Warehouse stock unchanged).`
        : `Auto-linked Sale Order ${linkedOrder.soNumber} synced with approved GRN ${grn.rcvNumber}.`
    );
    return linkedOrder.soNumber;
  };

  const handleWarehouseStockReceived = (grn: GRNRecord) => {
    setGrnRecords((prev) => [grn, ...prev.filter((g) => g.id !== grn.id)]);
  };

  const handleRecordManualMovement = (
    input: CreateManualMovementInput
  ): { ok: boolean; error?: string } => {
    const sku = normalizeInventorySku(input.itemCode);
    const matchedItem = itemsList.find((i) => normalizeInventorySku(i.code) === sku);
    const availableStock = Number(warehouseStock[sku] ?? warehouseStock[input.itemCode] ?? 0);
    const validation = validateManualMovementInput(input, itemsList, availableStock);
    if (!validation.valid || !matchedItem) {
      return { ok: false, error: validation.error || 'Invalid stock movement.' };
    }

    const record = createManualStockMovementRecord(
      input,
      matchedItem,
      manualStockMovements,
      currentUser.name
    );
    setManualStockMovements((prev) => [record, ...prev]);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'inventory',
      moduleName: 'Inventory Stock Movements',
      recordId: record.id,
      recordReference: record.docNumber,
      summary: `Posted ${record.movementType} (${record.direction === 'IN' ? '+' : '-'}${record.quantity} ${record.uom}) for ${record.itemCode} (${record.itemName}).`,
      snapshot: record,
    });
    addToast(
      'success',
      `Posted ${record.movementType} (${record.direction === 'IN' ? '+' : '-'}${record.quantity} ${record.uom}) for ${record.itemCode} (${record.docNumber}).`
    );
    return { ok: true };
  };

  const handleDeleteManualMovement = (movementId: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'inventory').canDelete;
    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete inventory stock movements.');
      return;
    }
    const target = manualStockMovements.find((m) => m.id === movementId);
    if (!target) return;
    setManualStockMovements((prev) => prev.filter((m) => m.id !== movementId));
    const delLog = createDeletionAuditLog({
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      moduleKey: 'inventory',
      moduleName: 'Inventory Stock Movements',
      recordId: target.id,
      recordTitle: target.docNumber,
      details: `Deleted manual ${target.movementType} ${target.docNumber} (${target.direction} ${target.quantity} ${target.uom} of ${target.itemCode}).`,
    });
    const lifecycleLog = createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'inventory',
      moduleName: 'Inventory Stock Movements',
      recordId: target.id,
      recordReference: target.docNumber,
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      summary: `Deleted stock movement ${target.docNumber} (${target.itemCode}, ${target.direction} ${target.quantity} ${target.uom}) and recalculated Warehouse stock.`,
      snapshot: target,
    });
    appendImmutableAuditRecords(delLog, [lifecycleLog]);
    addToast(
      'warning',
      `Removed movement ${target.docNumber} (${target.itemCode}) and recalculated Inventory Ledger.`
    );
  };

  const handleVendorBillGenerated = (bill: VendorBillRecord) => {
    const attributedBill: VendorBillRecord = {
      ...bill,
      createdBy: bill.createdBy || currentUser.name,
      createdByRole: bill.createdByRole || currentUser.role,
    };
    setVendorBills((prev) => [attributedBill, ...prev.filter((b) => b.id !== attributedBill.id)]);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'purchase-receiving',
      moduleName: 'Vendor Billing',
      recordId: attributedBill.id,
      recordReference: attributedBill.billNumber,
      summary: `Generated Vendor Bill ${attributedBill.billNumber} from ${attributedBill.rcvNumber} for ${attributedBill.vendorName} (₹${attributedBill.grandTotal.toFixed(2)}).`,
      snapshot: attributedBill,
    });
  };

  // Payment handlers
  const handleRecordPaymentTransaction = (
    input: RecordPaymentFormInput,
    targetRow: PaymentLedgerRow
  ) => {
    const tx = createPaymentTransaction(input, targetRow, new Date().toISOString(), {
      name: currentUser.name,
      role: currentUser.role,
    });
    const txLabel =
      targetRow.entryType === 'Vendor'
        ? 'Vendor Payment'
        : targetRow.entryType === 'Debit Note'
        ? 'Debit Note Settlement'
        : 'Sales Receipt';
    setPaymentTransactions((prev) => [tx, ...prev]);
    logAuditEvent({
      action: 'PAYMENT_RECEIPT',
      moduleKey: 'payment',
      moduleName: 'Payment & Receipts',
      recordId: tx.id,
      recordReference: tx.docNumber,
      summary: `${txLabel} of ₹${tx.amount.toFixed(2)} via ${tx.paymentMode} for ${targetRow.docNumber} (${targetRow.partyName}).`,
      snapshot: tx,
    });
    addToast(
      'success',
      `${txLabel} of ₹${tx.amount.toFixed(2)} recorded for ${targetRow.docNumber} (${targetRow.partyName}).`
    );
  };

  // Billing & Punch to Tally handlers (persisted locally + synced to Supabase ssa_erp_store)
  const handleUpdateCloudConfig = (next: CloudErpConnectionConfig) => {
    if (!canAccessDeveloperConfig(currentUser)) {
      addToast('warning', 'Developer configuration settings are restricted to Admin users only.');
      return;
    }
    const { config: normalized } = normalizeCloudErpConfig(next);
    setCloudErpConfig(normalized);
    try {
      localStorage.setItem(CLOUD_ERP_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
    if (isSupabaseConfigured) {
      void syncErpStoreToSupabase(CLOUD_ERP_CONFIG_STORAGE_KEY, normalized);
    }
  };

  const handleVerifyTallyVoucher = async (
    row: BillingReconciliationRow
  ): Promise<{ ok: boolean; error?: string }> => {
    const existingDuplicate =
      cloudErpRecords.length > 0
        ? findExistingTallyVoucher(row.local, cloudErpRecords)
        : null;
    if (existingDuplicate) {
      const dupMsg = formatDuplicateTallyMessage(
        existingDuplicate.voucherNo,
        existingDuplicate.date
      );
      addToast('warning', dupMsg);
      return { ok: false, error: dupMsg };
    }

    const nowIso = new Date().toISOString();
    const recordId = `tp-${row.local.id}`;
    const prevRecords = tallyPunchRecordsRef.current;
    const existing = prevRecords.find((p) => p.voucherId === row.local.id);
    const isResolvingMismatch =
      row.matchState === 'Mismatch' ||
      row.matchState === 'Missing in Cloud' ||
      row.syncStatus === 'Mismatch';
    const updated: TallyPunchRecord = {
      id: existing?.id || recordId,
      voucherId: row.local.id,
      voucherNo: row.local.voucherNo,
      category: row.local.category,
      status: 'Verified',
      verifiedBy: currentUser.name,
      verifiedByRole: currentUser.role,
      verifiedAt: nowIso,
      punchedBy: existing?.punchedBy,
      punchedByRole: existing?.punchedByRole,
      punchedAt: existing?.punchedAt,
      tallyRef: existing?.tallyRef,
      resolvedMismatch: isResolvingMismatch || existing?.resolvedMismatch,
      resolvedReason: isResolvingMismatch
        ? row.diffs.map((d) => `${d.field}: ${d.localValue} vs ${d.cloudValue}`).join('; ') ||
          row.matchState
        : existing?.resolvedReason,
    };
    const nextRecords = [
      updated,
      ...prevRecords.filter((p) => p.voucherId !== row.local.id),
    ];

    const saveRes = await syncErpStoreToSupabase(TALLY_PUNCH_STORAGE_KEY, nextRecords, {
      changedRecords: [updated],
    });
    if (!saveRes.ok) {
      const errMsg =
        saveRes.error ||
        `Could not save Verified status for ${row.local.voucherNo}. Please try again.`;
      addToast('warning', `Save failed: ${errMsg}`);
      return { ok: false, error: errMsg };
    }

    tallyPunchRecordsRef.current = nextRecords;
    setLocalOnlyTallyPunchRecords(nextRecords);

    logAuditEvent({
      action: 'APPROVED',
      moduleKey: 'billing-tally',
      moduleName: 'Billing & Punch to Tally',
      recordId: row.local.id,
      recordReference: row.local.voucherNo,
      summary: `Verified ${row.local.category} ${row.local.voucherNo} (${row.local.partyName}, ₹${row.local.totalAmount.toFixed(2)}) for TallyPrime punch (${row.matchState}).`,
      snapshot: {
        local: row.local,
        cloud: row.cloud,
        matchState: row.matchState,
        verifiedAt: nowIso,
      },
    });
    addToast('success', 'Verified and ready to punch');
    return { ok: true };
  };

  const handlePunchToTally = (
    rows: BillingReconciliationRow[],
    exportFormat: 'xml' | 'json'
  ) => {
    if (rows.length === 0) return;
    const nowIso = new Date().toISOString();
    const batchTag = `TLY-${nowIso.slice(0, 10).replace(/-/g, '')}-${String(
      Math.floor(100 + Math.random() * 900)
    )}`;

    setTallyPunchRecords((prev) => {
      const byVoucherId = new Map<string, TallyPunchRecord>(
        prev.map((rec) => [rec.voucherId, rec])
      );
      for (const row of rows) {
        const existing = byVoucherId.get(row.local.id);
        byVoucherId.set(row.local.id, {
          id: existing?.id || `tp-${row.local.id}`,
          voucherId: row.local.id,
          voucherNo: row.local.voucherNo,
          category: row.local.category,
          status: 'Punched to Tally',
          verifiedBy: existing?.verifiedBy || currentUser.name,
          verifiedByRole: existing?.verifiedByRole || currentUser.role,
          verifiedAt: existing?.verifiedAt || nowIso,
          punchedBy: currentUser.name,
          punchedByRole: currentUser.role,
          punchedAt: nowIso,
          tallyRef: `${batchTag}/${row.local.voucherNo}`,
        });
      }
      return Array.from(byVoucherId.values());
    });

    const auditEntries: PermanentLifecycleAuditRecord[] = rows.map((row) =>
      createLifecycleAuditRecord({
        action: 'APPROVED',
        moduleKey: 'billing-tally',
        moduleName: 'Billing & Punch to Tally',
        recordId: row.local.id,
        recordReference: row.local.voucherNo,
        currentUser: {
          id: currentUser.id,
          name: currentUser.name,
          role: currentUser.role,
        },
        summary: `Punched ${row.local.category} ${row.local.voucherNo} (${row.local.partyName}, ₹${row.local.totalAmount.toFixed(2)}, ${row.local.linkedPayments.length} linked payment(s)) to TallyPrime via ${exportFormat.toUpperCase()} (${batchTag}).`,
        snapshot: {
          tallyBatchRef: batchTag,
          exportFormat,
          punchedAt: nowIso,
          local: row.local,
          matchState: row.matchState,
        },
      })
    );
    appendImmutableAuditRecords(null, auditEntries);

    addToast(
      'success',
      rows.length === 1
        ? `Punched ${rows[0].local.voucherNo} to TallyPrime (${exportFormat.toUpperCase()} package exported).`
        : `Punched ${rows.length} verified vouchers to TallyPrime (${exportFormat.toUpperCase()} batch ${batchTag}).`
    );
  };

  // Debit & Credit Notes handlers
  const handleCreateDebitCreditNote = (note: DebitCreditNoteRecord) => {
    const attributed: DebitCreditNoteRecord = {
      ...note,
      createdBy: note.createdBy || currentUser.name,
      createdByRole: note.createdByRole || currentUser.role,
    };
    setDebitCreditNotes((prev) => [attributed, ...prev]);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'debit-credit-notes',
      moduleName: 'Debit & Credit Notes',
      recordId: attributed.id,
      recordReference: attributed.voucherNo,
      summary: `Created ${attributed.noteType} ${attributed.voucherNo} for ${attributed.partyName} (₹${attributed.amount.toFixed(2)}).`,
      snapshot: attributed,
    });
    addToast(
      'success',
      `${attributed.noteType} ${attributed.voucherNo} posted to ${attributed.partyName} ledger.`
    );
  };

  const handleDeleteDebitCreditNote = (noteId: string) => {
    const canDelete =
      currentUser.role === 'Admin' &&
      getUserModulePermissions(currentUser, 'debit-credit-notes').canDelete;
    if (!canDelete) {
      addToast('warning', 'Only Administrators can delete Debit or Credit Notes.');
      return;
    }
    const target = debitCreditNotes.find((n) => n.id === noteId);
    if (!target) return;
    setDebitCreditNotes((prev) => prev.filter((n) => n.id !== noteId));
    const delLog = createDeletionAuditLog({
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      moduleKey: 'debit-credit-notes',
      moduleName: 'Debit & Credit Notes',
      recordId: target.id,
      recordTitle: target.voucherNo,
      details: `Deleted ${target.noteType} ${target.voucherNo} for ${target.partyName} (₹${target.amount.toFixed(2)}).`,
    });
    const lifecycleLog = createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'debit-credit-notes',
      moduleName: 'Debit & Credit Notes',
      recordId: target.id,
      recordReference: target.voucherNo,
      currentUser: { id: currentUser.id, name: currentUser.name, role: currentUser.role },
      summary: `Deleted ${target.noteType} ${target.voucherNo} for ${target.partyName} (₹${target.amount.toFixed(2)}) and recalculated Debit-Credit Ledger.`,
      snapshot: target,
    });
    appendImmutableAuditRecords(delLog, [lifecycleLog]);
    addToast('success', `Deleted ${target.noteType} ${target.voucherNo} and updated ledger.`);
  };

  const handleRefreshPaymentData = useCallback(async () => {
    try {
      const savedGrns = localStorage.getItem('ssa_grn_records');
      if (savedGrns) {
        const parsedGrns = JSON.parse(savedGrns);
        if (Array.isArray(parsedGrns) && parsedGrns.length > 0) hydrateGrnRecords(parsedGrns);
      }
      const savedBills = localStorage.getItem('ssa_vendor_bills');
      if (savedBills) {
        const parsed = JSON.parse(savedBills);
        if (Array.isArray(parsed) && parsed.length > 0) hydrateVendorBills(parsed);
      }
      const savedParties = localStorage.getItem('ssa_parties_list');
      if (savedParties) {
        const parsedParties = JSON.parse(savedParties);
        if (Array.isArray(parsedParties) && parsedParties.length > 0) {
          hydratePartyList(parsedParties);
        }
      }
      setMastersLoadError(null);
      await hydrateFromSupabase(true);
    } catch {
      setMastersLoadError(
        'Master party directory refresh encountered a storage issue. Ledger continues using fallback parties.'
      );
    }
  }, [hydrateFromSupabase, hydratePartyList, hydrateGrnRecords, hydrateVendorBills]);

  // Unified Master Directory records (Items + Parties + UoMs + Master Records)
  const unifiedMasterRecords = useMemo(
    () =>
      buildUnifiedMasterRecords({
        masterRecords,
        itemsList,
        partyList,
        baseUnits,
        converters,
      }),
    [masterRecords, itemsList, partyList, baseUnits, converters]
  );

  const handleToggleMasterStatus = (id: string) => {
    if (itemsList.some((i) => i.id === id)) {
      handleToggleItemStatus(id);
      return;
    }
    if (partyList.some((p) => p.id === id)) {
      handleTogglePartyStatus(id);
      return;
    }
    if (baseUnits.some((u) => u.id === id)) {
      const updated = toggleBaseUnitStatus(baseUnits, id);
      setBaseUnits(updated);
      const target = updated.find((u) => u.id === id);
      if (target) {
        addToast(
          target.status === 'Active' ? 'success' : 'warning',
          `Base Unit ${target.code} (${target.name}) marked as ${target.status}.`
        );
      }
      return;
    }
    if (converters.some((c) => c.id === id)) {
      const updated = toggleConverterStatus(converters, id);
      setConverters(updated);
      const target = updated.find((c) => c.id === id);
      if (target) {
        addToast(
          target.status === 'Active' ? 'success' : 'warning',
          `Unit Converter ${target.code} (${target.name}) marked as ${target.status}.`
        );
      }
      return;
    }

    const updated = toggleRecordStatus(masterRecords, id);
    setMasterRecords(updated);
    const target = updated.find((r) => r.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Record ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  const handleUpdateMasterRecord = (
    id: string,
    updates: Partial<Pick<MasterRecord, 'code' | 'name' | 'subText' | 'type' | 'status'>>
  ) => {
    if (itemsList.some((i) => i.id === id)) {
      const updated = updateItem(itemsList, id, {
        code: updates.code !== undefined ? updates.code.trim().toUpperCase() : undefined,
        name: updates.name !== undefined ? updates.name.trim() : undefined,
        status: updates.status,
      });
      setItemsList(updated);
      const target = updated.find((i) => i.id === id);
      if (target) {
        addToast('success', `Updated item ${target.code} (${target.name}).`);
      }
      return;
    }
    if (partyList.some((p) => p.id === id)) {
      const updated = updateParty(partyList, id, {
        name: updates.name,
        status: updates.status,
      });
      setPartyList(
        updates.code !== undefined
          ? updated.map((p) =>
              p.id === id ? { ...p, code: updates.code!.trim().toUpperCase() } : p
            )
          : updated
      );
      const target = updated.find((p) => p.id === id);
      if (target) {
        addToast('success', `Updated party ${updates.code?.trim().toUpperCase() || target.code} (${target.name}).`);
      }
      return;
    }
    if (baseUnits.some((u) => u.id === id)) {
      const updated = updateBaseUnit(baseUnits, id, {
        code: updates.code,
        name: updates.name,
        status: updates.status,
      });
      setBaseUnits(updated);
      const target = updated.find((u) => u.id === id);
      if (target) {
        addToast('success', `Updated base unit ${target.code} (${target.name}).`);
      }
      return;
    }
    if (converters.some((c) => c.id === id)) {
      const updated = updateConverter(converters, id, {
        code: updates.code,
        name: updates.name,
        ratio: updates.subText,
        status: updates.status,
      });
      setConverters(updated);
      const target = updated.find((c) => c.id === id);
      if (target) {
        addToast('success', `Updated unit converter ${target.code} (${target.name}).`);
      }
      return;
    }

    const updated = updateMasterRecord(masterRecords, id, updates);
    setMasterRecords(updated);
    const target = updated.find((r) => r.id === id);
    if (target) {
      addToast('success', `Updated master record ${target.code} (${target.name}).`);
    }
  };

  const handleDeleteMasterRecord = (id: string) => {
    const itemTarget = itemsList.find((i) => i.id === id);
    if (itemTarget) {
      setItemsList(deleteItem(itemsList, id));
      setMasterRecords((prev) => deleteMasterRecord(prev, id));
      addToast('success', `Deleted item ${itemTarget.code} (${itemTarget.name}).`);
      return;
    }
    const partyTarget = partyList.find((p) => p.id === id);
    if (partyTarget) {
      setPartyList(deleteParty(partyList, id));
      setMasterRecords((prev) => deleteMasterRecord(prev, id));
      addToast('success', `Deleted party ${partyTarget.code} (${partyTarget.name}).`);
      return;
    }
    const baseUnitTarget = baseUnits.find((u) => u.id === id);
    if (baseUnitTarget) {
      setBaseUnits(deleteBaseUnit(baseUnits, id));
      setMasterRecords((prev) => deleteMasterRecord(prev, id));
      addToast('success', `Deleted base unit ${baseUnitTarget.code} (${baseUnitTarget.name}).`);
      return;
    }
    const converterTarget = converters.find((c) => c.id === id);
    if (converterTarget) {
      setConverters(deleteConverter(converters, id));
      setMasterRecords((prev) => deleteMasterRecord(prev, id));
      addToast('success', `Deleted unit converter ${converterTarget.code} (${converterTarget.name}).`);
      return;
    }

    const target = masterRecords.find((r) => r.id === id);
    const updated = deleteMasterRecord(masterRecords, id);
    setMasterRecords(updated);
    if (target) {
      addToast('success', `Deleted master record ${target.code} (${target.name}).`);
    }
  };

  const handleToggleItemStatus = (id: string) => {
    const updated = toggleItemStatus(itemsList, id);
    setItemsList(updated);
    const target = updated.find((i) => i.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Item ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  const handleTogglePartyStatus = (id: string) => {
    const updated = togglePartyStatus(partyList, id);
    setPartyList(updated);
    const target = updated.find((p) => p.id === id);
    if (target) {
      addToast(
        target.status === 'Active' ? 'success' : 'warning',
        `Party ${target.code} (${target.name}) marked as ${target.status}.`
      );
    }
  };

  const handleQuickCreateVendor = (newParty: PartyRecord) => {
    setPartyList((prev) => [newParty, ...prev]);
    logAuditEvent({
      action: 'CREATED',
      moduleKey: 'master-creation',
      moduleName: 'Master Creation · Party List',
      recordId: newParty.id,
      recordReference: newParty.code,
      summary: `Quick-created vendor ${newParty.name} (${newParty.code}) from Purchase Order`,
      snapshot: newParty,
    });
    addToast('success', `Vendor ${newParty.name} (${newParty.code}) created and selected.`);
  };

  const permittedModules = useMemo(
    () => (sessionUser ? getPermittedModules(sessionUser, ERP_MODULES) : []),
    [sessionUser]
  );

  // Current active screen - automatically initialized & clamped to user's permitted modules
  const [activeScreenId, setActiveScreenId] = useState<string>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const requested = params.get('module');
      if (
        requested === 'tally-data-view' ||
        requested === 'sales-order-sync' ||
        requested === 'admin-configuration'
      ) {
        return requested;
      }
    } catch {
      // ignore URL errors
    }
    return getDefaultLandingScreen(INITIAL_USERS[0]);
  });
  const [, startTransition] = useTransition();

  // Sub-tab in User Management
  const [activeTab, setActiveTab] = useState<'users' | 'permissions'>('users');

  // Modal target states
  const [permissionsUser, setPermissionsUser] = useState<ERPUser | null>(null);
  const [editUser, setEditUser] = useState<ERPUser | null>(null);
  const [resetUser, setResetUser] = useState<ERPUser | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<ERPUser | null>(null);

  // Mobile sidebar drawer
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback((type: 'success' | 'warning' | 'info' | 'error', message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const handlePrefetchScreen = useCallback(
    (screenId: string) => {
      if (sessionUser && !canAccessModule(sessionUser, screenId)) return;
      const loader = SCREEN_PREFETCHERS[screenId];
      if (loader) {
        void loader();
      }
    },
    [sessionUser]
  );

  const handleSelectScreen = useCallback(
    (screenId: string) => {
      if (sessionUser && !canAccessModule(sessionUser, screenId)) {
        const modName = ERP_MODULES.find((m) => m.id === screenId)?.name || screenId;
        addToast('warning', `Access restricted: "${modName}" is not permitted for your account.`);
        return;
      }
      startTransition(() => {
        setActiveScreenId(screenId);
        if (screenId === 'master-creation') {
          setMasterSubView('dashboard');
        }
        if (screenId === 'user-management') {
          setActiveTab('users');
        }
      });
    },
    [sessionUser, addToast]
  );

  // Keep activeScreenId valid whenever user permissions change or after login
  useEffect(() => {
    if (!sessionUser) return;
    if (!canAccessModule(sessionUser, activeScreenId)) {
      const landing = getDefaultLandingScreen(sessionUser);
      if (landing && landing !== activeScreenId) {
        setActiveScreenId(landing);
      }
    }
  }, [sessionUser, activeScreenId]);

  // If the signed-in account is locked, deactivated, or deleted (after hydration), immediately sign out
  useEffect(() => {
    if (!activeSessionUserId) return;
    const matched = users.find((u) => u.id === activeSessionUserId);
    if (matched && matched.status !== 'Active') {
      try {
        sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
      setActiveSessionUserId(null);
      setMobileMenuOpen(false);
      setAuthNotice({
        type: 'warning',
        message: `Account "${matched.userId}" is now ${matched.status.toLowerCase()}. Please contact your Administrator.`,
      });
      return;
    }
    if (!matched && hasCompletedInitialUserHydration) {
      try {
        sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
      setActiveSessionUserId(null);
      setMobileMenuOpen(false);
      setAuthNotice({
        type: 'warning',
        message: 'Your user session is no longer active. Please sign in again.',
      });
    }
  }, [activeSessionUserId, users, hasCompletedInitialUserHydration]);

  // Subscribe to any Supabase fetch/save/delete error so failures are always visible to the user
  useEffect(() => {
    return subscribeSupabaseErrors((errMsg) => {
      setSupabaseError(errMsg);
    });
  }, []);

  // Automatically hydrate from Supabase on initial page load and keep synced on focus/reconnect
  useEffect(() => {
    void hydrateFromSupabase(false);

    const handleBackgroundRefresh = () => {
      if (Date.now() - lastHydrateAtRef.current < 60000) return;
      void hydrateFromSupabase(false);
    };

    window.addEventListener('focus', handleBackgroundRefresh);
    window.addEventListener('online', handleBackgroundRefresh);
    return () => {
      window.removeEventListener('focus', handleBackgroundRefresh);
      window.removeEventListener('online', handleBackgroundRefresh);
    };
  }, [hydrateFromSupabase]);

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const stats = calculateUserStats(users);

  // Marketing Sales handlers
  const handleIssueMarketingStock = (input: IssueStockInput): { ok: boolean; error?: string } => {
    const employee = users.find((u) => u.id === input.employeeId);
    if (!employee) {
      return { ok: false, error: 'Selected employee was not found.' };
    }

    const validation = validateStockIssue(input, warehouseStock);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }

    const record = buildStockIssueRecord(
      input,
      employee,
      marketingStockIssues,
      currentUser.name
    );

    setMarketingStockIssues((prev) => [record, ...prev]);

    addToast(
      'success',
      `Issued ${record.quantity} ${record.uom} of ${record.itemName} to ${employee.name} (${record.issueNumber}).`
    );
    return { ok: true };
  };

  const handleIssueMarketingStockBatch = (
    inputs: IssueStockInput[]
  ): { ok: boolean; error?: string; count?: number } => {
    if (!inputs.length) {
      return { ok: false, error: 'Select at least one item to allocate.' };
    }
    const employee = users.find((u) => u.id === inputs[0].employeeId);
    if (!employee) {
      return { ok: false, error: 'Selected employee was not found.' };
    }
    const validation = validateStockIssueBatch(inputs, warehouseStock);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }
    const records = buildStockIssueBatch(
      inputs,
      employee,
      marketingStockIssues,
      currentUser.name
    );
    setMarketingStockIssues((prev) => [...records, ...prev]);
    const totalUnits = Number(
      records.reduce((sum, r) => sum + r.quantity, 0).toFixed(2)
    );
    addToast(
      'success',
      records.length === 1
        ? `Issued ${records[0].quantity} ${records[0].uom} of ${records[0].itemName} to ${employee.name} (${records[0].issueNumber}).`
        : `Self-allocated ${records.length} items (${totalUnits} total units) to ${employee.name}.`
    );
    return { ok: true, count: records.length };
  };

  const handleReturnMarketingStock = (params: {
    employeeId: string;
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    quantity: number;
  }): { ok: boolean; error?: string } => {
    const employee = users.find((u) => u.id === params.employeeId);
    if (!employee) return { ok: false, error: 'Employee not found.' };
    if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
      return { ok: false, error: 'Return quantity must be greater than 0.' };
    }

    const balances = computeEmployeeStockBalances(
      params.employeeId,
      marketingStockIssues,
      marketingInvoices
    );
    const bal = balances.find((b) => b.itemCode === params.itemCode.trim().toUpperCase());
    if (!bal || params.quantity > bal.availableQty) {
      return {
        ok: false,
        error: `Cannot return ${params.quantity} units. Available balance is ${bal?.availableQty ?? 0}.`,
      };
    }

    const nextSeq = marketingStockIssues.filter((i) => i.quantity < 0).length + 1;
    const returnRecord: MarketingStockIssue = {
      id: `mkr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      issueNumber: `RET-${String(nextSeq).padStart(3, '0')}`,
      employeeId: employee.id,
      employeeName: employee.name,
      employeeUserId: employee.userId,
      itemCode: params.itemCode.trim().toUpperCase(),
      itemName: params.itemName,
      itemSize: params.itemSize,
      uom: params.uom,
      quantity: -Math.abs(params.quantity),
      issueDate: getTodayIsoDate(),
      issuedByName: currentUser.name,
      notes: 'Unsold stock returned to Main Warehouse',
      deductedFromMainInventory: true,
      createdAt: new Date().toISOString(),
    };

    setMarketingStockIssues((prev) => [returnRecord, ...prev]);
    addToast(
      'success',
      `Returned ${params.quantity} ${params.uom} of ${params.itemName} from ${employee.name} to Main Inventory.`
    );
    return { ok: true };
  };

  const handleCreateMarketingInvoice = (
    input: CreateMarketingInvoiceInput
  ): { ok: boolean; error?: string } => {
    const employee =
      users.find((u) => u.id === input.employeeId) ||
      (currentUser.id === input.employeeId ? currentUser : null);
    if (!employee) {
      return { ok: false, error: 'Salesperson account not found.' };
    }

    const balances = computeEmployeeStockBalances(
      employee.id,
      marketingStockIssues,
      marketingInvoices
    );
    const check = validateMarketingInvoiceInput(input, balances);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const { invoice, initialPayment } = buildMarketingInvoiceAndInitialPayment(
      input,
      employee,
      marketingInvoices,
      check.lineItems
    );

    setMarketingInvoices((prev) => [invoice, ...prev]);
    if (initialPayment) {
      setMarketingPayments((prev) => [initialPayment, ...prev]);
    }

    addToast(
      'success',
      `Invoice ${invoice.invoiceNumber} created for ${invoice.customerName} (${formatMarketingINR(invoice.grandTotal)}).`
    );
    return { ok: true };
  };

  const handleRecordMarketingPayment = (
    input: RecordMarketingPaymentInput
  ): { ok: boolean; error?: string } => {
    const enriched = enrichMarketingInvoices(marketingInvoices, marketingPayments);
    const target = enriched.find((i) => i.id === input.invoiceId);
    if (!target) {
      return { ok: false, error: 'Invoice not found.' };
    }

    const check = validateMarketingPayment(input, target);
    if (!check.valid) {
      return { ok: false, error: check.error };
    }

    const payment = buildMarketingPaymentRecord(input, target, currentUser.name);
    setMarketingPayments((prev) => [payment, ...prev]);
    addToast(
      'success',
      `Recorded payment of ${formatMarketingINR(payment.amount)} against ${target.invoiceNumber}.`
    );
    return { ok: true };
  };

  const handleEraseAllMarketingData = (restoreRemainingToWarehouse: boolean) => {
    if (marketingStockIssues.length > 0) {
      const adminSummary = computeAdminMarketingMetrics(
        users,
        marketingStockIssues,
        marketingInvoices,
        marketingPayments
      );
      const closingAdjustments: ManualStockMovement[] = [];
      let runningMovements = [...manualStockMovements];

      for (const emp of adminSummary.employeeRows) {
        for (const bal of emp.stockBalances) {
          // If restoring remaining field stock, only already-sold field units stay deducted; otherwise all net issued units stay deducted.
          const qtyToKeepDeducted = restoreRemainingToWarehouse
            ? Math.max(0, bal.soldQty)
            : Math.max(0, bal.issuedQty - bal.returnedQty);
          if (qtyToKeepDeducted <= 0) continue;
          const sku = normalizeInventorySku(bal.itemCode);
          const masterItem = itemsList.find((i) => normalizeInventorySku(i.code) === sku);
          if (!masterItem) continue;
          const adj = createManualStockMovementRecord(
            {
              itemCode: masterItem.code,
              movementType: 'Stock Adjustment',
              direction: 'OUT',
              quantity: qtyToKeepDeducted,
              date: getTodayIsoDate(),
              store: DEFAULT_INVENTORY_STORE,
              rate: inventorySnapshot.rateByCode[sku] || 0,
              partyOrUser: emp.employeeName,
              remarks: restoreRemainingToWarehouse
                ? 'Marketing Sales archive settlement (sold field units)'
                : 'Marketing Sales archive settlement (issued field units)',
            },
            masterItem,
            runningMovements,
            currentUser.name
          );
          closingAdjustments.push(adj);
          runningMovements = [adj, ...runningMovements];
        }
      }

      if (closingAdjustments.length > 0) {
        setManualStockMovements((prev) => [...closingAdjustments, ...prev]);
      }
    }

    setMarketingStockIssues([]);
    setMarketingInvoices([]);
    setMarketingPayments([]);
    addToast(
      'warning',
      restoreRemainingToWarehouse
        ? 'All Marketing Sales data erased and remaining field stock restored to Main Inventory.'
        : 'All Marketing Sales data has been erased (Factorized).'
    );
  };

  // User Management & Internal Authentication Handlers
  const handleCreateUser = (newUser: ERPUser) => {
    setUsers((prev) => [...prev, newUser]);
    addToast('success', `Created user account "${newUser.name}" (${newUser.userId}) with role ${newUser.role}`);
  };

  const handleToggleLock = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (target.id === currentUser.id) {
      addToast('warning', 'You cannot lock your own active account.');
      return;
    }
    const updated = toggleUserLock(users, userId, currentUser.id);
    setUsers(updated);
    const newStatus = target.status === 'Locked' ? 'Active' : 'Locked';
    addToast(
      newStatus === 'Locked' ? 'warning' : 'success',
      `Account for ${target.name} (${target.userId}) has been ${newStatus.toLowerCase()}.`
    );
  };

  const handleSaveEdit = (userId: string, updates: Partial<ERPUser>) => {
    const updated = updateUser(users, userId, updates);
    setUsers(updated);
    addToast('success', `Updated user information successfully.`);
  };

  const handleSavePermissions = (
    userId: string,
    permissions: ERPUser['permissions'],
    actionPermissions?: Record<string, boolean>
  ) => {
    const updated = users.map((u) =>
      u.id === userId ? { ...u, permissions, actionPermissions } : u
    );
    setUsers(updated);
    addToast('success', `Module & action permissions updated and applied.`);
  };

  const handleResetPasswordSubmit = (userId: string, passwordHash: string) => {
    const target = users.find((u) => u.id === userId);
    const updated = updateUser(users, userId, { passwordHash });
    setUsers(updated);
    addToast(
      'success',
      `Password updated for ${target ? `${target.name} (${target.userId})` : 'user account'}.`
    );
  };

  const handleConfirmDelete = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    const updated = deleteUser(users, userId, currentUser.id);
    setUsers(updated);
    if (target) {
      addToast('success', `User ${target.name} (${target.userId}) removed from ERP.`);
    }
  };

  const activateLoggedInUser = useCallback(
    (user: ERPUser, method: ErpAuthMethod = 'legacy', toastOverride?: string) => {
      try {
        sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, user.id);
        sessionStorage.setItem(AUTH_METHOD_STORAGE_KEY, method);
      } catch {
        // ignore sessionStorage quota errors
      }
      setActiveSessionUserId(user.id);
      setActiveAuthMethod(method);
      setAuthNotice(null);
      setMobileMenuOpen(false);
      const landing = getDefaultLandingScreen(user);
      if (landing) {
        setActiveScreenId(landing);
        if (landing === 'master-creation') {
          setMasterSubView('dashboard');
        }
        if (landing === 'user-management') {
          setActiveTab('users');
        }
      }
      addToast(
        'success',
        toastOverride ||
          (method === 'supabase'
            ? `Signed in via Supabase Auth as ${user.name} (${user.role}).`
            : `Signed in as ${user.name} (${user.role}).`)
      );
    },
    [addToast]
  );

  // Restore an active Supabase Auth session for a linked Active Admin account on tab load
  const hasAttemptedSupabaseRestoreRef = useRef(false);
  useEffect(() => {
    if (!hasCompletedInitialUserHydration || activeSessionUserId || !isSupabaseConfigured) {
      return;
    }
    if (hasAttemptedSupabaseRestoreRef.current) return;
    hasAttemptedSupabaseRestoreRef.current = true;

    let cancelled = false;
    void (async () => {
      const activeAuth = await getActiveSupabaseAuthUser();
      if (cancelled || !activeAuth) return;
      const linked = findErpUserBySupabaseSession(users, activeAuth.authUserId, activeAuth.email);
      if (linked && linked.status === 'Active' && isAdminUserForStage2(linked)) {
        try {
          sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, linked.id);
          sessionStorage.setItem(AUTH_METHOD_STORAGE_KEY, 'supabase');
        } catch {
          // ignore
        }
        setActiveSessionUserId(linked.id);
        setActiveAuthMethod('supabase');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasCompletedInitialUserHydration, activeSessionUserId, users]);

  const handleDatabaseLogin = useCallback(
    async (rawUserId: string, rawPassword: string) => {
      let directory = users;

      // Always verify against live Supabase user directory when configured so password/role/status updates take effect immediately
      if (isSupabaseConfigured || !hasCompletedInitialUserHydration) {
        const remoteUsers = await fetchErpStoreFromSupabase<ERPUser[]>('ssa_erp_users');
        if (Array.isArray(remoteUsers) && remoteUsers.length > 0) {
          hydrateUsers(remoteUsers);
          directory = remoteUsers;
        }
      }

      const matched = findErpUserByLoginInput(directory, rawUserId);
      const candidateEmail = resolveSupabaseEmailForLogin(rawUserId, matched);

      // Stage 2: Try Supabase Auth first for linked accounts (or direct email input)
      let triedSupabase = false;
      if (isSupabaseConfigured && candidateEmail && rawPassword) {
        triedSupabase = true;
        const authRes = await signInWithSupabasePassword(candidateEmail, rawPassword);
        if (authRes.ok && authRes.authUserId) {
          const linkedUser = findErpUserBySupabaseSession(
            directory,
            authRes.authUserId,
            authRes.email || candidateEmail
          );
          if (linkedUser) {
            if (linkedUser.status === 'Locked') {
              return {
                ok: false as const,
                code: 'LOCKED' as const,
                message: `Account "${linkedUser.userId}" is locked. Contact your Administrator.`,
                user: linkedUser,
              };
            }
            if (linkedUser.status === 'Inactive') {
              return {
                ok: false as const,
                code: 'INACTIVE' as const,
                message: `Account "${linkedUser.userId}" is inactive. Contact your Administrator.`,
                user: linkedUser,
              };
            }
            activateLoggedInUser(linkedUser, 'supabase');
            void recordLoginAudit(linkedUser);
            return { ok: true as const, user: linkedUser };
          }
          // Authenticated with Supabase Auth, but email is not linked to any ERP account yet
          await signOutSupabaseAuth();
          return {
            ok: false as const,
            code: 'NOT_FOUND' as const,
            message: `Supabase Auth verified ${authRes.email || candidateEmail}, but it is not linked to any ERP account yet. Sign in with your existing username & password, then link your Admin account in User Management.`,
          };
        }
      }

      // Stage 2 fallback: Keep existing username/password login working seamlessly
      const result = await authenticateErpUser(directory, rawUserId, rawPassword);
      if (result.ok) {
        activateLoggedInUser(
          result.user,
          'legacy',
          triedSupabase
            ? `Signed in with existing login fallback as ${result.user.name} (${result.user.role}).`
            : undefined
        );
        void recordLoginAudit(result.user);
        return result;
      }

      // If user typed an unlinked email and Supabase Auth was tried, show clear guidance
      if (triedSupabase && isEmailLike(rawUserId) && result.code === 'NOT_FOUND') {
        return {
          ok: false as const,
          code: 'WRONG_PASSWORD' as const,
          message: 'Invalid email or password. You can also sign in using your existing ERP username.',
        };
      }

      return result;
    },
    [users, hasCompletedInitialUserHydration, hydrateUsers, activateLoggedInUser]
  );

  const handleLinkSupabaseAuth = useCallback(
    async (
      erpUserId: string,
      email: string,
      password: string,
      mode: 'link' | 'create'
    ): Promise<{ ok: boolean; message?: string; error?: string; updatedUser?: ERPUser }> => {
      const target = users.find((u) => u.id === erpUserId);
      if (!target) {
        return { ok: false, error: 'ERP user account not found.' };
      }
      if (!isAdminUserForStage2(target)) {
        return {
          ok: false,
          error: 'Stage 2 restricts Supabase Auth linking to the Active Admin account only.',
        };
      }

      let authUserId: string | undefined;
      let authEmail: string | undefined;
      let needsConfirm = false;

      if (mode === 'create') {
        const signUpRes = await signUpSupabaseAuthUser(email, password, target);
        if (!signUpRes.ok || !signUpRes.authUserId) {
          return { ok: false, error: signUpRes.error || 'Could not create Supabase Auth user.' };
        }
        authUserId = signUpRes.authUserId;
        authEmail = signUpRes.email || email.trim().toLowerCase();
        needsConfirm = Boolean(signUpRes.needsEmailConfirmation);
      } else {
        const signInRes = await signInWithSupabasePassword(email, password);
        if (!signInRes.ok || !signInRes.authUserId) {
          return { ok: false, error: signInRes.error || 'Could not verify Supabase Auth login.' };
        }
        authUserId = signInRes.authUserId;
        authEmail = signInRes.email || email.trim().toLowerCase();
      }

      const patch = buildLinkedUserPatch(authUserId, authEmail);
      const updatedUser: ERPUser = { ...target, ...patch };
      setUsers((prev) => prev.map((u) => (u.id === erpUserId ? { ...u, ...patch } : u)));

      const profileRes = await upsertErpUserProfileBestEffort({
        authUserId,
        erpUserId: target.id,
        userId: target.userId,
        role: target.role,
        email: authEmail,
      });

      const baseMsg = needsConfirm
        ? `Account created for ${authEmail}. Check your email to confirm before using Supabase Auth login. Existing login remains active.`
        : `Linked ${authEmail} to Admin "${target.userId}". Existing login remains active as a fallback.`;
      const fullMsg = profileRes.warning ? `${baseMsg} (${profileRes.warning})` : baseMsg;

      addToast('success', fullMsg);
      return { ok: true, message: fullMsg, updatedUser };
    },
    [users, setUsers, addToast]
  );

  const handleUnlinkSupabaseAuth = useCallback(
    async (
      erpUserId: string
    ): Promise<{ ok: boolean; message?: string; error?: string; updatedUser?: ERPUser }> => {
      const target = users.find((u) => u.id === erpUserId);
      if (!target) {
        return { ok: false, error: 'ERP user account not found.' };
      }
      const patch = buildUnlinkedUserPatch();
      const updatedUser: ERPUser = { ...target, ...patch };
      setUsers((prev) => prev.map((u) => (u.id === erpUserId ? { ...u, ...patch } : u)));
      await deleteErpUserProfileBestEffort(erpUserId);
      if (activeAuthMethod === 'supabase' && activeSessionUserId === erpUserId) {
        await signOutSupabaseAuth();
        try {
          sessionStorage.setItem(AUTH_METHOD_STORAGE_KEY, 'legacy');
        } catch {
          // ignore
        }
        setActiveAuthMethod('legacy');
      }
      const message = `Unlinked Supabase Auth from "${target.userId}". Existing username/password login remains active.`;
      addToast('info', message);
      return { ok: true, message, updatedUser };
    },
    [users, setUsers, activeAuthMethod, activeSessionUserId, addToast]
  );

  const handleSetupInitialPassword = useCallback(
    async (userId: string, newPassword: string): Promise<{ ok: boolean; error?: string }> => {
      const target = users.find((u) => u.id === userId);
      if (!target) {
        return { ok: false, error: 'User account not found in database.' };
      }
      const passwordHash = await hashPassword(newPassword);
      const updatedUser: ERPUser = {
        ...target,
        passwordHash,
        permissions: target.permissions || undefined,
      };
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, passwordHash } : u))
      );
      activateLoggedInUser(updatedUser, 'legacy');
      return { ok: true };
    },
    [users, setUsers, activateLoggedInUser]
  );

  const handleSignOut = useCallback(() => {
    try {
      sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
      sessionStorage.removeItem(AUTH_METHOD_STORAGE_KEY);
    } catch {
      // ignore
    }
    void signOutSupabaseAuth();
    setActiveSessionUserId(null);
    setActiveAuthMethod(null);
    setMobileMenuOpen(false);
    setPermissionsUser(null);
    setEditUser(null);
    setResetUser(null);
    setDeleteCandidate(null);
    setAuthNotice(null);
  }, []);

  // Task Management Handlers (Authorized, Audited & Deduplicated)
  const handleCreateTask = (input: TaskFormInput, newAttachments: StagedAttachment[]): TaskRecord => {
    if (!canCreateTask(currentUser)) {
      addToast('warning', 'You are not authorized to create tasks.');
      throw new Error('Unauthorized task creation');
    }
    const assignee = users.find((u) => u.id === input.assignedEmployeeId) || currentUser;
    const todayIso = getBusinessTodayIso();
    const nowIso = new Date().toISOString();
    const { task, activityLog, notification } = createTaskWithAudit(
      tasks,
      input,
      assignee,
      currentUser,
      todayIso,
      nowIso
    );

    setTasks((prev) => [task, ...prev]);
    setTaskActivityLogs((prev) => [...prev, activityLog]);
    setTaskNotifications((prev) => mergeDeduplicatedNotifications(prev, [notification]));

    if (newAttachments.length > 0) {
      const mappedAttachments: TaskAttachment[] = newAttachments.map((att) => ({
        id: att.id,
        taskId: task.id,
        fileName: att.fileName,
        fileSize: att.fileSize,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
        uploadedById: currentUser.id,
        uploadedByName: currentUser.name,
        createdAt: nowIso,
      }));
      setTaskAttachments((prev) => [...prev, ...mappedAttachments]);
      setTaskActivityLogs((prev) => [
        ...prev,
        {
          id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          taskId: task.id,
          actorId: currentUser.id,
          actorName: currentUser.name,
          action: 'Attachments Added',
          details: `Attached ${mappedAttachments.map((a) => a.fileName).join(', ')}.`,
          createdAt: nowIso,
        },
      ]);
    }

    addToast('success', `Task "${task.title}" assigned to ${assignee.name} (Due ${task.dueDate}).`);
    return task;
  };

  const handleEditTask = (
    taskId: string,
    input: TaskFormInput,
    newAttachments: StagedAttachment[]
  ) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing) return;
    if (!canEditTaskDetails(currentUser, existing)) {
      addToast('warning', 'You are not authorized to edit this task.');
      return;
    }
    const assignee = users.find((u) => u.id === input.assignedEmployeeId) || currentUser;
    const nowIso = new Date().toISOString();
    const assigneeChanged = existing.assignedEmployeeId !== assignee.id;

    const updated: TaskRecord = {
      ...existing,
      title: input.title.trim(),
      description: input.description.trim(),
      startDate: input.startDate,
      dueDate: input.dueDate,
      priority: input.priority,
      assignedEmployeeId: assignee.id,
      assignedEmployeeName: assignee.name,
      department: input.department,
      updatedAt: nowIso,
    };

    setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
    setTaskActivityLogs((prev) => [
      ...prev,
      {
        id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        taskId,
        actorId: currentUser.id,
        actorName: currentUser.name,
        action: 'Task Updated',
        details: `Updated details (${updated.priority} priority, due ${updated.dueDate}, assigned to ${assignee.name}).`,
        createdAt: nowIso,
      },
    ]);

    if (assigneeChanged) {
      const assignNotif: TaskNotification = {
        id: `tnotif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        taskId,
        recipientUserId: assignee.id,
        type: 'task_assigned',
        title: 'New Task Assigned',
        message: `${currentUser.name} assigned "${updated.title}" to ${assignee.name}. Due ${updated.dueDate}.`,
        dedupeKey: `task_assigned:${taskId}:${assignee.id}`,
        isRead: false,
        createdAt: nowIso,
      };
      setTaskNotifications((prev) => mergeDeduplicatedNotifications(prev, [assignNotif]));
    }

    if (newAttachments.length > 0) {
      const mapped: TaskAttachment[] = newAttachments.map((att) => ({
        id: att.id,
        taskId,
        fileName: att.fileName,
        fileSize: att.fileSize,
        mimeType: att.mimeType,
        dataUrl: att.dataUrl,
        uploadedById: currentUser.id,
        uploadedByName: currentUser.name,
        createdAt: nowIso,
      }));
      setTaskAttachments((prev) => [...prev, ...mapped]);
    }

    addToast('success', `Task "${updated.title}" updated successfully.`);
  };

  const handleChangeTaskStatus = (taskId: string, nextStatus: TaskStatus) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing || existing.status === nextStatus) return;
    if (!canUpdateTaskStatus(currentUser, existing)) {
      addToast('warning', 'You are not authorized to change this task status.');
      return;
    }

    const { updatedTask, activityLog, notification } = transitionTaskStatus(
      existing,
      nextStatus,
      currentUser
    );
    setTasks((prev) => prev.map((t) => (t.id === taskId ? updatedTask : t)));
    setTaskActivityLogs((prev) => [...prev, activityLog]);
    if (notification) {
      setTaskNotifications((prev) => mergeDeduplicatedNotifications(prev, [notification]));
    }
    addToast(
      'success',
      nextStatus === 'Completed'
        ? `Task "${updatedTask.title}" marked Completed and moved to Completed Tasks.`
        : `Task "${updatedTask.title}" status updated to ${nextStatus}.`
    );
  };

  const handleReassignTask = (taskId: string, nextEmployeeId: string) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing || existing.assignedEmployeeId === nextEmployeeId) return;
    if (!canReassignTask(currentUser)) {
      addToast('warning', 'Only Admins or authorized managers can reassign tasks.');
      return;
    }
    const nextEmp = users.find((u) => u.id === nextEmployeeId);
    if (!nextEmp) return;
    const nowIso = new Date().toISOString();

    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              assignedEmployeeId: nextEmp.id,
              assignedEmployeeName: nextEmp.name,
              updatedAt: nowIso,
            }
          : t
      )
    );
    setTaskActivityLogs((prev) => [
      ...prev,
      {
        id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        taskId,
        actorId: currentUser.id,
        actorName: currentUser.name,
        action: 'Task Reassigned',
        details: `Reassigned from ${existing.assignedEmployeeName} to ${nextEmp.name}.`,
        createdAt: nowIso,
      },
    ]);
    setTaskNotifications((prev) =>
      mergeDeduplicatedNotifications(prev, [
        {
          id: `tnotif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          taskId,
          recipientUserId: nextEmp.id,
          type: 'task_assigned',
          title: 'New Task Assigned',
          message: `${currentUser.name} reassigned "${existing.title}" to ${nextEmp.name}. Due ${existing.dueDate}.`,
          dedupeKey: `task_assigned:${taskId}:${nextEmp.id}:${nowIso.slice(0, 10)}`,
          isRead: false,
          createdAt: nowIso,
        },
      ])
    );
    addToast('info', `Task "${existing.title}" reassigned to ${nextEmp.name}.`);
  };

  const handleDeleteTask = (taskId: string) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing) return;
    if (!canDeleteTask(currentUser)) {
      addToast('warning', 'You do not have permission to delete tasks.');
      return;
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
    setTaskComments((prev) => prev.filter((c) => c.taskId !== taskId));
    setTaskAttachments((prev) => prev.filter((a) => a.taskId !== taskId));
    setTaskNotifications((prev) => prev.filter((n) => n.taskId !== taskId));
    addToast('success', `Task "${existing.title}" deleted.`);
  };

  const handleReorderTaskWithinGroup = (draggedTaskId: string, targetTaskId: string) => {
    const todayIso = getBusinessTodayIso();
    const res = reorderTasksWithinGroup(tasks, draggedTaskId, targetTaskId, todayIso);
    if (!res.ok) {
      if (res.error) addToast('warning', res.error);
      return;
    }
    setTasks(res.tasks);
  };

  const handleAddTaskComment = (taskId: string, body: string) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing || !body.trim()) return;
    if (!canCommentOnTask(currentUser, existing)) {
      addToast('warning', 'You are not authorized to comment on this task.');
      return;
    }
    const nowIso = new Date().toISOString();
    const { comments: nextComments, activityLog, notification } = appendTaskComment(
      taskComments,
      existing,
      body,
      currentUser,
      nowIso
    );
    setTaskComments(nextComments);
    setTaskActivityLogs((prev) => [...prev, activityLog]);
    setTaskNotifications((prev) => mergeDeduplicatedNotifications(prev, [notification]));
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, updatedAt: nowIso } : t))
    );
    addToast('success', 'Comment posted to task discussion.');
  };

  const handleAddTaskAttachments = (taskId: string, items: StagedAttachment[]) => {
    const existing = tasks.find((t) => t.id === taskId);
    if (!existing || items.length === 0) return;
    if (!canUpdateTaskStatus(currentUser, existing)) {
      addToast('warning', 'You are not authorized to upload attachments to this task.');
      return;
    }
    const nowIso = new Date().toISOString();
    const mapped: TaskAttachment[] = items.map((att) => ({
      id: att.id,
      taskId,
      fileName: att.fileName,
      fileSize: att.fileSize,
      mimeType: att.mimeType,
      dataUrl: att.dataUrl,
      uploadedById: currentUser.id,
      uploadedByName: currentUser.name,
      createdAt: nowIso,
    }));
    setTaskAttachments((prev) => [...prev, ...mapped]);
    setTaskActivityLogs((prev) => [
      ...prev,
      {
        id: `tlog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        taskId,
        actorId: currentUser.id,
        actorName: currentUser.name,
        action: 'Attachments Added',
        details: `Uploaded ${mapped.map((m) => m.fileName).join(', ')}.`,
        createdAt: nowIso,
      },
    ]);
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, updatedAt: nowIso } : t))
    );
    addToast('success', `Uploaded ${mapped.length} attachment(s) to "${existing.title}".`);
  };

  const handleMarkTaskNotificationRead = (notificationId: string) => {
    setTaskNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
  };

  const handleMarkAllTaskNotificationsRead = () => {
    setTaskNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const activeModuleName = useMemo(
    () => ERP_MODULES.find((m) => m.id === activeScreenId)?.name || 'Workspace',
    [activeScreenId]
  );

  const defaultHomeScreenId = useMemo(
    () => getDefaultLandingScreen(currentUser),
    [currentUser]
  );

  const defaultHomeModuleName = useMemo(
    () => ERP_MODULES.find((m) => m.id === defaultHomeScreenId)?.name || 'Workspace',
    [defaultHomeScreenId]
  );

  const visibleBottomNavItems = useMemo(() => {
    const candidates = [
      {
        id: 'dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
        active: activeScreenId === 'dashboard',
      },
      {
        id: 'master-creation',
        label: 'Masters',
        icon: Database,
        active: activeScreenId === 'master-creation',
      },
      {
        id: 'purchase-orders',
        label: 'Purchase',
        icon: ClipboardList,
        active:
          activeScreenId === 'purchase-orders' || activeScreenId === 'purchase-receiving',
      },
      {
        id: 'sale-orders',
        label: 'Sales',
        icon: ReceiptText,
        active: activeScreenId === 'sale-orders',
      },
      {
        id: 'marketing-sales',
        label: 'Mktg Sales',
        icon: Users,
        active: activeScreenId === 'marketing-sales',
      },
      {
        id: 'payment',
        label: 'Payment',
        icon: CreditCard,
        active: activeScreenId === 'payment',
      },
      {
        id: 'report',
        label: 'Reports',
        icon: BarChart3,
        active: activeScreenId === 'report',
      },
    ];
    return candidates
      .filter((item) => canAccessModule(currentUser, item.id))
      .slice(0, 4);
  }, [currentUser, activeScreenId]);

  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const mainContentRef = useRef<HTMLElement | null>(null);

  const navigateWithPermission = useCallback(
    (moduleId: string, label: string) => {
      if (!sessionUser) return;
      if (!canAccessModule(currentUser, moduleId)) {
        addToast('warning', `No permission to access ${label}.`);
        return;
      }
      handleSelectScreen(moduleId);
    },
    [sessionUser, currentUser, handleSelectScreen, addToast]
  );

  // Global TallyPrime-style keyboard shortcuts (F1-F12, Ctrl/Alt combos, ?, Ctrl+K, Enter traversal, Esc)
  useEffect(() => {
    if (!sessionUser) return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;

      // Tally-style Enter traversal inside forms (skips search boxes, textareas, buttons, links, autocomplete)
      if (
        e.key === 'Enter' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.isComposing &&
        !shortcutsModalOpen &&
        target
      ) {
        const tag = target.tagName.toUpperCase();
        const isInputOrSelect = tag === 'INPUT' || tag === 'SELECT';
        const inputType = tag === 'INPUT' ? (target as HTMLInputElement).type.toLowerCase() : '';
        const optOut =
          target.getAttribute('data-kb-enter') === 'native' ||
          target.getAttribute('aria-expanded') === 'true' ||
          isSearchField(target);

        if (
          isInputOrSelect &&
          !optOut &&
          inputType !== 'submit' &&
          inputType !== 'button' &&
          inputType !== 'reset' &&
          target.closest('[data-kb-form="true"]')
        ) {
          if (moveFocusToNextFormControl(target)) {
            e.preventDefault();
          }
          return;
        }
      }

      const action = resolveGlobalShortcut(e, target);
      if (!action) return;

      // Prevent duplicate triggers when keys are held down
      if (isActionShortcut(action) && shouldIgnoreKeyEvent(e)) {
        e.preventDefault();
        return;
      }

      if (action === 'open-help') {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      // When the shortcuts modal is open, let its own Esc handler close it cleanly
      if (shortcutsModalOpen) {
        if (action === 'escape') {
          e.preventDefault();
          setShortcutsModalOpen(false);
        } else {
          e.preventDefault();
        }
        return;
      }

      if (action === 'escape') {
        // Close top-level App modals first
        if (permissionsUser) {
          e.preventDefault();
          setPermissionsUser(null);
          return;
        }
        if (editUser) {
          e.preventDefault();
          setEditUser(null);
          return;
        }
        if (resetUser) {
          e.preventDefault();
          setResetUser(null);
          return;
        }
        if (deleteCandidate) {
          e.preventDefault();
          setDeleteCandidate(null);
          return;
        }
        // Offer Escape to the active screen view
        const handledByView = dispatchErpShortcut('escape', e);
        if (!handledByView && mobileMenuOpen) {
          e.preventDefault();
          setMobileMenuOpen(false);
        }
        return;
      }

      // Prevent native browser behaviors for handled ERP keys
      if (
        action === 'company-detail' ||
        action === 'focus-date' ||
        action === 'contra-payment' ||
        action === 'payment' ||
        action === 'receipt' ||
        action === 'debit-credit' ||
        action === 'sale-orders' ||
        action === 'purchase-orders' ||
        action === 'configure' ||
        action === 'save' ||
        action === 'punch-or-print' ||
        action === 'refresh-sync' ||
        action === 'ctrl-enter'
      ) {
        e.preventDefault();
      }

      // Offer shortcut to the active view first (allows contextual overrides like F12 Connector, Ctrl+S Save, F4 Vendor Pay)
      const consumed = dispatchErpShortcut(action, e);
      if (consumed) return;

      switch (action) {
        case 'company-detail':
          navigateWithPermission('company-detail', 'Company Detail');
          break;
        case 'focus-date': {
          const focused = focusFirstDateInput(mainContentRef.current);
          if (!focused) {
            addToast('info', 'No date field on this screen.');
          }
          break;
        }
        case 'contra-payment':
        case 'payment':
        case 'receipt':
          navigateWithPermission('payment', 'Payment');
          break;
        case 'debit-credit':
          navigateWithPermission('debit-credit-notes', 'Debit & Credit Notes');
          break;
        case 'sale-orders':
          navigateWithPermission('sale-orders', 'Sale Orders');
          break;
        case 'purchase-orders':
          navigateWithPermission('purchase-orders', 'Purchase Orders');
          break;
        case 'configure':
          if (activeScreenId === 'billing-tally') return;
          navigateWithPermission('company-detail', 'Company Detail');
          break;
        case 'punch-or-print':
          window.print();
          break;
        case 'refresh-sync':
          void hydrateFromSupabase(true);
          addToast('info', 'Refreshing ERP data...');
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    sessionUser,
    shortcutsModalOpen,
    permissionsUser,
    editUser,
    resetUser,
    deleteCandidate,
    mobileMenuOpen,
    activeScreenId,
    navigateWithPermission,
    addToast,
    hydrateFromSupabase,
  ]);

  // Native database Login Page when no active user session is present
  if (!sessionUser) {
    return (
      <>
        <LoginPage
          onLogin={handleDatabaseLogin}
          onSetupInitialPassword={handleSetupInitialPassword}
          isHydratingUsers={isHydratingUsers}
          initialNotice={authNotice}
          onClearNotice={() => setAuthNotice(null)}
        />
        <Toast toasts={toasts} onDismiss={handleDismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-[#fafbfc] flex text-slate-800 antialiased font-sans">
      {/* Sidebar Navigation */}
      <Sidebar
        activeScreenId={activeScreenId}
        onSelectScreen={handleSelectScreen}
        onPrefetchScreen={handlePrefetchScreen}
        currentUser={currentUser}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main View Area */}
      <div className="flex-1 flex flex-col min-w-0 w-full h-dvh overflow-y-auto overflow-x-hidden">
        {/* Unified Top Header Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2.5 px-3 sm:px-5 lg:px-8 h-14 bg-white border-b border-slate-200 shrink-0">
          {/* Left: Mobile/Tablet drawer trigger & brand + active module breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 active:bg-slate-100 shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex lg:hidden items-center gap-2 min-w-0">
              <div className="w-7 h-7 bg-black rounded-lg flex items-center justify-center text-white font-bold text-[11px] shrink-0">
                SA
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-900 uppercase leading-none truncate">
                  Shobhit Sales
                </div>
                <div className="text-[11px] font-semibold text-[#115e38] leading-tight truncate mt-0.5">
                  {activeModuleName}
                </div>
              </div>
            </div>

            <div className="hidden lg:flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-slate-400">ERP Workspace</span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-semibold text-slate-800 truncate">
                {activeModuleName}
              </span>
            </div>
          </div>

          {/* Right: Compact Keyboard Shortcuts trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              data-testid="open-shortcuts-btn"
              title="Keyboard Shortcuts (? or Ctrl+K)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-900 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden sm:inline">Shortcuts</span>
              <kbd className="erp-kbd hidden md:inline-flex">?</kbd>
            </button>
          </div>
        </header>

        {/* Content Body (extra bottom padding on mobile to clear sticky bottom tab bar) */}
        <main
          ref={mainContentRef}
          className="flex-1 px-3 sm:px-5 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-6 w-full min-w-0"
        >
          {supabaseError && (
            <div
              role="alert"
              className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 shadow-2xs"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-semibold">Database Sync Error: </span>
                  <span className="break-words">{supabaseError}</span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void hydrateFromSupabase(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSupabaseError(null)}
                  aria-label="Dismiss database error"
                  className="rounded-lg p-1 text-rose-500 hover:bg-rose-100 hover:text-rose-800 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <Suspense fallback={<ModuleLoadingSkeleton />}>
            {!canAccessModule(currentUser, activeScreenId) ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-xl mx-auto text-center shadow-xs my-8">
                <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mx-auto mb-4">
                  <Lock className="w-5 h-5" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">Module Access Restricted</h2>
                <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                  Your account (<span className="font-mono text-slate-700">{currentUser.userId}</span> ·{' '}
                  {currentUser.role}) does not have permission to view{' '}
                  <strong className="text-slate-800">{activeModuleName}</strong>.
                </p>
                {defaultHomeScreenId && (
                  <button
                    type="button"
                    onClick={() => handleSelectScreen(defaultHomeScreenId)}
                    className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-[#084c35] hover:bg-[#063f2b] text-white rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Go to {defaultHomeModuleName}
                  </button>
                )}
              </div>
            ) : activeScreenId === 'dashboard' ? (
              <ExecutiveDashboardView
                currentUser={currentUser}
                saleOrders={saleOrders}
                purchaseOrders={purchaseOrders}
                vendorBills={vendorBills}
                paymentTransactions={paymentTransactions}
                inventorySnapshot={inventorySnapshot}
                onNavigateScreen={handleSelectScreen}
                onRefreshData={handleRefreshPaymentData}
              />
            ) : activeScreenId === 'master-creation' ? (
              masterSubView === 'items' ? (
                <ItemsManagementView
                  items={itemsList}
                  actorName={currentUser.name}
                  currentUser={currentUser}
                  onBackToDashboard={() => setMasterSubView('dashboard')}
                  onToggleStatus={handleToggleItemStatus}
                  onUpdateItems={setItemsList}
                  onCommitScannedItems={setItemsListLocalOnly}
                  onNotify={(msg, type = 'success') => addToast(type, msg)}
                />
              ) : masterSubView === 'party' ? (
                <PartyManagementView
                  parties={partyList}
                  currentUser={currentUser}
                  onBackToDashboard={() => setMasterSubView('dashboard')}
                  onToggleStatus={handleTogglePartyStatus}
                  onUpdateParties={setPartyList}
                  onNotify={(msg) => addToast('success', msg)}
                />
              ) : masterSubView === 'uom' ? (
                <UomManagementView
                  baseUnits={baseUnits}
                  converters={converters}
                  currentUser={currentUser}
                  onUpdateBaseUnits={setBaseUnits}
                  onUpdateConverters={setConverters}
                  onBackToDashboard={() => setMasterSubView('dashboard')}
                  onNotify={(msg) => addToast('success', msg)}
                />
              ) : (
                <MasterCreationDashboard
                  records={unifiedMasterRecords}
                  items={itemsList}
                  parties={partyList}
                  actorName={currentUser.name}
                  currentUser={currentUser}
                  onUpdateItems={setItemsList}
                  onUpdateParties={setPartyList}
                  onCommitScannedItems={setItemsListLocalOnly}
                  onCommitScannedParties={setPartyListLocalOnly}
                  onToggleStatus={handleToggleMasterStatus}
                  onUpdateRecord={handleUpdateMasterRecord}
                  onDeleteRecord={handleDeleteMasterRecord}
                  onNotify={(msg, type = 'success') => addToast(type, msg)}
                  onOpenItemsView={() => {
                    void loadItemsView();
                    setMasterSubView('items');
                  }}
                  onOpenPartyView={() => {
                    void loadPartyView();
                    setMasterSubView('party');
                  }}
                  onOpenUomView={() => {
                    void loadUomView();
                    setMasterSubView('uom');
                  }}
                />
              )
            ) : activeScreenId === 'user-management' ? (
              activeTab === 'users' ? (
                <UserManagementView
                  users={users}
                  currentUserId={currentUser.id}
                  currentUser={currentUser}
                  stats={stats}
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  onCreateUser={handleCreateUser}
                  onToggleLock={handleToggleLock}
                  onEditUser={(u) => setEditUser(u)}
                  onResetPassword={(u) => setResetUser(u)}
                  onDeleteUser={(u) => setDeleteCandidate(u)}
                  onOpenPermissions={(u) => setPermissionsUser(u)}
                />
              ) : (
                <PermissionsApprovalsView
                  users={users}
                  currentUserId={currentUser.id}
                  currentUser={currentUser}
                  onOpenUserPermissions={(u) => setPermissionsUser(u)}
                  onBackToUsers={() => setActiveTab('users')}
                />
              )
            ) : activeScreenId === 'company-detail' ? (
              <CompanyDetailView
                companies={companyProfiles}
                currentUser={currentUser}
                canDeleteCompany={
                  currentUser.role === 'Admin' &&
                  getUserModulePermissions(currentUser, 'company-detail').canDelete
                }
                onCreateCompany={handleCreateCompany}
                onUpdateCompany={handleUpdateCompany}
                onSetDefaultCompany={handleSetDefaultCompany}
                onDeleteCompany={handleDeleteCompany}
              />
            ) : activeScreenId === 'inventory' ? (
              <InventoryView
                snapshot={inventorySnapshot}
                itemsList={itemsList}
                partyList={partyList}
                grnRecords={grnRecords}
                manualMovements={manualStockMovements}
                currentUserName={currentUser.name}
                currentUser={currentUser}
                onRecordMovement={handleRecordManualMovement}
                onDeleteManualMovement={handleDeleteManualMovement}
                onUpdateItems={setItemsList}
                onCommitScannedItems={setItemsListLocalOnly}
                onNotify={(msg, type = 'success') => addToast(type, msg)}
              />
            ) : activeScreenId === 'purchase-orders' ? (
              <PurchaseOrdersView
                orders={purchaseOrders}
                itemsList={itemsList}
                partyList={partyList}
                companyProfiles={companyProfiles}
                vendorBills={vendorBills}
                paymentTransactions={paymentTransactions}
                debitCreditNotes={debitCreditNotes}
                currentUser={currentUser}
                canDeletePO={
                  currentUser.role === 'Admin' &&
                  getUserModulePermissions(currentUser, 'purchase-orders').canDelete
                }
                onBackToDashboard={() => handleSelectScreen(defaultHomeScreenId || 'master-creation')}
                onNavigateToReceiving={() => handleSelectScreen('purchase-receiving')}
                onCreatePO={handleCreatePO}
                onUpdateOrders={setPurchaseOrders}
                onPreviewDeletePO={handlePreviewDeletePO}
                onDeletePO={handleDeletePO}
                onCreateDebitCreditNote={handleCreateDebitCreditNote}
                onQuickCreateVendor={handleQuickCreateVendor}
                onLogAuditEvent={(params) =>
                  logAuditEvent({
                    action: params.action,
                    moduleKey: 'purchase-orders',
                    moduleName: 'Purchase Orders (PO)',
                    recordId: params.recordId,
                    recordReference: params.recordReference,
                    summary: params.summary,
                    snapshot: params.snapshot,
                  })
                }
              />
            ) : activeScreenId === 'purchase-receiving' ? (
              <PurchaseReceivingView
                orders={purchaseOrders}
                itemsList={itemsList}
                partyList={partyList}
                activeCompany={activeCompanyProfile}
                externalGrnRecords={grnRecords}
                externalVendorBills={vendorBills}
                currentUser={currentUser}
                canDeleteGRN={
                  currentUser.role === 'Admin' &&
                  getUserModulePermissions(currentUser, 'purchase-receiving').canDelete
                }
                onNavigateToPO={() => handleSelectScreen('purchase-orders')}
                onNavigateToSO={() => handleSelectScreen('sale-orders')}
                onUpdateOrders={setPurchaseOrders}
                onAutoLinkSaleOrder={handleAutoLinkSaleOrderFromGRN}
                onWarehouseStockReceived={handleWarehouseStockReceived}
                onGrnListChange={setGrnRecords}
                onVendorBillGenerated={handleVendorBillGenerated}
                onVendorBillsChange={setVendorBills}
                onPreviewDeleteGRN={handlePreviewDeleteGRN}
                onDeleteGRN={handleDeleteGRN}
                onLogAuditEvent={(params) =>
                  logAuditEvent({
                    action: params.action,
                    moduleKey: params.moduleKey || 'purchase-receiving',
                    moduleName: params.moduleName || 'Purchase Receiving (GRN)',
                    recordId: params.recordId,
                    recordReference: params.recordReference,
                    summary: params.summary,
                    snapshot: params.snapshot,
                  })
                }
              />
            ) : activeScreenId === 'sale-orders' ? (
              <SaleOrdersView
                orders={saleOrders}
                itemsList={itemsList}
                partyList={partyList}
                activeCompany={activeCompanyProfile}
                warehouseStock={warehouseStock}
                currentUser={currentUser}
                canDeleteSO={
                  currentUser.role === 'Admin' &&
                  getUserModulePermissions(currentUser, 'sale-orders').canDelete
                }
                onNavigateToReceiving={() => handleSelectScreen('purchase-receiving')}
                onCreateDirectSO={handleCreateDirectSO}
                onUpdateSO={handleUpdateSO}
                onDeleteSO={handleDeleteSO}
              />
            ) : activeScreenId === 'payment' ? (
              <PaymentView
                vendorBills={vendorBills}
                saleOrders={saleOrders}
                debitCreditNotes={debitCreditNotes}
                partyList={partyList}
                activeCompany={activeCompanyProfile}
                transactions={paymentTransactions}
                mastersError={mastersLoadError}
                currentUser={currentUser}
                onRecordTransaction={handleRecordPaymentTransaction}
                onRefreshData={handleRefreshPaymentData}
                onNotify={addToast}
              />
            ) : activeScreenId === 'tally-data-view' ? (
              <TallyDataView
                cloudConfig={cloudErpConfig}
                currentUser={currentUser}
                saleOrders={saleOrders}
                vendorBills={vendorBills}
                purchaseOrders={purchaseOrders}
                paymentTransactions={paymentTransactions}
                partyList={partyList}
                itemsList={itemsList}
                onNotify={addToast}
                onOpenConnector={
                  canAccessDeveloperConfig(currentUser)
                    ? () => setActiveScreenId('billing-tally')
                    : undefined
                }
              />
            ) : activeScreenId === 'sales-order-sync' ? (
              <SalesOrderSyncView
                currentUser={currentUser}
                onShowToast={(msg, type) =>
                  addToast(type === 'error' ? 'warning' : type || 'info', msg)
                }
              />
            ) : activeScreenId === 'admin-configuration' ? (
              <AdminConfigurationView
                currentUser={currentUser}
                onShowToast={(msg, type) =>
                  addToast(type === 'error' ? 'warning' : type || 'info', msg)
                }
              />
            ) : activeScreenId === 'billing-tally' ? (
              <BillingTallyView
                vendorBills={vendorBills}
                saleOrders={saleOrders}
                debitCreditNotes={debitCreditNotes}
                partyList={partyList}
                paymentTransactions={paymentTransactions}
                cloudConfig={cloudErpConfig}
                cloudRecords={cloudErpRecords}
                punchRecords={tallyPunchRecords}
                currentUser={currentUser}
                onUpdateCloudConfig={handleUpdateCloudConfig}
                onUpdateCloudRecords={setCloudErpRecords}
                onVerifyVoucher={handleVerifyTallyVoucher}
                onPunchVouchers={handlePunchToTally}
                onRefreshData={handleRefreshPaymentData}
                onNotify={addToast}
              />
            ) : activeScreenId === 'debit-credit-notes' ? (
              <DebitCreditLedgerView
                purchaseOrders={purchaseOrders}
                vendorBills={vendorBills}
                paymentTransactions={paymentTransactions}
                debitCreditNotes={debitCreditNotes}
                partyList={partyList}
                currentUser={currentUser}
                canCreateNote={getUserModulePermissions(currentUser, 'debit-credit-notes').canCreate}
                canDeleteNote={
                  currentUser.role === 'Admin' &&
                  getUserModulePermissions(currentUser, 'debit-credit-notes').canDelete
                }
                onCreateNote={handleCreateDebitCreditNote}
                onDeleteNote={handleDeleteDebitCreditNote}
              />
            ) : activeScreenId === 'reminder-tasks' ? (
              <TaskManagementView
                tasks={tasks}
                comments={taskComments}
                attachments={taskAttachments}
                activityLogs={taskActivityLogs}
                notifications={taskNotifications}
                employees={users}
                currentUser={currentUser}
                onCreateTask={handleCreateTask}
                onEditTask={handleEditTask}
                onChangeStatus={handleChangeTaskStatus}
                onReassignTask={handleReassignTask}
                onDeleteTask={handleDeleteTask}
                onReorderWithinGroup={handleReorderTaskWithinGroup}
                onAddComment={handleAddTaskComment}
                onAddAttachments={handleAddTaskAttachments}
                onMarkNotificationRead={handleMarkTaskNotificationRead}
                onMarkAllNotificationsRead={handleMarkAllTaskNotificationsRead}
                onNotify={addToast}
              />
            ) : activeScreenId === 'private-cash-inventory' ? (
              <PrivateCashInventoryView
                currentUser={currentUser}
                onNotify={addToast}
              />
            ) : activeScreenId === 'marketing-sales' ? (
              <MarketingSalesView
                currentUser={currentUser}
                partyList={partyList}
                itemsList={itemsList}
                warehouseStock={warehouseStock}
                stockIssues={marketingStockIssues}
                invoices={marketingInvoices}
                payments={marketingPayments}
                onCreateInvoice={handleCreateMarketingInvoice}
                onRecordPayment={handleRecordMarketingPayment}
                onIssueStock={handleIssueMarketingStock}
                onIssueStockBatch={handleIssueMarketingStockBatch}
                onReturnStock={handleReturnMarketingStock}
              />
            ) : activeScreenId === 'marketing-sales-admin' ? (
              <MarketingSalesAdminView
                currentUser={currentUser}
                users={users}
                itemsList={itemsList}
                warehouseStock={warehouseStock}
                stockIssues={marketingStockIssues}
                invoices={marketingInvoices}
                payments={marketingPayments}
                onReturnStock={handleReturnMarketingStock}
                onRecordPayment={handleRecordMarketingPayment}
                onEraseAllData={handleEraseAllMarketingData}
              />
            ) : activeScreenId === 'report' ? (
              <ReportView
                currentUser={currentUser}
                purchaseOrders={purchaseOrders}
                grnRecords={grnRecords}
                vendorBills={vendorBills}
                saleOrders={saleOrders}
                itemsList={itemsList}
                partyList={partyList}
                warehouseStock={warehouseStock}
                paymentTransactions={paymentTransactions}
                manualStockMovements={manualStockMovements}
                marketingStockIssues={marketingStockIssues}
                auditLifecycleLogs={permanentAuditLogs}
                deletionAuditLogs={deletionAuditLogs}
                onRefreshData={handleRefreshPaymentData}
                onNotify={addToast}
              />
            ) : (
              <ModuleScreenView
                moduleId={activeScreenId}
                homeModuleName={defaultHomeModuleName}
                onBackToUserManagement={() =>
                  handleSelectScreen(defaultHomeScreenId || 'master-creation')
                }
              />
            )}
          </Suspense>
        </main>

        {/* Native-Style Mobile App Quick Bottom Navigation Bar (< 1024px) */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 shadow-[0_-2px_10px_rgba(15,23,42,0.05)] safe-area-bottom"
        >
          <div
            className="grid h-14 max-w-full"
            style={{
              gridTemplateColumns: `repeat(${visibleBottomNavItems.length + 1}, minmax(0, 1fr))`,
            }}
          >
            {visibleBottomNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onTouchStart={() => handlePrefetchScreen(item.id)}
                  onClick={() => handleSelectScreen(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                    item.active
                      ? 'text-[#115e38]'
                      : 'text-slate-500 active:text-slate-800'
                  }`}
                >
                  <Icon
                    className={`w-[18px] h-[18px] ${
                      item.active ? 'text-[#115e38]' : 'text-slate-500'
                    }`}
                  />
                  <span className="leading-none truncate max-w-full px-1">{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                mobileMenuOpen ? 'text-[#115e38]' : 'text-slate-500 active:text-slate-800'
              }`}
            >
              <LayoutGrid className="w-[18px] h-[18px]" />
              <span className="leading-none">All</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Lazy Modals */}
      <Suspense fallback={null}>
        {permissionsUser && (
          <PermissionsModal
            user={permissionsUser}
            isOpen={!!permissionsUser}
            onClose={() => setPermissionsUser(null)}
            onSave={handleSavePermissions}
          />
        )}

        {editUser && (
          <EditUserModal
            user={editUser}
            currentUserId={currentUser.id}
            isOpen={!!editUser}
            isSupabaseConfigured={isSupabaseConfigured}
            onClose={() => setEditUser(null)}
            onSave={handleSaveEdit}
            onLinkSupabaseAuth={handleLinkSupabaseAuth}
            onUnlinkSupabaseAuth={handleUnlinkSupabaseAuth}
          />
        )}

        {resetUser && (
          <ResetPasswordModal
            user={resetUser}
            isOpen={!!resetUser}
            onClose={() => setResetUser(null)}
            onResetPassword={handleResetPasswordSubmit}
          />
        )}

        {deleteCandidate && (
          <DeleteConfirmModal
            user={deleteCandidate}
            isOpen={!!deleteCandidate}
            onClose={() => setDeleteCandidate(null)}
            onConfirm={handleConfirmDelete}
          />
        )}
      </Suspense>

      {/* Keyboard Shortcuts Cheat Sheet (? / Ctrl+K / Alt+F1) */}
      <KeyboardShortcutsModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        activeScreenName={activeModuleName}
      />

      {/* Toast notifications */}
      <Toast toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}
