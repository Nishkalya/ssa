import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  ReceiptText,
  BookOpen,
  Boxes,
  FolderKanban,
  FileText,
  BarChart3,
  Database,
  Lock,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { ERPUser } from '../types/erp';
import {
  PrivateCashEntryType,
  PrivateInvoice,
  PrivateModuleTab,
  PrivateSettings,
  PrivateWorkspaceState,
} from '../types/privateCashInventory';
import {
  PrivateItemInput,
  PrivatePartyInput,
  RecordCashInInput,
  RecordCashOutInput,
  RecordPrivatePurchaseInput,
  RecordPrivateSaleInput,
  RecordPrivateSettlementInput,
  canAccessPrivateModule,
  canDeletePrivateModule,
  canMutatePrivateModule,
  computePrivateDashboardMetrics,
  deletePrivateCustomer,
  deletePrivateItem,
  deletePrivateSupplier,
  recordPrivateCashIn,
  recordPrivateCashOut,
  recordPrivatePurchase,
  recordPrivateSaleAndChallan,
  recordPrivateSettlement,
  upsertPrivateCustomer,
  upsertPrivateItem,
  upsertPrivateSupplier,
} from '../utils/privateCashInventory';
import { downloadPrivateInvoicePdf } from '../utils/privatePdfGenerator';
import {
  PrivateDbStatus,
  PrivateSyncResult,
  checkPrivateSupabaseTables,
  deletePrivateRecordFromSupabase,
  fetchPrivateWorkspaceFromSupabase,
  loadPrivateWorkspaceLocal,
  savePrivateWorkspaceLocal,
  syncPrivateWorkspaceToSupabase,
} from '../lib/privateSupabase';
import { PrivateDashboardTab } from './private/PrivateDashboardTab';
import { PrivateMastersTab } from './private/PrivateMastersTab';
import { PrivatePurchaseTab } from './private/PrivatePurchaseTab';
import { PrivateSaleChallanTab } from './private/PrivateSaleChallanTab';
import { PrivateCashBookTab } from './private/PrivateCashBookTab';
import { PrivateInventoryTab } from './private/PrivateInventoryTab';
import { PrivateInvoicesTab } from './private/PrivateInvoicesTab';
import { PrivateReportsTab } from './private/PrivateReportsTab';
import { PrivateInvoiceModal } from './private/PrivateInvoiceModal';
import { PrivateDbSyncModal } from './private/PrivateDbSyncModal';
import { hasPermission } from '../utils/permissions';

interface PrivateCashInventoryViewProps {
  currentUser: ERPUser;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const PRIVATE_NAV_TABS: Array<{
  id: PrivateModuleTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'purchase', label: 'Purchase', icon: ShoppingCart },
  { id: 'sale', label: 'Sale', icon: ReceiptText },
  { id: 'cash-book', label: 'Cash Book', icon: BookOpen },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'masters', label: 'Masters', icon: FolderKanban },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
];

export const PrivateCashInventoryView: React.FC<PrivateCashInventoryViewProps> = ({
  currentUser,
  onNotify,
}) => {
  const hasAccess =
    canAccessPrivateModule(currentUser) &&
    hasPermission(currentUser, 'private_cash_inventory.workspace.view');
  const canAdd = hasPermission(currentUser, 'private_cash_inventory.workspace.add');
  const canEdit = hasPermission(currentUser, 'private_cash_inventory.workspace.edit');
  const canMutate = canMutatePrivateModule(currentUser) && (canAdd || canEdit);
  const canDelete =
    canDeletePrivateModule(currentUser) &&
    hasPermission(currentUser, 'private_cash_inventory.workspace.delete');
  const canDownload = hasPermission(currentUser, 'private_cash_inventory.workspace.download');
  const canPrint = hasPermission(currentUser, 'private_cash_inventory.workspace.print');

  const [activeTab, setActiveTab] = useState<PrivateModuleTab>('dashboard');
  const [masterSubTab, setMasterSubTab] = useState<'items' | 'customers' | 'suppliers'>('items');
  const [cashEntryMode, setCashEntryMode] = useState<PrivateCashEntryType>('CASH_IN');

  // 100% Isolated Private Workspace State
  const [state, setState] = useState<PrivateWorkspaceState>(() =>
    hasAccess ? loadPrivateWorkspaceLocal() : loadPrivateWorkspaceLocal()
  );

  // Isolated Invoice/Challan Preview Modal
  const [previewDoc, setPreviewDoc] = useState<{
    invoice: PrivateInvoice;
    mode: 'INVOICE' | 'CHALLAN';
  } | null>(null);

  // Isolated Private DB Sync Modal & Status
  const [showDbModal, setShowDbModal] = useState(false);
  const [isCheckingDb, setIsCheckingDb] = useState(false);
  const [isSyncingDb, setIsSyncingDb] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<PrivateSyncResult | null>(null);
  const [dbStatus, setDbStatus] = useState<PrivateDbStatus>({
    state: 'checking',
    message: 'Checking dedicated private_* Supabase tables...',
    missingTables: [],
    tableCounts: {},
    checkedAt: new Date().toISOString(),
  });

  // Persist to isolated localStorage key on every change
  useEffect(() => {
    if (!hasAccess) return;
    savePrivateWorkspaceLocal(state);
  }, [state, hasAccess]);

  const refreshPrivateDbStatus = useCallback(async () => {
    if (!hasAccess) return;
    setIsCheckingDb(true);
    const status = await checkPrivateSupabaseTables();
    setDbStatus(status);
    setIsCheckingDb(false);
    return status;
  }, [hasAccess]);

  // Initial check + hydrate from isolated private_* tables if present
  useEffect(() => {
    if (!hasAccess) return;
    let active = true;
    (async () => {
      const status = await checkPrivateSupabaseTables();
      if (!active) return;
      setDbStatus(status);
      if (status.state === 'connected') {
        const remote = await fetchPrivateWorkspaceFromSupabase();
        if (active && remote) {
          setState(remote);
          savePrivateWorkspaceLocal(remote);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [hasAccess]);

  const metrics = useMemo(() => computePrivateDashboardMetrics(state), [state]);

  // Helper to commit isolated state + background push if Supabase private_* tables are ready
  const commitPrivateState = useCallback(
    (nextState: PrivateWorkspaceState) => {
      setState(nextState);
      savePrivateWorkspaceLocal(nextState);
      if (dbStatus.state === 'connected') {
        void syncPrivateWorkspaceToSupabase(nextState).then((res) => {
          setLastSyncResult(res);
          if (!res.success) {
            onNotify('warning', `Private DB save failed: ${res.message}`);
          }
        });
      }
    },
    [dbStatus.state, onNotify]
  );

  // Handlers
  const handleManualSync = async () => {
    setIsSyncingDb(true);
    const result = await syncPrivateWorkspaceToSupabase(state);
    setLastSyncResult(result);
    setIsSyncingDb(false);
    if (result.success) {
      onNotify('success', result.message);
      await refreshPrivateDbStatus();
    } else {
      onNotify('warning', result.message);
    }
  };

  const handleSaveItem = (input: PrivateItemInput, editingId?: string) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to edit Private Items.' };
    const res = upsertPrivateItem(state, input, editingId);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify('success', editingId ? 'Private Item updated.' : `Private Item "${res.item?.itemName}" added.`);
    return { ok: true };
  };

  const handleDeleteItem = (itemId: string) => {
    if (!canDelete) {
      onNotify('warning', 'You do not have permission to delete Private Items.');
      return;
    }
    const res = deletePrivateItem(state, itemId);
    if (!res.ok) {
      onNotify('warning', res.error || 'Could not delete Private Item.');
      return;
    }
    setState(res.state);
    savePrivateWorkspaceLocal(res.state);
    if (dbStatus.state === 'connected') {
      void deletePrivateRecordFromSupabase('private_items', itemId).then((delRes) => {
        if (!delRes.ok) {
          onNotify('warning', `Failed to delete Private Item from Supabase: ${delRes.error}`);
        }
      });
    }
    onNotify('info', 'Private Item deleted.');
  };

  const handleSaveCustomer = (input: PrivatePartyInput, editingId?: string) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to edit Private Customers.' };
    const res = upsertPrivateCustomer(state, input, editingId);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify(
      'success',
      editingId ? 'Private Customer updated.' : `Private Customer "${res.customer?.customerName}" added.`
    );
    return { ok: true };
  };

  const handleDeleteCustomer = (customerId: string) => {
    if (!canDelete) {
      onNotify('warning', 'You do not have permission to delete Private Customers.');
      return;
    }
    const res = deletePrivateCustomer(state, customerId);
    if (!res.ok) {
      onNotify('warning', res.error || 'Could not delete Private Customer.');
      return;
    }
    setState(res.state);
    savePrivateWorkspaceLocal(res.state);
    if (dbStatus.state === 'connected') {
      void deletePrivateRecordFromSupabase('private_customers', customerId).then((delRes) => {
        if (!delRes.ok) {
          onNotify('warning', `Failed to delete Private Customer from Supabase: ${delRes.error}`);
        }
      });
    }
    onNotify('info', 'Private Customer deleted.');
  };

  const handleSaveSupplier = (input: PrivatePartyInput, editingId?: string) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to edit Private Suppliers.' };
    const res = upsertPrivateSupplier(state, input, editingId);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify(
      'success',
      editingId ? 'Private Supplier updated.' : `Private Supplier "${res.supplier?.supplierName}" added.`
    );
    return { ok: true };
  };

  const handleDeleteSupplier = (supplierId: string) => {
    if (!canDelete) {
      onNotify('warning', 'You do not have permission to delete Private Suppliers.');
      return;
    }
    const res = deletePrivateSupplier(state, supplierId);
    if (!res.ok) {
      onNotify('warning', res.error || 'Could not delete Private Supplier.');
      return;
    }
    setState(res.state);
    savePrivateWorkspaceLocal(res.state);
    if (dbStatus.state === 'connected') {
      void deletePrivateRecordFromSupabase('private_suppliers', supplierId).then((delRes) => {
        if (!delRes.ok) {
          onNotify('warning', `Failed to delete Private Supplier from Supabase: ${delRes.error}`);
        }
      });
    }
    onNotify('info', 'Private Supplier deleted.');
  };

  const handleUpdateSettings = (updates: Partial<PrivateSettings>) => {
    if (!canMutate) {
      onNotify('warning', 'You do not have permission to update Private Settings.');
      return;
    }
    const nextState: PrivateWorkspaceState = {
      ...state,
      settings: {
        ...state.settings,
        ...updates,
        updatedAt: new Date().toISOString(),
      },
    };
    commitPrivateState(nextState);
    onNotify('success', 'Private module settings saved.');
  };

  const handleRecordPurchase = (input: RecordPrivatePurchaseInput) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to record Private Purchases.' };
    const res = recordPrivatePurchase(state, input);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify(
      'success',
      `Purchase ${res.purchase?.purchaseNumber} recorded. Private inventory & cash book updated.`
    );
    return { ok: true };
  };

  const handleRecordSale = (input: RecordPrivateSaleInput) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to create Private Sales.' };
    const res = recordPrivateSaleAndChallan(state, input);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify(
      'success',
      `Challan ${res.sale?.challanNumber} & Non-GST Invoice ${res.sale?.invoiceNumber} created.`
    );
    return { ok: true, invoice: res.invoice };
  };

  const handleRecordCashIn = (input: RecordCashInInput) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to add Cash In entries.' };
    const res = recordPrivateCashIn(state, input);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify('success', `Cash In receipt from ${res.entry?.partyName} recorded.`);
    return { ok: true };
  };

  const handleRecordCashOut = (input: RecordCashOutInput) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to add Cash Out entries.' };
    const res = recordPrivateCashOut(state, input);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify('success', `Cash Out / Expense to ${res.entry?.partyName} recorded.`);
    return { ok: true };
  };

  const handleRecordSettlement = (input: RecordPrivateSettlementInput) => {
    if (!canMutate) return { ok: false, error: 'You do not have permission to record settlements.' };
    const res = recordPrivateSettlement(state, input);
    if (!res.ok) return { ok: false, error: res.error };
    commitPrivateState(res.state);
    onNotify('success', `Settlement recorded for ${res.payment?.linkedDocNumber} and posted to Cash Book.`);
    return { ok: true };
  };

  const handleDownloadPdf = (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => {
    downloadPrivateInvoicePdf(invoice, state.settings, mode);
    onNotify(
      'success',
      `Downloaded ${mode === 'CHALLAN' ? invoice.challanNumber : invoice.invoiceNumber}.pdf`
    );
  };

  const handleQuickCashAction = (type: PrivateCashEntryType) => {
    setCashEntryMode(type);
    setActiveTab('cash-book');
  };

  const handleOpenMasterSubTab = (subTab: 'items' | 'customers' | 'suppliers') => {
    setMasterSubTab(subTab);
    setActiveTab('masters');
  };

  // RBAC Restriction Screen — Zero private data exposed when unauthorized
  if (!hasAccess) {
    return (
      <div className="max-w-xl mx-auto my-12 bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Restricted Module Access</h1>
        <p className="text-xs text-slate-600 mt-2 leading-relaxed">
          Your account (<span className="font-semibold">{currentUser.name}</span>) does not currently have
          permission to access <span className="font-semibold">Private Cash &amp; Inventory</span>.
          Ask an ERP Administrator to enable access in User Management.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-[1600px] mx-auto">
      {/* Module Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                Private Cash &amp; Inventory
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-[#115e38] border border-emerald-200">
                <ShieldCheck className="w-3 h-3" />
                <span>Isolated Private Ledger</span>
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Independent cash book, private inventory, Kaccha Challans, Non-GST billing &amp; reports
            </p>
          </div>

          {canEdit && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowDbModal(true)}
                data-testid="private-db-sync-btn"
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  dbStatus.state === 'connected'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                    : dbStatus.state === 'migration_required'
                    ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isSyncingDb || isCheckingDb ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Database className="w-3.5 h-3.5" />
                )}
                <span>
                  {dbStatus.state === 'connected'
                    ? 'Private DB Connected'
                    : dbStatus.state === 'migration_required'
                    ? 'Private DB Setup'
                    : 'Private DB Sync'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Dark Green 8-Tab Horizontal Navigation Bar */}
        <nav
          aria-label="Private Cash and Inventory Sections"
          className="bg-[#115e38] px-3 py-2 overflow-x-auto"
        >
          <div className="flex items-center gap-1 min-w-max">
            {PRIVATE_NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`private-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#115e38] shadow-xs'
                      : 'text-emerald-50/90 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Active Tab Content */}
      <div>
        {activeTab === 'dashboard' && (
          <PrivateDashboardTab
            state={state}
            metrics={metrics}
            canMutate={canMutate}
            canDownload={canDownload}
            canPrint={canPrint}
            onNavigateTab={setActiveTab}
            onQuickCashAction={handleQuickCashAction}
            onOpenMasterSubTab={handleOpenMasterSubTab}
            onPreviewInvoice={(invoice, mode) => setPreviewDoc({ invoice, mode })}
            onDownloadInvoicePdf={handleDownloadPdf}
          />
        )}

        {activeTab === 'purchase' && (
          <PrivatePurchaseTab
            state={state}
            canMutate={canMutate}
            onRecordPurchase={handleRecordPurchase}
            onRecordSettlement={handleRecordSettlement}
            onOpenMasterSubTab={handleOpenMasterSubTab}
          />
        )}

        {activeTab === 'sale' && (
          <PrivateSaleChallanTab
            state={state}
            canMutate={canMutate}
            canDownload={canDownload}
            canPrint={canPrint}
            onRecordSale={handleRecordSale}
            onPreviewInvoice={(invoice, mode) => setPreviewDoc({ invoice, mode })}
            onDownloadInvoicePdf={handleDownloadPdf}
            onOpenMasterSubTab={handleOpenMasterSubTab}
          />
        )}

        {activeTab === 'cash-book' && (
          <PrivateCashBookTab
            state={state}
            metrics={metrics}
            initialEntryMode={cashEntryMode}
            canMutate={canMutate}
            onRecordCashIn={handleRecordCashIn}
            onRecordCashOut={handleRecordCashOut}
          />
        )}

        {activeTab === 'inventory' && (
          <PrivateInventoryTab
            state={state}
            onOpenMasterItems={() => handleOpenMasterSubTab('items')}
          />
        )}

        {activeTab === 'masters' && (
          <PrivateMastersTab
            key={masterSubTab}
            state={state}
            initialSubTab={masterSubTab}
            canMutate={canMutate}
            canDelete={canDelete}
            onSaveItem={handleSaveItem}
            onDeleteItem={handleDeleteItem}
            onSaveCustomer={handleSaveCustomer}
            onDeleteCustomer={handleDeleteCustomer}
            onSaveSupplier={handleSaveSupplier}
            onDeleteSupplier={handleDeleteSupplier}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {activeTab === 'invoices' && (
          <PrivateInvoicesTab
            state={state}
            canMutate={canMutate}
            canDownload={canDownload}
            canPrint={canPrint}
            onPreviewInvoice={(invoice, mode) => setPreviewDoc({ invoice, mode })}
            onDownloadInvoicePdf={handleDownloadPdf}
            onRecordSettlement={handleRecordSettlement}
            onNavigateToSale={() => setActiveTab('sale')}
          />
        )}

        {activeTab === 'reports' && (
          <PrivateReportsTab state={state} canDownload={canDownload} onNotify={onNotify} />
        )}
      </div>

      {/* Printable Non-GST Invoice / Kaccha Challan Modal */}
      {previewDoc && (
        <PrivateInvoiceModal
          invoice={previewDoc.invoice}
          settings={state.settings}
          initialMode={previewDoc.mode}
          canDownload={canDownload}
          canPrint={canPrint}
          onClose={() => setPreviewDoc(null)}
          onDownloadPdf={handleDownloadPdf}
        />
      )}

      {/* Isolated Private DB Sync & Migration Modal */}
      {showDbModal && (
        <PrivateDbSyncModal
          dbStatus={dbStatus}
          isSyncing={isSyncingDb}
          isChecking={isCheckingDb}
          lastSyncResult={lastSyncResult}
          onClose={() => setShowDbModal(false)}
          onRefreshStatus={() => void refreshPrivateDbStatus()}
          onSyncNow={() => void handleManualSync()}
        />
      )}
    </div>
  );
};
