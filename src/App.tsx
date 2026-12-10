import React, { useState, useEffect, useCallback } from 'react';
import { Menu, Database, RefreshCw, Loader2 } from 'lucide-react';
import { ERPUser } from './types/erp';
import {
  INITIAL_USERS,
  ERP_MODULES,
  calculateUserStats,
  toggleUserLock,
  deleteUser,
  updateUser,
} from './utils/userManagement';
import { Sidebar } from './components/Sidebar';
import { UserManagementView } from './components/UserManagementView';
import { PermissionsApprovalsView } from './components/PermissionsApprovalsView';
import { ModuleScreenView } from './components/ModuleScreenView';
import { PermissionsModal } from './components/PermissionsModal';
import { EditUserModal } from './components/EditUserModal';
import { ResetPasswordModal } from './components/ResetPasswordModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { Toast, ToastMessage } from './components/Toast';

import { MasterCreationDashboard } from './components/MasterCreationDashboard';
import { ItemsManagementView } from './components/ItemsManagementView';
import { PartyManagementView } from './components/PartyManagementView';
import { UomManagementView } from './components/UomManagementView';
import {
  INITIAL_MASTER_RECORDS,
  toggleRecordStatus,
  updateMasterRecord,
  deleteMasterRecord,
} from './utils/masterCreation';
import { MasterRecord } from './types/masterCreation';
import { ItemRecord } from './types/itemManagement';
import { INITIAL_ITEMS, toggleItemStatus } from './utils/itemManagement';
import { PartyRecord } from './types/partyManagement';
import { INITIAL_PARTIES, togglePartyStatus } from './utils/partyManagement';
import { PurchaseOrdersView } from './components/PurchaseOrdersView';
import {
  PurchaseReceivingView,
  GRNRecord,
  VendorBillRecord,
} from './components/PurchaseReceivingView';
import { SaleOrdersView } from './components/SaleOrdersView';
import { PaymentView } from './components/PaymentView';
import { TaskManagementView } from './components/TaskManagementView';
import { PrivateCashInventoryView } from './components/PrivateCashInventoryView';
import { StagedAttachment } from './components/TaskFormModal';
import { PurchaseOrder } from './types/purchaseOrders';
import { INITIAL_PURCHASE_ORDERS } from './utils/purchaseOrders';
import { SaleOrder, WarehouseStockMap } from './types/saleOrders';
import {
  INITIAL_SALE_ORDERS,
  getInitialWarehouseStock,
  applySaleOrderWarehouseStockDelta,
  applyWarehouseGrnStockReceipt,
  createDirectSaleOrder,
  updateSaleOrder,
  deleteSaleOrder,
  upsertAutoLinkedSaleOrderFromGRN,
  CreateDirectSOInput,
} from './utils/saleOrders';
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
  checkSupabaseConnection,
  syncAllLocalDataToSupabase,
  loadMigrationLogs,
  SupabaseConnectionStatus,
} from './lib/supabase';
import { MigrationLogEntry, MigrationRunSummary } from './utils/supabaseMapper';
import { SupabaseSyncModal } from './components/SupabaseSyncModal';

export default function App() {
  // Master Creation sub-view ('dashboard' | 'items' | 'party' | 'uom')
  const [masterSubView, setMasterSubView] = useState<'dashboard' | 'items' | 'party' | 'uom'>('dashboard');

  // Master Creation records state
  const [masterRecords, setMasterRecords] = useState<MasterRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_master_records');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_MASTER_RECORDS;
  });

  // Items list state
  const [itemsList, setItemsList] = useState<ItemRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_items_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_ITEMS;
  });

  // Party list state
  const [partyList, setPartyList] = useState<PartyRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_parties_list');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_PARTIES;
  });

  // Purchase Orders state
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_purchase_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_PURCHASE_ORDERS;
  });

  // Sale Orders state (Direct + Auto-Linked Party-to-Party)
  const [saleOrders, setSaleOrders] = useState<SaleOrder[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_sale_orders');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_SALE_ORDERS;
  });

  // Warehouse Stock map keyed by SKU code
  const [warehouseStock, setWarehouseStock] = useState<WarehouseStockMap>(() => {
    try {
      const saved = localStorage.getItem('ssa_warehouse_stock');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as WarehouseStockMap;
        }
      }
    } catch {
      // fallback
    }
    return getInitialWarehouseStock(INITIAL_ITEMS, INITIAL_SALE_ORDERS);
  });

  // Vendor Bills mirror (synced with PurchaseReceivingView for live Payment AP ledger)
  const [vendorBills, setVendorBills] = useState<VendorBillRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_vendor_bills');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  // Payment Transactions state (AP + AR settlements)
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransaction[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_payment_transactions');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_PAYMENT_TRANSACTIONS;
  });

  const [mastersLoadError, setMastersLoadError] = useState<string | null>(null);

  // Task Management state (production-clean: no dummy tasks; persisted in Supabase & localStorage)
  const [tasks, setTasks] = useState<TaskRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_tasks');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [taskComments, setTaskComments] = useState<TaskComment[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_task_comments');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [taskAttachments, setTaskAttachments] = useState<TaskAttachment[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_task_attachments');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [taskActivityLogs, setTaskActivityLogs] = useState<TaskActivityLog[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_task_activity_logs');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [taskNotifications, setTaskNotifications] = useState<TaskNotification[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_task_notifications');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // fallback
    }
    return [];
  });

  // Hydrate records from Supabase only after connection check confirms tables exist
  const hydrateFromSupabase = useCallback(async () => {
    try {
      const [
        remoteMaster,
        remoteItems,
        remoteParties,
        remotePOs,
        remoteUsers,
        remoteSOs,
        remoteBills,
        remotePayments,
        remoteTasks,
        remoteTaskComments,
        remoteTaskAttachments,
        remoteTaskLogs,
        remoteTaskNotifications,
      ] = await Promise.all([
        fetchErpStoreFromSupabase<MasterRecord[]>('ssa_master_records'),
        fetchErpStoreFromSupabase<ItemRecord[]>('ssa_items_list'),
        fetchErpStoreFromSupabase<PartyRecord[]>('ssa_parties_list'),
        fetchErpStoreFromSupabase<PurchaseOrder[]>('ssa_purchase_orders'),
        fetchErpStoreFromSupabase<ERPUser[]>('ssa_erp_users'),
        fetchErpStoreFromSupabase<SaleOrder[]>('ssa_sale_orders'),
        fetchErpStoreFromSupabase<VendorBillRecord[]>('ssa_vendor_bills'),
        fetchErpStoreFromSupabase<PaymentTransaction[]>('ssa_payment_transactions'),
        fetchErpStoreFromSupabase<TaskRecord[]>('ssa_tasks'),
        fetchErpStoreFromSupabase<TaskComment[]>('ssa_task_comments'),
        fetchErpStoreFromSupabase<TaskAttachment[]>('ssa_task_attachments'),
        fetchErpStoreFromSupabase<TaskActivityLog[]>('ssa_task_activity_logs'),
        fetchErpStoreFromSupabase<TaskNotification[]>('ssa_task_notifications'),
      ]);
      if (Array.isArray(remoteMaster) && remoteMaster.length > 0) setMasterRecords(remoteMaster);
      if (Array.isArray(remoteItems) && remoteItems.length > 0) setItemsList(remoteItems);
      if (Array.isArray(remoteParties) && remoteParties.length > 0) setPartyList(remoteParties);
      if (Array.isArray(remotePOs)) setPurchaseOrders(remotePOs);
      if (Array.isArray(remoteUsers) && remoteUsers.length > 0) setUsers(remoteUsers);
      if (Array.isArray(remoteSOs)) setSaleOrders(remoteSOs);
      if (Array.isArray(remoteBills)) setVendorBills(remoteBills);
      if (Array.isArray(remotePayments)) setPaymentTransactions(remotePayments);
      if (Array.isArray(remoteTasks)) setTasks(remoteTasks);
      if (Array.isArray(remoteTaskComments)) setTaskComments(remoteTaskComments);
      if (Array.isArray(remoteTaskAttachments)) setTaskAttachments(remoteTaskAttachments);
      if (Array.isArray(remoteTaskLogs)) setTaskActivityLogs(remoteTaskLogs);
      if (Array.isArray(remoteTaskNotifications)) setTaskNotifications(remoteTaskNotifications);
      setMastersLoadError(null);
    } catch {
      setMastersLoadError(
        'Unable to reload master parties from cloud storage. Using cached local master data.'
      );
    }
  }, []);

  // Save master records, items, parties, purchase orders, sale orders, payments, and tasks to Supabase and localStorage
  useEffect(() => {
    void syncErpStoreToSupabase('ssa_master_records', masterRecords);
  }, [masterRecords]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_items_list', itemsList);
  }, [itemsList]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_parties_list', partyList);
  }, [partyList]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_purchase_orders', purchaseOrders);
  }, [purchaseOrders]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_sale_orders', saleOrders);
  }, [saleOrders]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_payment_transactions', paymentTransactions);
  }, [paymentTransactions]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_tasks', tasks);
  }, [tasks]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_task_comments', taskComments);
  }, [taskComments]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_task_attachments', taskAttachments);
  }, [taskAttachments]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_task_activity_logs', taskActivityLogs);
  }, [taskActivityLogs]);

  useEffect(() => {
    void syncErpStoreToSupabase('ssa_task_notifications', taskNotifications);
  }, [taskNotifications]);

  // Automatically evaluate deduplicated Due Today and Overdue reminders whenever tasks update
  useEffect(() => {
    if (tasks.length === 0) return;
    const todayIso = getBusinessTodayIso();
    setTaskNotifications((prev) => generateDueDateNotifications(tasks, prev, todayIso));
  }, [tasks]);

  useEffect(() => {
    try {
      localStorage.setItem('ssa_warehouse_stock', JSON.stringify(warehouseStock));
    } catch {
      // ignore storage quota errors
    }
  }, [warehouseStock]);

  const handleCreatePO = (newPO: PurchaseOrder) => {
    setPurchaseOrders((prev) => [newPO, ...prev]);
    addToast(
      'success',
      `Purchase Order ${newPO.poNumber} created successfully for ${newPO.vendorName}.`
    );
  };

  // Sale Order handlers
  const handleCreateDirectSO = (input: CreateDirectSOInput) => {
    const { orders: nextOrders, created } = createDirectSaleOrder(saleOrders, input);
    setSaleOrders(nextOrders);
    setWarehouseStock((prev) => applySaleOrderWarehouseStockDelta(prev, null, created));
    addToast(
      'success',
      `Direct Sale Order ${created.soNumber} created for ${created.customerName} (Warehouse stock updated).`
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
    const { orders: nextOrders, previous, updated } = updateSaleOrder(
      saleOrders,
      orderId,
      updates
    );
    setSaleOrders(nextOrders);
    if (previous && updated) {
      setWarehouseStock((prev) => applySaleOrderWarehouseStockDelta(prev, previous, updated));
      addToast('success', `Sale Order ${updated.soNumber} updated successfully.`);
    }
  };

  const handleDeleteSO = (orderId: string) => {
    const { orders: nextOrders, deleted } = deleteSaleOrder(saleOrders, orderId);
    setSaleOrders(nextOrders);
    if (deleted) {
      setWarehouseStock((prev) => applySaleOrderWarehouseStockDelta(prev, deleted, null));
      addToast(
        'success',
        deleted.affectsWarehouseStock
          ? `Deleted Sale Order ${deleted.soNumber} and restored reserved Warehouse stock.`
          : `Deleted Party-to-Party Sale Order ${deleted.soNumber}.`
      );
    }
  };

  const handleAutoLinkSaleOrderFromGRN = (grn: GRNRecord): string | void => {
    const { orders: nextOrders, linkedOrder, isNew } = upsertAutoLinkedSaleOrderFromGRN(
      saleOrders,
      grn
    );
    if (!linkedOrder) return;
    setSaleOrders(nextOrders);
    addToast(
      'success',
      isNew
        ? `Auto-linked Sale Order ${linkedOrder.soNumber} generated from Direct Shipment GRN ${grn.rcvNumber} (Warehouse stock unchanged).`
        : `Auto-linked Sale Order ${linkedOrder.soNumber} synced with approved GRN ${grn.rcvNumber}.`
    );
    return linkedOrder.soNumber;
  };

  const handleWarehouseStockReceived = (grn: GRNRecord) => {
    setWarehouseStock((prev) =>
      applyWarehouseGrnStockReceipt(prev, grn.mode, grn.items)
    );
  };

  const handleVendorBillGenerated = (bill: VendorBillRecord) => {
    setVendorBills((prev) => [bill, ...prev.filter((b) => b.id !== bill.id)]);
  };

  // Payment handlers
  const handleRecordPaymentTransaction = (
    input: RecordPaymentFormInput,
    targetRow: PaymentLedgerRow
  ) => {
    const tx = createPaymentTransaction(input, targetRow);
    setPaymentTransactions((prev) => [tx, ...prev]);
    addToast(
      'success',
      `${
        targetRow.entryType === 'Vendor' ? 'Vendor Payment' : 'Sales Receipt'
      } of ₹${tx.amount.toFixed(2)} recorded for ${targetRow.docNumber} (${targetRow.partyName}).`
    );
  };

  const handleRefreshPaymentData = useCallback(async () => {
    try {
      const savedBills = localStorage.getItem('ssa_vendor_bills');
      if (savedBills) {
        const parsed = JSON.parse(savedBills);
        if (Array.isArray(parsed)) setVendorBills(parsed);
      }
      const savedParties = localStorage.getItem('ssa_parties_list');
      if (savedParties) {
        const parsedParties = JSON.parse(savedParties);
        if (Array.isArray(parsedParties) && parsedParties.length > 0) {
          setPartyList(parsedParties);
        }
      }
      setMastersLoadError(null);
      await hydrateFromSupabase();
    } catch {
      setMastersLoadError(
        'Master party directory refresh encountered a storage issue. Ledger continues using fallback parties.'
      );
    }
  }, [hydrateFromSupabase]);

  const handleToggleMasterStatus = (id: string) => {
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
    const updated = updateMasterRecord(masterRecords, id, updates);
    setMasterRecords(updated);
    const target = updated.find((r) => r.id === id);
    if (target) {
      addToast('success', `Updated master record ${target.code} (${target.name}).`);
    }
  };

  const handleDeleteMasterRecord = (id: string) => {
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

  // Initialize users from localStorage or default screenshot data
  const [users, setUsers] = useState<ERPUser[]>(() => {
    try {
      const saved = localStorage.getItem('ssa_erp_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return INITIAL_USERS;
  });

  // Current active screen - defaults to master-creation as requested
  const [activeScreenId, setActiveScreenId] = useState<string>('master-creation');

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

  // Supabase connectivity & manual sync modal states
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [isCheckingConnection, setIsCheckingConnection] = useState(true);
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<MigrationRunSummary | null>(null);
  const [migrationLogs, setMigrationLogs] = useState<MigrationLogEntry[]>(() => loadMigrationLogs());
  const [connectionStatus, setConnectionStatus] = useState<SupabaseConnectionStatus>({
    state: 'checking',
    latencyMs: null,
    checkedAt: new Date().toISOString(),
    projectHost: null,
    message: 'Checking Supabase database connectivity...',
    missingTables: [],
    remoteTableCounts: {},
  });

  // Persist users to Supabase and localStorage
  useEffect(() => {
    void syncErpStoreToSupabase('ssa_erp_users', users);
  }, [users]);

  const addToast = useCallback((type: 'success' | 'warning' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const handleRefreshSupabaseConnection = useCallback(async () => {
    setIsCheckingConnection(true);
    const status = await checkSupabaseConnection();
    setConnectionStatus(status);
    setIsCheckingConnection(false);
    if (status.state === 'connected') {
      await hydrateFromSupabase();
    }
  }, [hydrateFromSupabase]);

  useEffect(() => {
    void handleRefreshSupabaseConnection();
  }, [handleRefreshSupabaseConnection]);

  const handleSyncLocalDataToSupabase = useCallback(async () => {
    if (isSyncingSupabase) return;
    setIsSyncingSupabase(true);
    try {
      // Ensure latest in-memory collections are flushed to localStorage before migrating
      try {
        localStorage.setItem('ssa_master_records', JSON.stringify(masterRecords));
        localStorage.setItem('ssa_items_list', JSON.stringify(itemsList));
        localStorage.setItem('ssa_parties_list', JSON.stringify(partyList));
        localStorage.setItem('ssa_purchase_orders', JSON.stringify(purchaseOrders));
        localStorage.setItem('ssa_sale_orders', JSON.stringify(saleOrders));
        localStorage.setItem('ssa_payment_transactions', JSON.stringify(paymentTransactions));
        localStorage.setItem('ssa_erp_users', JSON.stringify(users));
        localStorage.setItem('ssa_tasks', JSON.stringify(tasks));
        localStorage.setItem('ssa_task_comments', JSON.stringify(taskComments));
        localStorage.setItem('ssa_task_attachments', JSON.stringify(taskAttachments));
        localStorage.setItem('ssa_task_activity_logs', JSON.stringify(taskActivityLogs));
        localStorage.setItem('ssa_task_notifications', JSON.stringify(taskNotifications));
      } catch {
        // ignore storage quota errors
      }

      const summary = await syncAllLocalDataToSupabase();
      setLastSyncSummary(summary);
      setMigrationLogs(loadMigrationLogs());

      const updatedStatus = await checkSupabaseConnection();
      setConnectionStatus(updatedStatus);

      if (summary.success) {
        addToast(
          'success',
          `Successfully synced ${summary.totalRecordsSynced} ${
            summary.totalRecordsSynced === 1 ? 'record' : 'records'
          } across ${summary.tablesSynced} Supabase tables.`
        );
      } else {
        addToast(
          'warning',
          summary.errorMessage
            ? `${summary.errorMessage} (${summary.totalRecordsFound} local records validated).`
            : `Migration finished with warnings (${summary.totalRecordsSynced}/${summary.totalRecordsFound} synced).`
        );
      }
    } finally {
      setIsSyncingSupabase(false);
    }
  }, [
    isSyncingSupabase,
    masterRecords,
    itemsList,
    partyList,
    purchaseOrders,
    saleOrders,
    paymentTransactions,
    users,
    tasks,
    taskComments,
    taskAttachments,
    taskActivityLogs,
    taskNotifications,
    addToast,
  ]);

  const handleDismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const currentUser = users.find((u) => u.isCurrentUser) || users[0] || {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
  };

  const stats = calculateUserStats(users);

  // Actions
  const handleCreateUser = (newUser: ERPUser) => {
    setUsers((prev) => [...prev, newUser]);
    addToast('success', `Created user account "${newUser.name}" (${newUser.userId}) with role ${newUser.role}`);
  };

  const handleToggleLock = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    if (target.isCurrentUser) {
      addToast('warning', 'You cannot lock your own active administrator account.');
      return;
    }
    const updated = toggleUserLock(users, userId);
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

  const handleSavePermissions = (userId: string, permissions: ERPUser['permissions']) => {
    const updated = users.map((u) => (u.id === userId ? { ...u, permissions } : u));
    setUsers(updated);
    addToast('success', `Module permissions updated and applied.`);
  };

  const handleConfirmDelete = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    const updated = deleteUser(users, userId);
    setUsers(updated);
    if (target) {
      addToast('success', `User ${target.name} (${target.userId}) removed from ERP.`);
    }
  };

  const handleSignOut = () => {
    addToast('info', 'Logged out session for Vishal (Admin). Click anywhere to resume.');
  };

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

  return (
    <div className="min-h-screen bg-[#fafbfc] flex text-slate-800 antialiased font-sans">
      {/* Sidebar Navigation */}
      <Sidebar
        activeScreenId={activeScreenId}
        onSelectScreen={(screenId) => {
          setActiveScreenId(screenId);
          // If navigating to master-creation from sidebar, return to main dashboard
          if (screenId === 'master-creation') {
            setMasterSubView('dashboard');
          }
          // If navigating from another screen to user-management, ensure users tab is selected
          if (screenId === 'user-management') {
            setActiveTab('users');
          }
        }}
        currentUser={currentUser}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Main View Area */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-y-auto">
        {/* Unified Top Header Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 md:px-6 lg:px-8 h-14 bg-white border-b border-slate-200 shrink-0">
          {/* Left: Mobile drawer trigger & brand OR Desktop active module breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex md:hidden items-center gap-2 min-w-0">
              <div className="w-7 h-7 bg-black rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0">
                SA
              </div>
              <span className="text-xs font-bold text-slate-900 uppercase truncate">
                Shobhit Sales
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-slate-400">ERP Workspace</span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-semibold text-slate-800 truncate">
                {ERP_MODULES.find((m) => m.id === activeScreenId)?.name || 'Master Creation'}
              </span>
            </div>
          </div>

          {/* Right: Supabase Connection Status Badge & Manual Sync Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSupabaseModalOpen(true)}
              aria-label={`Supabase connection status: ${
                isCheckingConnection
                  ? 'Checking'
                  : connectionStatus.state === 'connected'
                  ? 'Connected'
                  : connectionStatus.state === 'schema_missing'
                  ? 'Schema Setup Required'
                  : connectionStatus.state === 'error'
                  ? 'Error'
                  : 'Local Mode'
              }. Open database sync and migration logs`}
              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                isCheckingConnection
                  ? 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  : connectionStatus.state === 'connected'
                  ? 'bg-emerald-50/80 border-emerald-200 text-[#115e38] hover:bg-emerald-100/70'
                  : connectionStatus.state === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100/70'
                  : 'bg-amber-50/80 border-amber-200 text-amber-800 hover:bg-amber-100/70'
              }`}
            >
              <span className="relative flex h-2 w-2 shrink-0">
                {connectionStatus.state === 'connected' && !isCheckingConnection && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    isCheckingConnection
                      ? 'bg-slate-400'
                      : connectionStatus.state === 'connected'
                      ? 'bg-[#115e38]'
                      : connectionStatus.state === 'error'
                      ? 'bg-rose-500'
                      : 'bg-amber-500'
                  }`}
                />
              </span>
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {isCheckingConnection
                  ? 'Checking DB...'
                  : connectionStatus.state === 'connected'
                  ? 'Supabase Connected'
                  : connectionStatus.state === 'schema_missing'
                  ? 'Supabase · Setup SQL'
                  : connectionStatus.state === 'error'
                  ? 'Supabase Error'
                  : 'Supabase Local Mode'}
              </span>
              <span className="sm:hidden">
                {connectionStatus.state === 'connected'
                  ? 'DB Live'
                  : connectionStatus.state === 'schema_missing'
                  ? 'DB SQL'
                  : 'DB Local'}
              </span>
              {connectionStatus.state === 'connected' && connectionStatus.latencyMs !== null && (
                <span className="hidden lg:inline text-[11px] font-mono opacity-75">
                  {connectionStatus.latencyMs}ms
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleSyncLocalDataToSupabase()}
              disabled={isSyncingSupabase}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-65 shadow-2xs transition-colors"
            >
              {isSyncingSupabase ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="hidden sm:inline">Syncing...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">Sync Local Data to Supabase</span>
                  <span className="sm:hidden">Sync</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* Content Body */}
        <main className="flex-1 px-6 lg:px-8 py-6 w-full">
          {activeScreenId === 'master-creation' ? (
            masterSubView === 'items' ? (
              <ItemsManagementView
                items={itemsList}
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onToggleStatus={handleToggleItemStatus}
                onUpdateItems={setItemsList}
                onNotify={(msg) => addToast('success', msg)}
              />
            ) : masterSubView === 'party' ? (
              <PartyManagementView
                parties={partyList}
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onToggleStatus={handleTogglePartyStatus}
                onUpdateParties={setPartyList}
                onNotify={(msg) => addToast('success', msg)}
              />
            ) : masterSubView === 'uom' ? (
              <UomManagementView
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onNotify={(msg) => addToast('success', msg)}
              />
            ) : (
              <MasterCreationDashboard
                records={masterRecords}
                onToggleStatus={handleToggleMasterStatus}
                onUpdateRecord={handleUpdateMasterRecord}
                onDeleteRecord={handleDeleteMasterRecord}
                onOpenItemsView={() => setMasterSubView('items')}
                onOpenPartyView={() => setMasterSubView('party')}
                onOpenUomView={() => setMasterSubView('uom')}
              />
            )
          ) : activeScreenId === 'user-management' ? (
            activeTab === 'users' ? (
              <UserManagementView
                users={users}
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
                onOpenUserPermissions={(u) => setPermissionsUser(u)}
                onBackToUsers={() => setActiveTab('users')}
              />
            )
          ) : activeScreenId === 'purchase-orders' ? (
            <PurchaseOrdersView
              orders={purchaseOrders}
              itemsList={itemsList}
              partyList={partyList}
              onBackToDashboard={() => setActiveScreenId('master-creation')}
              onNavigateToReceiving={() => setActiveScreenId('purchase-receiving')}
              onCreatePO={handleCreatePO}
              onUpdateOrders={setPurchaseOrders}
            />
          ) : activeScreenId === 'purchase-receiving' ? (
            <PurchaseReceivingView
              orders={purchaseOrders}
              itemsList={itemsList}
              partyList={partyList}
              onNavigateToPO={() => setActiveScreenId('purchase-orders')}
              onNavigateToSO={() => setActiveScreenId('sale-orders')}
              onUpdateOrders={setPurchaseOrders}
              onAutoLinkSaleOrder={handleAutoLinkSaleOrderFromGRN}
              onWarehouseStockReceived={handleWarehouseStockReceived}
              onVendorBillGenerated={handleVendorBillGenerated}
            />
          ) : activeScreenId === 'sale-orders' ? (
            <SaleOrdersView
              orders={saleOrders}
              itemsList={itemsList}
              partyList={partyList}
              warehouseStock={warehouseStock}
              onNavigateToReceiving={() => setActiveScreenId('purchase-receiving')}
              onCreateDirectSO={handleCreateDirectSO}
              onUpdateSO={handleUpdateSO}
              onDeleteSO={handleDeleteSO}
            />
          ) : activeScreenId === 'payment' ? (
            <PaymentView
              vendorBills={vendorBills}
              saleOrders={saleOrders}
              partyList={partyList}
              transactions={paymentTransactions}
              mastersError={mastersLoadError}
              onRecordTransaction={handleRecordPaymentTransaction}
              onRefreshData={handleRefreshPaymentData}
              onNotify={addToast}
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
          ) : (
            <ModuleScreenView
              moduleId={activeScreenId}
              onBackToUserManagement={() => setActiveScreenId('master-creation')}
            />
          )}
        </main>
      </div>

      {/* Modals */}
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
          isOpen={!!editUser}
          onClose={() => setEditUser(null)}
          onSave={handleSaveEdit}
        />
      )}

      {resetUser && (
        <ResetPasswordModal
          user={resetUser}
          isOpen={!!resetUser}
          onClose={() => setResetUser(null)}
          onSuccess={(msg) => addToast('success', msg)}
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

      <SupabaseSyncModal
        isOpen={supabaseModalOpen}
        onClose={() => setSupabaseModalOpen(false)}
        connectionStatus={connectionStatus}
        isCheckingConnection={isCheckingConnection}
        isSyncing={isSyncingSupabase}
        lastSyncSummary={lastSyncSummary}
        migrationLogs={migrationLogs}
        onRefreshConnection={handleRefreshSupabaseConnection}
        onTriggerSync={handleSyncLocalDataToSupabase}
        onLogsCleared={() => setMigrationLogs([])}
      />

      {/* Toast notifications */}
      <Toast toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}
