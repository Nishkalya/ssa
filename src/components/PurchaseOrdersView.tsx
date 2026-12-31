import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Search,
  X,
  Trash2,
  Check,
  Calendar,
  History,
  ChevronsUpDown,
  AlertTriangle,
  ArrowDownToLine,
  ChevronDown,
  Download,
  Printer,
  Pencil,
  FileCheck2,
  Scale,
} from 'lucide-react';
import { PurchaseOrderCascadeSummary } from '../utils/poCascadeEngine';
import {
  PurchaseOrder,
  POLineItem,
  POFilterTab,
  POStatus,
} from '../types/purchaseOrders';
import {
  calculateLineAmount,
  calculatePOTotals,
  calculatePOCounts,
  filterPurchaseOrders,
  createPurchaseOrder,
  changeLineItemProduct,
  isPOApproved,
  getPOActionVisibility,
  formatINR,
} from '../utils/purchaseOrders';
import { ItemRecord } from '../types/itemManagement';
import {
  NewPartyFormData,
  PartyRecord,
  PartyType,
  PartyValidationErrors,
} from '../types/partyManagement';
import {
  buildQuickVendorParty,
  generateNextVendorCode,
} from '../utils/partyManagement';
import { PaymentTransaction } from '../types/payment';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import type { VendorBillRecord } from './PurchaseReceivingView';
import { downloadPurchaseOrderPdf } from '../utils/erpPdfGenerator';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import { DebitCreditLedgerView } from './DebitCreditLedgerView';
import { CompanyDetailProfile } from '../types/companyDetails';
import { formatCompanyFullAddress, getActiveCompanyProfile } from '../utils/companyDetails';
import {
  ERP_SHORTCUT_EVENT,
  ErpShortcutEventDetail,
  getNextRowIndex,
  isEditableElement,
} from '../utils/keyboardShortcuts';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';
import { canAccessModule } from '../utils/userManagement';

interface PurchaseOrdersViewProps {
  orders: PurchaseOrder[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  companyProfiles?: CompanyDetailProfile[];
  vendorBills?: VendorBillRecord[];
  paymentTransactions?: PaymentTransaction[];
  debitCreditNotes?: DebitCreditNoteRecord[];
  currentUser?: ERPUser;
  canDeletePO?: boolean;
  onBackToDashboard: () => void;
  onNavigateToReceiving?: () => void;
  onCreatePO: (newOrder: PurchaseOrder) => void;
  onUpdateOrders: (orders: PurchaseOrder[]) => void;
  onPreviewDeletePO?: (poId: string) => PurchaseOrderCascadeSummary | null;
  onDeletePO?: (poId: string) => void;
  onCreateDebitCreditNote?: (note: DebitCreditNoteRecord) => void;
  onQuickCreateVendor?: (newParty: PartyRecord) => void;
  onLogAuditEvent?: (params: {
    action: 'CREATED' | 'UPDATED' | 'APPROVED';
    recordId: string;
    recordReference: string;
    summary: string;
    snapshot?: unknown;
  }) => void;
}

export const PurchaseOrdersView: React.FC<PurchaseOrdersViewProps> = ({
  orders,
  itemsList,
  partyList,
  companyProfiles = [],
  vendorBills = [],
  paymentTransactions = [],
  debitCreditNotes = [],
  currentUser,
  canDeletePO = false,
  onBackToDashboard,
  onNavigateToReceiving,
  onCreatePO,
  onUpdateOrders,
  onPreviewDeletePO,
  onDeletePO,
  onCreateDebitCreditNote,
  onQuickCreateVendor,
  onLogAuditEvent,
}) => {
  const canCreatePo = !currentUser || hasPermission(currentUser, 'purchase_orders.orders.add');
  const canEditPo = !currentUser || hasPermission(currentUser, 'purchase_orders.orders.edit');
  const canDeletePoAllowed = Boolean(
    canDeletePO && onDeletePO && (!currentUser || hasPermission(currentUser, 'purchase_orders.orders.delete'))
  );
  const canDownloadPoPdf = !currentUser || hasPermission(currentUser, 'purchase_orders.orders.download');
  const canPrintPo = !currentUser || hasPermission(currentUser, 'purchase_orders.orders.print');
  const canViewPoApproval = !currentUser || hasPermission(currentUser, 'purchase_orders.approval.view');
  const canApprovePo = !currentUser || hasPermission(currentUser, 'purchase_orders.approval.approve');
  const canAccessReceiving = !currentUser || canAccessModule(currentUser, 'purchase-receiving');
  const canQuickCreateVendor = !currentUser || hasPermission(currentUser, 'master_creation.parties.add');

  const activeCompany = useMemo(
    () => getActiveCompanyProfile(companyProfiles),
    [companyProfiles]
  );

  // Navigation mode within PO module: 'directory' | 'create'
  const [viewMode, setViewMode] = useState<'directory' | 'create'>('directory');

  // Filter & Search states for directory
  const [activeTab, setActiveTab] = useState<POFilterTab>(
    canViewPoApproval ? 'Pending Approval' : 'All Purchase Report'
  );
  const [directorySearch, setDirectorySearch] = useState('');

  useEffect(() => {
    if (!canViewPoApproval && activeTab === 'Pending Approval') {
      setActiveTab('All Purchase Report');
    }
  }, [canViewPoApproval, activeTab]);

  // Form states for Create PO
  const [poNumber, setPoNumber] = useState('PO-101');
  const [selectedVendor, setSelectedVendor] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [purchaseDate, setPurchaseDate] = useState('12/09/2026');
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [showItemSuggestions, setShowItemSuggestions] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [activePoRowIndex, setActivePoRowIndex] = useState<number>(-1);
  const purchaseDateInputRef = useRef<HTMLInputElement | null>(null);
  const poRowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const isSavingPoRef = useRef(false);

  // Quick Create Vendor shortcut modal state
  const [showQuickVendorModal, setShowQuickVendorModal] = useState(false);
  const [quickVendorForm, setQuickVendorForm] = useState<NewPartyFormData>({
    partyType: 'Vendor',
    code: '',
    name: '',
    gstNumber: '',
    phoneNumber: '',
    address: '',
  });
  const [quickVendorErrors, setQuickVendorErrors] = useState<PartyValidationErrors>({});

  const handleOpenQuickVendorModal = () => {
    setQuickVendorForm({
      partyType: 'Vendor',
      code: generateNextVendorCode(partyList),
      name: '',
      gstNumber: '',
      phoneNumber: '',
      address: '',
    });
    setQuickVendorErrors({});
    setShowQuickVendorModal(true);
  };

  const handleCloseQuickVendorModal = () => {
    setShowQuickVendorModal(false);
    setQuickVendorErrors({});
  };

  const handleSubmitQuickVendor = (e: React.FormEvent) => {
    e.preventDefault();
    const result = buildQuickVendorParty(partyList, quickVendorForm);
    if (result.errors || !result.party) {
      setQuickVendorErrors(result.errors || { name: 'Please enter valid vendor details.' });
      return;
    }

    onQuickCreateVendor?.(result.party);
    setSelectedVendor(result.party.name);
    setShowQuickVendorModal(false);
    setQuickVendorErrors({});
  };

  const [lineItems, setLineItems] = useState<POLineItem[]>([]);

  // Counts for Directory Tabs
  const counts = useMemo(() => calculatePOCounts(orders), [orders]);

  // Filtered orders for Directory
  const filteredOrders = useMemo(
    () => filterPurchaseOrders(orders, activeTab, directorySearch),
    [orders, activeTab, directorySearch]
  );

  // Totals for Create PO
  const totals = useMemo(() => calculatePOTotals(lineItems), [lineItems]);

  // Filtered item catalog for suggestion search
  const filteredItemCatalog = useMemo(() => {
    if (!itemSearchQuery.trim()) return [];
    const q = itemSearchQuery.toLowerCase();
    return itemsList.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.size.toLowerCase().includes(q)
    );
  }, [itemsList, itemSearchQuery]);

  // Popover state for changing an item in a table row
  const [changingItemId, setChangingItemId] = useState<string | null>(null);
  const [changeItemSearch, setChangeItemSearch] = useState('');
  const [changeToast, setChangeToast] = useState<{ message: string; visible: boolean } | null>(null);

  // Filtered catalog for changing item
  const filteredChangeItems = useMemo(() => {
    if (!changeItemSearch.trim()) return itemsList;
    const q = changeItemSearch.toLowerCase();
    return itemsList.filter(
      (item: ItemRecord) =>
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.size.toLowerCase().includes(q) ||
        item.uom.toLowerCase().includes(q)
    );
  }, [itemsList, changeItemSearch]);

  // Replace item in line row with selected catalog item
  const handleSelectReplacementItem = (lineItemId: string, catalogItem: ItemRecord) => {
    setLineItems((prev) =>
      changeLineItemProduct(prev, lineItemId, {
        id: catalogItem.id,
        code: catalogItem.code,
        name: catalogItem.name,
        size: catalogItem.size,
        uom: catalogItem.uom,
      })
    );
    setChangingItemId(null);
    setChangeItemSearch('');
    setChangeToast({
      message: `Item changed to "${catalogItem.name}" (${catalogItem.code})`,
      visible: true,
    });
    setTimeout(() => {
      setChangeToast(null);
    }, 3200);
  };

  // Line item handlers
  const handleUpdateItemRate = (id: string, rate: number) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const newRate = isNaN(rate) ? 0 : rate;
        return {
          ...item,
          rate: newRate,
          amount: calculateLineAmount(newRate, item.qty, item.gstPercent),
        };
      })
    );
  };

  const handleUpdateItemQty = (id: string, qty: number) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const newQty = Math.max(1, isNaN(qty) ? 1 : qty);
        return {
          ...item,
          qty: newQty,
          amount: calculateLineAmount(item.rate, newQty, item.gstPercent),
        };
      })
    );
  };

  const handleUpdateItemGst = (id: string, gstPercent: number) => {
    setLineItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          gstPercent,
          amount: calculateLineAmount(item.rate, item.qty, gstPercent),
        };
      })
    );
  };

  const handleUpdateItemUom = (id: string, uom: string) => {
    setLineItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, uom } : item))
    );
  };

  const handleDeleteItem = (id: string) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleAddItemFromCatalog = (catalogItem: ItemRecord) => {
    const newItem: POLineItem = {
      id: `po-item-${Date.now()}-${Math.random()}`,
      itemId: catalogItem.id,
      itemCode: catalogItem.code,
      itemName: catalogItem.name,
      itemSize: catalogItem.size,
      rate: 25.0,
      gstPercent: 0,
      uom: catalogItem.uom && catalogItem.uom !== '—' ? catalogItem.uom : 'ROLL',
      qty: 1,
      amount: 25.0,
    };
    setLineItems((prev) => [...prev, newItem]);
    setItemSearchQuery('');
    setShowItemSuggestions(false);
  };

  const [editingPoId, setEditingPoId] = useState<string | null>(null);

  const resetCreatePOForm = (nextOrderCount: number = orders.length) => {
    setEditingPoId(null);
    setPoNumber(`PO-${nextOrderCount + 101}`);
    setSelectedVendor('');
    setSelectedCompanyId(activeCompany.id);
    setPurchaseDate('12/09/2026');
    setLineItems([]);
    setItemSearchQuery('');
    setShowItemSuggestions(false);
    setChangingItemId(null);
    setChangeItemSearch('');
  };

  // Submit PO (Create or Edit)
  const handleSavePO = (status: POStatus = 'Pending Approval') => {
    if (lineItems.length === 0) return;
    const vendorName = selectedVendor.trim() || 'Apex Packaging & Boards';
    const resolvedCompany = getActiveCompanyProfile(
      companyProfiles,
      selectedCompanyId || undefined
    );
    const nowIso = new Date().toISOString();
    const clonedItems = lineItems.map((item) => ({ ...item }));

    if (editingPoId) {
      let editedSnapshot: PurchaseOrder | null = null;
      const updatedOrders = orders.map((o) => {
        if (o.id !== editingPoId) return o;
        editedSnapshot = {
          ...o,
          poNumber: poNumber.trim() || o.poNumber,
          vendorName,
          companyProfileId: resolvedCompany.id,
          companyName: resolvedCompany.companyName,
          purchaseDate,
          items: clonedItems,
          subtotal: totals.subtotal,
          totalGst: totals.totalGst,
          grandTotal: totals.grandTotal,
          updatedBy: currentUser?.name || 'Admin',
          updatedAt: nowIso,
          lastUpdated: 'Today',
        };
        return editedSnapshot;
      });
      onUpdateOrders(updatedOrders);
      if (editedSnapshot) {
        const snap: PurchaseOrder = editedSnapshot;
        onLogAuditEvent?.({
          action: 'UPDATED',
          recordId: snap.id,
          recordReference: snap.poNumber,
          summary: `Updated Purchase Order ${snap.poNumber} for ${snap.vendorName} (${formatINR(snap.grandTotal)})`,
          snapshot: snap,
        });
      }
      setChangeToast({ message: `Purchase Order ${poNumber} updated successfully.`, visible: true });
      setTimeout(() => setChangeToast(null), 3000);
    } else {
      const newPO: PurchaseOrder = {
        id: `po-${Date.now()}`,
        poNumber: poNumber.trim() || `PO-${orders.length + 101}`,
        vendorName,
        companyProfileId: resolvedCompany.id,
        companyName: resolvedCompany.companyName,
        purchaseDate,
        items: clonedItems,
        subtotal: totals.subtotal,
        totalGst: totals.totalGst,
        grandTotal: totals.grandTotal,
        status: status === 'Draft' ? 'Pending Approval' : status,
        createdBy: currentUser?.name || 'Admin',
        createdByRole: currentUser?.role || 'Staff',
        createdAt: nowIso,
        lastUpdated: 'Today',
      };
      onCreatePO(newPO);
    }

    const nextOrderCount = editingPoId ? orders.length : orders.length + 1;
    resetCreatePOForm(nextOrderCount);
    setViewMode('directory');
    setActiveTab(canViewPoApproval ? 'Pending Approval' : 'All Purchase Report');
  };

  const handleEditPO = (po: PurchaseOrder) => {
    setViewingPo(null);
    setEditingPoId(po.id);
    setPoNumber(po.poNumber);
    setSelectedVendor(po.vendorName);
    setSelectedCompanyId(po.companyProfileId || activeCompany.id);
    setPurchaseDate(po.purchaseDate);
    setLineItems(po.items.map((item) => ({ ...item })));
    setItemSearchQuery('');
    setShowItemSuggestions(false);
    setChangingItemId(null);
    setChangeItemSearch('');
    setViewMode('create');
  };

  const [viewingPo, setViewingPo] = useState<PurchaseOrder | null>(null);
  const [viewModalTab, setViewModalTab] = useState<'document' | 'ledger'>('document');
  const [deleteTargetPo, setDeleteTargetPo] = useState<PurchaseOrder | null>(null);

  const deleteCascadePreview = useMemo<PurchaseOrderCascadeSummary | null>(() => {
    if (!deleteTargetPo || !onPreviewDeletePO) return null;
    return onPreviewDeletePO(deleteTargetPo.id);
  }, [deleteTargetPo, onPreviewDeletePO]);

  const handleConfirmDeletePO = () => {
    if (!deleteTargetPo || !canDeletePO || !onDeletePO) return;
    const deletedId = deleteTargetPo.id;
    setDeleteTargetPo(null);
    if (viewingPo?.id === deletedId) {
      setViewingPo(null);
    }
    onDeletePO(deletedId);
  };

  const handleApprovePO = (poId: string) => {
    const nowIso = new Date().toISOString();
    let approvedPo: PurchaseOrder | null = null;
    const updated = orders.map((o) => {
      if (o.id !== poId) return o;
      approvedPo = {
        ...o,
        status: 'Pending Sending Vendor' as POStatus,
        approvedBy: currentUser?.name || 'Admin',
        approvedAt: nowIso,
        updatedBy: currentUser?.name || 'Admin',
        updatedAt: nowIso,
        lastUpdated: 'Today',
      };
      return approvedPo;
    });
    onUpdateOrders(updated);
    if (approvedPo) {
      const snap: PurchaseOrder = approvedPo;
      if (viewingPo?.id === snap.id) {
        setViewingPo(snap);
      }
      onLogAuditEvent?.({
        action: 'APPROVED',
        recordId: snap.id,
        recordReference: snap.poNumber,
        summary: `Approved Purchase Order ${snap.poNumber} for ${snap.vendorName} (${formatINR(snap.grandTotal)})`,
        snapshot: snap,
      });
    }
    setChangeToast({ message: `Purchase Order approved successfully. Status moved to Pending Sending Vendor.`, visible: true });
    setTimeout(() => setChangeToast(null), 3500);
  };

  const handleSendToVendorWhatsApp = (po: PurchaseOrder) => {
    const poCompany = getActiveCompanyProfile(companyProfiles, po.companyProfileId);
    const itemsListStr = po.items
      .map((i, idx) => `${idx + 1}. *${i.itemName}* (${i.itemCode}) - Qty: ${i.qty} ${i.uom} @ ₹${i.rate} = ₹${i.amount}`)
      .join('\n');
    const msg = encodeURIComponent(
      `Hello *${po.vendorName}*,\n\nPlease find Purchase Order *${po.poNumber}* dated ${po.purchaseDate}:\n\n${itemsListStr}\n\n*Grand Total: ₹${po.grandTotal.toFixed(2)}*\n\nCreated by: ${po.createdBy || currentUser?.name || 'Admin'}\n\nPlease confirm receipt and dispatch schedule.\n\n*${poCompany.companyName}*`
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank');

    // Update status to Pending Receiving
    const updated = orders.map((o) => {
      if (o.id !== po.id) return o;
      return {
        ...o,
        status: 'Pending Receiving' as POStatus,
        updatedBy: currentUser?.name || 'Admin',
        updatedAt: new Date().toISOString(),
        lastUpdated: 'Today',
      };
    });
    onUpdateOrders(updated);
    setViewingPo(null);
    setChangeToast({ message: `Purchase Order ${po.poNumber} sent to vendor via WhatsApp and marked as dispatched!`, visible: true });
    setTimeout(() => setChangeToast(null), 4000);
  };

  const handleDownloadPO = (po: PurchaseOrder) => {
    if (!isPOApproved(po)) return;
    const poCompany = getActiveCompanyProfile(companyProfiles, po.companyProfileId);
    downloadPurchaseOrderPdf(po, currentUser?.name || 'Admin', poCompany);
    setChangeToast({
      message: `Downloaded ${po.poNumber}.pdf (${poCompany.companyName}).`,
      visible: true,
    });
    setTimeout(() => setChangeToast(null), 3000);
  };

  const handleOpenCreateNew = () => {
    resetCreatePOForm(orders.length);
    setShowDiscardConfirm(false);
    setViewMode('create');
  };

  const isCreateFormDirty =
    viewMode === 'create' &&
    (lineItems.length > 0 || Boolean(selectedVendor) || Boolean(itemSearchQuery.trim()));

  const requestExitCreateMode = () => {
    if (isCreateFormDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    setShowDiscardConfirm(false);
    setViewMode('directory');
  };

  const handleSafeSavePO = (status: 'Pending Approval' | 'Draft') => {
    if (isSavingPoRef.current) return;
    isSavingPoRef.current = true;
    try {
      handleSavePO(status);
    } finally {
      window.setTimeout(() => {
        isSavingPoRef.current = false;
      }, 250);
    }
  };

  // Clamp directory active row index
  useEffect(() => {
    setActivePoRowIndex((prev) => {
      if (filteredOrders.length === 0) return -1;
      if (prev >= filteredOrders.length) return filteredOrders.length - 1;
      return prev;
    });
  }, [filteredOrders.length]);

  // Contextual keyboard shortcuts for Purchase Orders
  useEffect(() => {
    const onShortcut = (evt: Event) => {
      const custom = evt as CustomEvent<ErpShortcutEventDetail>;
      const action = custom.detail?.action;
      if (!action) return;

      switch (action) {
        case 'focus-date':
          if (viewMode === 'create' && purchaseDateInputRef.current) {
            custom.preventDefault();
            purchaseDateInputRef.current.focus();
            purchaseDateInputRef.current.select?.();
          }
          break;
        case 'save':
        case 'ctrl-enter':
          if (viewMode === 'create' && !showQuickVendorModal && !showDiscardConfirm) {
            custom.preventDefault();
            handleSafeSavePO('Pending Approval');
          }
          break;
        case 'purchase-orders':
          if (canCreatePo && viewMode === 'directory' && !viewingPo && !deleteTargetPo) {
            custom.preventDefault();
            handleOpenCreateNew();
          }
          break;
        case 'escape':
          if (showDiscardConfirm) {
            custom.preventDefault();
            setShowDiscardConfirm(false);
          } else if (showQuickVendorModal) {
            custom.preventDefault();
            handleCloseQuickVendorModal();
          } else if (deleteTargetPo) {
            custom.preventDefault();
            setDeleteTargetPo(null);
          } else if (viewingPo) {
            custom.preventDefault();
            setViewingPo(null);
          } else if (changingItemId) {
            custom.preventDefault();
            setChangingItemId(null);
          } else if (showItemSuggestions) {
            custom.preventDefault();
            setShowItemSuggestions(false);
          } else if (viewMode === 'create') {
            custom.preventDefault();
            requestExitCreateMode();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  // ArrowUp / ArrowDown / Enter navigation for PO directory table
  useEffect(() => {
    const onRowNav = (e: KeyboardEvent) => {
      if (viewMode !== 'directory' || viewingPo || deleteTargetPo) return;
      if (filteredOrders.length === 0) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditableElement(target)) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const nextIdx = getNextRowIndex(
          activePoRowIndex,
          filteredOrders.length,
          e.key === 'ArrowDown' ? 'down' : 'up'
        );
        setActivePoRowIndex(nextIdx);
        const el = poRowRefs.current[nextIdx];
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && activePoRowIndex >= 0 && target?.tagName === 'TR') {
        const po = filteredOrders[activePoRowIndex];
        if (po) {
          e.preventDefault();
          setViewModalTab('document');
          setViewingPo(po);
        }
      }
    };

    window.addEventListener('keydown', onRowNav);
    return () => window.removeEventListener('keydown', onRowNav);
  });

  // SCREEN 2: Create Purchase Order (Matching image_8774f866.png)
  if (viewMode === 'create') {
    return (
      <div className="space-y-5">
        {/* Breadcrumb Header */}
        <div className="flex items-center gap-2 text-slate-500 text-sm">
          <button
            type="button"
            onClick={requestExitCreateMode}
            className="inline-flex items-center gap-1.5 text-slate-600 hover:text-slate-900 font-medium cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Purchase Orders</span>
          </button>
          <span className="text-slate-300">/</span>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Create Purchase Order
          </h1>
        </div>

        {/* 1. Header Card with PO, Vendor, Billing Company & Date */}
        <div
          data-kb-form="true"
          className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-xs space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* PO Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                PO Number
              </label>
              <input
                type="text"
                value={poNumber}
                onChange={(e) => setPoNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            {/* Billing Company Profile */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Billing Company
              </label>
              <div className="relative">
                <select
                  data-testid="po-company-select"
                  value={selectedCompanyId || activeCompany.id}
                  onChange={(e) => setSelectedCompanyId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] appearance-none pr-9 cursor-pointer"
                >
                  {(companyProfiles.length > 0 ? companyProfiles : [activeCompany]).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                      {c.isDefault ? ' (Active)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronsUpDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Vendor / Supplier */}
            <div data-testid="po-vendor-field-div">
              <div className="flex items-center justify-between gap-2 mb-1.5 h-4">
                <label className="block text-xs font-semibold text-slate-700 leading-4">
                  Vendor / Supplier
                </label>
                {canQuickCreateVendor && (
                  <button
                    type="button"
                    data-testid="po-quick-create-vendor-btn"
                    onClick={handleOpenQuickVendorModal}
                    className="inline-flex items-center gap-1 text-[11px] leading-none font-semibold text-[#115e38] hover:text-[#0d4a2c] hover:bg-emerald-50 px-1.5 py-0.5 -my-0.5 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                    title="Quick create new Vendor / Supplier"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Quick Create</span>
                  </button>
                )}
              </div>
              <div className="relative">
                <select
                  data-testid="po-vendor-select"
                  value={selectedVendor}
                  onChange={(e) => {
                    if (e.target.value === '__quick_create_vendor__') {
                      handleOpenQuickVendorModal();
                      return;
                    }
                    setSelectedVendor(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38] appearance-none pr-9 cursor-pointer"
                >
                  <option value="">Select vendor...</option>
                  {partyList.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name} ({p.code})
                    </option>
                  ))}
                  <option value="Apex Packaging & Boards">
                    Apex Packaging & Boards (VND-001)
                  </option>
                  <option value="National Adhesives & Tapes">
                    National Adhesives & Tapes (VND-002)
                  </option>
                  <option value="__quick_create_vendor__">
                    + Create New Vendor / Supplier...
                  </option>
                </select>
                <ChevronsUpDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* Purchase Date */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Purchase Date
              </label>
              <div className="relative">
                <input
                  ref={purchaseDateInputRef}
                  type="text"
                  data-kb-date="true"
                  title="Purchase Date (F2)"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
                <Calendar className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {(() => {
            const previewCompany = getActiveCompanyProfile(
              companyProfiles,
              selectedCompanyId || undefined
            );
            return (
              <div
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600"
                data-testid="po-create-company-preview"
              >
                <span className="font-bold text-slate-900">{previewCompany.companyName}</span>
                {previewCompany.gstNumber && (
                  <span className="font-mono">GSTIN: {previewCompany.gstNumber}</span>
                )}
                <span>{formatCompanyFullAddress(previewCompany)}</span>
              </div>
            );
          })()}
        </div>

        {/* 2. Item Search Input */}
        <div className="relative">
          <div className="relative bg-white border border-[#e2e8f0] rounded-xl shadow-2xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={itemSearchQuery}
              onFocus={() => setShowItemSuggestions(true)}
              onChange={(e) => {
                setItemSearchQuery(e.target.value);
                setShowItemSuggestions(true);
              }}
              placeholder="Search item by name, code, or size..."
              className="w-full pl-10 pr-9 py-2.5 text-xs bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {itemSearchQuery && (
              <button
                onClick={() => {
                  setItemSearchQuery('');
                  setShowItemSuggestions(false);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Autocomplete Suggestions */}
          {showItemSuggestions && filteredItemCatalog.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-60 overflow-y-auto divide-y divide-slate-100">
              {filteredItemCatalog.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleAddItemFromCatalog(item)}
                  className="p-3 hover:bg-emerald-50/50 cursor-pointer flex items-center justify-between transition-colors"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">{item.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {item.code} · Size: {item.size} · UoM: {item.uom}
                    </div>
                  </div>
                  <span className="text-xs text-[#115e38] font-semibold flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" /> Add
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 3. Line Items Table */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs relative z-10 overflow-hidden">
          <div className="overflow-x-auto w-full min-h-[220px]">
            <table className="w-full min-w-[760px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Item</th>
                  <th className="py-2.5 px-4 sm:px-5 w-32 whitespace-nowrap">Rate</th>
                  <th className="py-2.5 px-4 sm:px-5 w-24 whitespace-nowrap">GST</th>
                  <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">UOM</th>
                  <th className="py-2.5 px-4 sm:px-5 w-24 text-center whitespace-nowrap">Qty</th>
                  <th className="py-2.5 px-4 sm:px-5 w-28 text-right whitespace-nowrap">Amount</th>
                  <th className="py-2.5 px-4 sm:px-5 w-20 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lineItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                    {/* Item - Interactive with Change Item popover */}
                    <td className="py-3 px-5 relative">
                      <div
                        onClick={() => {
                          setChangingItemId(changingItemId === item.id ? null : item.id);
                          setChangeItemSearch('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setChangingItemId(changingItemId === item.id ? null : item.id);
                            setChangeItemSearch('');
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-expanded={changingItemId === item.id}
                        aria-label={`Change item: ${item.itemName}`}
                        title="Click to change item"
                        className={`group flex items-center justify-between gap-3 p-2 -m-2 rounded-xl cursor-pointer transition-all border ${
                          changingItemId === item.id
                            ? 'bg-emerald-50/80 border-[#115e38] ring-2 ring-[#115e38]/20 shadow-xs'
                            : 'border-transparent hover:border-slate-300 hover:bg-slate-50/90'
                        }`}
                      >
                        <div className="min-w-0 pr-1">
                          <div className="font-bold text-slate-900 text-xs group-hover:text-[#115e38] transition-colors flex items-center gap-2">
                            <span className="truncate">{item.itemName}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded transition-all shrink-0 ${
                                changingItemId === item.id
                                  ? 'bg-[#115e38] text-white'
                                  : 'bg-emerald-100 text-[#115e38] opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              Change
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 font-mono truncate">
                            {item.itemCode} · {item.itemSize}
                          </div>
                        </div>
                        <div
                          className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                            changingItemId === item.id
                              ? 'text-white bg-[#115e38]'
                              : 'text-slate-400 group-hover:text-slate-700 group-hover:bg-slate-200/60'
                          }`}
                        >
                          <ChevronsUpDown className="w-3.5 h-3.5" />
                        </div>
                      </div>

                      {/* Dropdown Popover to Change Item */}
                      {changingItemId === item.id && (
                        <>
                          <div
                            className="fixed inset-0 z-20 cursor-default"
                            onClick={() => setChangingItemId(null)}
                          />
                          <div className="absolute left-2 sm:left-4 top-full mt-2 w-84 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-2xl z-30 p-3 animate-in fade-in zoom-in-95 duration-100">
                            {/* Popover Header */}
                            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                <span>Select or Change Item</span>
                                <span className="text-[10px] text-slate-400 font-normal font-mono">
                                  ({itemsList.length} master items)
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setChangingItemId(null);
                                }}
                                className="text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 cursor-pointer transition-colors"
                                title="Close"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Search inside popover */}
                            <div className="relative mb-2.5">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                autoFocus
                                value={changeItemSearch}
                                onChange={(e) => setChangeItemSearch(e.target.value)}
                                placeholder="Search by name, code, or size..."
                                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:bg-white"
                              />
                              {changeItemSearch && (
                                <button
                                  type="button"
                                  onClick={() => setChangeItemSearch('')}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>

                            {/* Items List */}
                            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 pr-1">
                              {filteredChangeItems.length > 0 ? (
                                filteredChangeItems.map((catItem) => {
                                  const isCurrent = catItem.code === item.itemCode;
                                  return (
                                    <div
                                      key={catItem.id}
                                      onClick={() => handleSelectReplacementItem(item.id, catItem)}
                                      className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                                        isCurrent
                                          ? 'bg-emerald-50/80 text-[#115e38] font-semibold'
                                          : 'hover:bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      <div className="min-w-0 pr-2">
                                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                          <span className="truncate">{catItem.name}</span>
                                          {isCurrent && (
                                            <span className="text-[10px] bg-[#115e38] text-white px-1.5 py-0.2 rounded font-semibold shrink-0">
                                              Current
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                                          {catItem.code} · Size: {catItem.size} · UoM: {catItem.uom}
                                        </div>
                                      </div>
                                      <div className="shrink-0 flex items-center gap-1">
                                        {isCurrent ? (
                                          <Check className="w-4 h-4 text-[#115e38]" />
                                        ) : (
                                          <span className="text-[11px] font-semibold text-[#115e38] hover:underline bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60">
                                            Select
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })
                              ) : (
                                <div className="py-6 text-center text-xs text-slate-400">
                                  No items match &quot;{changeItemSearch}&quot;.
                                </div>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </td>

                    {/* Rate */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      <div className="inline-flex items-center border border-[#e2e8f0] rounded-lg px-2.5 py-1 bg-white focus-within:ring-1 focus-within:ring-[#115e38] focus-within:border-[#115e38]">
                        <span className="text-slate-500 text-xs mr-1">₹</span>
                        <input
                          type="number"
                          step="0.01"
                          value={item.rate}
                          onChange={(e) =>
                            handleUpdateItemRate(item.id, parseFloat(e.target.value))
                          }
                          className="w-14 text-xs font-mono text-slate-800 focus:outline-none"
                        />
                        <History className="w-3.5 h-3.5 text-slate-400 ml-1 shrink-0" />
                      </div>
                    </td>

                    {/* GST */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      <select
                        value={item.gstPercent}
                        onChange={(e) =>
                          handleUpdateItemGst(item.id, parseInt(e.target.value))
                        }
                        className="px-2.5 py-1 bg-white border border-[#e2e8f0] rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                      >
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={12}>12%</option>
                        <option value={18}>18%</option>
                        <option value={28}>28%</option>
                      </select>
                    </td>

                    {/* UOM */}
                    <td className="py-3 px-5 whitespace-nowrap">
                      <select
                        value={item.uom}
                        onChange={(e) => handleUpdateItemUom(item.id, e.target.value)}
                        className="px-2.5 py-1 bg-white border border-[#e2e8f0] rounded-lg text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#115e38] cursor-pointer"
                      >
                        <option value="ROLL">ROLL</option>
                        <option value="SHEET">SHEET</option>
                        <option value="PIECE">PIECE</option>
                        <option value="KG">KG</option>
                        <option value="BOX">BOX</option>
                        <option value="MTR">MTR</option>
                      </select>
                    </td>

                    {/* Qty */}
                    <td className="py-3 px-5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center border border-[#115e38] rounded-lg px-2.5 py-1 bg-white ring-1 ring-[#115e38]/30">
                        <input
                          type="number"
                          min="1"
                          value={item.qty}
                          onChange={(e) =>
                            handleUpdateItemQty(item.id, parseInt(e.target.value))
                          }
                          className="w-8 text-center text-xs font-bold text-slate-900 focus:outline-none"
                        />
                        <div className="flex flex-col ml-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQty(item.id, item.qty + 1)}
                            className="text-[9px] text-slate-500 hover:text-slate-800 leading-none"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateItemQty(item.id, item.qty - 1)}
                            className="text-[9px] text-slate-500 hover:text-slate-800 leading-none"
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                    </td>

                    {/* Amount */}
                    <td className="py-3 px-5 text-right whitespace-nowrap font-mono font-bold text-slate-900 text-xs">
                      {formatINR(item.amount)}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-5 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        title="Remove Item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {lineItems.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-400">
              No items in this purchase order. Use the search bar above to add products.
            </div>
          )}
        </div>

        {/* 4. Subtotal & Grand Total Card (Aligned Right) */}
        <div className="flex justify-end">
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-4 shadow-xs w-full sm:w-72 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(totals.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Total GST</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(totals.totalGst)}
              </span>
            </div>
            <div className="flex items-center justify-between p-2.5 bg-[#ecfdf5] border border-emerald-200/80 rounded-lg text-xs font-bold text-slate-900">
              <span>Grand Total</span>
              <span className="font-mono text-[#115e38]">
                {formatINR(totals.grandTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* 5. Bottom Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 sm:gap-3 pt-2">
          <button
            type="button"
            onClick={requestExitCreateMode}
            className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
          >
            <span>Cancel</span>
            <kbd className="erp-kbd hidden sm:inline-flex">Esc</kbd>
          </button>
          <button
            type="button"
            onClick={() => handleSafeSavePO('Draft')}
            className="px-4 sm:px-5 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
          >
            Save as Draft
          </button>
          <button
            type="button"
            data-kb-final="true"
            onClick={() => handleSafeSavePO('Pending Approval')}
            title="Create Purchase Order (Ctrl+S)"
            className="px-4 sm:px-5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Create Purchase Order</span>
            <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">Ctrl+S</kbd>
          </button>
        </div>

        {/* Non-blocking Dirty Form Discard Confirm Modal */}
        {showDiscardConfirm && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            data-testid="po-discard-confirm-modal"
          >
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-sm p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Discard unsaved PO?</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    You have unsaved vendor or line-item entries. Leave without saving?
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDiscardConfirm(false);
                    setViewMode('directory');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Discard Changes
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Quick Create Vendor / Supplier Shortcut Modal */}
        {showQuickVendorModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-create-vendor-title"
            data-testid="po-quick-create-vendor-modal"
          >
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <h2
                    id="quick-create-vendor-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    Quick Create Vendor / Supplier
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Saves to Party Master and selects immediately for this PO.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseQuickVendorModal}
                  aria-label="Close quick create vendor modal"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitQuickVendor} className="p-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Vendor Code *
                    </label>
                    <input
                      type="text"
                      data-testid="quick-vendor-code-input"
                      value={quickVendorForm.code}
                      onChange={(e) =>
                        setQuickVendorForm((prev) => ({
                          ...prev,
                          code: e.target.value.toUpperCase(),
                        }))
                      }
                      placeholder="VND-003"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                    />
                    {quickVendorErrors.code && (
                      <p className="text-[11px] text-rose-600 mt-1">{quickVendorErrors.code}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Party Type *
                    </label>
                    <select
                      data-testid="quick-vendor-type-select"
                      value={quickVendorForm.partyType}
                      onChange={(e) =>
                        setQuickVendorForm((prev) => ({
                          ...prev,
                          partyType: e.target.value as PartyType,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                    >
                      <option value="Vendor">Vendor</option>
                      <option value="Both">Both (Vendor &amp; Customer)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Vendor / Legal Business Name *
                  </label>
                  <input
                    type="text"
                    autoFocus
                    data-testid="quick-vendor-name-input"
                    value={quickVendorForm.name}
                    onChange={(e) =>
                      setQuickVendorForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="e.g. Bharat Kraft Paper Mills Pvt Ltd"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                  {quickVendorErrors.name && (
                    <p className="text-[11px] text-rose-600 mt-1">{quickVendorErrors.name}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      GSTIN (Optional)
                    </label>
                    <input
                      type="text"
                      data-testid="quick-vendor-gst-input"
                      value={quickVendorForm.gstNumber || ''}
                      onChange={(e) =>
                        setQuickVendorForm((prev) => ({
                          ...prev,
                          gstNumber: e.target.value.toUpperCase(),
                        }))
                      }
                      maxLength={15}
                      placeholder="07AAAAA0000A1Z5"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                    />
                    {quickVendorErrors.gstNumber && (
                      <p className="text-[11px] text-rose-600 mt-1">
                        {quickVendorErrors.gstNumber}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phone Number (Optional)
                    </label>
                    <input
                      type="text"
                      data-testid="quick-vendor-phone-input"
                      value={quickVendorForm.phoneNumber || ''}
                      onChange={(e) =>
                        setQuickVendorForm((prev) => ({
                          ...prev,
                          phoneNumber: e.target.value,
                        }))
                      }
                      placeholder="9811023456"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg font-mono text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                    />
                    {quickVendorErrors.phoneNumber && (
                      <p className="text-[11px] text-rose-600 mt-1">
                        {quickVendorErrors.phoneNumber}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Address (Optional)
                  </label>
                  <input
                    type="text"
                    data-testid="quick-vendor-address-input"
                    value={quickVendorForm.address || ''}
                    onChange={(e) =>
                      setQuickVendorForm((prev) => ({ ...prev, address: e.target.value }))
                    }
                    placeholder="Industrial Area, City, State"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleCloseQuickVendorModal}
                    className="px-3.5 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-testid="quick-vendor-submit-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Save &amp; Select Vendor</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Change Item Toast Notification */}
        {changeToast?.visible && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2.5 border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span>{changeToast.message}</span>
          </div>
        )}
      </div>
    );
  }

  // SCREEN 1: Purchase Order Directory
  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
          Purchase Order
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          {canAccessReceiving && onNavigateToReceiving && (
            <button
              onClick={onNavigateToReceiving}
              className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4 text-slate-600" />
              <span>View Purchase Receiving</span>
            </button>
          )}

          {canCreatePo && (
            <button
              type="button"
              onClick={handleOpenCreateNew}
              title="Create New Purchase Order (F9)"
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Purchase Order</span>
              <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">F9</kbd>
            </button>
          )}
        </div>
      </div>

      <hr className="border-[#e2e8f0]" />

      {/* Filter Tabs and Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Horizontal Pill Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          {canViewPoApproval && (
            <button
              onClick={() => setActiveTab('Pending Approval')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
                activeTab === 'Pending Approval'
                  ? 'bg-[#115e38] text-white font-semibold shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
              }`}
            >
              Pending Approval ({counts.pendingApproval})
            </button>
          )}

          <button
            onClick={() => setActiveTab('Pending Sending Vendor')}
            className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
              activeTab === 'Pending Sending Vendor'
                ? 'bg-[#115e38] text-white font-semibold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
            }`}
          >
            Pending Sending Vendor ({counts.pendingSendingVendor})
          </button>

          <button
            onClick={() => setActiveTab('All Purchase Report')}
            className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer ${
              activeTab === 'All Purchase Report'
                ? 'bg-[#115e38] text-white font-semibold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
            }`}
          >
            All Purchase Report ({counts.allReport})
          </button>
        </div>

        {/* Search input */}
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={directorySearch}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Search by PO no, vendor, or item..."
            className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-[#e2e8f0] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] transition-all"
          />
          {directorySearch && (
            <button
              onClick={() => setDirectorySearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Directory Table / Empty State */}
      <section className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
        {filteredOrders.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[780px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">PO Number</th>
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Vendor / Supplier</th>
                  <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 sm:px-5 w-24 whitespace-nowrap">Items</th>
                  <th className="py-2.5 px-4 sm:px-5 w-28 text-right whitespace-nowrap">Grand Total</th>
                  <th className="py-2.5 px-4 sm:px-5 w-36 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4 sm:px-5 w-44 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.map((po, poIdx) => {
                  const rowActions = getPOActionVisibility(po, {
                    canDeletePO: Boolean(canDeletePO && onDeletePO),
                    hasReceivingRoute: Boolean(onNavigateToReceiving),
                  });
                  const isApproved = isPOApproved(po);
                  const isDispatched =
                    po.status === 'Complete Receiving' || po.status === 'Closed';
                  const isKbActive = poIdx === activePoRowIndex;
                  return (
                    <tr
                      key={po.id}
                      ref={(el) => {
                        poRowRefs.current[poIdx] = el;
                      }}
                      data-kb-row="true"
                      tabIndex={0}
                      onClick={() => setActivePoRowIndex(poIdx)}
                      onFocus={() => setActivePoRowIndex(poIdx)}
                      aria-selected={isKbActive}
                      className={`transition-colors cursor-pointer ${
                        isKbActive ? 'kb-row-active' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">{po.poNumber}</div>
                        <div className="text-[10px] text-slate-400">
                          By {po.createdBy || 'System'}
                          {po.approvedBy ? ` · Appr: ${po.approvedBy}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 sm:px-5 font-medium text-slate-900">
                        {po.vendorName}
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-slate-500 whitespace-nowrap">
                        <div>{po.purchaseDate}</div>
                        {po.createdAt && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {formatAttributionTimestamp(po.createdAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-slate-600 whitespace-nowrap">
                        {po.items.length} {po.items.length === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatINR(po.grandTotal)}
                      </td>
                      <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isDispatched
                              ? 'bg-white text-slate-700 border-slate-300'
                              : isApproved
                              ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {po.status === 'Closed'
                            ? 'Closed'
                            : isApproved && activeTab === 'All Purchase Report'
                            ? `Approved (${po.status})`
                            : po.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-center">
                          {!isApproved ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setViewModalTab('document');
                                  setViewingPo(po);
                                }}
                                className="px-2.5 py-1 bg-white border border-[#115e38] text-[#115e38] hover:bg-emerald-50/60 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                              >
                                View
                              </button>
                              {canEditPo && (
                                <button
                                  type="button"
                                  onClick={() => handleEditPO(po)}
                                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                                >
                                  Edit
                                </button>
                              )}
                              {canApprovePo && (
                                <button
                                  type="button"
                                  onClick={() => handleApprovePO(po.id)}
                                  className="px-2.5 py-1 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-xs"
                                >
                                  Approve
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setViewModalTab('document');
                                  setViewingPo(po);
                                }}
                                className="px-2.5 py-1 bg-white border border-[#115e38] text-[#115e38] hover:bg-emerald-50/60 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                              >
                                View
                              </button>
                              {rowActions.canDownloadPdf && canDownloadPoPdf && (
                                <button
                                  type="button"
                                  onClick={() => handleDownloadPO(po)}
                                  className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                                >
                                  Download
                                </button>
                              )}
                            </>
                          )}
                          {rowActions.canDelete && canDeletePoAllowed && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargetPo(po)}
                              aria-label={`Delete ${po.poNumber}`}
                              title={`Delete ${po.poNumber} & cascade reverse`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 hover:border-rose-300 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-xs text-slate-500">
            No purchase orders found for this view.
          </div>
        )}

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#e2e8f0] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredOrders.length}</span> of{' '}
            <span className="font-semibold text-slate-800">{orders.length}</span> purchase orders
          </div>
          <div className="font-mono text-slate-500">
            <span className="text-[#115e38] font-semibold">{counts.pendingApproval} pending approval</span> ·{' '}
            <span>{counts.allReport} total</span>
          </div>
        </div>
      </section>

      {/* Upgraded Print-Friendly Purchase Order View Modal with Integrated Vendor Debit-Credit Ledger */}
      {viewingPo && (() => {
        const matchedVendor = partyList.find(
          (p) => p.name.trim().toLowerCase() === viewingPo.vendorName.trim().toLowerCase()
        );
        const cgstHalf = Number((viewingPo.totalGst / 2).toFixed(2));
        const sgstHalf = Number((viewingPo.totalGst - cgstHalf).toFixed(2));
        const roundedGrand = Math.round(viewingPo.grandTotal);
        const roundOff = Number((roundedGrand - viewingPo.grandTotal).toFixed(2));
        const modalActions = getPOActionVisibility(viewingPo, {
          canDeletePO: Boolean(canDeletePO && onDeletePO),
          hasReceivingRoute: Boolean(onNavigateToReceiving),
        });
        const effectiveModalTab = modalActions.canViewDebitCreditLedger ? viewModalTab : 'document';

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Purchase Order ${viewingPo.poNumber}`}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs print:static print:bg-white print:p-0"
          >
            <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden max-h-[92vh] flex flex-col print:shadow-none print:border-0 print:max-h-none">
              {/* Top Header Bar */}
              <div className="px-5 py-4 border-b border-[#e2e8f0] bg-slate-50/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-bold bg-[#115e38] text-white px-2.5 py-0.5 rounded">
                      {viewingPo.poNumber}
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      PO Date: <strong className="font-mono text-slate-900">{viewingPo.purchaseDate}</strong>
                    </span>
                    <span className="text-xs text-slate-500">
                      Expected Delivery: <strong className="font-mono text-slate-800">{viewingPo.purchaseDate}</strong>
                    </span>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        viewingPo.status === 'Complete Receiving' || viewingPo.status === 'Closed'
                          ? 'bg-slate-100 text-slate-800 border-slate-300'
                          : !isPOApproved(viewingPo)
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-[#115e38] border-emerald-200'
                      }`}
                    >
                      {viewingPo.status}
                    </span>
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-1">
                    {viewingPo.vendorName}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                  {canEditPo && (
                    <button
                      type="button"
                      onClick={() => handleEditPO(viewingPo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {modalActions.canPrint && canPrintPo && (
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print</span>
                    </button>
                  )}
                  {modalActions.canDownloadPdf && canDownloadPoPdf && (
                    <button
                      type="button"
                      onClick={() => handleDownloadPO(viewingPo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  )}
                  {modalActions.canApprove && canApprovePo && (
                    <button
                      type="button"
                      onClick={() => handleApprovePO(viewingPo.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                  )}
                  {modalActions.canConvertToBill && canAccessReceiving && (!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.add')) && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewingPo(null);
                        onNavigateToReceiving?.();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-[#115e38] rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Convert to Bill / GRN</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingPo(null)}
                    aria-label="Close PO view"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Sub-Tab Switcher: PO Document vs Vendor Debit-Credit Ledger (Ledger hidden until approved) */}
              <div className="px-5 py-2 border-b border-slate-200 bg-white flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => setViewModalTab('document')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    effectiveModalTab === 'document'
                      ? 'bg-[#115e38] text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Purchase Order Document
                </button>
                {modalActions.canViewDebitCreditLedger && (
                  <button
                    type="button"
                    onClick={() => setViewModalTab('ledger')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      effectiveModalTab === 'ledger'
                        ? 'bg-[#115e38] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Scale className="w-3.5 h-3.5" />
                    <span>Vendor Debit-Credit Ledger</span>
                  </button>
                )}
              </div>

              {/* Modal Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
                {effectiveModalTab === 'document' ? (
                  <>
                    {/* Two-Column Vendor & Shipping Info Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Vendor / Supplier Details
                        </div>
                        <div className="text-sm font-bold text-slate-900">{viewingPo.vendorName}</div>
                        <div className="text-slate-600">
                          Address: {matchedVendor?.address || 'Registered Vendor Address'}
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 pt-1">
                          <span>
                            GSTIN / Tax ID:{' '}
                            <strong className="font-mono text-slate-800">
                              {matchedVendor?.gstNumber || 'N/A'}
                            </strong>
                          </span>
                          <span>
                            Contact:{' '}
                            <strong className="font-mono text-slate-800">
                              {matchedVendor?.phoneNumber || '—'}
                            </strong>
                          </span>
                        </div>
                      </div>

                      {(() => {
                        const poCompany = getActiveCompanyProfile(
                          companyProfiles,
                          viewingPo.companyProfileId
                        );
                        return (
                          <div
                            className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-1.5"
                            data-testid="po-view-company-card"
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Billing &amp; Shipping Information
                            </div>
                            <div
                              className="text-sm font-bold text-slate-900"
                              data-testid="po-view-company-name"
                            >
                              {poCompany.companyName}
                            </div>
                            <div className="text-slate-600">
                              Billing: {formatCompanyFullAddress(poCompany) || '—'}
                            </div>
                            {poCompany.shippingAddress && (
                              <div className="text-slate-600">
                                Ship To: {poCompany.shippingAddress}
                              </div>
                            )}
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 pt-1">
                              <span>
                                GSTIN:{' '}
                                <strong className="font-mono text-slate-800">
                                  {poCompany.gstNumber || 'N/A'}
                                </strong>
                              </span>
                              {poCompany.phoneNumber && (
                                <span>
                                  Contact:{' '}
                                  <strong className="font-mono text-slate-800">
                                    {poCompany.phoneNumber}
                                  </strong>
                                </span>
                              )}
                              <span>
                                Linked GRN:{' '}
                                <strong className="font-mono text-slate-800">
                                  {viewingPo.reconciledGrnNumber || 'Pending'}
                                </strong>
                              </span>
                              <span>
                                Bill Ref:{' '}
                                <strong className="font-mono text-slate-800">
                                  {viewingPo.generatedBillNumber || 'Pending'}
                                </strong>
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Line Items Table */}
                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full min-w-[740px] text-xs text-left">
                        <thead>
                          <tr className="bg-slate-100 text-slate-600 font-semibold text-[11px]">
                            <th className="py-2.5 px-3">SKU</th>
                            <th className="py-2.5 px-3">Item Name / Description</th>
                            <th className="py-2.5 px-2.5">HSN/SAC</th>
                            <th className="py-2.5 px-2.5 text-right">Qty</th>
                            <th className="py-2.5 px-2.5 text-center">Unit</th>
                            <th className="py-2.5 px-2.5 text-right">Rate</th>
                            <th className="py-2.5 px-2.5 text-right">Disc %</th>
                            <th className="py-2.5 px-2.5 text-right">GST %</th>
                            <th className="py-2.5 px-3 text-right">Total Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {viewingPo.items.map((item) => (
                            <tr key={item.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-700 whitespace-nowrap">
                                {item.itemCode}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{item.itemName}</div>
                                <div className="text-[10px] text-slate-400">{item.itemSize}</div>
                              </td>
                              <td className="py-2.5 px-2.5 font-mono text-slate-500 whitespace-nowrap">
                                0910
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                                {item.qty}
                              </td>
                              <td className="py-2.5 px-2.5 text-center text-slate-600">{item.uom}</td>
                              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700">
                                {formatINR(item.rate)}
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-500">
                                0%
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-600">
                                {item.gstPercent}%
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                                {formatINR(item.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Bottom Split: Terms & Attribution (Left) + Summary Panel (Right) */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-1">
                      <div className="md:col-span-7 bg-slate-50/70 border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                            Terms &amp; Notes
                          </div>
                          <ul className="space-y-1 text-slate-600 list-disc list-inside">
                            <li>Mention PO Number {viewingPo.poNumber} on challan and tax invoice.</li>
                            <li>Goods subject to quality &amp; weight verification at Purchase Receiving.</li>
                            <li>Payment settled against reconciled Vendor Bill as per ledger terms.</li>
                          </ul>
                        </div>
                        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>
                            Created by:{' '}
                            <strong className="text-slate-900">
                              {viewingPo.createdBy || currentUser?.name || 'Admin'}
                            </strong>
                            {viewingPo.createdAt
                              ? ` (${formatAttributionTimestamp(viewingPo.createdAt)})`
                              : ''}
                          </span>
                          {viewingPo.approvedBy && (
                            <span>
                              Approved by:{' '}
                              <strong className="text-[#115e38]">{viewingPo.approvedBy}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-4 space-y-1.5 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Subtotal</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900">
                            {formatINR(viewingPo.subtotal)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>Total Discount</span>
                          <span className="font-mono tabular-nums text-slate-700">₹0.00</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>CGST (50%)</span>
                          <span className="font-mono tabular-nums text-slate-800">
                            {formatINR(cgstHalf)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>SGST (50%)</span>
                          <span className="font-mono tabular-nums text-slate-800">
                            {formatINR(sgstHalf)}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-500">
                          <span>Round-off</span>
                          <span className="font-mono tabular-nums">
                            {roundOff >= 0 ? `+₹${roundOff.toFixed(2)}` : `-₹${Math.abs(roundOff).toFixed(2)}`}
                          </span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900 text-sm pt-2.5 border-t border-slate-200">
                          <span>Grand Total</span>
                          <span className="font-mono tabular-nums text-[#115e38]">
                            {formatINR(viewingPo.grandTotal)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <DebitCreditLedgerView
                    purchaseOrders={orders}
                    vendorBills={vendorBills}
                    paymentTransactions={paymentTransactions}
                    debitCreditNotes={debitCreditNotes}
                    partyList={partyList}
                    currentUser={currentUser || { id: 'system', name: 'Admin', role: 'Admin' }}
                    embeddedVendorName={viewingPo.vendorName}
                    embeddedPoNumber={viewingPo.poNumber}
                    onCreateNote={onCreateDebitCreditNote}
                  />
                )}
              </div>

              {/* Modal Footer Actions */}
              <div className="px-5 py-3.5 bg-slate-50 border-t border-[#e2e8f0] flex flex-wrap items-center justify-between gap-3 print:hidden">
                <div className="text-[11px] text-slate-500">
                  Created by:{' '}
                  <strong className="text-slate-800">
                    {viewingPo.createdBy || currentUser?.name || 'Admin'}
                  </strong>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {modalActions.canDelete && canDeletePoAllowed && (
                    <button
                      type="button"
                      onClick={() => setDeleteTargetPo(viewingPo)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete PO</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewingPo(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Close
                  </button>
                  {canEditPo && viewingPo.status === 'Pending Sending Vendor' && (
                    <button
                      type="button"
                      onClick={() => handleSendToVendorWhatsApp(viewingPo)}
                      className="px-4 py-2 bg-[#25D366] hover:bg-[#20ba5a] text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <span>Send to Vendor (WhatsApp)</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Admin PO Cascade Delete Confirmation Modal */}
      {deleteTargetPo && canDeletePO && onDeletePO && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-cascade-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-rose-50/60">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="po-cascade-delete-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    Delete Purchase Order {deleteTargetPo.poNumber}?
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">
                    {deleteTargetPo.vendorName} · {formatINR(deleteTargetPo.grandTotal)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetPo(null)}
                aria-label="Close delete dialog"
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {deleteCascadePreview &&
              (deleteCascadePreview.removedGrnIds.length > 0 ||
                deleteCascadePreview.recalculatedGrnIds.length > 0 ||
                deleteCascadePreview.removedVendorBillIds.length > 0 ||
                deleteCascadePreview.recalculatedVendorBillIds.length > 0 ||
                deleteCascadePreview.removedPaymentIds.length > 0 ||
                deleteCascadePreview.removedManualMovementIds.length > 0 ||
                deleteCascadePreview.removedSaleOrderIds.length > 0) ? (
                <div className="space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                    Automated Cascade Reversal Impact
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="text-[11px] text-slate-500">Receiving / GRNs</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                        {deleteCascadePreview.removedGrnIds.length} removed
                        {deleteCascadePreview.recalculatedGrnIds.length > 0
                          ? ` · ${deleteCascadePreview.recalculatedGrnIds.length} updated`
                          : ''}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="text-[11px] text-slate-500">Stock Reversed</div>
                      <div className="font-mono font-bold text-rose-700 mt-0.5 tabular-nums">
                        {deleteCascadePreview.totalReversedUnits} units
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="text-[11px] text-slate-500">Vendor Bills</div>
                      <div className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">
                        {deleteCascadePreview.removedVendorBillIds.length} removed
                        {deleteCascadePreview.recalculatedVendorBillIds.length > 0
                          ? ` · ${deleteCascadePreview.recalculatedVendorBillIds.length} updated`
                          : ''}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="text-[11px] text-slate-500">Payment Ledger</div>
                      <div className="font-mono font-bold text-rose-700 mt-0.5 tabular-nums">
                        {deleteCascadePreview.removedPaymentIds.length} reversed (
                        {formatINR(deleteCascadePreview.reversedPaymentTotal)})
                      </div>
                    </div>
                  </div>

                  {deleteCascadePreview.reversedInventoryBySku.length > 0 && (
                    <div className="rounded-xl border border-rose-100 bg-rose-50/50 p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-rose-800">
                        Inventory Movements to Reverse
                      </div>
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {deleteCascadePreview.reversedInventoryBySku.map((sku) => (
                          <div
                            key={sku.itemCode}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="text-slate-700 truncate">
                              {sku.itemName}{' '}
                              <span className="font-mono text-slate-400">({sku.itemCode})</span>
                            </span>
                            <span className="font-mono font-bold text-rose-700 tabular-nums whitespace-nowrap">
                              {sku.netStockDelta > 0 ? '+' : ''}
                              {sku.netStockDelta} {sku.uom}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {deleteCascadePreview.removedSaleOrderNumbers.length > 0 && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                      Auto-linked Sale Orders removed:{' '}
                      <span className="font-mono font-semibold">
                        {deleteCascadePreview.removedSaleOrderNumbers.join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                  No linked GRNs, inventory receipts, vendor bills, or payment ledger entries exist
                  for this Purchase Order. Deleting will remove the PO and log an immutable audit
                  record.
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTargetPo(null)}
                className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeletePO}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete &amp; Cascade Reverse</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {changeToast?.visible && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2.5 border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span>{changeToast.message}</span>
        </div>
      )}
    </div>
  );
};
