import {
  SaleOrder,
  SaleOrderCounts,
  SaleOrderFilterTab,
  SaleOrderLineItem,
  SaleOrderStatus,
  WarehouseStockMap,
} from '../types/saleOrders';
import { ItemRecord } from '../types/itemManagement';

export const DEFAULT_INITIAL_WAREHOUSE_STOCK = 120;

export const INITIAL_SALE_ORDERS: SaleOrder[] = [
  {
    id: 'so-seed-101',
    soNumber: 'SO-101',
    orderDate: '12/09/2026',
    customerId: 'pty-1',
    customerName: 'Apex Packaging & Boards',
    deliveryAddress: 'Plot 42, Industrial Area, Phase II, New Delhi',
    orderType: 'Direct',
    status: 'Pending Dispatch',
    items: [
      {
        id: 'so-item-seed-1',
        saleOrderId: 'so-seed-101',
        itemId: 'item-3',
        itemCode: 'ITM-01',
        itemName: 'ADHESIVE TAPE - ABRO MASKING',
        itemSize: '1 INCH X 25 MTR',
        uom: 'ROLL',
        qty: 20,
        rate: 24.5,
        gstPercent: 18,
        amount: 578.2,
      },
      {
        id: 'so-item-seed-2',
        saleOrderId: 'so-seed-101',
        itemId: 'item-4',
        itemCode: 'ITM-02',
        itemName: 'MUDA BOARD',
        itemSize: '2.9 MM - 31X41 INCH',
        uom: 'SHEET',
        qty: 10,
        rate: 85,
        gstPercent: 12,
        amount: 952,
      },
    ],
    subtotal: 1340,
    totalGst: 190.2,
    grandTotal: 1530.2,
    affectsWarehouseStock: true,
    remarks: 'Dispatch from Godown A',
    createdAt: '2026-12-09T09:00:00.000Z',
    lastUpdated: 'Today',
  },
];

export function calculateSOLineAmount(
  rate: number,
  qty: number,
  gstPercent: number = 0
): number {
  const safeRate = Number.isFinite(rate) ? Math.max(0, rate) : 0;
  const safeQty = Number.isFinite(qty) ? Math.max(0, qty) : 0;
  const safeGst = Number.isFinite(gstPercent) ? Math.max(0, gstPercent) : 0;
  const base = safeRate * safeQty;
  const gst = base * (safeGst / 100);
  return Number((base + gst).toFixed(2));
}

export function calculateSOTotals(items: SaleOrderLineItem[]): {
  subtotal: number;
  totalGst: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let totalGst = 0;

  for (const item of items) {
    const safeRate = Number.isFinite(item.rate) ? Math.max(0, item.rate) : 0;
    const safeQty = Number.isFinite(item.qty) ? Math.max(0, item.qty) : 0;
    const safeGst = Number.isFinite(item.gstPercent) ? Math.max(0, item.gstPercent) : 0;
    const base = safeRate * safeQty;
    const gst = base * (safeGst / 100);
    subtotal += base;
    totalGst += gst;
  }

  return {
    subtotal: Number(subtotal.toFixed(2)),
    totalGst: Number(totalGst.toFixed(2)),
    grandTotal: Number((subtotal + totalGst).toFixed(2)),
  };
}

export function calculateSOCounts(orders: SaleOrder[]): SaleOrderCounts {
  return {
    allOrders: orders.length,
    directOrders: orders.filter((o) => o.orderType === 'Direct').length,
    partyToPartyLinked: orders.filter((o) => o.orderType === 'Party-to-Party').length,
    pendingDispatch: orders.filter((o) => o.status === 'Pending Dispatch').length,
    completed: orders.filter((o) => o.status === 'Completed').length,
  };
}

export function filterSaleOrders(
  orders: SaleOrder[],
  tab: SaleOrderFilterTab,
  query: string
): SaleOrder[] {
  let filtered = orders;

  if (tab === 'Direct Orders') {
    filtered = filtered.filter((o) => o.orderType === 'Direct');
  } else if (tab === 'Party-to-Party Linked') {
    filtered = filtered.filter((o) => o.orderType === 'Party-to-Party');
  } else if (tab === 'Pending Dispatch') {
    filtered = filtered.filter((o) => o.status === 'Pending Dispatch');
  } else if (tab === 'Completed') {
    filtered = filtered.filter((o) => o.status === 'Completed');
  }

  const q = query.trim().toLowerCase();
  if (q) {
    filtered = filtered.filter((o) => {
      const matchSo = o.soNumber.toLowerCase().includes(q);
      const matchCustomer = o.customerName.toLowerCase().includes(q);
      const matchAddress = (o.deliveryAddress || '').toLowerCase().includes(q);
      const matchType = o.orderType.toLowerCase().includes(q);
      const matchGrn = (o.linkedGrnNumber || '').toLowerCase().includes(q);
      const matchPo = (o.linkedPoNumbers || []).some((po) => po.toLowerCase().includes(q));
      const matchItem = o.items.some(
        (i) =>
          i.itemName.toLowerCase().includes(q) ||
          i.itemCode.toLowerCase().includes(q) ||
          i.itemSize.toLowerCase().includes(q)
      );
      return (
        matchSo ||
        matchCustomer ||
        matchAddress ||
        matchType ||
        matchGrn ||
        matchPo ||
        matchItem
      );
    });
  }

  return filtered;
}

export function generateNextSONumber(orders: SaleOrder[]): string {
  let maxNum = 100;
  for (const order of orders) {
    const match = order.soNumber.match(/SO-(\d+)/i);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `SO-${maxNum + 1}`;
}

export function getInitialWarehouseStock(
  items: Pick<ItemRecord, 'code'>[],
  existingOrders: SaleOrder[] = INITIAL_SALE_ORDERS
): WarehouseStockMap {
  const stock: WarehouseStockMap = {};
  for (const item of items) {
    if (item.code) {
      stock[item.code] = DEFAULT_INITIAL_WAREHOUSE_STOCK;
    }
  }

  // Deduct quantities from any existing Direct orders (never Party-to-Party)
  for (const order of existingOrders) {
    if (!order.affectsWarehouseStock || order.orderType !== 'Direct') continue;
    for (const line of order.items) {
      const current = stock[line.itemCode] ?? DEFAULT_INITIAL_WAREHOUSE_STOCK;
      stock[line.itemCode] = Math.max(0, Number((current - line.qty).toFixed(2)));
    }
  }

  return stock;
}

export function getAvailableStockForSku(
  stock: WarehouseStockMap,
  itemCode: string
): number {
  const value = stock[itemCode];
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : DEFAULT_INITIAL_WAREHOUSE_STOCK;
}

/**
 * Computes updated warehouse stock map after creating, updating, or deleting a Sale Order.
 * Party-to-Party Direct Shipment orders (`affectsWarehouseStock === false`) NEVER modify warehouse stock.
 */
export function applySaleOrderWarehouseStockDelta(
  stock: WarehouseStockMap,
  previousOrder: SaleOrder | null,
  nextOrder: SaleOrder | null
): WarehouseStockMap {
  const prevAffects = Boolean(
    previousOrder && previousOrder.affectsWarehouseStock && previousOrder.orderType === 'Direct'
  );
  const nextAffects = Boolean(
    nextOrder && nextOrder.affectsWarehouseStock && nextOrder.orderType === 'Direct'
  );

  if (!prevAffects && !nextAffects) {
    return stock;
  }

  const nextStock: WarehouseStockMap = { ...stock };

  // 1. Restore stock previously deducted by previousOrder
  if (prevAffects && previousOrder) {
    for (const item of previousOrder.items) {
      const current = getAvailableStockForSku(nextStock, item.itemCode);
      nextStock[item.itemCode] = Number((current + item.qty).toFixed(2));
    }
  }

  // 2. Deduct stock required by nextOrder
  if (nextAffects && nextOrder) {
    for (const item of nextOrder.items) {
      const current = getAvailableStockForSku(nextStock, item.itemCode);
      nextStock[item.itemCode] = Math.max(0, Number((current - item.qty).toFixed(2)));
    }
  }

  return nextStock;
}

/**
 * Adds warehouse stock when a standard Warehouse GRN is approved/received.
 * Direct Shipment GRNs do NOT modify warehouse stock.
 */
export function applyWarehouseGrnStockReceipt(
  stock: WarehouseStockMap,
  mode: 'Warehouse' | 'Direct Shipment',
  items: Array<{ itemCode: string; receivedQuantity: number }>
): WarehouseStockMap {
  if (mode !== 'Warehouse') return stock;
  const nextStock: WarehouseStockMap = { ...stock };
  for (const item of items) {
    const current = getAvailableStockForSku(nextStock, item.itemCode);
    const qty = Number.isFinite(item.receivedQuantity) ? Math.max(0, item.receivedQuantity) : 0;
    nextStock[item.itemCode] = Number((current + qty).toFixed(2));
  }
  return nextStock;
}

export interface CreateDirectSOInput {
  soNumber?: string;
  orderDate: string;
  customerId?: string;
  customerName: string;
  deliveryAddress: string;
  items: SaleOrderLineItem[];
  status?: SaleOrderStatus;
  remarks?: string;
}

export function createDirectSaleOrder(
  orders: SaleOrder[],
  input: CreateDirectSOInput,
  nowIso = new Date().toISOString()
): { orders: SaleOrder[]; created: SaleOrder } {
  const id = `so-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const soNumber = input.soNumber?.trim() || generateNextSONumber(orders);
  const normalizedItems: SaleOrderLineItem[] = input.items.map((item, idx) => ({
    ...item,
    id: item.id || `${id}-item-${idx + 1}`,
    saleOrderId: id,
    amount: calculateSOLineAmount(item.rate, item.qty, item.gstPercent),
  }));
  const totals = calculateSOTotals(normalizedItems);

  const created: SaleOrder = {
    id,
    soNumber,
    orderDate: input.orderDate,
    customerId: input.customerId,
    customerName: input.customerName.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    orderType: 'Direct',
    status: input.status || 'Pending Dispatch',
    items: normalizedItems,
    subtotal: totals.subtotal,
    totalGst: totals.totalGst,
    grandTotal: totals.grandTotal,
    affectsWarehouseStock: true,
    remarks: input.remarks?.trim() || '',
    createdAt: nowIso,
    lastUpdated: 'Today',
  };

  return {
    orders: [created, ...orders],
    created,
  };
}

export function updateSaleOrder(
  orders: SaleOrder[],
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
): { orders: SaleOrder[]; previous: SaleOrder | null; updated: SaleOrder | null } {
  let previous: SaleOrder | null = null;
  let updated: SaleOrder | null = null;

  const nextOrders = orders.map((order) => {
    if (order.id !== orderId) return order;
    previous = order;
    const nextItems = updates.items
      ? updates.items.map((item, idx) => ({
          ...item,
          id: item.id || `${order.id}-item-${idx + 1}`,
          saleOrderId: order.id,
          amount: calculateSOLineAmount(item.rate, item.qty, item.gstPercent),
        }))
      : order.items;
    const totals = calculateSOTotals(nextItems);

    updated = {
      ...order,
      ...updates,
      soNumber: updates.soNumber !== undefined ? updates.soNumber.trim() || order.soNumber : order.soNumber,
      customerName:
        updates.customerName !== undefined ? updates.customerName.trim() : order.customerName,
      deliveryAddress:
        updates.deliveryAddress !== undefined
          ? updates.deliveryAddress.trim()
          : order.deliveryAddress,
      items: nextItems,
      subtotal: totals.subtotal,
      totalGst: totals.totalGst,
      grandTotal: totals.grandTotal,
      lastUpdated: 'Today',
    };
    return updated;
  });

  return { orders: nextOrders, previous, updated };
}

export function deleteSaleOrder(
  orders: SaleOrder[],
  orderId: string
): { orders: SaleOrder[]; deleted: SaleOrder | null } {
  const deleted = orders.find((o) => o.id === orderId) || null;
  return {
    orders: orders.filter((o) => o.id !== orderId),
    deleted,
  };
}

export interface DirectShipmentGrnSource {
  id: string;
  rcvNumber: string;
  mode: 'Warehouse' | 'Direct Shipment';
  vendorName: string;
  targetCustomerId?: string;
  targetCustomerName?: string;
  targetDeliveryAddress?: string;
  receivingDate: string;
  remarks?: string;
  linkedPoNumbers: string[];
  status: 'Pending Approval' | 'Pending Send a Bill' | 'Completed';
  items: Array<{
    id: string;
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    receivedQuantity: number;
    receivedRate: number;
    gstPercent: number;
  }>;
}

/**
 * Generates or updates an Auto-Linked Party-to-Party Sale Order from a Direct Shipment GRN.
 * Idempotent by `linkedGrnId` / `linkedGrnNumber` so approving an already-created Direct Shipment GRN
 * reconciles the existing linked SO instead of creating a duplicate.
 * Always sets `affectsWarehouseStock: false`.
 */
export function upsertAutoLinkedSaleOrderFromGRN(
  orders: SaleOrder[],
  grn: DirectShipmentGrnSource,
  nowIso = new Date().toISOString()
): { orders: SaleOrder[]; linkedOrder: SaleOrder | null; isNew: boolean } {
  if (grn.mode !== 'Direct Shipment') {
    return { orders, linkedOrder: null, isNew: false };
  }

  const existing = orders.find(
    (o) =>
      (o.linkedGrnId && o.linkedGrnId === grn.id) ||
      (o.linkedGrnNumber && o.linkedGrnNumber === grn.rcvNumber)
  );

  const soId = existing ? existing.id : `so-auto-${grn.id}`;
  const soNumber = existing ? existing.soNumber : generateNextSONumber(orders);
  const normalizedItems: SaleOrderLineItem[] = grn.items.map((item, idx) => {
    const qty = Math.max(0, Number(item.receivedQuantity) || 0);
    const rate = Math.max(0, Number(item.receivedRate) || 0);
    const gst = Math.max(0, Number(item.gstPercent) || 0);
    return {
      id: `${soId}-item-${idx + 1}`,
      saleOrderId: soId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      itemSize: item.itemSize,
      uom: item.uom || 'ROLL',
      qty,
      rate,
      gstPercent: gst,
      amount: calculateSOLineAmount(rate, qty, gst),
    };
  });

  const totals = calculateSOTotals(normalizedItems);
  const customerName =
    grn.targetCustomerName?.trim() ||
    existing?.customerName ||
    `${grn.vendorName} (Direct Party)`;
  const deliveryAddress =
    grn.targetDeliveryAddress?.trim() ||
    existing?.deliveryAddress ||
    'Direct Party-to-Party Delivery (Vendor Dispatched)';
  const linkedStatus: SaleOrderStatus =
    grn.status === 'Pending Send a Bill' || grn.status === 'Completed'
      ? 'Completed'
      : existing?.status || 'Pending Dispatch';

  const linkedOrder: SaleOrder = {
    id: soId,
    soNumber,
    orderDate: grn.receivingDate,
    customerId: grn.targetCustomerId || existing?.customerId,
    customerName,
    deliveryAddress,
    orderType: 'Party-to-Party',
    status: linkedStatus,
    items: normalizedItems,
    subtotal: totals.subtotal,
    totalGst: totals.totalGst,
    grandTotal: totals.grandTotal,
    affectsWarehouseStock: false,
    linkedGrnId: grn.id,
    linkedGrnNumber: grn.rcvNumber,
    linkedPoNumbers: Array.isArray(grn.linkedPoNumbers) ? grn.linkedPoNumbers : [],
    remarks:
      grn.remarks?.trim() ||
      `Auto-linked from Direct Shipment GRN ${grn.rcvNumber} (Vendor: ${grn.vendorName})`,
    createdAt: existing?.createdAt || nowIso,
    lastUpdated: 'Today',
  };

  if (existing) {
    return {
      orders: orders.map((o) => (o.id === existing.id ? linkedOrder : o)),
      linkedOrder,
      isNew: false,
    };
  }

  return {
    orders: [linkedOrder, ...orders],
    linkedOrder,
    isNew: true,
  };
}
