import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  RotateCw,
  FileText,
  Plus,
  Search,
  X,
  ClipboardCheck,
  Warehouse,
  Truck,
  Calendar,
  ArrowDown,
  PackageCheck,
  ChevronsUpDown,
  Trash2,
  Eye,
  CheckCircle2,
  Receipt,
  AlertTriangle,
  Lock,
  Download,
} from 'lucide-react';
import { PurchaseOrder } from '../types/purchaseOrders';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import {
  calculateLineAmount,
  reconcilePurchaseOrdersWithGRN,
  formatINR,
  getAvailablePOsForReceiving,
  hasActiveGrnForPO,
  isPOClosedOrReceived,
  normalizeVendorName,
  validateGrnSubmission,
} from '../utils/purchaseOrders';
import {
  fetchErpStoreFromSupabase,
  syncErpStoreToSupabase,
  uploadAndPersistReceivingPhoto,
} from '../lib/supabase';
import type { GrnCascadeSummary } from '../utils/poCascadeEngine';
import { downloadVendorBillPdf } from '../utils/erpPdfGenerator';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import { PendingReceivingPhoto } from '../utils/receivingPhotos';
import { ReceivingPhotoCapture, ReceivingPhotoLightboxModal } from './ReceivingPhotoCapture';

export interface GRNLineItem {
  id: string;
  poId?: string;
  poNumber: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  orderedQuantity: number;
  receivedQuantity: number;
  orderedRate: number;
  receivedRate: number;
  gstPercent: number;
  amount: number;
}

export interface VendorBillRecord {
  id: string;
  billNumber: string;
  grnId: string;
  rcvNumber: string;
  vendorName: string;
  billDate: string;
  linkedPoNumbers: string[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  items: GRNLineItem[];
  status: 'Generated' | 'Sent to Payment';
  createdBy?: string;
  createdByRole?: string;
  createdAt: string;
}

export interface GRNRecord {
  id: string;
  rcvNumber: string;
  mode: 'Warehouse' | 'Direct Shipment';
  vendorName: string;
  targetCustomerId?: string;
  targetCustomerName?: string;
  targetDeliveryAddress?: string;
  linkedSoNumber?: string;
  receivingDate: string;
  challanNo: string;
  deliveryPersonName?: string;
  deliveryPersonDetails?: string;
  receivingPhoto?: PendingReceivingPhoto | null;
  receivingPhotoUrl?: string;
  remarks: string;
  linkedPoIds: string[];
  linkedPoNumbers: string[];
  items: GRNLineItem[];
  totalUnitsOrdered: number;
  totalUnitsReceived: number;
  subtotal: number;
  totalGst: number;
  totalAmount: number;
  hasDiscrepancy: boolean;
  status: 'Pending Approval' | 'Pending Send a Bill' | 'Completed';
  generatedBillNumber?: string;
  createdBy?: string;
  createdByRole?: string;
  approvedBy?: string;
  approvedAt?: string;
  createdAt: string;
}

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';
import { canAccessModule } from '../utils/userManagement';

interface PurchaseReceivingViewProps {
  orders: PurchaseOrder[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  activeCompany?: import('../types/companyDetails').CompanyDetailProfile;
  externalGrnRecords?: GRNRecord[];
  externalVendorBills?: VendorBillRecord[];
  currentUser?: ERPUser;
  canDeleteGRN?: boolean;
  onNavigateToPO: () => void;
  onNavigateToSO: () => void;
  onUpdateOrders: (orders: PurchaseOrder[]) => void;
  onAutoLinkSaleOrder?: (grn: GRNRecord) => string | void;
  onWarehouseStockReceived?: (grn: GRNRecord) => void;
  onGrnListChange?: (grns: GRNRecord[]) => void;
  onVendorBillGenerated?: (bill: VendorBillRecord) => void;
  onVendorBillsChange?: (bills: VendorBillRecord[]) => void;
  onPreviewDeleteGRN?: (grnId: string) => GrnCascadeSummary | null;
  onDeleteGRN?: (grnId: string) => void;
  onLogAuditEvent?: (params: {
    action: 'CREATED' | 'UPDATED' | 'APPROVED';
    moduleKey?: string;
    moduleName?: string;
    recordId: string;
    recordReference: string;
    summary: string;
    snapshot?: unknown;
  }) => void;
}

export const PurchaseReceivingView: React.FC<PurchaseReceivingViewProps> = ({
  orders,
  itemsList,
  partyList,
  activeCompany,
  externalGrnRecords,
  externalVendorBills,
  currentUser,
  canDeleteGRN = false,
  onNavigateToPO,
  onNavigateToSO,
  onUpdateOrders,
  onAutoLinkSaleOrder,
  onWarehouseStockReceived,
  onGrnListChange,
  onVendorBillGenerated,
  onVendorBillsChange,
  onPreviewDeleteGRN,
  onDeleteGRN,
  onLogAuditEvent,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'create'>('list');
  const [deleteTargetGrn, setDeleteTargetGrn] = useState<GRNRecord | null>(null);

  const normalizeGrnRecords = (rawList: any[]): GRNRecord[] =>
    rawList.map((g: any) => {
      const rawItems = Array.isArray(g.items) ? g.items : [];
      const normalizedItems: GRNLineItem[] = rawItems.map((it: any) => {
        const ordQty = Number(it.orderedQuantity ?? it.orderedQty ?? 0);
        const recQty = Number(it.receivedQuantity ?? it.receivingQty ?? ordQty);
        const ordRate = Number(it.orderedRate ?? it.rate ?? 0);
        const recRate = Number(it.receivedRate ?? it.receivingRate ?? ordRate);
        const gst = Number(it.gstPercent ?? 0);
        return {
          id: String(it.id || `grn-item-${Math.random()}`),
          poId: it.poId,
          poNumber: String(it.poNumber || 'EXTRA'),
          itemCode: String(it.itemCode || ''),
          itemName: String(it.itemName || ''),
          itemSize: String(it.itemSize || ''),
          uom: String(it.uom || 'ROLL'),
          orderedQuantity: ordQty,
          receivedQuantity: recQty,
          orderedRate: ordRate,
          receivedRate: recRate,
          gstPercent: gst,
          amount: Number(it.amount ?? calculateLineAmount(recRate, recQty, gst)),
        };
      });

      const derivedPoIds = Array.from(
        new Set([
          ...(Array.isArray(g.linkedPoIds) ? g.linkedPoIds : []),
          ...normalizedItems
            .map((it) => it.poId)
            .filter((pid): pid is string => Boolean(pid && String(pid).trim())),
        ])
      );
      const derivedPoNumbers = Array.from(
        new Set([
          ...(Array.isArray(g.linkedPoNumbers) ? g.linkedPoNumbers : []),
          ...normalizedItems
            .map((it) => it.poNumber)
            .filter((pn) => Boolean(pn && pn !== 'EXTRA')),
        ])
      );

      return {
        ...g,
        linkedPoIds: derivedPoIds,
        linkedPoNumbers: derivedPoNumbers,
        items: normalizedItems,
        totalUnitsOrdered: Number(
          g.totalUnitsOrdered ??
            normalizedItems.reduce((s, i) => s + i.orderedQuantity, 0)
        ),
        totalUnitsReceived: Number(
          g.totalUnitsReceived ??
            normalizedItems.reduce((s, i) => s + i.receivedQuantity, 0)
        ),
        subtotal: Number(g.subtotal ?? g.totalAmount ?? 0),
        totalGst: Number(g.totalGst ?? 0),
        totalAmount: Number(g.totalAmount ?? 0),
        hasDiscrepancy: Boolean(g.hasDiscrepancy),
      };
    });

  const [grnList, setGrnList] = useState<GRNRecord[]>(() => {
    if (Array.isArray(externalGrnRecords)) {
      return normalizeGrnRecords(externalGrnRecords);
    }
    try {
      const saved = localStorage.getItem('ssa_grn_records');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return normalizeGrnRecords(parsed);
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [vendorBills, setVendorBills] = useState<VendorBillRecord[]>(() => {
    if (Array.isArray(externalVendorBills)) {
      return externalVendorBills;
    }
    try {
      const saved = localStorage.getItem('ssa_vendor_bills');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    if (Array.isArray(externalGrnRecords)) {
      setGrnList(normalizeGrnRecords(externalGrnRecords));
    }
  }, [externalGrnRecords]);

  useEffect(() => {
    if (Array.isArray(externalVendorBills)) {
      setVendorBills(externalVendorBills);
    }
  }, [externalVendorBills]);

  useEffect(() => {
    if (Array.isArray(externalGrnRecords) && Array.isArray(externalVendorBills)) {
      return;
    }
    let active = true;
    (async () => {
      const [remoteGrns, remoteBills] = await Promise.all([
        fetchErpStoreFromSupabase<GRNRecord[]>('ssa_grn_records'),
        fetchErpStoreFromSupabase<VendorBillRecord[]>('ssa_vendor_bills'),
      ]);
      if (!active) return;
      if (Array.isArray(remoteGrns) && remoteGrns.length > 0) {
        const normalizedRemote = normalizeGrnRecords(remoteGrns);
        setGrnList((prev) => {
          const next =
            prev.length === 0
              ? normalizedRemote
              : [
                  ...prev,
                  ...normalizedRemote.filter((g) => !new Set(prev.map((x) => x.id)).has(g.id)),
                ];
          onGrnListChange?.(next);
          return next;
        });
      }
      if (Array.isArray(remoteBills) && remoteBills.length > 0) {
        setVendorBills((prev) => {
          if (prev.length === 0) return remoteBills;
          const existingIds = new Set(prev.map((b) => b.id));
          return [...prev, ...remoteBills.filter((b) => !existingIds.has(b.id))];
        });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const saveGrnList = (updated: GRNRecord[]) => {
    setGrnList(updated);
    onGrnListChange?.(updated);
    if (!Array.isArray(externalGrnRecords)) {
      void syncErpStoreToSupabase('ssa_grn_records', updated);
    }
  };

  const saveVendorBills = (updated: VendorBillRecord[]) => {
    setVendorBills(updated);
    onVendorBillsChange?.(updated);
    if (!Array.isArray(externalVendorBills)) {
      void syncErpStoreToSupabase('ssa_vendor_bills', updated);
    }
  };

  // List view states
  type ReceivingTab =
    | 'Available POs'
    | 'Pending Approvals'
    | 'Total GRNs'
    | 'Pending Send a Bill';
  const [activeTab, setActiveTab] = useState<ReceivingTab>('Total GRNs');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingGrn, setViewingGrn] = useState<GRNRecord | null>(null);
  const [viewingBill, setViewingBill] = useState<VendorBillRecord | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create GRN form states
  const [receivingMode, setReceivingMode] = useState<'Warehouse' | 'Direct Shipment'>('Warehouse');
  const [rcvNumber, setRcvNumber] = useState('RCV-001');
  const [selectedVendor, setSelectedVendor] = useState('');
  const [targetCustomerName, setTargetCustomerName] = useState('');
  const [targetDeliveryAddress, setTargetDeliveryAddress] = useState('');
  const [receivingDate, setReceivingDate] = useState('12/09/2026');
  const [challanNo, setChallanNo] = useState('');
  const [deliveryPersonName, setDeliveryPersonName] = useState('');
  const [deliveryPersonDetails, setDeliveryPersonDetails] = useState('');
  const [receivingPhoto, setReceivingPhoto] = useState<PendingReceivingPhoto | null>(null);
  const [lightboxState, setLightboxState] = useState<{ url: string | null; meta?: any }>({
    url: null,
    meta: undefined,
  });
  const [remarks, setRemarks] = useState('');

  // PO search & selection in Create GRN
  const [poSearchQuery, setPoSearchQuery] = useState('');
  const [showPoDropdown, setShowPoDropdown] = useState(false);
  const [selectedPoIds, setSelectedPoIds] = useState<string[]>([]);
  const [stackedItems, setStackedItems] = useState<GRNLineItem[]>([]);

  // Submit / approval guards & inline validation error
  const [isSubmittingGrn, setIsSubmittingGrn] = useState(false);
  const submittingGrnRef = useRef(false);
  const [approvingGrnId, setApprovingGrnId] = useState<string | null>(null);
  const approvingGrnRef = useRef<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Extra item picker modal state
  const [showExtraItemModal, setShowExtraItemModal] = useState(false);
  const [extraItemSearch, setExtraItemSearch] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const computeGrnTotals = (items: GRNLineItem[]) => {
    let subtotal = 0;
    let totalGst = 0;
    let totalOrdered = 0;
    let totalReceived = 0;
    let hasDiscrepancy = false;

    for (const item of items) {
      const base = item.receivedQuantity * item.receivedRate;
      const gst = base * ((item.gstPercent || 0) / 100);
      subtotal += base;
      totalGst += gst;
      totalOrdered += item.orderedQuantity;
      totalReceived += item.receivedQuantity;
      if (
        item.receivedQuantity !== item.orderedQuantity ||
        item.receivedRate !== item.orderedRate ||
        item.poNumber === 'EXTRA'
      ) {
        hasDiscrepancy = true;
      }
    }

    return {
      totalItems: items.length,
      totalOrdered,
      totalReceived,
      subtotal: Number(subtotal.toFixed(2)),
      totalGst: Number(totalGst.toFixed(2)),
      totalAmount: Number((subtotal + totalGst).toFixed(2)),
      hasDiscrepancy,
    };
  };

  // Strict single-vendor lock derived from the first selected PO
  const lockedVendorName = useMemo(() => {
    if (selectedPoIds.length === 0) return '';
    const firstPo = orders.find((o) => o.id === selectedPoIds[0]);
    return firstPo?.vendorName?.trim() || selectedVendor.trim();
  }, [selectedPoIds, orders, selectedVendor]);

  const isVendorLocked = selectedPoIds.length > 0 && Boolean(lockedVendorName);

  // Deduplicated vendor dropdown options (parties + existing PO vendors + active selection)
  const vendorDropdownOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [];

    for (const p of partyList) {
      const name = p.name.trim();
      const key = normalizeVendorName(name);
      if (name && !seen.has(key)) {
        seen.add(key);
        options.push({ value: name, label: `${name} (${p.code})` });
      }
    }

    for (const po of orders) {
      const name = po.vendorName.trim();
      const key = normalizeVendorName(name);
      if (name && !seen.has(key)) {
        seen.add(key);
        options.push({ value: name, label: name });
      }
    }

    const activeName = (isVendorLocked ? lockedVendorName : selectedVendor).trim();
    const activeKey = normalizeVendorName(activeName);
    if (activeName && !seen.has(activeKey)) {
      seen.add(activeKey);
      options.push({ value: activeName, label: activeName });
    }

    return options;
  }, [partyList, orders, isVendorLocked, lockedVendorName, selectedVendor]);

  // Available POs to receive (strictly excludes Closed/Received POs and any PO with an active GRN)
  const availablePOs = useMemo(
    () => getAvailablePOsForReceiving(orders, grnList),
    [orders, grnList]
  );

  // Filtered POs for dropdown search in Create GRN (enforces one-time receiving & single-vendor lock)
  const matchingPOs = useMemo(() => {
    const activeVendorFilter = isVendorLocked
      ? lockedVendorName
      : selectedVendor.trim() || undefined;
    const eligiblePOs = getAvailablePOsForReceiving(orders, grnList, activeVendorFilter);
    const q = poSearchQuery.trim().toLowerCase();
    return eligiblePOs.filter((po) => {
      if (selectedPoIds.includes(po.id)) return false;
      if (!q) return true;
      return (
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q)
      );
    });
  }, [orders, grnList, isVendorLocked, lockedVendorName, selectedVendor, poSearchQuery, selectedPoIds]);

  // Summary card counts
  const pendingApprovalGrns = useMemo(
    () => grnList.filter((g) => g.status === 'Pending Approval').length,
    [grnList]
  );
  const pendingBillGrns = useMemo(
    () => grnList.filter((g) => g.status === 'Pending Send a Bill').length,
    [grnList]
  );

  // Filtered available POs for "Available POs to Receive" tab
  const filteredAvailablePOs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availablePOs;
    return availablePOs.filter(
      (po) =>
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.items.some(
          (i) =>
            i.itemName.toLowerCase().includes(q) ||
            i.itemCode.toLowerCase().includes(q)
        )
    );
  }, [availablePOs, searchQuery]);

  // Filtered GRN history (by active tab + search query)
  const filteredGrns = useMemo(() => {
    let list = grnList;
    if (activeTab === 'Pending Approvals') {
      list = list.filter((g) => g.status === 'Pending Approval');
    } else if (activeTab === 'Pending Send a Bill') {
      list = list.filter((g) => g.status === 'Pending Send a Bill');
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (g) =>
        g.rcvNumber.toLowerCase().includes(q) ||
        g.vendorName.toLowerCase().includes(q) ||
        g.challanNo.toLowerCase().includes(q) ||
        (g.generatedBillNumber && g.generatedBillNumber.toLowerCase().includes(q)) ||
        g.linkedPoNumbers.some((po) => po.toLowerCase().includes(q))
    );
  }, [grnList, activeTab, searchQuery]);

  // Totals in Create GRN
  const createTotals = useMemo(() => computeGrnTotals(stackedItems), [stackedItems]);

  const handleOpenCreateReceiving = () => {
    const nextNum = grnList.length + 1;
    setRcvNumber(`RCV-${String(nextNum).padStart(3, '0')}`);
    setReceivingMode('Warehouse');
    setSelectedVendor('');
    setTargetCustomerName('');
    setTargetDeliveryAddress('');
    setReceivingDate('12/09/2026');
    setChallanNo('');
    setDeliveryPersonName('');
    setDeliveryPersonDetails('');
    setReceivingPhoto(null);
    setRemarks('');
    setSelectedPoIds([]);
    setStackedItems([]);
    setPoSearchQuery('');
    setShowPoDropdown(false);
    setFormError(null);
    submittingGrnRef.current = false;
    setIsSubmittingGrn(false);
    setViewMode('create');
  };

  const handleOpenCreateReceivingForPO = (po: PurchaseOrder) => {
    if (isPOClosedOrReceived(po) || hasActiveGrnForPO(po, grnList)) {
      showToast(
        `Purchase Order ${po.poNumber} has already been received or closed and cannot be received again.`
      );
      return;
    }

    const nextNum = grnList.length + 1;
    setRcvNumber(`RCV-${String(nextNum).padStart(3, '0')}`);
    setReceivingMode('Warehouse');
    setSelectedVendor(po.vendorName);
    setTargetCustomerName('');
    setTargetDeliveryAddress('');
    setReceivingDate('12/09/2026');
    setChallanNo('');
    setRemarks('');
    setSelectedPoIds([po.id]);
    const newItems: GRNLineItem[] = po.items.map((item) => {
      const ordQty = item.orderedQty ?? item.qty;
      const recQty = item.receivingQty ?? item.qty;
      const ordRate = item.orderedRate ?? item.rate;
      const recRate = item.receivingRate ?? item.rate;
      const gst = item.gstPercent || 0;
      return {
        id: `grn-item-${po.id}-${item.id}-${Date.now()}`,
        poId: po.id,
        poNumber: po.poNumber,
        itemCode: item.itemCode,
        itemName: item.itemName,
        itemSize: item.itemSize,
        uom: item.uom,
        orderedQuantity: ordQty,
        receivedQuantity: recQty,
        orderedRate: ordRate,
        receivedRate: recRate,
        gstPercent: gst,
        amount: calculateLineAmount(recRate, recQty, gst),
      };
    });
    setStackedItems(newItems);
    setPoSearchQuery('');
    setShowPoDropdown(false);
    setFormError(null);
    submittingGrnRef.current = false;
    setIsSubmittingGrn(false);
    setViewMode('create');
  };

  const handleSelectPO = (po: PurchaseOrder) => {
    if (selectedPoIds.includes(po.id)) return;

    // One-time receiving guard
    if (isPOClosedOrReceived(po) || hasActiveGrnForPO(po, grnList)) {
      const msg = `Purchase Order ${po.poNumber} has already been received or closed and cannot be selected again.`;
      setFormError(msg);
      showToast(msg);
      setShowPoDropdown(false);
      return;
    }

    // Strict single-vendor lock guard
    if (
      isVendorLocked &&
      normalizeVendorName(po.vendorName) !== normalizeVendorName(lockedVendorName)
    ) {
      const msg = `Vendor is locked to "${lockedVendorName}". Remove all selected POs first to receive from "${po.vendorName}".`;
      setFormError(msg);
      showToast(msg);
      setShowPoDropdown(false);
      return;
    }

    setFormError(null);
    setSelectedPoIds((prev) => [...prev, po.id]);
    // Always lock vendor to the selected PO's vendor when selecting the first PO
    if (selectedPoIds.length === 0) {
      setSelectedVendor(po.vendorName);
    }
    const newItems: GRNLineItem[] = po.items.map((item) => {
      const ordQty = item.orderedQty ?? item.qty;
      const recQty = item.receivingQty ?? item.qty;
      const ordRate = item.orderedRate ?? item.rate;
      const recRate = item.receivingRate ?? item.rate;
      const gst = item.gstPercent || 0;
      return {
        id: `grn-item-${po.id}-${item.id}-${Date.now()}`,
        poId: po.id,
        poNumber: po.poNumber,
        itemCode: item.itemCode,
        itemName: item.itemName,
        itemSize: item.itemSize,
        uom: item.uom,
        orderedQuantity: ordQty,
        receivedQuantity: recQty,
        orderedRate: ordRate,
        receivedRate: recRate,
        gstPercent: gst,
        amount: calculateLineAmount(recRate, recQty, gst),
      };
    });
    setStackedItems((prev) => [...prev, ...newItems]);
    setPoSearchQuery('');
    setShowPoDropdown(false);
  };

  const handleRemoveSelectedPO = (poId: string) => {
    const nextPoIds = selectedPoIds.filter((id) => id !== poId);
    setSelectedPoIds(nextPoIds);
    setStackedItems((prev) => prev.filter((item) => item.poId !== poId));
    setShowPoDropdown(false);
    setFormError(null);
    // Unlock and reset vendor filter once all POs have been deselected
    if (nextPoIds.length === 0) {
      setSelectedVendor('');
    }
  };

  const handleAddExtraItem = (catalogItem: ItemRecord) => {
    const newItem: GRNLineItem = {
      id: `grn-extra-${Date.now()}-${Math.random()}`,
      poNumber: 'EXTRA',
      itemCode: catalogItem.code,
      itemName: catalogItem.name,
      itemSize: catalogItem.size,
      uom: catalogItem.uom && catalogItem.uom !== '—' ? catalogItem.uom : 'ROLL',
      orderedQuantity: 0,
      receivedQuantity: 1,
      orderedRate: 20.3,
      receivedRate: 20.3,
      gstPercent: 0,
      amount: 20.3,
    };
    setStackedItems((prev) => [...prev, newItem]);
    setShowExtraItemModal(false);
    setExtraItemSearch('');
  };

  const handleUpdateReceivedQuantity = (id: string, qty: number) => {
    const safeQty = Math.max(0, isNaN(qty) ? 0 : qty);
    setStackedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          receivedQuantity: safeQty,
          amount: calculateLineAmount(item.receivedRate, safeQty, item.gstPercent),
        };
      })
    );
  };

  const handleUpdateReceivedRate = (id: string, rate: number) => {
    const safeRate = Math.max(0, isNaN(rate) ? 0 : rate);
    setStackedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        return {
          ...item,
          receivedRate: safeRate,
          amount: calculateLineAmount(safeRate, item.receivedQuantity, item.gstPercent),
        };
      })
    );
  };

  const handleRemoveStackedItem = (id: string) => {
    const targetItem = stackedItems.find((i) => i.id === id);
    const nextItems = stackedItems.filter((i) => i.id !== id);
    setStackedItems(nextItems);
    setFormError(null);

    // If the removed item was the last item for a selected PO, deselect that PO and unlock vendor if none remain
    if (targetItem?.poId) {
      const stillHasPoItems = nextItems.some((i) => i.poId === targetItem.poId);
      if (!stillHasPoItems) {
        const nextPoIds = selectedPoIds.filter((pid) => pid !== targetItem.poId);
        setSelectedPoIds(nextPoIds);
        if (nextPoIds.length === 0) {
          setSelectedVendor('');
        }
      }
    }
  };

  // Step 1: Save GRN into 'Pending Approval' for verification
  const handleConfirmSaveReceiving = async () => {
    if (submittingGrnRef.current || isSubmittingGrn) return;
    if (stackedItems.length === 0) return;

    const validation = validateGrnSubmission({
      selectedPoIds,
      stackedItems,
      orders,
      existingGrns: grnList,
      lockedVendorName: isVendorLocked ? lockedVendorName : selectedVendor,
    });

    if (!validation.valid) {
      const msg = validation.error || 'Unable to save receiving. Please check selected POs.';
      setFormError(msg);
      showToast(msg);
      return;
    }

    submittingGrnRef.current = true;
    setIsSubmittingGrn(true);
    setFormError(null);

    try {
      const linkedPoNumbers = Array.from(
        new Set(stackedItems.map((i) => i.poNumber).filter((p) => p !== 'EXTRA'))
      );
      const linkedPoIds = Array.from(
        new Set([
          ...selectedPoIds,
          ...stackedItems.map((i) => i.poId).filter((pid): pid is string => Boolean(pid)),
        ])
      );

      const matchedCustomer = partyList.find((p) => p.name === targetCustomerName);
      const tempGrnId = `grn-${Date.now()}`;
      const resolvedRcvNumber = rcvNumber.trim() || `RCV-${String(grnList.length + 1).padStart(3, '0')}`;

      let persistedPhotoUrl: string | undefined;
      if (receivingPhoto) {
        try {
          const uploadRes = await uploadAndPersistReceivingPhoto({
            receivingId: tempGrnId,
            rcvNumber: resolvedRcvNumber,
            pendingPhoto: receivingPhoto,
            uploadedBy: currentUser?.name || 'Admin',
            uploadedByRole: currentUser?.role || 'Staff',
          });
          persistedPhotoUrl = uploadRes.record.photoUrl;
        } catch {
          persistedPhotoUrl = receivingPhoto.previewDataUrl;
        }
      }

      const newGrn: GRNRecord = {
        id: tempGrnId,
        rcvNumber: resolvedRcvNumber,
        mode: receivingMode,
        vendorName:
          validation.resolvedVendorName || selectedVendor.trim() || 'Direct Vendor',
        targetCustomerId: receivingMode === 'Direct Shipment' ? matchedCustomer?.id : undefined,
        targetCustomerName:
          receivingMode === 'Direct Shipment' ? targetCustomerName.trim() || undefined : undefined,
        targetDeliveryAddress:
          receivingMode === 'Direct Shipment'
            ? targetDeliveryAddress.trim() || matchedCustomer?.address || undefined
            : undefined,
        receivingDate,
        challanNo: challanNo.trim(),
        deliveryPersonName: deliveryPersonName.trim() || undefined,
        deliveryPersonDetails: deliveryPersonDetails.trim() || undefined,
        receivingPhoto: receivingPhoto || undefined,
        receivingPhotoUrl: persistedPhotoUrl,
        remarks: remarks.trim(),
        linkedPoIds,
        linkedPoNumbers,
        items: stackedItems,
        totalUnitsOrdered: createTotals.totalOrdered,
        totalUnitsReceived: createTotals.totalReceived,
        subtotal: createTotals.subtotal,
        totalGst: createTotals.totalGst,
        totalAmount: createTotals.totalAmount,
        hasDiscrepancy: createTotals.hasDiscrepancy,
        status: 'Pending Approval',
        createdBy: currentUser?.name || 'Admin',
        createdByRole: currentUser?.role || 'Staff',
        createdAt: new Date().toISOString(),
      };

      let linkedSoNumber: string | undefined;
      if (receivingMode === 'Direct Shipment' && onAutoLinkSaleOrder) {
        const generatedSo = onAutoLinkSaleOrder(newGrn);
        if (generatedSo) {
          linkedSoNumber = generatedSo;
          newGrn.linkedSoNumber = generatedSo;
        }
      }

      saveGrnList([newGrn, ...grnList]);
      onLogAuditEvent?.({
        action: 'CREATED',
        moduleKey: 'purchase-receiving',
        moduleName: 'Purchase Receiving (GRN)',
        recordId: newGrn.id,
        recordReference: newGrn.rcvNumber,
        summary: `Recorded Goods Receipt ${newGrn.rcvNumber} (${newGrn.mode}) from ${newGrn.vendorName} for ${formatINR(newGrn.totalAmount)}`,
        snapshot: newGrn,
      });
      setSelectedPoIds([]);
      setStackedItems([]);
      setSelectedVendor('');
      setViewMode('list');
      showToast(
        receivingMode === 'Direct Shipment' && linkedSoNumber
          ? `Direct Shipment GRN ${newGrn.rcvNumber} recorded & auto-linked Sale Order ${linkedSoNumber} created (Warehouse stock unchanged).`
          : `Goods Receipt ${newGrn.rcvNumber} recorded in Pending Approval. Click "Approve & Reconcile PO" to sync PO and generate final bill.`
      );
    } catch (error) {
      submittingGrnRef.current = false;
      setIsSubmittingGrn(false);
      throw error;
    }
  };

  // Update line item quantities/rates inside the Verification / Approval modal prior to approval
  const handleUpdateVerificationItem = (
    itemId: string,
    field: 'receivedQuantity' | 'receivedRate',
    val: number
  ) => {
    if (!viewingGrn || viewingGrn.status !== 'Pending Approval') return;
    const safeVal = Math.max(0, isNaN(val) ? 0 : val);
    const updatedItems = viewingGrn.items.map((item) => {
      if (item.id !== itemId) return item;
      const nextQty = field === 'receivedQuantity' ? safeVal : item.receivedQuantity;
      const nextRate = field === 'receivedRate' ? safeVal : item.receivedRate;
      return {
        ...item,
        receivedQuantity: nextQty,
        receivedRate: nextRate,
        amount: calculateLineAmount(nextRate, nextQty, item.gstPercent),
      };
    });
    const nextTotals = computeGrnTotals(updatedItems);
    const updatedGrn: GRNRecord = {
      ...viewingGrn,
      items: updatedItems,
      totalUnitsOrdered: nextTotals.totalOrdered,
      totalUnitsReceived: nextTotals.totalReceived,
      subtotal: nextTotals.subtotal,
      totalGst: nextTotals.totalGst,
      totalAmount: nextTotals.totalAmount,
      hasDiscrepancy: nextTotals.hasDiscrepancy,
    };
    setViewingGrn(updatedGrn);
    saveGrnList(grnList.map((g) => (g.id === updatedGrn.id ? updatedGrn : g)));
  };

  // Step 2: Approval Hook -> Synchronize linked PO(s), close linked PO(s), and generate Final Vendor Bill
  const handleApproveAndReconcileGRN = (targetGrn: GRNRecord) => {
    if (targetGrn.status !== 'Pending Approval') return;
    if (approvingGrnRef.current === targetGrn.id) return;

    approvingGrnRef.current = targetGrn.id;
    setApprovingGrnId(targetGrn.id);

    try {
      const billNum = `BILL-${String(vendorBills.length + 1).padStart(3, '0')}`;
      const totals = computeGrnTotals(targetGrn.items);

      // 1. Reconcile linked Purchase Orders (line items, quantities, rates, taxes, totals, and status -> 'Closed')
      const reconciledOrders = reconcilePurchaseOrdersWithGRN(
        orders,
        targetGrn.linkedPoIds || [],
        targetGrn.items.map((item) => ({
          id: item.id,
          poId: item.poId,
          poNumber: item.poNumber,
          itemCode: item.itemCode,
          itemName: item.itemName,
          itemSize: item.itemSize,
          uom: item.uom,
          orderedQuantity: item.orderedQuantity,
          receivedQuantity: item.receivedQuantity,
          orderedRate: item.orderedRate,
          receivedRate: item.receivedRate,
          gstPercent: item.gstPercent,
        })),
        targetGrn.rcvNumber,
        billNum
      );
      onUpdateOrders(reconciledOrders);

      // 2. Generate Final Vendor Bill reflecting the reconciled totals
      const nowIso = new Date().toISOString();
      const newBill: VendorBillRecord = {
        id: `bill-${Date.now()}`,
        billNumber: billNum,
        grnId: targetGrn.id,
        rcvNumber: targetGrn.rcvNumber,
        vendorName: targetGrn.vendorName,
        billDate: targetGrn.receivingDate,
        linkedPoNumbers: targetGrn.linkedPoNumbers,
        subtotal: totals.subtotal,
        totalGst: totals.totalGst,
        grandTotal: totals.totalAmount,
        items: targetGrn.items,
        status: 'Generated',
        createdBy: currentUser?.name || 'Admin',
        createdByRole: currentUser?.role || 'Staff',
        createdAt: nowIso,
      };
      saveVendorBills([newBill, ...vendorBills]);
      if (onVendorBillGenerated) {
        onVendorBillGenerated(newBill);
      }

      // 3. Update GRN status to 'Pending Send a Bill' and link generated bill number
      const updatedGrn: GRNRecord = {
        ...targetGrn,
        totalUnitsOrdered: totals.totalOrdered,
        totalUnitsReceived: totals.totalReceived,
        subtotal: totals.subtotal,
        totalGst: totals.totalGst,
        totalAmount: totals.totalAmount,
        hasDiscrepancy: totals.hasDiscrepancy,
        status: 'Pending Send a Bill',
        generatedBillNumber: billNum,
        approvedBy: currentUser?.name || 'Admin',
        approvedAt: nowIso,
      };

      // 4. Sync Direct Shipment auto-linked Sale Order OR add Warehouse Stock for standard GRN
      let linkedSoNumber = updatedGrn.linkedSoNumber;
      if (updatedGrn.mode === 'Direct Shipment' && onAutoLinkSaleOrder) {
        const syncedSo = onAutoLinkSaleOrder(updatedGrn);
        if (syncedSo) {
          linkedSoNumber = syncedSo;
          updatedGrn.linkedSoNumber = syncedSo;
        }
      } else if (updatedGrn.mode === 'Warehouse' && onWarehouseStockReceived) {
        onWarehouseStockReceived(updatedGrn);
      }

      saveGrnList(grnList.map((g) => (g.id === updatedGrn.id ? updatedGrn : g)));
      onLogAuditEvent?.({
        action: 'APPROVED',
        moduleKey: 'purchase-receiving',
        moduleName: 'Purchase Receiving (GRN)',
        recordId: updatedGrn.id,
        recordReference: updatedGrn.rcvNumber,
        summary: `Approved GRN ${updatedGrn.rcvNumber}, reconciled PO(s) ${updatedGrn.linkedPoNumbers.join(', ') || 'Direct'}, and generated Vendor Bill ${billNum} (${formatINR(totals.totalAmount)})`,
        snapshot: { grn: updatedGrn, bill: newBill },
      });

      if (viewingGrn && viewingGrn.id === updatedGrn.id) {
        setViewingGrn(updatedGrn);
      }

      showToast(
        updatedGrn.mode === 'Direct Shipment' && linkedSoNumber
          ? `GRN ${targetGrn.rcvNumber} approved! Linked PO(s) updated & Closed, Auto-linked Sale Order ${linkedSoNumber} synced, & Vendor Bill ${billNum} (${formatINR(totals.totalAmount)}) generated.`
          : `GRN ${targetGrn.rcvNumber} approved! Linked PO(s) reconciled & Closed, and Final Vendor Bill ${billNum} (${formatINR(totals.totalAmount)}) generated.`
      );
    } finally {
      approvingGrnRef.current = null;
      setApprovingGrnId(null);
    }
  };

  const renderDiscrepancyBadge = (item: GRNLineItem) => {
    if (item.poNumber === 'EXTRA') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          + Extra Material
        </span>
      );
    }
    const qtyDiff = item.receivedQuantity - item.orderedQuantity;
    const rateDiff = Number((item.receivedRate - item.orderedRate).toFixed(2));

    if (qtyDiff === 0 && rateDiff === 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200">
          Exact Match
        </span>
      );
    }

    return (
      <div className="flex flex-col items-center gap-0.5">
        {qtyDiff !== 0 && (
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
              qtyDiff > 0
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {qtyDiff > 0 ? `+${qtyDiff} Over-Qty` : `${qtyDiff} Short`}
          </span>
        )}
        {rateDiff !== 0 && (
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            Rate {rateDiff > 0 ? `+₹${rateDiff}` : `-₹${Math.abs(rateDiff)}`}
          </span>
        )}
      </div>
    );
  };

  // SCREEN 2: Create Goods Receiving (GRN)
  if (viewMode === 'create') {
    return (
      <div className="space-y-5 pb-8">
        {/* Back link & Title */}
        <div>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 font-medium mb-2 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Receiving List</span>
          </button>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Create Goods Receiving (GRN)
          </h1>
        </div>

        <hr className="border-[#e2e8f0]" />

        {/* 1. Receiving Type & Details Card */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-xs space-y-5">
          <h2 className="text-sm font-bold text-slate-900">
            1. Receiving Type & Details
          </h2>

          {/* Receiving Type / Mode */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-2">
              Receiving Type / Mode
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Mode 1: Warehouse Receiving (Standard) */}
              <button
                type="button"
                onClick={() => setReceivingMode('Warehouse')}
                className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  receivingMode === 'Warehouse'
                    ? 'border-[#115e38] bg-[#f2f9f5] ring-1 ring-[#115e38]'
                    : 'border-[#e2e8f0] bg-white hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    receivingMode === 'Warehouse'
                      ? 'bg-[#115e38] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Warehouse className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Warehouse Receiving (Standard)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    Goods arrive at your warehouse/godown and add to on-hand inventory stock.
                  </div>
                </div>
              </button>

              {/* Mode 2: Direct Shipment (Party-to-Party) */}
              <button
                type="button"
                onClick={() => setReceivingMode('Direct Shipment')}
                className={`flex items-start gap-3.5 p-4 rounded-xl border text-left transition-all cursor-pointer ${
                  receivingMode === 'Direct Shipment'
                    ? 'border-[#115e38] bg-[#f2f9f5] ring-1 ring-[#115e38]'
                    : 'border-[#e2e8f0] bg-white hover:border-slate-300'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    receivingMode === 'Direct Shipment'
                      ? 'bg-[#115e38] text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    Direct Shipment (Party-to-Party)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    Vendor ships directly to target party. Auto-creates a linked Sale Order (SO) without changing warehouse stock.
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* 3-Column Row: Receiving / GRN Number, Vendor / Party Name, Receiving Date */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Receiving / GRN Number
              </label>
              <input
                type="text"
                value={rcvNumber}
                onChange={(e) => setRcvNumber(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Vendor / Party Name
                </label>
                {isVendorLocked && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#115e38] bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                    <Lock className="w-2.5 h-2.5" />
                    <span>Locked to PO vendor</span>
                  </span>
                )}
              </div>
              <div className="relative">
                <select
                  aria-label="Vendor / Party Name"
                  value={isVendorLocked ? lockedVendorName : selectedVendor}
                  disabled={isVendorLocked}
                  onChange={(e) => {
                    if (isVendorLocked) return;
                    setSelectedVendor(e.target.value);
                    setFormError(null);
                  }}
                  className={`w-full px-3.5 py-2.5 text-xs border rounded-xl appearance-none pr-9 focus:outline-none focus:ring-1 focus:ring-[#115e38] ${
                    isVendorLocked
                      ? 'bg-emerald-50/50 border-emerald-200 text-slate-900 font-semibold cursor-not-allowed'
                      : 'bg-white border-[#e2e8f0] text-slate-700 cursor-pointer'
                  }`}
                >
                  <option value="">Auto-filled on PO select or pick vendor...</option>
                  {vendorDropdownOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {isVendorLocked ? (
                  <Lock className="w-3.5 h-3.5 text-[#115e38] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                ) : (
                  <ChevronsUpDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Receiving Date
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={receivingDate}
                  onChange={(e) => setReceivingDate(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
                <Calendar className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* 2-Column Row: Challan / Vehicle No, Remarks / Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Challan / Vehicle No (Optional)
              </label>
              <input
                type="text"
                value={challanNo}
                onChange={(e) => setChallanNo(e.target.value)}
                placeholder="e.g. DC-9841 / MH-04-1234"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Remarks / Notes (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Received in Godown A in good condition"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>
          </div>

          {/* Delivery Person Name & Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Delivery Person Name (Optional)
              </label>
              <input
                type="text"
                value={deliveryPersonName}
                onChange={(e) => setDeliveryPersonName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
                Delivery Person Phone / Details (Optional)
              </label>
              <input
                type="text"
                value={deliveryPersonDetails}
                onChange={(e) => setDeliveryPersonDetails(e.target.value)}
                placeholder="e.g. 9829012345 / Driver license no"
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
            </div>
          </div>

          {/* Mandatory Receiving Photo Capture / Upload (Warehouse Receiving) */}
          {receivingMode === 'Warehouse' && (
            <div className="pt-2">
              <ReceivingPhotoCapture
                photo={receivingPhoto}
                onChange={setReceivingPhoto}
                onOpenFullPreview={(url, meta) => setLightboxState({ url, meta })}
                rcvNumber={rcvNumber}
                challanNo={challanNo}
                deliveryPersonName={deliveryPersonName}
                uploadedBy={currentUser?.name || 'Admin'}
                disabled={isSubmittingGrn}
              />
            </div>
          )}

          {/* Direct Shipment Target Customer / Delivery Address */}
          {receivingMode === 'Direct Shipment' && (
            <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
              <div className="text-xs font-bold text-blue-950 flex items-center gap-2">
                <Truck className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  Direct Shipment Target Party (Auto-creates linked Sale Order without modifying Warehouse Stock)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="grn-target-customer"
                    className="block text-[11px] font-semibold text-blue-950 mb-1.5"
                  >
                    Target Customer / Recipient Party
                  </label>
                  <select
                    id="grn-target-customer"
                    value={targetCustomerName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTargetCustomerName(val);
                      const party = partyList.find((p) => p.name === val);
                      if (party?.address) {
                        setTargetDeliveryAddress(party.address);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 text-xs bg-white border border-blue-200 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="">Select recipient customer...</option>
                    {partyList.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({p.code} · {p.partyType})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="grn-target-address"
                    className="block text-[11px] font-semibold text-blue-950 mb-1.5"
                  >
                    Direct Delivery Address
                  </label>
                  <input
                    id="grn-target-address"
                    type="text"
                    value={targetDeliveryAddress}
                    onChange={(e) => setTargetDeliveryAddress(e.target.value)}
                    placeholder="Auto-filled from selected customer or enter site address..."
                    className="w-full px-3.5 py-2.5 text-xs bg-white border border-blue-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Inline Validation Error Banner */}
        {formError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span className="font-medium">{formError}</span>
            </div>
            <button
              type="button"
              onClick={() => setFormError(null)}
              className="text-red-500 hover:text-red-700 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 2. Search & Select Purchase Orders (PO) Card */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-xs space-y-3 relative">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                2. Search & Select Purchase Orders (PO)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isVendorLocked
                  ? `Showing only open, unreceived POs for locked vendor "${lockedVendorName}". Remove all selected POs to switch vendor.`
                  : 'Search and pick one or more open POs from a single vendor. Each PO can only be received once.'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 shrink-0">
              {selectedPoIds.length} POs selected
            </span>
          </div>

          {/* Selected PO Pills */}
          {selectedPoIds.length > 0 && (
            <div className="relative z-20 flex items-center gap-2 flex-wrap pt-1">
              {selectedPoIds.map((poId) => {
                const poObj = orders.find((o) => o.id === poId);
                if (!poObj) return null;
                return (
                  <span
                    key={poId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-[#115e38] border border-emerald-200"
                  >
                    <span className="font-mono">{poObj.poNumber}</span>
                    <span className="text-slate-500 font-normal">({poObj.vendorName})</span>
                    <button
                      type="button"
                      aria-label={`Remove ${poObj.poNumber}`}
                      onClick={() => handleRemoveSelectedPO(poId)}
                      className="text-slate-400 hover:text-red-600 ml-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}

          {/* PO Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={poSearchQuery}
              onFocus={() => setShowPoDropdown(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowPoDropdown(false);
              }}
              onChange={(e) => {
                setPoSearchQuery(e.target.value);
                setShowPoDropdown(true);
              }}
              placeholder={
                isVendorLocked
                  ? `Search open POs for ${lockedVendorName}...`
                  : 'Type PO number (e.g. PO-101) or vendor name to search and add...'
              }
              className="w-full pl-10 pr-9 py-2.5 text-xs bg-white border border-[#e2e8f0] rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
            />
            {showPoDropdown && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowPoDropdown(false)}
                />
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {matchingPOs.length > 0 ? (
                    matchingPOs.map((po) => (
                      <div
                        key={po.id}
                        onClick={() => handleSelectPO(po)}
                        className="p-3 hover:bg-emerald-50/50 cursor-pointer flex items-center justify-between text-xs transition-colors"
                      >
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-2">
                            <span className="font-mono text-[#115e38]">{po.poNumber}</span>
                            <span>· {po.vendorName}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                              {po.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Date: {po.purchaseDate} · {po.items.length} items · Total: {formatINR(po.grandTotal)}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#115e38] flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Stack PO
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 text-center text-xs text-slate-400">
                      {isVendorLocked
                        ? `No other open, unreceived Purchase Orders available for ${lockedVendorName}.`
                        : 'No matching open, unreceived Purchase Orders available to stack.'}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* 3. Stacked Receiving Items List */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                3. Stacked Receiving Items List
              </h2>
              <p className="text-[11px] text-slate-500">
                Over-quantities are accepted. Accepting any quantity closes the item with zero remaining pending balance.
              </p>
            </div>

            <div className="flex items-center gap-3 flex-wrap text-xs">
              <div className="text-slate-600 flex items-center gap-2">
                <span>
                  Total Items: <strong className="font-mono text-slate-900">{createTotals.totalItems}</strong>
                </span>
                <span>·</span>
                <span>
                  Pending: <strong className="font-mono text-slate-900">{createTotals.totalOrdered}</strong>
                </span>
                <span>·</span>
                <span>
                  Receiving Now:{' '}
                  <strong className="font-mono text-[#115e38]">{createTotals.totalReceived}</strong>
                </span>
                <span>·</span>
                <span>
                  Remaining Balance:{' '}
                  <strong className="font-mono text-[#115e38]">0</strong>
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowExtraItemModal(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#115e38]/40 text-[#115e38] hover:bg-emerald-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Extra Item</span>
              </button>
            </div>
          </div>

          {stackedItems.length === 0 ? (
            <div className="bg-white border border-dashed border-slate-300 rounded-2xl py-14 px-4 text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-[#115e38] mx-auto flex items-center justify-center">
                <ArrowDown className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">No items added yet</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  Select one or more Purchase Orders (POs) above, or add unlinked extra materials directly using Add Extra Item.
                </p>
              </div>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowExtraItemModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Extra Item</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                      <th className="py-2.5 px-4 w-24">PO Ref</th>
                      <th className="py-2.5 px-4">Item Code & Name</th>
                      <th className="py-2.5 px-3 w-20">UOM</th>
                      <th className="py-2.5 px-3 w-28 text-center">Ordered Quantity</th>
                      <th className="py-2.5 px-3 w-36 text-center bg-emerald-50/60 text-[#115e38]">
                        Received Quantity
                      </th>
                      <th className="py-2.5 px-3 w-28 text-right">Ordered Rate</th>
                      <th className="py-2.5 px-3 w-36 text-right bg-emerald-50/60 text-[#115e38]">
                        Received Rate
                      </th>
                      <th className="py-2.5 px-3 w-32 text-center">Variance</th>
                      <th className="py-2.5 px-4 w-28 text-right">Amount</th>
                      <th className="py-2.5 px-3 w-16 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {stackedItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-mono font-semibold text-[#115e38]">
                          {item.poNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{item.itemName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {item.itemCode} · {item.itemSize}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{item.uom}</td>
                        <td className="py-3 px-3 text-center font-mono text-slate-700">
                          {item.orderedQuantity}
                        </td>
                        <td className="py-3 px-3 text-center bg-emerald-50/20">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.receivedQuantity}
                            onChange={(e) =>
                              handleUpdateReceivedQuantity(item.id, parseFloat(e.target.value))
                            }
                            className="w-24 px-2 py-1 text-center font-mono font-bold text-[#115e38] bg-white border border-[#115e38] rounded-lg focus:outline-none"
                          />
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-slate-600">
                          {formatINR(item.orderedRate)}
                        </td>
                        <td className="py-3 px-3 text-right bg-emerald-50/20">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.receivedRate}
                            onChange={(e) =>
                              handleUpdateReceivedRate(item.id, parseFloat(e.target.value))
                            }
                            className="w-24 px-2 py-1 text-right font-mono font-semibold text-[#115e38] bg-white border border-[#115e38] rounded-lg focus:outline-none"
                          />
                        </td>
                        <td className="py-3 px-3 text-center">
                          {renderDiscrepancyBadge(item)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                          {formatINR(item.amount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveStackedItem(item.id)}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Summary & Action Bar Card */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-wrap text-xs text-slate-600">
            <div>
              Mode: <strong className="text-slate-900">{receivingMode}</strong>
            </div>
            <div>
              Stacked POs: <strong className="font-mono text-slate-900">{selectedPoIds.length}</strong>
            </div>
            <div>
              Total Items: <strong className="font-mono text-slate-900">{createTotals.totalItems}</strong>
            </div>
            <div>
              Total Units Received:{' '}
              <strong className="font-mono text-[#115e38]">{createTotals.totalReceived}</strong>
            </div>
            <div>
              Total:{' '}
              <strong className="font-mono text-[#115e38] text-sm">
                {formatINR(createTotals.totalAmount)}
              </strong>
            </div>
          </div>

          <div className="flex items-center gap-2.5 self-end sm:self-auto">
            <button
              type="button"
              disabled={isSubmittingGrn}
              onClick={() => {
                submittingGrnRef.current = false;
                setIsSubmittingGrn(false);
                setFormError(null);
                setViewMode('list');
              }}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={stackedItems.length === 0 || isSubmittingGrn}
              onClick={handleConfirmSaveReceiving}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                stackedItems.length > 0 && !isSubmittingGrn
                  ? 'bg-[#115e38] hover:bg-[#0d4a2c] text-white cursor-pointer shadow-xs'
                  : 'bg-[#115e38]/50 text-white/90 cursor-not-allowed'
              }`}
            >
              <PackageCheck className="w-4 h-4" />
              <span>{isSubmittingGrn ? 'Saving...' : 'Confirm & Save Receiving'}</span>
            </button>
          </div>
        </div>

        {/* Extra Item Modal */}
        {showExtraItemModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="p-4 border-b border-[#e2e8f0] flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Add Extra Material / Item</h3>
                <button
                  type="button"
                  onClick={() => setShowExtraItemModal(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={extraItemSearch}
                    onChange={(e) => setExtraItemSearch(e.target.value)}
                    placeholder="Search item by name, code, or size..."
                    className="w-full pl-9 pr-4 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:bg-white"
                  />
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                  {itemsList
                    .filter((item) => {
                      const q = extraItemSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        item.name.toLowerCase().includes(q) ||
                        item.code.toLowerCase().includes(q) ||
                        item.size.toLowerCase().includes(q)
                      );
                    })
                    .map((item) => (
                      <div
                        key={item.id}
                        onClick={() => handleAddExtraItem(item)}
                        className="p-2.5 hover:bg-emerald-50/50 cursor-pointer flex items-center justify-between text-xs rounded-lg"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{item.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {item.code} · Size: {item.size} · UoM: {item.uom}
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-[#115e38] flex items-center gap-1">
                          <Plus className="w-3.5 h-3.5" /> Add
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // SCREEN 1: Purchase Receiving Directory & Verification
  return (
    <div className="space-y-5">
      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
          Purchase Receiving
        </h1>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => showToast('Receiving records synchronized.')}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-slate-600" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onNavigateToPO}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-slate-600" />
            <span>View Purchase Orders (PO)</span>
          </button>

          {(!currentUser || canAccessModule(currentUser, 'sale-orders')) && (
            <button
              type="button"
              onClick={onNavigateToSO}
              className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-slate-600" />
              <span>View Sale Orders (SO)</span>
            </button>
          )}

          {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.add')) && (
            <button
              type="button"
              onClick={handleOpenCreateReceiving}
              className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Receiving</span>
            </button>
          )}
        </div>
      </div>

      <hr className="border-[#e2e8f0]" />

      {/* Filter Tabs (Single Horizontal Slidebar Matching Purchase Orders Format) & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        {/* Horizontal Single-Line Scrollable Card-Shaped Tabs */}
        <div
          role="tablist"
          aria-label="Purchase Receiving groups"
          className="flex items-center gap-2 flex-nowrap overflow-x-auto scroll-smooth pb-1 lg:pb-0 min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'Available POs'}
            onClick={() => setActiveTab('Available POs')}
            className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'Available POs'
                ? 'bg-[#115e38] text-white border border-[#115e38] font-semibold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
            }`}
          >
            Available POs to Receive ({availablePOs.length})
          </button>

          {(!currentUser || hasPermission(currentUser, 'purchase_receiving.approval.view')) && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'Pending Approvals'}
              onClick={() => setActiveTab('Pending Approvals')}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                activeTab === 'Pending Approvals'
                  ? 'bg-[#115e38] text-white border border-[#115e38] font-semibold shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
              }`}
            >
              Pending Approvals ({pendingApprovalGrns})
            </button>
          )}

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'Total GRNs'}
            onClick={() => setActiveTab('Total GRNs')}
            className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'Total GRNs'
                ? 'bg-[#115e38] text-white border border-[#115e38] font-semibold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
            }`}
          >
            Total Goods Receipts (GRN) ({grnList.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'Pending Send a Bill'}
            onClick={() => setActiveTab('Pending Send a Bill')}
            className={`px-3 py-1.5 rounded-lg text-xs transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'Pending Send a Bill'
                ? 'bg-[#115e38] text-white border border-[#115e38] font-semibold shadow-xs'
                : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 font-medium shadow-2xs'
            }`}
          >
            Pending Send a Bill ({pendingBillGrns})
          </button>
        </div>

        {/* Search input matching Purchase Orders */}
        <div className="relative w-full lg:w-80 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by RCV no, PO no, bill no, vendor..."
            className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-[#e2e8f0] rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Tab Content Area */}
      {activeTab === 'Available POs' ? (
        filteredAvailablePOs.length === 0 ? (
          <div className="bg-white border border-[#e2e8f0] rounded-xl py-16 px-4 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-xl bg-slate-50 text-slate-400 mx-auto flex items-center justify-center">
              <ClipboardCheck className="w-7 h-7 stroke-[1.5]" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              No Purchase Orders currently open for receiving
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Create or approve a Purchase Order first, or record a direct Goods Receipt.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {(!currentUser || canAccessModule(currentUser, 'purchase-orders')) && (
                <button
                  type="button"
                  onClick={onNavigateToPO}
                  className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all shadow-2xs cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-slate-600" />
                  <span>View Purchase Orders</span>
                </button>
              )}
              {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.add')) && (
                <button
                  type="button"
                  onClick={handleOpenCreateReceiving}
                  className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Receiving</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto w-full">
              <table className="w-full min-w-[780px] text-xs text-left">
                <thead>
                  <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">PO Number</th>
                    <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">Vendor / Supplier</th>
                    <th className="py-2.5 px-4 sm:px-5 w-28 whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-4 sm:px-5 w-24 whitespace-nowrap">Items</th>
                    <th className="py-2.5 px-4 sm:px-5 w-32 text-right whitespace-nowrap">Grand Total</th>
                    <th className="py-2.5 px-4 sm:px-5 w-44 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 sm:px-5 w-40 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAvailablePOs.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-5 font-mono font-bold text-slate-900">
                        {po.poNumber}
                      </td>
                      <td className="py-3 px-5 font-semibold text-slate-900">
                        {po.vendorName}
                      </td>
                      <td className="py-3 px-5 text-slate-500">{po.purchaseDate}</td>
                      <td className="py-3 px-5 text-slate-600">
                        {po.items.length} {po.items.length === 1 ? 'item' : 'items'}
                      </td>
                      <td className="py-3 px-5 text-right font-mono font-bold text-slate-900">
                        {formatINR(po.grandTotal)}
                      </td>
                      <td className="py-3 px-5">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-200">
                          {po.status}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-center whitespace-nowrap">
                        {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.add')) ? (
                          <button
                            type="button"
                            onClick={() => handleOpenCreateReceivingForPO(po)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shadow-xs"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>Receive PO</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">View only</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredGrns.length === 0 ? (
        <div className="bg-white border border-[#e2e8f0] rounded-xl py-16 px-4 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-50 text-slate-400 mx-auto flex items-center justify-center">
            <ClipboardCheck className="w-7 h-7 stroke-[1.5]" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {activeTab === 'Pending Approvals'
              ? 'No Goods Receipts pending approval'
              : activeTab === 'Pending Send a Bill'
              ? 'No Goods Receipts pending bill dispatch'
              : 'No Goods Receipts created yet'}
          </h3>
          {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.add')) && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleOpenCreateReceiving}
                className="inline-flex items-center gap-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Receiving</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[880px] text-xs text-left">
              <thead>
                <tr className="border-b border-[#e2e8f0] bg-slate-50/70 text-slate-500 font-semibold text-[11px]">
                  <th className="py-2.5 px-4 sm:px-5 whitespace-nowrap">RCV Number</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Vendor / Party</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Linked POs</th>
                  <th className="py-2.5 px-4 text-center whitespace-nowrap">Ordered vs Received</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Reconciled Total</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status / Bill</th>
                  <th className="py-2.5 px-4 sm:px-5 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGrns.map((grn) => {
                  const isPendingApproval = grn.status === 'Pending Approval';
                  const linkedBill = vendorBills.find(
                    (b) => b.grnId === grn.id || b.billNumber === grn.generatedBillNumber
                  );
                  return (
                    <tr key={grn.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5 font-mono font-bold text-slate-900">
                        <div>{grn.rcvNumber}</div>
                        <div className="text-[10px] font-sans font-normal text-slate-400">
                          {grn.mode} · By {grn.createdBy || 'System'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{grn.receivingDate}</div>
                        {grn.createdAt && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            {formatAttributionTimestamp(grn.createdAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {grn.vendorName}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#115e38] font-semibold">
                        {grn.linkedPoNumbers.length > 0
                          ? grn.linkedPoNumbers.join(', ')
                          : 'Direct'}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <span className="text-slate-500">{grn.totalUnitsOrdered ?? 0}</span>
                        <span className="mx-1 text-slate-400">→</span>
                        <span className="font-bold text-[#115e38]">{grn.totalUnitsReceived}</span>
                        {grn.hasDiscrepancy && (
                          <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-sans font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                            Variance
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatINR(grn.totalAmount)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              isPendingApproval
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-emerald-50 text-[#115e38] border-emerald-200'
                            }`}
                          >
                            {grn.status}
                          </span>
                          {grn.generatedBillNumber && (
                            <span className="text-[10px] font-mono font-semibold text-[#115e38]">
                              Bill: {grn.generatedBillNumber}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 justify-center">
                          <button
                            type="button"
                            onClick={() => setViewingGrn(grn)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#115e38] text-[#115e38] hover:bg-emerald-50/60 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>
                              {isPendingApproval && (!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.edit'))
                                ? 'Verify & Edit'
                                : 'View'}
                            </span>
                          </button>

                          {isPendingApproval && (!currentUser || hasPermission(currentUser, 'purchase_receiving.approval.approve')) && (
                            <button
                              type="button"
                              disabled={approvingGrnId === grn.id}
                              onClick={() => handleApproveAndReconcileGRN(grn)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-[11px] font-semibold cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>
                                {approvingGrnId === grn.id
                                  ? 'Approving...'
                                  : 'Approve & Reconcile PO'}
                              </span>
                            </button>
                          )}

                          {linkedBill && (
                            <button
                              type="button"
                              onClick={() => setViewingBill(linkedBill)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-200 text-[#115e38] hover:bg-emerald-100 rounded-lg text-[11px] font-semibold cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>View Final Bill</span>
                            </button>
                          )}

                          {canDeleteGRN && onDeleteGRN && (!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.delete')) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTargetGrn(grn)}
                              aria-label={`Delete ${grn.rcvNumber}`}
                              title={`Delete ${grn.rcvNumber} & cascade cleanup`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 hover:border-rose-300 rounded-lg text-[11px] font-semibold cursor-pointer shadow-2xs"
                            >
                              <Trash2 className="w-3 h-3" />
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
        </div>
      )}

      {/* GRN Verification & Approval Modal */}
      {viewingGrn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl max-w-5xl w-full overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 border-b border-[#e2e8f0] flex items-center justify-between bg-slate-50/70">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono font-bold bg-[#115e38] text-white px-2 py-0.5 rounded">
                    {viewingGrn.rcvNumber}
                  </span>
                  <span className="text-xs text-slate-500">
                    Date: {viewingGrn.receivingDate} · Mode: {viewingGrn.mode}
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      viewingGrn.status === 'Pending Approval'
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-emerald-50 text-[#115e38] border-emerald-200'
                    }`}
                  >
                    {viewingGrn.status}
                  </span>
                  {viewingGrn.generatedBillNumber && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white border border-slate-300 text-slate-800">
                      Final Bill: {viewingGrn.generatedBillNumber}
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  {viewingGrn.vendorName}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {viewingGrn.status === 'Pending Approval'
                    ? 'Verify received quantities & rates (over-quantities allowed). Approving automatically reconciles linked Purchase Order(s) and generates the final vendor bill.'
                    : 'Reconciled Goods Receipt & Purchase Order synchronized.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingGrn(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {viewingGrn.hasDiscrepancy && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>Quantity / Rate Discrepancy Detected:</strong> Received quantities or rates differ from original PO. Approving this GRN will automatically update the linked Purchase Order line items, subtotal, and GST to match the exact received values.
                    </span>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full min-w-[680px] text-xs text-left">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 font-semibold">
                      <th className="py-2.5 px-4">PO Ref</th>
                      <th className="py-2.5 px-4">Item Code & Name</th>
                      <th className="py-2.5 px-3">UOM</th>
                      <th className="py-2.5 px-3 text-center">Ordered Quantity</th>
                      <th className="py-2.5 px-3 text-center bg-emerald-50/70 text-[#115e38]">
                        Received Quantity
                      </th>
                      <th className="py-2.5 px-3 text-right">Ordered Rate</th>
                      <th className="py-2.5 px-3 text-right bg-emerald-50/70 text-[#115e38]">
                        Received Rate
                      </th>
                      <th className="py-2.5 px-3 text-center">Variance</th>
                      <th className="py-2.5 px-4 text-right">Reconciled Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {viewingGrn.items.map((item) => {
                      const canEdit =
                        viewingGrn.status === 'Pending Approval' &&
                        (!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.edit'));
                      return (
                        <tr key={item.id}>
                          <td className="py-2.5 px-4 font-mono font-semibold text-[#115e38]">
                            {item.poNumber}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-slate-900">{item.itemName}</div>
                            <div className="text-[11px] text-slate-400 font-mono">
                              {item.itemCode} · {item.itemSize}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">{item.uom}</td>
                          <td className="py-2.5 px-3 text-center font-mono">
                            {item.orderedQuantity}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-[#115e38] bg-emerald-50/30">
                            {canEdit ? (
                              <input
                                type="number"
                                min="0"
                                value={item.receivedQuantity}
                                onChange={(e) =>
                                  handleUpdateVerificationItem(
                                    item.id,
                                    'receivedQuantity',
                                    parseFloat(e.target.value)
                                  )
                                }
                                className="w-20 px-2 py-1 text-center font-mono font-bold text-[#115e38] bg-white border border-[#115e38] rounded-lg"
                              />
                            ) : (
                              item.receivedQuantity
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            {formatINR(item.orderedRate)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#115e38] bg-emerald-50/30">
                            {canEdit ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={item.receivedRate}
                                onChange={(e) =>
                                  handleUpdateVerificationItem(
                                    item.id,
                                    'receivedRate',
                                    parseFloat(e.target.value)
                                  )
                                }
                                className="w-24 px-2 py-1 text-right font-mono font-semibold text-[#115e38] bg-white border border-[#115e38] rounded-lg"
                              />
                            ) : (
                              formatINR(item.receivedRate)
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {renderDiscrepancyBadge(item)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                            {formatINR(item.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals Summary */}
              <div className="flex justify-end pt-2">
                <div className="w-72 space-y-1.5 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                  <div className="flex justify-between text-slate-600">
                    <span>Reconciled Subtotal:</span>
                    <span className="font-mono font-semibold">
                      {formatINR(viewingGrn.subtotal ?? viewingGrn.totalAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Reconciled GST:</span>
                    <span className="font-mono font-semibold">
                      {formatINR(viewingGrn.totalGst ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 text-sm pt-2 border-t border-slate-200">
                    <span>Final Reconciled Total:</span>
                    <span className="font-mono text-[#115e38]">
                      {formatINR(viewingGrn.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-[#e2e8f0] flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700">
                Ordered: <span className="font-mono">{viewingGrn.totalUnitsOrdered ?? 0}</span> ·
                Received:{' '}
                <span className="font-mono text-[#115e38]">{viewingGrn.totalUnitsReceived}</span> ·
                Reconciled Total:{' '}
                <span className="font-mono text-[#115e38]">{formatINR(viewingGrn.totalAmount)}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setViewingGrn(null)}
                  className="px-4 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Close
                </button>
                {viewingGrn.status === 'Pending Approval' &&
                  (!currentUser || hasPermission(currentUser, 'purchase_receiving.approval.approve')) && (
                  <button
                    type="button"
                    disabled={approvingGrnId === viewingGrn.id}
                    onClick={() => handleApproveAndReconcileGRN(viewingGrn)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold cursor-pointer shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {approvingGrnId === viewingGrn.id
                        ? 'Approving...'
                        : 'Approve, Sync PO & Generate Final Bill'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Final Vendor Bill Modal */}
      {viewingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-5 border-b border-[#e2e8f0] flex items-center justify-between bg-emerald-50/40">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold bg-[#115e38] text-white px-2.5 py-0.5 rounded">
                    {viewingBill.billNumber}
                  </span>
                  <span className="text-xs text-slate-600 font-medium">
                    GRN: {viewingBill.rcvNumber} · PO(s):{' '}
                    {viewingBill.linkedPoNumbers.join(', ') || 'Direct'}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 mt-1">
                  Final Vendor Purchase Bill — {viewingBill.vendorName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Generated automatically from post-receiving PO reconciliation on {viewingBill.billDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full min-w-[560px] text-xs text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Item</th>
                    <th className="py-2.5 px-3 text-center">Billed Qty</th>
                    <th className="py-2.5 px-3 text-right">Billed Rate</th>
                    <th className="py-2.5 px-3 text-right">GST</th>
                    <th className="py-2.5 px-4 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {viewingBill.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 px-4">
                        <div className="font-bold text-slate-900">{item.itemName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {item.itemCode} · {item.uom}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono font-bold text-[#115e38]">
                        {item.receivedQuantity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">
                        {formatINR(item.receivedRate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                        {item.gstPercent}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                        {formatINR(item.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-slate-200">
                <div className="text-[11px] text-slate-600">
                  <div>
                    Created by:{' '}
                    <strong className="text-slate-900">
                      {viewingBill.createdBy || currentUser?.name || 'Admin'}
                    </strong>
                  </div>
                  {viewingBill.createdAt && (
                    <div className="text-[10px] text-slate-400 font-mono">
                      {formatAttributionTimestamp(viewingBill.createdAt)}
                    </div>
                  )}
                </div>
                <div className="w-full sm:w-64 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Reconciled Subtotal:</span>
                    <span className="font-mono tabular-nums">{formatINR(viewingBill.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total GST:</span>
                    <span className="font-mono tabular-nums">{formatINR(viewingBill.totalGst)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 text-sm pt-2 border-t border-slate-200">
                    <span>Final Bill Payable:</span>
                    <span className="font-mono tabular-nums text-[#115e38]">
                      {formatINR(viewingBill.grandTotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-[#e2e8f0] flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="text-[11px] text-slate-500">
                Created by:{' '}
                <strong className="text-slate-800">
                  {viewingBill.createdBy || currentUser?.name || 'Admin'}
                </strong>
              </div>
              <div className="flex items-center gap-2">
                {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.download')) && (
                  <button
                    type="button"
                    onClick={() => downloadVendorBillPdf(viewingBill, currentUser?.name || 'Admin', activeCompany)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                )}
                {(!currentUser || hasPermission(currentUser, 'purchase_receiving.grn.print')) && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Print Final Bill
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewingBill(null)}
                  className="px-4 py-2 bg-[#115e38] text-white rounded-xl text-xs font-semibold hover:bg-[#0d4a2c] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Admin GRN Delete & Cascade Cleanup Confirmation Modal */}
      {deleteTargetGrn && canDeleteGRN && onDeleteGRN && (() => {
        const preview = onPreviewDeleteGRN ? onPreviewDeleteGRN(deleteTargetGrn.id) : null;
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-grn-cascade-title"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[1px]"
          >
            <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-rose-50/60">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 id="delete-grn-cascade-title" className="text-sm font-bold text-slate-900">
                      Delete GRN {deleteTargetGrn.rcvNumber} &amp; Cascade Cleanup
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {deleteTargetGrn.vendorName} · {formatINR(deleteTargetGrn.totalAmount)} ({deleteTargetGrn.mode})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTargetGrn(null)}
                  aria-label="Close delete GRN modal"
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">Stock Reversed</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5">
                      {preview ? `${preview.totalReversedUnits} unit(s)` : '0 unit(s)'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">Vendor Bills Removed</div>
                    <div className="font-mono font-bold text-rose-700 mt-0.5">
                      {preview && preview.removedVendorBillNumbers.length > 0
                        ? preview.removedVendorBillNumbers.join(', ')
                        : 'None'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">Payments Reversed</div>
                    <div className="font-mono font-bold text-rose-700 mt-0.5">
                      {preview
                        ? `${preview.removedPaymentIds.length} (${formatINR(preview.reversedPaymentTotal)})`
                        : '0 (₹0.00)'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[10px] font-semibold uppercase text-slate-400">Linked POs Reopened</div>
                    <div className="font-mono font-bold text-[#115e38] mt-0.5">
                      {preview && preview.reopenedPoNumbers.length > 0
                        ? preview.reopenedPoNumbers.join(', ')
                        : 'None'}
                    </div>
                  </div>
                </div>

                {preview && preview.reversedInventoryBySku.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-amber-800">
                      Warehouse Inventory Impact
                    </div>
                    {preview.reversedInventoryBySku.map((sku) => (
                      <div key={sku.itemCode} className="flex items-center justify-between font-mono text-[11px] text-amber-950">
                        <span>{sku.itemCode} · {sku.itemName}</span>
                        <span className="font-bold text-rose-700">
                          {sku.netStockDelta > 0 ? `+${sku.netStockDelta}` : sku.netStockDelta} {sku.uom}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-slate-500">
                  Admin deletion and full record snapshot will be permanently archived in the immutable Audit Trail.
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTargetGrn(null)}
                  className="px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const idToDel = deleteTargetGrn.id;
                    setDeleteTargetGrn(null);
                    if (viewingGrn?.id === idToDel) setViewingGrn(null);
                    onDeleteGRN(idToDel);
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  Delete GRN &amp; Cascade Cleanup
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full-Page Receiving Photo Lightbox Modal */}
      <ReceivingPhotoLightboxModal
        photoUrl={lightboxState.url}
        meta={lightboxState.meta}
        onClose={() => setLightboxState({ url: null, meta: undefined })}
      />

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2.5 border border-slate-700 max-w-md">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
};
