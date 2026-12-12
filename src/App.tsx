import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AlertTriangle, Menu, RefreshCw, X } from 'lucide-react';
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
import { MarketingSalesView } from './components/MarketingSalesView';
import { MarketingSalesAdminView } from './components/MarketingSalesAdminView';
import { StagedAttachment } from './components/TaskFormModal';
import {
  CreateMarketingInvoiceInput,
  IssueStockInput,
  MarketingInvoice,
  MarketingPaymentRecord,
  MarketingStockIssue,
  RecordMarketingPaymentInput,
} from './types/marketingSales';
import {
  applyMainInventoryDeduction,
  buildMarketingInvoiceAndInitialPayment,
  buildMarketingPaymentRecord,
  buildStockIssueRecord,
  computeAdminMarketingMetrics,
  computeEmployeeStockBalances,
  enrichMarketingInvoices,
  formatMarketingINR,
  getTodayIsoDate,
  validateMarketingInvoiceInput,
  validateMarketingPayment,
  validateStockIssue,
} from './utils/marketingSales';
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
  deleteRecordsFromSupabase,
  subscribeSupabaseErrors,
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
  const [itemsList, setItemsList, hydrateItemsList] =
    useSupabaseCollection<ItemRecord>('ssa_items_list', INITIAL_ITEMS);

  // Party list state
  const [partyList, setPartyList, hydratePartyList] =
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
  const [paymentTransactions, setPaymentTransactions, hydratePaymentTransactions] =
    useSupabaseCollection<PaymentTransaction>(
      'ssa_payment_transactions',
      INITIAL_PAYMENT_TRANSACTIONS
    );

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

  const lastHydrateAtRef = useRef<number>(0);

  // STRICT READ-ONLY hydration: fetches existing records from Supabase via SELECT ONLY.
  // Never writes, upserts, or deletes anything in Supabase during mount or refresh.
  const hydrateFromSupabase = useCallback(async () => {
    try {
      const [
        remoteMaster,
        remoteItems,
        remoteParties,
        remoteBaseUnits,
        remoteConverters,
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
        remoteMarketingIssues,
        remoteMarketingInvoices,
        remoteMarketingPayments,
      ] = await Promise.all([
        fetchErpStoreFromSupabase<MasterRecord[]>('ssa_master_records'),
        fetchErpStoreFromSupabase<ItemRecord[]>('ssa_items_list'),
        fetchErpStoreFromSupabase<PartyRecord[]>('ssa_parties_list'),
        fetchErpStoreFromSupabase<BaseUnit[]>('ssa_base_units'),
        fetchErpStoreFromSupabase<UnitConverter[]>('ssa_unit_converters'),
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
        fetchErpStoreFromSupabase<MarketingStockIssue[]>('ssa_marketing_stock_issues'),
        fetchErpStoreFromSupabase<MarketingInvoice[]>('ssa_marketing_invoices'),
        fetchErpStoreFromSupabase<MarketingPaymentRecord[]>('ssa_marketing_payments'),
      ]);

      hydrateMasterRecords(remoteMaster);
      hydrateItemsList(remoteItems);
      hydratePartyList(remoteParties);
      hydrateBaseUnits(remoteBaseUnits);
      hydrateConverters(remoteConverters);
      hydratePurchaseOrders(remotePOs);
      hydrateUsers(remoteUsers);
      hydrateSaleOrders(remoteSOs);
      if (Array.isArray(remoteBills) && remoteBills.length > 0) {
        setVendorBills(remoteBills);
      }
      hydratePaymentTransactions(remotePayments);
      hydrateTasks(remoteTasks);
      hydrateTaskComments(remoteTaskComments);
      hydrateTaskAttachments(remoteTaskAttachments);
      hydrateTaskActivityLogs(remoteTaskLogs);
      hydrateTaskNotifications(remoteTaskNotifications);
      hydrateMarketingStockIssues(remoteMarketingIssues);
      hydrateMarketingInvoices(remoteMarketingInvoices);
      hydrateMarketingPayments(remoteMarketingPayments);

      setMastersLoadError(null);
      setSupabaseError(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to reload master records from cloud storage. Using cached local data.';
      setMastersLoadError(msg);
      setSupabaseError(msg);
    } finally {
      lastHydrateAtRef.current = Date.now();
    }
  }, [
    hydrateMasterRecords,
    hydrateItemsList,
    hydratePartyList,
    hydrateBaseUnits,
    hydrateConverters,
    hydratePurchaseOrders,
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
  ]);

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
        if (Array.isArray(parsed) && parsed.length > 0) setVendorBills(parsed);
      }
      const savedParties = localStorage.getItem('ssa_parties_list');
      if (savedParties) {
        const parsedParties = JSON.parse(savedParties);
        if (Array.isArray(parsedParties) && parsedParties.length > 0) {
          hydratePartyList(parsedParties);
        }
      }
      setMastersLoadError(null);
      await hydrateFromSupabase();
    } catch {
      setMastersLoadError(
        'Master party directory refresh encountered a storage issue. Ledger continues using fallback parties.'
      );
    }
  }, [hydrateFromSupabase, hydratePartyList]);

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

  const addToast = useCallback((type: 'success' | 'warning' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  // Subscribe to any Supabase fetch/save/delete error so failures are always visible to the user
  useEffect(() => {
    return subscribeSupabaseErrors((errMsg) => {
      setSupabaseError(errMsg);
    });
  }, []);

  // Automatically hydrate from Supabase on initial page load and keep synced on focus/reconnect
  useEffect(() => {
    void hydrateFromSupabase();

    const handleBackgroundRefresh = () => {
      if (Date.now() - lastHydrateAtRef.current < 15000) return;
      void hydrateFromSupabase();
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

  const currentUser = users.find((u) => u.isCurrentUser) || users[0] || {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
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

    if (record.deductedFromMainInventory) {
      setWarehouseStock((prev) =>
        applyMainInventoryDeduction(prev, record.itemCode, -record.quantity)
      );
    }

    addToast(
      'success',
      `Issued ${record.quantity} ${record.uom} of ${record.itemName} to ${employee.name} (${record.issueNumber}).`
    );
    return { ok: true };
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
    setWarehouseStock((prev) =>
      applyMainInventoryDeduction(prev, returnRecord.itemCode, Math.abs(params.quantity))
    );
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
    if (restoreRemainingToWarehouse && marketingStockIssues.length > 0) {
      const adminSummary = computeAdminMarketingMetrics(
        users,
        marketingStockIssues,
        marketingInvoices,
        marketingPayments
      );
      setWarehouseStock((prev) => {
        let updated = { ...prev };
        for (const emp of adminSummary.employeeRows) {
          for (const bal of emp.stockBalances) {
            if (bal.availableQty > 0) {
              updated = applyMainInventoryDeduction(updated, bal.itemCode, bal.availableQty);
            }
          }
        }
        return updated;
      });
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
    <div className="min-h-screen w-full overflow-x-hidden bg-[#fafbfc] flex text-slate-800 antialiased font-sans">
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
      <div className="flex-1 flex flex-col min-w-0 w-full h-screen overflow-y-auto overflow-x-hidden">
        {/* Unified Top Header Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-3 sm:px-5 lg:px-8 h-14 bg-white border-b border-slate-200 shrink-0">
          {/* Left: Mobile/Tablet drawer trigger & brand + active module breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex lg:hidden items-center gap-2 min-w-0">
              <div className="w-7 h-7 bg-black rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0">
                SA
              </div>
              <span className="text-xs font-bold text-slate-900 uppercase shrink-0">
                Shobhit Sales
              </span>
              <span className="hidden sm:inline text-slate-300 shrink-0">/</span>
              <span className="hidden sm:inline text-xs font-semibold text-slate-700 truncate">
                {ERP_MODULES.find((m) => m.id === activeScreenId)?.name || 'Master Creation'}
              </span>
            </div>

            <div className="hidden lg:flex items-center gap-2 min-w-0">
              <span className="text-xs font-medium text-slate-400">ERP Workspace</span>
              <span className="text-slate-300">/</span>
              <span className="text-xs font-semibold text-slate-800 truncate">
                {ERP_MODULES.find((m) => m.id === activeScreenId)?.name || 'Master Creation'}
              </span>
            </div>
          </div>

        </header>

        {/* Content Body */}
        <main className="flex-1 px-3 sm:px-5 lg:px-8 py-4 sm:py-6 w-full min-w-0">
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
                  onClick={() => void hydrateFromSupabase()}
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
                baseUnits={baseUnits}
                converters={converters}
                onUpdateBaseUnits={setBaseUnits}
                onUpdateConverters={setConverters}
                onBackToDashboard={() => setMasterSubView('dashboard')}
                onNotify={(msg) => addToast('success', msg)}
              />
            ) : (
              <MasterCreationDashboard
                records={unifiedMasterRecords}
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
          ) : activeScreenId === 'marketing-sales' ? (
            <MarketingSalesView
              currentUser={currentUser}
              partyList={partyList}
              stockIssues={marketingStockIssues}
              invoices={marketingInvoices}
              payments={marketingPayments}
              onCreateInvoice={handleCreateMarketingInvoice}
              onRecordPayment={handleRecordMarketingPayment}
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
              onIssueStock={handleIssueMarketingStock}
              onReturnStock={handleReturnMarketingStock}
              onRecordPayment={handleRecordMarketingPayment}
              onEraseAllData={handleEraseAllMarketingData}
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

      {/* Toast notifications */}
      <Toast toasts={toasts} onDismiss={handleDismissToast} />
    </div>
  );
}
