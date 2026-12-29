import {
  POLineItem,
  PurchaseOrder,
  POCounts,
  POFilterTab,
  POStatus,
} from '../types/purchaseOrders';

export const INITIAL_PURCHASE_ORDERS: PurchaseOrder[] = [];

export function calculateLineAmount(rate: number, qty: number, gstPercent: number = 0): number {
  const base = rate * qty;
  const gst = base * (gstPercent / 100);
  return Number((base + gst).toFixed(2));
}

export function calculatePOTotals(items: POLineItem[]) {
  let subtotal = 0;
  let totalGst = 0;

  for (const item of items) {
    const base = item.rate * item.qty;
    const gst = base * (item.gstPercent / 100);
    subtotal += base;
    totalGst += gst;
  }

  const grandTotal = subtotal + totalGst;

  return {
    subtotal: Number(subtotal.toFixed(2)),
    totalGst: Number(totalGst.toFixed(2)),
    grandTotal: Number(grandTotal.toFixed(2)),
  };
}

export function calculatePOCounts(orders: PurchaseOrder[]): POCounts {
  const pendingApproval = orders.filter((o) => o.status === 'Pending Approval').length;
  const pendingSendingVendor = orders.filter((o) => o.status === 'Pending Sending Vendor').length;
  const pendingReceiving = orders.filter((o) => o.status === 'Pending Receiving').length;
  const completeReceiving = orders.filter(
    (o) => o.status === 'Complete Receiving' || o.status === 'Closed'
  ).length;
  const allReport = orders.length;

  return {
    pendingApproval,
    pendingSendingVendor,
    pendingReceiving,
    completeReceiving,
    allReport,
  };
}

export function filterPurchaseOrders(
  orders: PurchaseOrder[],
  tab: POFilterTab,
  query: string
): PurchaseOrder[] {
  let filtered = orders;

  if (tab === 'Pending Approval') {
    filtered = filtered.filter((o) => o.status === 'Pending Approval');
  } else if (tab === 'Pending Sending Vendor') {
    filtered = filtered.filter((o) => o.status === 'Pending Sending Vendor');
  } else if (tab === 'Pending Receiving') {
    filtered = filtered.filter((o) => o.status === 'Pending Receiving');
  } else if (tab === 'Complete Receiving') {
    filtered = filtered.filter(
      (o) => o.status === 'Complete Receiving' || o.status === 'Closed'
    );
  } else if (tab === 'All Purchase Report') {
    filtered = filtered;
  }

  const q = query.trim().toLowerCase();
  if (q) {
    filtered = filtered.filter((o) => {
      const matchPo = o.poNumber.toLowerCase().includes(q);
      const matchVendor = o.vendorName.toLowerCase().includes(q);
      const matchItem = o.items.some(
        (i) =>
          i.itemName.toLowerCase().includes(q) ||
          i.itemCode.toLowerCase().includes(q) ||
          i.itemSize.toLowerCase().includes(q)
      );
      return matchPo || matchVendor || matchItem;
    });
  }

  return filtered;
}

export function createPurchaseOrder(
  orders: PurchaseOrder[],
  orderData: {
    poNumber: string;
    vendorName: string;
    vendorId?: string;
    purchaseDate: string;
    items: POLineItem[];
    status?: POStatus;
  }
): PurchaseOrder[] {
  const totals = calculatePOTotals(orderData.items);
  const newOrder: PurchaseOrder = {
    id: `po-${Date.now()}`,
    poNumber: orderData.poNumber.trim(),
    vendorName: orderData.vendorName.trim(),
    vendorId: orderData.vendorId,
    purchaseDate: orderData.purchaseDate,
    items: orderData.items,
    subtotal: totals.subtotal,
    totalGst: totals.totalGst,
    grandTotal: totals.grandTotal,
    status: orderData.status || 'Pending Approval',
    createdAt: new Date().toISOString(),
    lastUpdated: 'Today',
  };

  return [newOrder, ...orders];
}

export function changeLineItemProduct(
  items: POLineItem[],
  lineItemId: string,
  catalogItem: {
    id?: string;
    code: string;
    name: string;
    size: string;
    uom?: string;
  },
  newRate?: number
): POLineItem[] {
  return items.map((item) => {
    if (item.id !== lineItemId) return item;
    const rate = newRate !== undefined ? newRate : item.rate;
    const uom = catalogItem.uom && catalogItem.uom !== '—' ? catalogItem.uom : item.uom;
    return {
      ...item,
      itemId: catalogItem.id || item.itemId,
      itemCode: catalogItem.code,
      itemName: catalogItem.name,
      itemSize: catalogItem.size,
      uom,
      rate,
      amount: calculateLineAmount(rate, item.qty, item.gstPercent),
    };
  });
}

export interface GRNReconciliationItem {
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
}

export interface GRNLinkReference {
  id: string;
  status?: string;
  linkedPoIds?: string[];
  linkedPoNumbers?: string[];
  items?: Array<{ poId?: string; poNumber?: string }>;
}

export function normalizeVendorName(vendorName?: string | null): string {
  return (vendorName || '').trim().toLowerCase();
}

export function isPOClosedOrReceived(po: PurchaseOrder): boolean {
  return (
    po.status === 'Closed' ||
    po.status === 'Complete Receiving' ||
    Boolean(po.reconciledGrnNumber)
  );
}

/**
 * Returns true once a Purchase Order has been approved (i.e., no longer Draft or Pending Approval).
 */
export function isPOApproved(po: Pick<PurchaseOrder, 'status'> | null | undefined): boolean {
  if (!po) return false;
  return po.status !== 'Pending Approval' && po.status !== 'Draft';
}

export interface POActionVisibility {
  canPrint: boolean;
  canDownloadPdf: boolean;
  canViewDebitCreditLedger: boolean;
  canConvertToBill: boolean;
  canApprove: boolean;
  canDelete: boolean;
}

/**
 * Determines which PO actions are visible for a given Purchase Order.
 * Print, PDF, Vendor Debit-Credit Ledger, and Convert to Bill stay completely hidden
 * until the PO is approved, while Delete stays accessible throughout whenever permitted.
 */
export function getPOActionVisibility(
  po: Pick<PurchaseOrder, 'status'>,
  options: { canDeletePO?: boolean; hasReceivingRoute?: boolean } = {}
): POActionVisibility {
  const approved = isPOApproved(po);
  return {
    canPrint: approved,
    canDownloadPdf: approved,
    canViewDebitCreditLedger: approved,
    canConvertToBill: approved && Boolean(options.hasReceivingRoute) && po.status !== 'Closed',
    canApprove: !approved,
    canDelete: Boolean(options.canDeletePO),
  };
}

/**
 * Collects all PO IDs and PO Numbers that are already linked to any non-cancelled GRN.
 * Enforces strict one-time receiving per PO.
 */
export function getReceivedPoIdentifiers(grns: GRNLinkReference[]): {
  poIds: Set<string>;
  poNumbers: Set<string>;
} {
  const poIds = new Set<string>();
  const poNumbers = new Set<string>();

  for (const grn of grns) {
    if (grn.status && grn.status.toLowerCase() === 'cancelled') continue;

    if (Array.isArray(grn.linkedPoIds)) {
      for (const id of grn.linkedPoIds) {
        if (id && id.trim()) poIds.add(id.trim());
      }
    }
    if (Array.isArray(grn.linkedPoNumbers)) {
      for (const num of grn.linkedPoNumbers) {
        const clean = (num || '').trim().toUpperCase();
        if (clean && clean !== 'EXTRA') poNumbers.add(clean);
      }
    }
    if (Array.isArray(grn.items)) {
      for (const item of grn.items) {
        if (item.poId && item.poId.trim()) poIds.add(item.poId.trim());
        const clean = (item.poNumber || '').trim().toUpperCase();
        if (clean && clean !== 'EXTRA') poNumbers.add(clean);
      }
    }
  }

  return { poIds, poNumbers };
}

export function hasActiveGrnForPO(
  po: Pick<PurchaseOrder, 'id' | 'poNumber'>,
  grns: GRNLinkReference[]
): boolean {
  const { poIds, poNumbers } = getReceivedPoIdentifiers(grns);
  if (poIds.has(po.id)) return true;
  const cleanNum = po.poNumber.trim().toUpperCase();
  return Boolean(cleanNum && poNumbers.has(cleanNum));
}

/**
 * Returns only open, unreceived POs eligible for one-time receiving.
 * - Excludes any PO with status 'Closed' or 'Complete Receiving' (or reconciledGrnNumber)
 * - Excludes any PO that already has an existing non-cancelled GRN (Pending Approval, Pending Send a Bill, Completed)
 * - When lockedVendorName is provided, strictly returns POs for that exact vendor only
 */
export function getAvailablePOsForReceiving(
  orders: PurchaseOrder[],
  grns: GRNLinkReference[],
  lockedVendorName?: string
): PurchaseOrder[] {
  const { poIds, poNumbers } = getReceivedPoIdentifiers(grns);
  const targetVendor = normalizeVendorName(lockedVendorName);

  return orders.filter((po) => {
    const isOpenStatus =
      po.status === 'Pending Receiving' ||
      po.status === 'Pending Sending Vendor' ||
      po.status === 'Pending Approval';
    if (!isOpenStatus) return false;
    if (isPOClosedOrReceived(po)) return false;
    if (poIds.has(po.id)) return false;
    if (poNumbers.has(po.poNumber.trim().toUpperCase())) return false;
    if (targetVendor && normalizeVendorName(po.vendorName) !== targetVendor) {
      return false;
    }
    return true;
  });
}

export interface ValidateGrnSubmissionInput {
  selectedPoIds: string[];
  stackedItems: Array<{ poId?: string; poNumber: string }>;
  orders: PurchaseOrder[];
  existingGrns: GRNLinkReference[];
  lockedVendorName?: string;
}

/**
 * Validates GRN creation before saving:
 * 1. Ensures at least one item is present.
 * 2. Blocks creating a GRN if any selected/referenced PO is already Closed/Received or already has a non-cancelled GRN.
 * 3. Enforces strict single-vendor lock across all selected/referenced POs.
 */
export function validateGrnSubmission(input: ValidateGrnSubmissionInput): {
  valid: boolean;
  error?: string;
  resolvedVendorName?: string;
} {
  if (!input.stackedItems || input.stackedItems.length === 0) {
    return { valid: false, error: 'Add at least one PO or item before saving receiving.' };
  }

  const referencedPoMap = new Map<string, PurchaseOrder>();
  for (const poId of input.selectedPoIds) {
    const found = input.orders.find((o) => o.id === poId);
    if (found) referencedPoMap.set(found.id, found);
  }
  for (const item of input.stackedItems) {
    if (item.poNumber === 'EXTRA') continue;
    const found = input.orders.find(
      (o) =>
        (item.poId && o.id === item.poId) ||
        o.poNumber.trim().toUpperCase() === item.poNumber.trim().toUpperCase()
    );
    if (found) referencedPoMap.set(found.id, found);
  }

  const referencedPOs = Array.from(referencedPoMap.values());
  const { poIds: receivedIds, poNumbers: receivedNumbers } = getReceivedPoIdentifiers(
    input.existingGrns
  );

  // 1. One-time receiving check
  for (const po of referencedPOs) {
    if (
      isPOClosedOrReceived(po) ||
      receivedIds.has(po.id) ||
      receivedNumbers.has(po.poNumber.trim().toUpperCase())
    ) {
      return {
        valid: false,
        error: `Purchase Order ${po.poNumber} has already been received or closed and cannot be received again.`,
      };
    }
  }

  // 2. Strict single-vendor lock check
  if (referencedPOs.length > 0) {
    const primaryVendor = referencedPOs[0].vendorName.trim();
    const primaryVendorNorm = normalizeVendorName(primaryVendor);

    for (const po of referencedPOs) {
      if (normalizeVendorName(po.vendorName) !== primaryVendorNorm) {
        return {
          valid: false,
          error: `A single GRN can only include POs from one vendor. "${po.poNumber}" (${po.vendorName}) does not match locked vendor "${primaryVendor}".`,
        };
      }
    }

    if (
      input.lockedVendorName &&
      normalizeVendorName(input.lockedVendorName) !== primaryVendorNorm
    ) {
      return {
        valid: false,
        error: `Selected PO vendor "${primaryVendor}" does not match locked vendor "${input.lockedVendorName}".`,
      };
    }

    return { valid: true, resolvedVendorName: primaryVendor };
  }

  return {
    valid: true,
    resolvedVendorName: input.lockedVendorName?.trim() || undefined,
  };
}

/**
 * Reconciles linked Purchase Orders upon final GRN approval:
 * - Updates PO line items, quantities, rates, and line amounts to match final approved received quantities (including variance & extra items)
 * - Recalculates PO subtotal, totalGst, and grandTotal
 * - Automatically closes all linked POs (status -> 'Closed') after one-time receiving
 */
export function reconcilePurchaseOrdersWithGRN(
  orders: PurchaseOrder[],
  linkedPoIds: string[],
  grnItems: GRNReconciliationItem[],
  grnRcvNumber?: string,
  generatedBillNumber?: string
): PurchaseOrder[] {
  const normalizedLinkedPoIds = new Set(linkedPoIds.map((id) => id.trim()).filter(Boolean));
  const matchesPoRef = (gi: GRNReconciliationItem, po: PurchaseOrder) =>
    (Boolean(gi.poId) && gi.poId === po.id) ||
    (Boolean(gi.poNumber) &&
      gi.poNumber.trim().toUpperCase() === po.poNumber.trim().toUpperCase());

  const firstLinkedPoId =
    linkedPoIds[0] ||
    orders.find((po) => grnItems.some((gi) => matchesPoRef(gi, po)))?.id;

  return orders.map((po) => {
    const isLinked =
      normalizedLinkedPoIds.has(po.id) || grnItems.some((gi) => matchesPoRef(gi, po));

    if (!isLinked) return po;

    // 1. Reconcile existing PO line items against final approved GRN received quantities and rates
    const usedGrnItemIds = new Set<string>();
    const poGrnItems = grnItems.filter((gi) => matchesPoRef(gi, po));

    const updatedLineItems: POLineItem[] = po.items.map((poItem) => {
      const code = (poItem.itemCode || '').trim().toUpperCase();
      const name = (poItem.itemName || '').trim().toUpperCase();
      const size = (poItem.itemSize || '').trim().toUpperCase();

      const matched =
        poGrnItems.find(
          (gi) =>
            !usedGrnItemIds.has(gi.id) &&
            Boolean(code) &&
            (gi.itemCode || '').trim().toUpperCase() === code &&
            (gi.itemName || '').trim().toUpperCase() === name &&
            (gi.itemSize || '').trim().toUpperCase() === size
        ) ||
        poGrnItems.find(
          (gi) =>
            !usedGrnItemIds.has(gi.id) &&
            Boolean(code) &&
            (gi.itemCode || '').trim().toUpperCase() === code
        ) ||
        poGrnItems.find(
          (gi) =>
            !usedGrnItemIds.has(gi.id) &&
            (gi.itemName || '').trim().toUpperCase() === name &&
            (gi.itemSize || '').trim().toUpperCase() === size
        );

      if (!matched) {
        return {
          ...poItem,
          orderedQty: poItem.orderedQty ?? poItem.qty,
          orderedRate: poItem.orderedRate ?? poItem.rate,
          receivingQty: poItem.receivingQty ?? poItem.qty,
          receivingRate: poItem.receivingRate ?? poItem.rate,
        };
      }

      usedGrnItemIds.add(matched.id);
      const reconciledQty = matched.receivedQuantity;
      const reconciledRate = matched.receivedRate;
      const gst = matched.gstPercent ?? poItem.gstPercent;

      return {
        ...poItem,
        orderedQty: poItem.orderedQty ?? matched.orderedQuantity ?? poItem.qty,
        orderedRate: poItem.orderedRate ?? matched.orderedRate ?? poItem.rate,
        qty: reconciledQty,
        rate: reconciledRate,
        receivingQty: reconciledQty,
        receivingRate: reconciledRate,
        gstPercent: gst,
        amount: calculateLineAmount(reconciledRate, reconciledQty, gst),
      };
    });

    // 2. Append any extra materials (poNumber === 'EXTRA') to the primary linked PO
    if (po.id === firstLinkedPoId) {
      const extraItems = grnItems.filter((gi) => gi.poNumber === 'EXTRA');
      for (const extra of extraItems) {
        updatedLineItems.push({
          id: `po-extra-${extra.id}`,
          itemCode: extra.itemCode,
          itemName: extra.itemName,
          itemSize: extra.itemSize,
          uom: extra.uom,
          orderedQty: 0,
          orderedRate: extra.orderedRate,
          qty: extra.receivedQuantity,
          rate: extra.receivedRate,
          receivingQty: extra.receivedQuantity,
          receivingRate: extra.receivedRate,
          gstPercent: extra.gstPercent,
          amount: calculateLineAmount(
            extra.receivedRate,
            extra.receivedQuantity,
            extra.gstPercent
          ),
        });
      }
    }

    // 3. Recalculate PO subtotal, GST, and grand total
    const reconciledTotals = calculatePOTotals(updatedLineItems);

    return {
      ...po,
      items: updatedLineItems,
      subtotal: reconciledTotals.subtotal,
      totalGst: reconciledTotals.totalGst,
      grandTotal: reconciledTotals.grandTotal,
      status: 'Closed' as POStatus,
      reconciledGrnNumber: grnRcvNumber || po.reconciledGrnNumber,
      generatedBillNumber: generatedBillNumber || po.generatedBillNumber,
      lastUpdated: 'Today',
    };
  });
}

export function formatINR(amount?: number | null): string {
  const safeAmount =
    typeof amount === 'number' && !Number.isNaN(amount)
      ? amount
      : Number(amount) || 0;
  return `₹${safeAmount.toFixed(2)}`;
}
