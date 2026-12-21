import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder } from '../types/saleOrders';
import { ManualStockMovement } from '../types/inventory';
import { PaymentTransaction } from '../types/payment';
import type { GRNLineItem, GRNRecord, VendorBillRecord } from '../components/PurchaseReceivingView';
import {
  DeletionAuditLogRecord,
  createDeletionAuditLog,
} from '../types/deletionAudit';
import {
  PermanentLifecycleAuditRecord,
  createLifecycleAuditRecord,
} from '../types/permanentLifecycleAudit';

export interface CascadeActor {
  id: string;
  name: string;
  role: string;
}

export interface PurchaseOrderCascadeState {
  purchaseOrders: PurchaseOrder[];
  grnRecords: GRNRecord[];
  vendorBills: VendorBillRecord[];
  paymentTransactions: PaymentTransaction[];
  manualStockMovements: ManualStockMovement[];
  saleOrders: SaleOrder[];
}

export interface ReversedInventorySkuImpact {
  itemCode: string;
  itemName: string;
  uom: string;
  reversedInQty: number;
  reversedOutQty: number;
  netStockDelta: number; // negative means stock decreased (reversing prior IN), positive means stock increased (reversing prior OUT)
}

export interface PurchaseOrderCascadeSummary {
  poId: string;
  poNumber: string;
  vendorName: string;
  poGrandTotal: number;
  removedGrnIds: string[];
  removedGrnNumbers: string[];
  recalculatedGrnIds: string[];
  recalculatedGrnNumbers: string[];
  removedVendorBillIds: string[];
  removedVendorBillNumbers: string[];
  recalculatedVendorBillIds: string[];
  recalculatedVendorBillNumbers: string[];
  removedPaymentIds: string[];
  reversedPaymentTotal: number;
  removedManualMovementIds: string[];
  removedManualMovementDocs: string[];
  removedSaleOrderIds: string[];
  removedSaleOrderNumbers: string[];
  recalculatedSaleOrderIds: string[];
  reversedInventoryBySku: ReversedInventorySkuImpact[];
  totalReversedUnits: number;
}

export interface PurchaseOrderCascadeResult {
  found: boolean;
  deletedPo: PurchaseOrder | null;
  nextState: PurchaseOrderCascadeState;
  summary: PurchaseOrderCascadeSummary | null;
  deletionAuditLog: DeletionAuditLogRecord | null;
  lifecycleAuditLogs: PermanentLifecycleAuditRecord[];
}

function round2(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

function normStr(val?: string | null): string {
  return (val || '').trim().toUpperCase();
}

function lineMatchesPo(
  line: Pick<GRNLineItem, 'poId' | 'poNumber'>,
  poId: string,
  poNumberNorm: string
): boolean {
  if (line.poId && line.poId.trim() === poId) return true;
  if (poNumberNorm && normStr(line.poNumber) === poNumberNorm) return true;
  return false;
}

function grnMatchesPo(grn: GRNRecord, targetPo: PurchaseOrder): boolean {
  const poId = targetPo.id;
  const poNum = normStr(targetPo.poNumber);
  const reconciledGrn = normStr(targetPo.reconciledGrnNumber);

  if (reconciledGrn && normStr(grn.rcvNumber) === reconciledGrn) return true;
  if (Array.isArray(grn.linkedPoIds) && grn.linkedPoIds.some((id) => id?.trim() === poId)) {
    return true;
  }
  if (
    poNum &&
    Array.isArray(grn.linkedPoNumbers) &&
    grn.linkedPoNumbers.some((num) => normStr(num) === poNum)
  ) {
    return true;
  }
  if (Array.isArray(grn.items) && grn.items.some((item) => lineMatchesPo(item, poId, poNum))) {
    return true;
  }
  return false;
}

function recalculateGrnTotals(grn: GRNRecord, remainingItems: GRNLineItem[]): GRNRecord {
  let subtotal = 0;
  let totalGst = 0;
  let totalUnitsOrdered = 0;
  let totalUnitsReceived = 0;
  let hasDiscrepancy = false;

  for (const item of remainingItems) {
    const qty = Number(item.receivedQuantity) || 0;
    const ordQty = Number(item.orderedQuantity) || 0;
    const rate = Number(item.receivedRate) || 0;
    const gstPct = Number(item.gstPercent) || 0;
    const base = qty * rate;
    const gst = base * (gstPct / 100);
    subtotal += base;
    totalGst += gst;
    totalUnitsOrdered += ordQty;
    totalUnitsReceived += qty;
    if (
      Math.abs(qty - ordQty) > 0.0001 ||
      Math.abs(rate - (Number(item.orderedRate) || 0)) > 0.0001
    ) {
      hasDiscrepancy = true;
    }
  }

  return {
    ...grn,
    items: remainingItems,
    totalUnitsOrdered: round2(totalUnitsOrdered),
    totalUnitsReceived: round2(totalUnitsReceived),
    subtotal: round2(subtotal),
    totalGst: round2(totalGst),
    totalAmount: round2(subtotal + totalGst),
    hasDiscrepancy,
  };
}

function recalculateVendorBillTotals(
  bill: VendorBillRecord,
  remainingItems: GRNLineItem[],
  remainingPoNumbers: string[]
): VendorBillRecord {
  let subtotal = 0;
  let totalGst = 0;

  for (const item of remainingItems) {
    const qty = Number(item.receivedQuantity) || 0;
    const rate = Number(item.receivedRate) || 0;
    const gstPct = Number(item.gstPercent) || 0;
    const base = qty * rate;
    const gst = base * (gstPct / 100);
    subtotal += base;
    totalGst += gst;
  }

  return {
    ...bill,
    linkedPoNumbers: remainingPoNumbers,
    items: remainingItems,
    subtotal: round2(subtotal),
    totalGst: round2(totalGst),
    grandTotal: round2(subtotal + totalGst),
  };
}

/**
 * Pure, deterministic Purchase Order Cascade Engine.
 *
 * When a Purchase Order is deleted, simultaneously:
 * 1. Removes the Purchase Order from `purchaseOrders`.
 * 2. Removes all single-PO GRNs (or trims & recalculates multi-PO consolidated GRNs) from `grnRecords`,
 *    which automatically reverses their Warehouse Stock IN ledger entries in `buildInventoryLedgerSnapshot`.
 * 3. Removes any Manual Stock Movements (`manualStockMovements`) explicitly linked to the deleted PO or removed GRN(s).
 * 4. Removes all dependent Vendor Bills (or trims & recalculates multi-PO consolidated bills) from `vendorBills`.
 * 5. Removes all auto-linked Party-to-Party Sale Orders generated by removed Direct Shipment GRNs.
 * 6. Removes all Payment Ledger transactions (`paymentTransactions`) linked to deleted Vendor Bills,
 *    deleted auto-linked Sale Orders, or the deleted PO reference.
 * 7. Produces immutable `DeletionAuditLogRecord` and `PermanentLifecycleAuditRecord[]` entries
 *    (`DELETED` + `CASCADING_REVERSAL`) capturing every affected record and reversed SKU unit.
 */
export function executePurchaseOrderCascadeDelete(
  state: PurchaseOrderCascadeState,
  targetPoId: string,
  actor: CascadeActor
): PurchaseOrderCascadeResult {
  const targetPo = state.purchaseOrders.find((po) => po.id === targetPoId);
  if (!targetPo) {
    return {
      found: false,
      deletedPo: null,
      nextState: state,
      summary: null,
      deletionAuditLog: null,
      lifecycleAuditLogs: [],
    };
  }

  const poId = targetPo.id;
  const poNumNorm = normStr(targetPo.poNumber);
  const generatedBillNorm = normStr(targetPo.generatedBillNumber);

  // Track reversed inventory stock impact by SKU
  const skuImpactMap = new Map<string, ReversedInventorySkuImpact>();
  const recordSkuImpact = (
    itemCode: string,
    itemName: string,
    uom: string,
    directionReversed: 'IN' | 'OUT',
    qty: number
  ) => {
    const cleanQty = round2(Math.abs(qty));
    if (cleanQty <= 0) return;
    const sku = normStr(itemCode) || itemName;
    const existing = skuImpactMap.get(sku) || {
      itemCode: itemCode || sku,
      itemName: itemName || itemCode,
      uom: uom || 'PCS',
      reversedInQty: 0,
      reversedOutQty: 0,
      netStockDelta: 0,
    };
    if (directionReversed === 'IN') {
      existing.reversedInQty = round2(existing.reversedInQty + cleanQty);
      existing.netStockDelta = round2(existing.netStockDelta - cleanQty);
    } else {
      existing.reversedOutQty = round2(existing.reversedOutQty + cleanQty);
      existing.netStockDelta = round2(existing.netStockDelta + cleanQty);
    }
    skuImpactMap.set(sku, existing);
  };

  // 1. Remove target PO
  const nextPurchaseOrders = state.purchaseOrders.filter((po) => po.id !== poId);

  // 2. Process dependent GRNs (remove single-PO GRNs; trim & recalculate multi-PO consolidated GRNs)
  const removedGrnIds: string[] = [];
  const removedGrnNumbers: string[] = [];
  const removedGrnIdSet = new Set<string>();
  const removedGrnNumberSet = new Set<string>();
  const recalculatedGrnIds: string[] = [];
  const recalculatedGrnNumbers: string[] = [];
  const nextGrnRecords: GRNRecord[] = [];

  for (const grn of state.grnRecords) {
    if (!grnMatchesPo(grn, targetPo)) {
      nextGrnRecords.push(grn);
      continue;
    }

    const remainingPoIds = (grn.linkedPoIds || []).filter((id) => id?.trim() !== poId);
    const remainingPoNumbers = (grn.linkedPoNumbers || []).filter(
      (num) => normStr(num) !== poNumNorm
    );
    const removedItems = (grn.items || []).filter((item) =>
      lineMatchesPo(item, poId, poNumNorm)
    );
    const remainingItems = (grn.items || []).filter(
      (item) => !lineMatchesPo(item, poId, poNumNorm)
    );

    // Determine whether any other PO still owns lines on this GRN
    const hasOtherPoLines = remainingItems.some((item) => {
      const n = normStr(item.poNumber);
      return Boolean((item.poId && item.poId.trim() !== poId) || (n && n !== 'EXTRA' && n !== poNumNorm));
    });

    const shouldDeleteEntireGrn =
      remainingItems.length === 0 || (!hasOtherPoLines && remainingPoIds.length === 0 && remainingPoNumbers.length === 0);

    // Track Warehouse Stock IN reversal (only approved Warehouse GRNs actually contributed to stock)
    const contributedToWarehouseStock =
      grn.mode === 'Warehouse' && grn.status !== 'Pending Approval';

    if (shouldDeleteEntireGrn) {
      removedGrnIds.push(grn.id);
      removedGrnNumbers.push(grn.rcvNumber);
      removedGrnIdSet.add(grn.id);
      if (grn.rcvNumber) removedGrnNumberSet.add(normStr(grn.rcvNumber));

      if (contributedToWarehouseStock) {
        for (const line of grn.items || []) {
          recordSkuImpact(
            line.itemCode,
            line.itemName,
            line.uom,
            'IN',
            Number(line.receivedQuantity) || 0
          );
        }
      }
    } else {
      const updatedGrn = recalculateGrnTotals(
        {
          ...grn,
          linkedPoIds: remainingPoIds,
          linkedPoNumbers: remainingPoNumbers,
        },
        remainingItems
      );
      nextGrnRecords.push(updatedGrn);
      recalculatedGrnIds.push(grn.id);
      recalculatedGrnNumbers.push(grn.rcvNumber);

      if (contributedToWarehouseStock) {
        for (const line of removedItems) {
          recordSkuImpact(
            line.itemCode,
            line.itemName,
            line.uom,
            'IN',
            Number(line.receivedQuantity) || 0
          );
        }
      }
    }
  }

  // 3. Remove Manual Stock Movements directly referencing the deleted PO or removed GRN(s)
  const removedManualMovementIds: string[] = [];
  const removedManualMovementDocs: string[] = [];
  const nextManualStockMovements: ManualStockMovement[] = [];

  for (const mov of state.manualStockMovements) {
    const orderRefNorm = normStr(mov.orderNo);
    const docRefNorm = normStr(mov.docNumber);
    const matchesPoOrGrn =
      (poNumNorm && (orderRefNorm === poNumNorm || docRefNorm === poNumNorm)) ||
      (orderRefNorm && removedGrnNumberSet.has(orderRefNorm)) ||
      (docRefNorm && removedGrnNumberSet.has(docRefNorm));

    if (matchesPoOrGrn) {
      removedManualMovementIds.push(mov.id);
      removedManualMovementDocs.push(mov.docNumber);
      recordSkuImpact(
        mov.itemCode,
        mov.itemName,
        mov.uom,
        mov.direction,
        Number(mov.quantity) || 0
      );
    } else {
      nextManualStockMovements.push(mov);
    }
  }

  // 4. Process dependent Vendor Bills (remove or recalculate multi-PO bills)
  const removedVendorBillIds: string[] = [];
  const removedVendorBillNumbers: string[] = [];
  const removedVendorBillIdSet = new Set<string>();
  const removedVendorBillNumberSet = new Set<string>();
  const recalculatedVendorBillIds: string[] = [];
  const recalculatedVendorBillNumbers: string[] = [];
  const nextVendorBills: VendorBillRecord[] = [];

  for (const bill of state.vendorBills) {
    const parentGrnDeleted =
      (bill.grnId && removedGrnIdSet.has(bill.grnId)) ||
      (bill.rcvNumber && removedGrnNumberSet.has(normStr(bill.rcvNumber)));
    const billLinksPo =
      parentGrnDeleted ||
      (generatedBillNorm && normStr(bill.billNumber) === generatedBillNorm) ||
      (poNumNorm &&
        Array.isArray(bill.linkedPoNumbers) &&
        bill.linkedPoNumbers.some((n) => normStr(n) === poNumNorm)) ||
      (Array.isArray(bill.items) && bill.items.some((it) => lineMatchesPo(it, poId, poNumNorm)));

    if (!billLinksPo) {
      nextVendorBills.push(bill);
      continue;
    }

    const remainingPoNumbers = (bill.linkedPoNumbers || []).filter(
      (n) => normStr(n) !== poNumNorm
    );
    const remainingItems = (bill.items || []).filter(
      (it) => !lineMatchesPo(it, poId, poNumNorm)
    );

    const hasOtherPoLines = remainingItems.some((it) => {
      const n = normStr(it.poNumber);
      return Boolean((it.poId && it.poId.trim() !== poId) || (n && n !== 'EXTRA' && n !== poNumNorm));
    });

    const shouldDeleteEntireBill =
      parentGrnDeleted ||
      remainingItems.length === 0 ||
      (!hasOtherPoLines && remainingPoNumbers.length === 0);

    if (shouldDeleteEntireBill) {
      removedVendorBillIds.push(bill.id);
      removedVendorBillNumbers.push(bill.billNumber);
      removedVendorBillIdSet.add(bill.id);
      if (bill.billNumber) removedVendorBillNumberSet.add(normStr(bill.billNumber));
    } else {
      const updatedBill = recalculateVendorBillTotals(
        bill,
        remainingItems,
        remainingPoNumbers
      );
      nextVendorBills.push(updatedBill);
      recalculatedVendorBillIds.push(bill.id);
      recalculatedVendorBillNumbers.push(bill.billNumber);
    }
  }

  // 5. Process Auto-Linked Party-to-Party Sale Orders from Direct Shipment GRNs
  const removedSaleOrderIds: string[] = [];
  const removedSaleOrderNumbers: string[] = [];
  const removedSaleOrderIdSet = new Set<string>();
  const removedSaleOrderInvoiceSet = new Set<string>();
  const recalculatedSaleOrderIds: string[] = [];
  const nextSaleOrders: SaleOrder[] = [];

  for (const so of state.saleOrders) {
    const linkedToRemovedGrn =
      (so.linkedGrnId && removedGrnIdSet.has(so.linkedGrnId)) ||
      (so.linkedGrnNumber && removedGrnNumberSet.has(normStr(so.linkedGrnNumber)));
    const partyToPartyMatchesPo =
      so.orderType === 'Party-to-Party' &&
      poNumNorm &&
      Array.isArray(so.linkedPoNumbers) &&
      so.linkedPoNumbers.some((n) => normStr(n) === poNumNorm);

    if (!linkedToRemovedGrn && !partyToPartyMatchesPo) {
      nextSaleOrders.push(so);
      continue;
    }

    const remainingLinkedPos = (so.linkedPoNumbers || []).filter(
      (n) => normStr(n) !== poNumNorm
    );

    if (linkedToRemovedGrn || remainingLinkedPos.length === 0) {
      removedSaleOrderIds.push(so.id);
      removedSaleOrderNumbers.push(so.soNumber);
      removedSaleOrderIdSet.add(so.id);
      removedSaleOrderInvoiceSet.add(normStr(`INV-${so.soNumber}`));
      removedSaleOrderInvoiceSet.add(normStr(so.soNumber));
    } else {
      nextSaleOrders.push({
        ...so,
        linkedPoNumbers: remainingLinkedPos,
        lastUpdated: new Date().toISOString().slice(0, 10),
      });
      recalculatedSaleOrderIds.push(so.id);
    }
  }

  // 6. Remove dependent Payment Ledger transactions
  const removedPaymentIds: string[] = [];
  let reversedPaymentTotal = 0;
  const nextPaymentTransactions: PaymentTransaction[] = [];

  for (const tx of state.paymentTransactions) {
    const docNorm = normStr(tx.docNumber);
    const linkedToDeletedVendorBill =
      removedVendorBillIdSet.has(tx.docId) ||
      (tx.entryType === 'Vendor' && removedVendorBillNumberSet.has(docNorm));
    const linkedToDeletedSo =
      removedSaleOrderIdSet.has(tx.docId) ||
      (tx.entryType === 'Sale Order' && removedSaleOrderInvoiceSet.has(docNorm));
    const linkedDirectlyToPo = Boolean(poNumNorm && docNorm === poNumNorm);

    if (linkedToDeletedVendorBill || linkedToDeletedSo || linkedDirectlyToPo) {
      removedPaymentIds.push(tx.id);
      reversedPaymentTotal = round2(reversedPaymentTotal + (Number(tx.amount) || 0));
    } else {
      nextPaymentTransactions.push(tx);
    }
  }

  const reversedInventoryBySku = Array.from(skuImpactMap.values()).sort((a, b) =>
    a.itemCode.localeCompare(b.itemCode)
  );
  const totalReversedUnits = round2(
    reversedInventoryBySku.reduce(
      (sum, row) => sum + row.reversedInQty + row.reversedOutQty,
      0
    )
  );

  const summary: PurchaseOrderCascadeSummary = {
    poId,
    poNumber: targetPo.poNumber,
    vendorName: targetPo.vendorName,
    poGrandTotal: round2(targetPo.grandTotal),
    removedGrnIds,
    removedGrnNumbers,
    recalculatedGrnIds,
    recalculatedGrnNumbers,
    removedVendorBillIds,
    removedVendorBillNumbers,
    recalculatedVendorBillIds,
    recalculatedVendorBillNumbers,
    removedPaymentIds,
    reversedPaymentTotal,
    removedManualMovementIds,
    removedManualMovementDocs,
    removedSaleOrderIds,
    removedSaleOrderNumbers,
    recalculatedSaleOrderIds,
    reversedInventoryBySku,
    totalReversedUnits,
  };

  // 7. Build Immutable Audit Log Entries (Permanent Lifecycle + Deletion Audit)
  const impactParts: string[] = [];
  if (removedGrnNumbers.length > 0) {
    impactParts.push(`${removedGrnNumbers.length} GRN(s) removed (${removedGrnNumbers.join(', ')})`);
  }
  if (recalculatedGrnNumbers.length > 0) {
    impactParts.push(`${recalculatedGrnNumbers.length} consolidated GRN(s) recalculated`);
  }
  if (totalReversedUnits > 0) {
    impactParts.push(`${totalReversedUnits} stock unit(s) reversed`);
  }
  if (removedVendorBillNumbers.length > 0) {
    impactParts.push(
      `${removedVendorBillNumbers.length} vendor bill(s) removed (${removedVendorBillNumbers.join(', ')})`
    );
  }
  if (recalculatedVendorBillNumbers.length > 0) {
    impactParts.push(`${recalculatedVendorBillNumbers.length} consolidated bill(s) recalculated`);
  }
  if (removedPaymentIds.length > 0) {
    impactParts.push(
      `${removedPaymentIds.length} payment ledger entry/entries reversed (₹${reversedPaymentTotal.toFixed(2)})`
    );
  }
  if (removedSaleOrderNumbers.length > 0) {
    impactParts.push(
      `${removedSaleOrderNumbers.length} auto-linked SO(s) removed (${removedSaleOrderNumbers.join(', ')})`
    );
  }

  const cascadeDetailText =
    impactParts.length > 0
      ? `Deleted PO ${targetPo.poNumber} (${targetPo.vendorName}, ₹${summary.poGrandTotal.toFixed(2)}) with cascade reversal: ${impactParts.join('; ')}.`
      : `Deleted PO ${targetPo.poNumber} (${targetPo.vendorName}, ₹${summary.poGrandTotal.toFixed(2)}) with no dependent downstream records.`;

  const deletionAuditLog = createDeletionAuditLog({
    currentUser: actor,
    moduleKey: 'purchase-orders',
    moduleName: 'Purchase Orders (PO)',
    recordId: poId,
    recordTitle: targetPo.poNumber,
    details: cascadeDetailText,
  });

  const lifecycleAuditLogs: PermanentLifecycleAuditRecord[] = [
    createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'purchase-orders',
      moduleName: 'Purchase Orders (PO)',
      recordId: poId,
      recordReference: targetPo.poNumber,
      currentUser: actor,
      summary: cascadeDetailText,
      changes: {
        vendorName: targetPo.vendorName,
        grandTotal: summary.poGrandTotal,
        cascadeSummary: summary,
      },
      snapshot: targetPo,
    }),
  ];

  if (
    removedGrnIds.length > 0 ||
    recalculatedGrnIds.length > 0 ||
    removedManualMovementIds.length > 0 ||
    reversedInventoryBySku.length > 0
  ) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'inventory',
        moduleName: 'Inventory & Purchase Receiving',
        recordId: poId,
        recordReference: targetPo.poNumber,
        currentUser: actor,
        summary: `Reversed ${totalReversedUnits} stock unit(s) across ${reversedInventoryBySku.length} SKU(s), removed ${removedGrnIds.length} GRN(s) and ${removedManualMovementIds.length} manual movement(s) following deletion of PO ${targetPo.poNumber}.`,
        changes: {
          removedGrnIds,
          removedGrnNumbers,
          recalculatedGrnIds,
          removedManualMovementIds,
          reversedInventoryBySku,
        },
        snapshot: {
          sourcePoNumber: targetPo.poNumber,
          removedGrnNumbers,
          recalculatedGrnNumbers,
          removedManualMovementDocs,
          reversedInventoryBySku,
        },
      })
    );
  }

  if (
    removedVendorBillIds.length > 0 ||
    recalculatedVendorBillIds.length > 0 ||
    removedPaymentIds.length > 0
  ) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'payment',
        moduleName: 'Vendor Billing & Payment Ledger',
        recordId: poId,
        recordReference: targetPo.poNumber,
        currentUser: actor,
        summary: `Removed ${removedVendorBillIds.length} vendor bill(s), recalculated ${recalculatedVendorBillIds.length} bill(s), and reversed ${removedPaymentIds.length} payment ledger entry/entries (₹${reversedPaymentTotal.toFixed(2)}) following deletion of PO ${targetPo.poNumber}.`,
        changes: {
          removedVendorBillIds,
          removedVendorBillNumbers,
          recalculatedVendorBillIds,
          removedPaymentIds,
          reversedPaymentTotal,
        },
        snapshot: {
          sourcePoNumber: targetPo.poNumber,
          removedVendorBillNumbers,
          recalculatedVendorBillNumbers,
          removedPaymentIds,
          reversedPaymentTotal,
        },
      })
    );
  }

  if (removedSaleOrderIds.length > 0 || recalculatedSaleOrderIds.length > 0) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'sale-orders',
        moduleName: 'Sale Orders (SO)',
        recordId: poId,
        recordReference: targetPo.poNumber,
        currentUser: actor,
        summary: `Removed ${removedSaleOrderIds.length} auto-linked Party-to-Party Sale Order(s) (${removedSaleOrderNumbers.join(', ')}) following deletion of PO ${targetPo.poNumber}.`,
        changes: {
          removedSaleOrderIds,
          removedSaleOrderNumbers,
          recalculatedSaleOrderIds,
        },
        snapshot: {
          sourcePoNumber: targetPo.poNumber,
          removedSaleOrderNumbers,
        },
      })
    );
  }

  return {
    found: true,
    deletedPo: targetPo,
    nextState: {
      purchaseOrders: nextPurchaseOrders,
      grnRecords: nextGrnRecords,
      vendorBills: nextVendorBills,
      paymentTransactions: nextPaymentTransactions,
      manualStockMovements: nextManualStockMovements,
      saleOrders: nextSaleOrders,
    },
    summary,
    deletionAuditLog,
    lifecycleAuditLogs,
  };
}

/**
 * Preview helper (side-effect free) used by the Delete confirmation modal to show
 * the Admin every exact inventory, GRN, vendor bill, payment ledger, and linked SO
 * impact before confirming deletion.
 */
export function previewPurchaseOrderCascadeImpact(
  state: PurchaseOrderCascadeState,
  targetPoId: string
): PurchaseOrderCascadeSummary | null {
  const result = executePurchaseOrderCascadeDelete(state, targetPoId, {
    id: 'preview',
    name: 'Preview',
    role: 'Admin',
  });
  return result.summary;
}

export interface GrnCascadeSummary {
  grnId: string;
  rcvNumber: string;
  vendorName: string;
  grnTotalAmount: number;
  mode: 'Warehouse' | 'Direct Shipment';
  reopenedPoNumbers: string[];
  removedManualMovementIds: string[];
  removedManualMovementDocs: string[];
  removedVendorBillIds: string[];
  removedVendorBillNumbers: string[];
  removedPaymentIds: string[];
  reversedPaymentTotal: number;
  removedSaleOrderIds: string[];
  removedSaleOrderNumbers: string[];
  reversedInventoryBySku: ReversedInventorySkuImpact[];
  totalReversedUnits: number;
}

export interface GrnCascadeResult {
  found: boolean;
  deletedGrn: GRNRecord | null;
  nextState: PurchaseOrderCascadeState;
  summary: GrnCascadeSummary | null;
  deletionAuditLog: DeletionAuditLogRecord | null;
  lifecycleAuditLogs: PermanentLifecycleAuditRecord[];
}

/**
 * Pure, deterministic GRN Cascade Delete Engine.
 * Deleting a GRN (e.g., RCV-003) simultaneously:
 *  1. Removes the GRN from grnRecords (reversing its Warehouse Stock IN automatically).
 *  2. Removes any ManualStockMovement linked to that GRN's RCV number.
 *  3. Removes generated Vendor Bill(s) (e.g., BILL-003) linked to the GRN.
 *  4. Removes auto-linked Party-to-Party Sale Order(s) generated from Direct Shipment GRNs.
 *  5. Removes all Payment Ledger transactions linked to removed Vendor Bills, removed SOs, or the GRN.
 *  6. Reopens linked PO(s) that were closed by this GRN back to 'Pending Receiving' without
 *     altering any existing GRN -> PO reconciliation logic for active GRNs.
 *  7. Produces immutable permanent audit logs with full snapshots.
 */
export function executeGrnCascadeDelete(
  state: PurchaseOrderCascadeState,
  targetGrnId: string,
  actor: CascadeActor
): GrnCascadeResult {
  const targetGrn = state.grnRecords.find((g) => g.id === targetGrnId);
  if (!targetGrn) {
    return {
      found: false,
      deletedGrn: null,
      nextState: state,
      summary: null,
      deletionAuditLog: null,
      lifecycleAuditLogs: [],
    };
  }

  const rcvNorm = normStr(targetGrn.rcvNumber);
  const skuImpactMap = new Map<string, ReversedInventorySkuImpact>();

  const recordSkuImpact = (
    itemCode: string,
    itemName: string,
    uom: string,
    directionReversed: 'IN' | 'OUT',
    qty: number
  ) => {
    const cleanQty = Number(qty) || 0;
    if (cleanQty <= 0) return;
    const sku = normStr(itemCode);
    if (!sku) return;
    const existing = skuImpactMap.get(sku) || {
      itemCode: sku,
      itemName: itemName || itemCode,
      uom: uom || 'PCS',
      reversedInQty: 0,
      reversedOutQty: 0,
      netStockDelta: 0,
    };
    if (directionReversed === 'IN') {
      existing.reversedInQty = round2(existing.reversedInQty + cleanQty);
      existing.netStockDelta = round2(existing.netStockDelta - cleanQty);
    } else {
      existing.reversedOutQty = round2(existing.reversedOutQty + cleanQty);
      existing.netStockDelta = round2(existing.netStockDelta + cleanQty);
    }
    skuImpactMap.set(sku, existing);
  };

  // 1. Remove the target GRN & compute reversed Warehouse stock IN
  const nextGrnRecords = state.grnRecords.filter((g) => g.id !== targetGrn.id);
  const contributedToWarehouseStock =
    targetGrn.mode === 'Warehouse' && targetGrn.status !== 'Pending Approval';

  if (contributedToWarehouseStock) {
    for (const line of targetGrn.items || []) {
      recordSkuImpact(
        line.itemCode,
        line.itemName,
        line.uom,
        'IN',
        Number(line.receivedQuantity) || 0
      );
    }
  }

  // 2. Remove manual stock movements referencing this GRN
  const removedManualMovementIds: string[] = [];
  const removedManualMovementDocs: string[] = [];
  const nextManualStockMovements: ManualStockMovement[] = [];
  for (const mov of state.manualStockMovements) {
    const orderRefNorm = normStr(mov.orderNo);
    const docRefNorm = normStr(mov.docNumber);
    const matchesGrn =
      (Boolean(rcvNorm) && (orderRefNorm === rcvNorm || docRefNorm === rcvNorm));
    if (matchesGrn) {
      removedManualMovementIds.push(mov.id);
      removedManualMovementDocs.push(mov.docNumber);
      recordSkuImpact(mov.itemCode, mov.itemName, mov.uom, mov.direction, mov.quantity);
    } else {
      nextManualStockMovements.push(mov);
    }
  }

  // 3. Remove Vendor Bills generated from this GRN
  const removedVendorBillIds: string[] = [];
  const removedVendorBillNumbers: string[] = [];
  const removedBillIdSet = new Set<string>();
  const removedBillNumberSet = new Set<string>();
  const removedVendorBillsSnapshot: VendorBillRecord[] = [];
  const nextVendorBills: VendorBillRecord[] = [];

  for (const bill of state.vendorBills) {
    const billMatches =
      bill.grnId === targetGrn.id ||
      (Boolean(rcvNorm) && normStr(bill.rcvNumber) === rcvNorm) ||
      (Boolean(targetGrn.generatedBillNumber) &&
        normStr(bill.billNumber) === normStr(targetGrn.generatedBillNumber));
    if (billMatches) {
      removedVendorBillIds.push(bill.id);
      removedVendorBillNumbers.push(bill.billNumber);
      removedBillIdSet.add(bill.id);
      if (bill.billNumber) removedBillNumberSet.add(normStr(bill.billNumber));
      removedVendorBillsSnapshot.push(bill);
    } else {
      nextVendorBills.push(bill);
    }
  }

  // 4. Remove auto-linked Party-to-Party Sale Orders created from this GRN
  const removedSaleOrderIds: string[] = [];
  const removedSaleOrderNumbers: string[] = [];
  const removedSaleOrderIdSet = new Set<string>();
  const removedSaleOrderNumberSet = new Set<string>();
  const removedSaleOrdersSnapshot: SaleOrder[] = [];
  const nextSaleOrders: SaleOrder[] = [];

  for (const so of state.saleOrders) {
    const soMatches =
      so.orderType === 'Party-to-Party' &&
      (so.linkedGrnId === targetGrn.id ||
        (Boolean(rcvNorm) && normStr(so.linkedGrnNumber) === rcvNorm) ||
        (Boolean(targetGrn.linkedSoNumber) &&
          normStr(so.soNumber) === normStr(targetGrn.linkedSoNumber)));

    if (soMatches) {
      removedSaleOrderIds.push(so.id);
      removedSaleOrderNumbers.push(so.soNumber);
      removedSaleOrderIdSet.add(so.id);
      if (so.soNumber) removedSaleOrderNumberSet.add(normStr(so.soNumber));
      removedSaleOrdersSnapshot.push(so);
    } else {
      nextSaleOrders.push(so);
    }
  }

  // 5. Remove Payment Ledger entries linked to removed Vendor Bills, removed SOs, or this GRN
  const removedPaymentIds: string[] = [];
  let reversedPaymentTotal = 0;
  const removedPaymentsSnapshot: PaymentTransaction[] = [];
  const nextPaymentTransactions: PaymentTransaction[] = [];

  for (const tx of state.paymentTransactions) {
    const txDocNumNorm = normStr(tx.docNumber);
    const txRefNorm = normStr(tx.referenceNo);
    const txMatches =
      removedBillIdSet.has(tx.docId) ||
      removedSaleOrderIdSet.has(tx.docId) ||
      (txDocNumNorm !== '' &&
        (removedBillNumberSet.has(txDocNumNorm) ||
          removedSaleOrderNumberSet.has(txDocNumNorm) ||
          txDocNumNorm === rcvNorm)) ||
      (Boolean(rcvNorm) && txRefNorm === rcvNorm);

    if (txMatches) {
      removedPaymentIds.push(tx.id);
      reversedPaymentTotal = round2(reversedPaymentTotal + (Number(tx.amount) || 0));
      removedPaymentsSnapshot.push(tx);
    } else {
      nextPaymentTransactions.push(tx);
    }
  }

  // 6. Reopen linked Purchase Orders that were reconciled by this GRN (if no other GRN covers them)
  const linkedPoIdSet = new Set((targetGrn.linkedPoIds || []).filter(Boolean));
  const linkedPoNumSet = new Set((targetGrn.linkedPoNumbers || []).map(normStr).filter(Boolean));
  const reopenedPoNumbers: string[] = [];

  const nextPurchaseOrders = state.purchaseOrders.map((po) => {
    const matchesLinkedPo =
      linkedPoIdSet.has(po.id) ||
      linkedPoNumSet.has(normStr(po.poNumber)) ||
      (Boolean(rcvNorm) && normStr(po.reconciledGrnNumber) === rcvNorm);

    if (!matchesLinkedPo) return po;

    // Check if another active GRN still reconciles this PO
    const stillHasOtherGrn = nextGrnRecords.some((g) => grnMatchesPo(g, po));
    if (stillHasOtherGrn) return po;

    if (po.status === 'Closed' || po.status === 'Complete Receiving' || po.reconciledGrnNumber) {
      reopenedPoNumbers.push(po.poNumber);
      return {
        ...po,
        status: 'Pending Receiving' as const,
        reconciledGrnNumber: undefined,
        generatedBillNumber: undefined,
        lastUpdated: 'Today',
      };
    }
    return po;
  });

  const reversedInventoryBySku = Array.from(skuImpactMap.values()).sort((a, b) =>
    a.itemCode.localeCompare(b.itemCode)
  );
  const totalReversedUnits = round2(
    reversedInventoryBySku.reduce(
      (sum, row) => sum + row.reversedInQty + row.reversedOutQty,
      0
    )
  );

  const summary: GrnCascadeSummary = {
    grnId: targetGrn.id,
    rcvNumber: targetGrn.rcvNumber,
    vendorName: targetGrn.vendorName,
    grnTotalAmount: round2(Number(targetGrn.totalAmount) || 0),
    mode: targetGrn.mode,
    reopenedPoNumbers,
    removedManualMovementIds,
    removedManualMovementDocs,
    removedVendorBillIds,
    removedVendorBillNumbers,
    removedPaymentIds,
    reversedPaymentTotal,
    removedSaleOrderIds,
    removedSaleOrderNumbers,
    reversedInventoryBySku,
    totalReversedUnits,
  };

  const impactParts: string[] = [];
  if (totalReversedUnits > 0) {
    impactParts.push(
      `${totalReversedUnits} stock unit(s) reversed across ${reversedInventoryBySku.length} SKU(s)`
    );
  }
  if (removedVendorBillNumbers.length > 0) {
    impactParts.push(
      `${removedVendorBillNumbers.length} vendor bill(s) removed (${removedVendorBillNumbers.join(', ')})`
    );
  }
  if (removedPaymentIds.length > 0) {
    impactParts.push(
      `${removedPaymentIds.length} payment ledger entry/entries reversed (₹${reversedPaymentTotal.toFixed(2)})`
    );
  }
  if (removedSaleOrderNumbers.length > 0) {
    impactParts.push(
      `${removedSaleOrderNumbers.length} auto-linked SO(s) removed (${removedSaleOrderNumbers.join(', ')})`
    );
  }
  if (reopenedPoNumbers.length > 0) {
    impactParts.push(`reopened PO(s) ${reopenedPoNumbers.join(', ')} to Pending Receiving`);
  }

  const cascadeDetailText =
    impactParts.length > 0
      ? `Deleted GRN ${targetGrn.rcvNumber} (${targetGrn.vendorName}, ₹${summary.grnTotalAmount.toFixed(2)}) with cascade cleanup: ${impactParts.join('; ')}.`
      : `Deleted GRN ${targetGrn.rcvNumber} (${targetGrn.vendorName}, ₹${summary.grnTotalAmount.toFixed(2)}) with no dependent downstream records.`;

  const deletionAuditLog = createDeletionAuditLog({
    currentUser: actor,
    moduleKey: 'purchase-receiving',
    moduleName: 'Purchase Receiving (GRN)',
    recordId: targetGrn.id,
    recordTitle: targetGrn.rcvNumber,
    details: cascadeDetailText,
  });

  const lifecycleAuditLogs: PermanentLifecycleAuditRecord[] = [
    createLifecycleAuditRecord({
      action: 'DELETED',
      moduleKey: 'purchase-receiving',
      moduleName: 'Purchase Receiving (GRN)',
      recordId: targetGrn.id,
      recordReference: targetGrn.rcvNumber,
      currentUser: actor,
      summary: cascadeDetailText,
      changes: {
        vendorName: targetGrn.vendorName,
        totalAmount: summary.grnTotalAmount,
        cascadeSummary: summary,
      },
      snapshot: targetGrn,
    }),
  ];

  if (totalReversedUnits > 0 || removedManualMovementIds.length > 0) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'inventory',
        moduleName: 'Inventory',
        recordId: targetGrn.id,
        recordReference: targetGrn.rcvNumber,
        currentUser: actor,
        summary: `Reversed ${totalReversedUnits} warehouse stock unit(s) across ${reversedInventoryBySku.length} SKU(s) following deletion of GRN ${targetGrn.rcvNumber}.`,
        changes: {
          reversedInventoryBySku,
          removedManualMovementDocs,
        },
        snapshot: {
          sourceGrnNumber: targetGrn.rcvNumber,
          reversedInventoryBySku,
          removedManualMovementDocs,
        },
      })
    );
  }

  if (removedVendorBillIds.length > 0 || removedPaymentIds.length > 0) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'payment',
        moduleName: 'Vendor Billing & Payment Ledger',
        recordId: targetGrn.id,
        recordReference: targetGrn.rcvNumber,
        currentUser: actor,
        summary: `Removed ${removedVendorBillIds.length} vendor bill(s) (${removedVendorBillNumbers.join(', ') || 'None'}) and reversed ${removedPaymentIds.length} payment entry/entries (₹${reversedPaymentTotal.toFixed(2)}) following deletion of GRN ${targetGrn.rcvNumber}.`,
        changes: {
          removedVendorBillNumbers,
          removedPaymentIds,
          reversedPaymentTotal,
        },
        snapshot: {
          sourceGrnNumber: targetGrn.rcvNumber,
          removedVendorBills: removedVendorBillsSnapshot,
          removedPayments: removedPaymentsSnapshot,
        },
      })
    );
  }

  if (removedSaleOrderIds.length > 0) {
    lifecycleAuditLogs.push(
      createLifecycleAuditRecord({
        action: 'CASCADING_REVERSAL',
        moduleKey: 'sale-orders',
        moduleName: 'Sale Orders (SO)',
        recordId: targetGrn.id,
        recordReference: targetGrn.rcvNumber,
        currentUser: actor,
        summary: `Removed ${removedSaleOrderIds.length} auto-linked Party-to-Party Sale Order(s) (${removedSaleOrderNumbers.join(', ')}) following deletion of GRN ${targetGrn.rcvNumber}.`,
        changes: {
          removedSaleOrderIds,
          removedSaleOrderNumbers,
        },
        snapshot: {
          sourceGrnNumber: targetGrn.rcvNumber,
          removedSaleOrders: removedSaleOrdersSnapshot,
        },
      })
    );
  }

  return {
    found: true,
    deletedGrn: targetGrn,
    nextState: {
      purchaseOrders: nextPurchaseOrders,
      grnRecords: nextGrnRecords,
      vendorBills: nextVendorBills,
      paymentTransactions: nextPaymentTransactions,
      manualStockMovements: nextManualStockMovements,
      saleOrders: nextSaleOrders,
    },
    summary,
    deletionAuditLog,
    lifecycleAuditLogs,
  };
}

export function previewGrnCascadeImpact(
  state: PurchaseOrderCascadeState,
  targetGrnId: string
): GrnCascadeSummary | null {
  const result = executeGrnCascadeDelete(state, targetGrnId, {
    id: 'preview',
    name: 'Preview',
    role: 'Admin',
  });
  return result.summary;
}
