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
  const completeReceiving = orders.filter((o) => o.status === 'Complete Receiving').length;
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
    filtered = filtered.filter((o) => o.status === 'Complete Receiving');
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

/**
 * Reconciles linked Purchase Orders upon final GRN approval:
 * - Updates PO line items, quantities, rates, and line amounts to match physically received totals (including over-quantities & extra items)
 * - Recalculates PO subtotal, totalGst, and grandTotal
 * - Transitions linked PO status to 'Complete Receiving'
 */
export function reconcilePurchaseOrdersWithGRN(
  orders: PurchaseOrder[],
  linkedPoIds: string[],
  grnItems: GRNReconciliationItem[],
  grnRcvNumber?: string,
  generatedBillNumber?: string
): PurchaseOrder[] {
  const firstLinkedPoId = linkedPoIds[0];

  return orders.map((po) => {
    const isLinked =
      linkedPoIds.includes(po.id) ||
      grnItems.some((gi) => gi.poId === po.id || gi.poNumber === po.poNumber);

    if (!isLinked) return po;

    // 1. Reconcile existing PO line items against GRN received quantities and rates
    const updatedLineItems: POLineItem[] = po.items.map((poItem) => {
      const matched = grnItems.find(
        (gi) =>
          (gi.poId === po.id || gi.poNumber === po.poNumber) &&
          gi.itemCode === poItem.itemCode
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
      status: 'Complete Receiving' as POStatus,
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
