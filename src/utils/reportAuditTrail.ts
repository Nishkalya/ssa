import {
  AuditTrailEvent,
  AuditTrailLineItem,
  AuditTrailMovementRow,
  ReportAuditTrailDossier,
  TallyVendorLedgerSummary,
  TallyVoucherEntry,
} from '../types/reports';
import {
  DEFAULT_REORDER_LEVEL,
  ReportDatasetInput,
  computeDaysBetween,
  formatIndianINR,
  formatIndianNumber,
  formatTallyBalance,
  getAgingBucket,
  getTodayReportIso,
} from './reports';
import { buildPaymentLedgerRows, normalizeIsoDate } from './paymentLedger';
import type { GRNRecord, VendorBillRecord } from '../components/PurchaseReceivingView';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder } from '../types/saleOrders';

function sortEventsChronologically(events: AuditTrailEvent[]): AuditTrailEvent[] {
  const categoryOrder: Record<AuditTrailEvent['category'], number> = {
    master: 0,
    po: 1,
    grn: 2,
    bill: 3,
    'sale-order': 4,
    stock: 5,
    payment: 6,
  };
  return [...events].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.timestamp && b.timestamp && a.timestamp !== b.timestamp) {
      return a.timestamp.localeCompare(b.timestamp);
    }
    return categoryOrder[a.category] - categoryOrder[b.category];
  });
}

function findLinkedGrnsForPO(po: PurchaseOrder, grns: GRNRecord[]): GRNRecord[] {
  return grns.filter(
    (g) =>
      (Array.isArray(g.linkedPoIds) && g.linkedPoIds.includes(po.id)) ||
      (Array.isArray(g.linkedPoNumbers) && g.linkedPoNumbers.includes(po.poNumber)) ||
      (po.reconciledGrnNumber && g.rcvNumber === po.reconciledGrnNumber)
  );
}

function findLinkedBillsForPO(
  po: PurchaseOrder,
  linkedGrns: GRNRecord[],
  bills: VendorBillRecord[]
): VendorBillRecord[] {
  const grnIds = new Set(linkedGrns.map((g) => g.id));
  const rcvNumbers = new Set(linkedGrns.map((g) => g.rcvNumber));
  return bills.filter(
    (b) =>
      (po.generatedBillNumber && b.billNumber === po.generatedBillNumber) ||
      (Array.isArray(b.linkedPoNumbers) && b.linkedPoNumbers.includes(po.poNumber)) ||
      grnIds.has(b.grnId) ||
      rcvNumbers.has(b.rcvNumber)
  );
}

function findPartyMeta(partyName: string, data: ReportDatasetInput) {
  const clean = (partyName || '').trim().toLowerCase();
  return data.partyList.find((p) => p.name.trim().toLowerCase() === clean);
}

/**
 * 1. PROCUREMENT & GRN AUDIT TRAIL ("PO -> GRN -> Vendor Bill -> Linked SO -> Payments")
 */
export function buildProcurementAuditTrail(
  poId: string,
  data: ReportDatasetInput
): ReportAuditTrailDossier | null {
  const po = data.purchaseOrders.find((p) => p.id === poId);
  if (!po) return null;

  const partyMeta = findPartyMeta(po.vendorName, data);
  const linkedGrns = findLinkedGrnsForPO(po, data.grnRecords);
  const linkedBills = findLinkedBillsForPO(po, linkedGrns, data.vendorBills);

  const billIds = new Set(linkedBills.map((b) => b.id));
  const billNumbers = new Set(linkedBills.map((b) => b.billNumber));
  const linkedPayments = data.paymentTransactions.filter(
    (tx) =>
      tx.entryType === 'Vendor' &&
      (billIds.has(tx.docId) || billNumbers.has(tx.docNumber))
  );

  const grnNumbers = new Set(linkedGrns.map((g) => g.rcvNumber));
  const linkedSaleOrders = data.saleOrders.filter(
    (so) =>
      (so.linkedGrnNumber && grnNumbers.has(so.linkedGrnNumber)) ||
      (Array.isArray(so.linkedPoNumbers) && so.linkedPoNumbers.includes(po.poNumber))
  );

  const orderedUnits = po.items.reduce((s, i) => s + Number(i.orderedQty ?? i.qty ?? 0), 0);
  const receivedUnits =
    linkedGrns.length > 0
      ? linkedGrns.reduce((sum, g) => {
          const matching = g.items.filter((it) => it.poId === po.id || it.poNumber === po.poNumber);
          if (matching.length > 0) {
            return sum + matching.reduce((s, it) => s + Number(it.receivedQuantity || 0), 0);
          }
          return sum + (g.linkedPoIds.length <= 1 ? Number(g.totalUnitsReceived || 0) : 0);
        }, 0)
      : po.status === 'Closed' || po.status === 'Complete Receiving'
        ? po.items.reduce((s, i) => s + Number(i.receivingQty ?? i.qty ?? 0), 0)
        : 0;

  const totalBilled = linkedBills.reduce((s, b) => s + Number(b.grandTotal || 0), 0);
  const totalPaid = linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const effectivePayable = totalBilled > 0 ? totalBilled : Number(po.grandTotal || 0);
  const balanceDue = Math.max(0, Number((effectivePayable - totalPaid).toFixed(2)));

  const events: AuditTrailEvent[] = [];

  // Stage 1: PO Created
  events.push({
    id: `ev-po-${po.id}`,
    date: normalizeIsoDate(po.purchaseDate || po.createdAt),
    timestamp: po.createdAt,
    stage: 'Purchase Order Created',
    category: 'po',
    docNumber: po.poNumber,
    title: `PO raised for ${po.vendorName}`,
    description: `${po.items.length} line item(s), ${orderedUnits} unit(s) ordered. Subtotal ${formatIndianINR(po.subtotal)} + GST ${formatIndianINR(po.totalGst)}.`,
    amountText: formatIndianINR(po.grandTotal),
    qtyText: `${orderedUnits} units`,
    statusText: po.status,
  });

  // Stage 2: GRN / Goods Receipt
  for (const grn of linkedGrns) {
    events.push({
      id: `ev-grn-${grn.id}`,
      date: normalizeIsoDate(grn.receivingDate || grn.createdAt),
      timestamp: grn.createdAt,
      stage: grn.mode === 'Direct Shipment' ? 'GRN Direct Shipment Recorded' : 'GRN Warehouse Receipt',
      category: 'grn',
      docNumber: grn.rcvNumber,
      title: `Goods received (${grn.mode})${grn.challanNo ? ` · Challan ${grn.challanNo}` : ''}`,
      description: `Received ${grn.totalUnitsReceived} of ${grn.totalUnitsOrdered} unit(s)${
        grn.hasDiscrepancy ? ' (Quantity/Rate variance adjusted)' : ' (Exact match)'
      }.${grn.targetCustomerName ? ` Shipped directly to ${grn.targetCustomerName}.` : ''}${
        grn.remarks ? ` Note: ${grn.remarks}` : ''
      }`,
      amountText: formatIndianINR(grn.totalAmount),
      qtyText: `${grn.totalUnitsReceived} received`,
      statusText: grn.status,
    });
  }

  // Stage 3: Final Vendor Bill / Invoice Generated
  for (const bill of linkedBills) {
    events.push({
      id: `ev-bill-${bill.id}`,
      date: normalizeIsoDate(bill.billDate || bill.createdAt),
      timestamp: bill.createdAt,
      stage: 'Final Vendor Bill / Invoice Generated',
      category: 'bill',
      docNumber: bill.billNumber,
      title: `Vendor invoice booked against ${bill.rcvNumber}`,
      description: `Taxable ${formatIndianINR(bill.subtotal)} + GST ${formatIndianINR(bill.totalGst)} = ${formatIndianINR(bill.grandTotal)}. Linked PO(s): ${
        bill.linkedPoNumbers?.join(', ') || po.poNumber
      }.`,
      amountText: formatIndianINR(bill.grandTotal),
      statusText: bill.status,
    });
  }

  // Stage 4: Auto-Linked Sale Order (if Direct Shipment)
  for (const so of linkedSaleOrders) {
    events.push({
      id: `ev-so-${so.id}`,
      date: normalizeIsoDate(so.orderDate || so.createdAt),
      timestamp: so.createdAt,
      stage: 'Auto-Linked Sale Order Generated',
      category: 'sale-order',
      docNumber: so.soNumber,
      title: `Party-to-Party SO created for ${so.customerName}`,
      description: `Delivery to ${so.deliveryAddress || 'Customer site'} · ${so.items.length} item(s).`,
      amountText: formatIndianINR(so.grandTotal),
      statusText: so.status,
    });
  }

  // Stage 5: Payments Made
  for (const tx of linkedPayments) {
    events.push({
      id: `ev-pay-${tx.id}`,
      date: normalizeIsoDate(tx.paymentDate || tx.createdAt),
      timestamp: tx.createdAt,
      stage: tx.isAdvance ? 'Vendor Advance Paid' : 'Vendor Payment Settled',
      category: 'payment',
      docNumber: tx.referenceNo || tx.docNumber,
      title: `Paid ${formatIndianINR(tx.amount)} via ${tx.paymentMode}`,
      description: `Against ${tx.docNumber}${tx.referenceNo ? ` · Ref: ${tx.referenceNo}` : ''}${
        tx.remarks ? ` · ${tx.remarks}` : ''
      }`,
      amountText: formatIndianINR(tx.amount),
      statusText: 'Paid',
    });
  }

  // Line items: prefer Vendor Bill items -> GRN items -> PO items
  const lineItems: AuditTrailLineItem[] = po.items.map((it) => {
    const matchedGrnItem = linkedGrns
      .flatMap((g) => g.items)
      .find(
        (gi) =>
          (gi.poId === po.id || gi.poNumber === po.poNumber) &&
          gi.itemCode.trim().toUpperCase() === it.itemCode.trim().toUpperCase()
      );
    const ordered = Number(it.orderedQty ?? it.qty ?? 0);
    const finalQty = Number(matchedGrnItem?.receivedQuantity ?? it.receivingQty ?? it.qty ?? 0);
    const finalRate = Number(matchedGrnItem?.receivedRate ?? it.receivingRate ?? it.rate ?? 0);
    const finalAmount = Number(matchedGrnItem?.amount ?? it.amount ?? 0);

    return {
      id: it.id,
      code: it.itemCode,
      name: it.itemName,
      subText: it.itemSize || '—',
      uom: it.uom,
      orderedQty: ordered,
      qty: finalQty,
      rate: finalRate,
      gstPercent: it.gstPercent,
      amount: finalAmount,
      tag: finalQty !== ordered && linkedGrns.length > 0 ? 'Adjusted' : undefined,
    };
  });

  return {
    entityKind: 'Procurement & GRN',
    title: `${po.poNumber} — ${po.vendorName}`,
    subtitle: `Complete Purchase Order to GRN, Vendor Bill & Payment Audit Trail`,
    primaryDocNumber: po.poNumber,
    statusBadge: po.status,
    metrics: [
      {
        label: 'PO / Bill Value',
        value: formatIndianINR(totalBilled > 0 ? totalBilled : po.grandTotal),
        subText: totalBilled > 0 ? `Billed (${linkedBills[0]?.billNumber})` : 'PO Value (Bill pending)',
      },
      {
        label: 'Units Fulfillment',
        value: `${receivedUnits} / ${orderedUnits}`,
        subText:
          orderedUnits > 0
            ? `${Math.round((receivedUnits / orderedUnits) * 100)}% received`
            : 'No units',
        tone: receivedUnits >= orderedUnits && orderedUnits > 0 ? 'positive' : 'warning',
      },
      {
        label: 'Total Paid',
        value: formatIndianINR(totalPaid),
        subText: `${linkedPayments.length} payment(s)`,
        tone: totalPaid > 0 ? 'positive' : 'default',
      },
      {
        label: 'Balance Payable',
        value: formatIndianINR(balanceDue),
        subText: balanceDue <= 0.01 ? 'Fully Settled' : 'Open Payable',
        tone: balanceDue > 0.01 ? 'negative' : 'positive',
      },
    ],
    metadata: [
      { label: 'Vendor Name', value: po.vendorName },
      { label: 'Vendor GSTIN', value: partyMeta?.gstNumber || '—', mono: true },
      { label: 'PO Date', value: normalizeIsoDate(po.purchaseDate), mono: true },
      {
        label: 'Linked GRN(s)',
        value: linkedGrns.map((g) => g.rcvNumber).join(', ') || po.reconciledGrnNumber || 'Not Received Yet',
        mono: true,
      },
      {
        label: 'Final Bill / Invoice',
        value: linkedBills.map((b) => b.billNumber).join(', ') || po.generatedBillNumber || 'Not Generated Yet',
        mono: true,
      },
      {
        label: 'Linked Sale Order',
        value: linkedSaleOrders.map((s) => s.soNumber).join(', ') || 'Warehouse Stock / None',
        mono: true,
      },
    ],
    timeline: sortEventsChronologically(events),
    lineItems,
  };
}

/**
 * 2. SALES & INVOICES AUDIT TRAIL ("Origin PO/GRN or Warehouse -> SO Created -> Invoice -> Collections")
 */
export function buildSalesInvoiceAuditTrail(
  soId: string,
  data: ReportDatasetInput
): ReportAuditTrailDossier | null {
  const so = data.saleOrders.find((s) => s.id === soId);
  if (!so) return null;

  const partyMeta = findPartyMeta(so.customerName, data);
  const invoiceNumber = `INV-${so.soNumber}`;
  const linkedPayments = data.paymentTransactions.filter(
    (tx) =>
      tx.entryType === 'Sale Order' &&
      (tx.docId === so.id || tx.docNumber === invoiceNumber || tx.docNumber === so.soNumber)
  );

  const linkedGrn = so.linkedGrnNumber
    ? data.grnRecords.find((g) => g.rcvNumber === so.linkedGrnNumber || g.id === so.linkedGrnId)
    : undefined;
  const linkedPos = Array.isArray(so.linkedPoNumbers)
    ? data.purchaseOrders.filter((po) => so.linkedPoNumbers!.includes(po.poNumber))
    : [];

  const totalReceived = linkedPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
  const balanceDue = Math.max(0, Number((so.grandTotal - totalReceived).toFixed(2)));
  const paymentStatus =
    balanceDue <= 0.01 ? 'Paid' : totalReceived > 0 ? 'Partial Paid' : 'Unpaid';

  const events: AuditTrailEvent[] = [];

  // Origin POs (if Party-to-Party)
  for (const po of linkedPos) {
    events.push({
      id: `ev-so-po-${po.id}`,
      date: normalizeIsoDate(po.purchaseDate || po.createdAt),
      timestamp: po.createdAt,
      stage: 'Origin Purchase Order',
      category: 'po',
      docNumber: po.poNumber,
      title: `Source PO placed with ${po.vendorName}`,
      description: `Direct shipment procurement feeding this Party-to-Party Sale Order.`,
      amountText: formatIndianINR(po.grandTotal),
      statusText: po.status,
    });
  }

  // Origin GRN (if Party-to-Party)
  if (linkedGrn) {
    events.push({
      id: `ev-so-grn-${linkedGrn.id}`,
      date: normalizeIsoDate(linkedGrn.receivingDate || linkedGrn.createdAt),
      timestamp: linkedGrn.createdAt,
      stage: 'Direct Shipment GRN Linked',
      category: 'grn',
      docNumber: linkedGrn.rcvNumber,
      title: `Dispatched directly from ${linkedGrn.vendorName}`,
      description: `Challan ${linkedGrn.challanNo || '—'} · ${linkedGrn.totalUnitsReceived} unit(s) received & forwarded.`,
      amountText: formatIndianINR(linkedGrn.totalAmount),
      statusText: linkedGrn.status,
    });
  }

  // Sale Order & Invoice Created
  events.push({
    id: `ev-so-main-${so.id}`,
    date: normalizeIsoDate(so.orderDate || so.createdAt),
    timestamp: so.createdAt,
    stage: 'Sale Order & Invoice Created',
    category: 'sale-order',
    docNumber: invoiceNumber,
    title: `${so.orderType} Sale Order ${so.soNumber} billed to ${so.customerName}`,
    description: `${so.items.length} item(s) · Taxable ${formatIndianINR(so.subtotal)} + GST ${formatIndianINR(so.totalGst)}. ${
      so.affectsWarehouseStock
        ? 'Deducted from Main Warehouse stock.'
        : 'Party-to-Party direct dispatch (Warehouse stock untouched).'
    }`,
    amountText: formatIndianINR(so.grandTotal),
    qtyText: `${so.items.reduce((s, i) => s + Number(i.qty || 0), 0)} units`,
    statusText: so.status,
  });

  // Payment Receipts
  for (const tx of linkedPayments) {
    events.push({
      id: `ev-so-pay-${tx.id}`,
      date: normalizeIsoDate(tx.paymentDate || tx.createdAt),
      timestamp: tx.createdAt,
      stage: tx.isAdvance ? 'Customer Advance Received' : 'Customer Payment Collected',
      category: 'payment',
      docNumber: tx.referenceNo || tx.docNumber,
      title: `Received ${formatIndianINR(tx.amount)} via ${tx.paymentMode}`,
      description: `Ref: ${tx.referenceNo || '—'}${tx.remarks ? ` · ${tx.remarks}` : ''}`,
      amountText: formatIndianINR(tx.amount),
      statusText: 'Received',
    });
  }

  return {
    entityKind: 'Sales & Invoice',
    title: `${invoiceNumber} — ${so.customerName}`,
    subtitle: `${so.orderType} Sale Order lifecycle, GST invoice details, and payment collections`,
    primaryDocNumber: invoiceNumber,
    statusBadge: `${so.status} · ${paymentStatus}`,
    metrics: [
      {
        label: 'Invoice Grand Total',
        value: formatIndianINR(so.grandTotal),
        subText: `Taxable ${formatIndianINR(so.subtotal)} + GST ${formatIndianINR(so.totalGst)}`,
      },
      {
        label: 'Amount Collected',
        value: formatIndianINR(totalReceived),
        subText: `${linkedPayments.length} receipt(s)`,
        tone: totalReceived > 0 ? 'positive' : 'default',
      },
      {
        label: 'Balance Receivable',
        value: formatIndianINR(balanceDue),
        subText: paymentStatus,
        tone: balanceDue > 0.01 ? 'negative' : 'positive',
      },
      {
        label: 'Order Fulfillment',
        value: so.status,
        subText: so.orderType,
        tone: so.status === 'Completed' ? 'positive' : 'warning',
      },
    ],
    metadata: [
      { label: 'Customer Name', value: so.customerName },
      { label: 'Customer GSTIN', value: partyMeta?.gstNumber || '—', mono: true },
      { label: 'SO / Invoice Date', value: normalizeIsoDate(so.orderDate), mono: true },
      { label: 'Delivery Address', value: so.deliveryAddress || partyMeta?.address || '—' },
      {
        label: 'Stock Source',
        value: so.affectsWarehouseStock ? 'Main Warehouse Inventory' : `Direct Shipment (${so.linkedGrnNumber || 'GRN'})`,
      },
      {
        label: 'Origin PO(s)',
        value: so.linkedPoNumbers?.join(', ') || 'Direct Warehouse Sale',
        mono: true,
      },
    ],
    timeline: sortEventsChronologically(events),
    lineItems: so.items.map((it) => ({
      id: it.id,
      code: it.itemCode,
      name: it.itemName,
      subText: it.itemSize || '—',
      uom: it.uom,
      qty: it.qty,
      rate: it.rate,
      gstPercent: it.gstPercent,
      amount: it.amount,
    })),
    remarks: so.remarks,
  };
}

/**
 * 3. INVENTORY ITEM "POORI KUNDALI" (Works for active, low-stock, AND 0-stock "no maal" items!)
 */
export function buildInventoryItemAuditTrail(
  itemId: string,
  data: ReportDatasetInput
): ReportAuditTrailDossier | null {
  const item = data.itemsList.find((i) => i.id === itemId);
  if (!item) return null;

  const sku = item.code.trim().toUpperCase();
  const onHandQty = Number(data.warehouseStock[sku] ?? data.warehouseStock[item.code] ?? 0);
  const health =
    onHandQty <= 0 ? 'Out of Stock' : onHandQty <= DEFAULT_REORDER_LEVEL ? 'Low Stock' : 'Healthy';

  const events: AuditTrailEvent[] = [];
  const movements: AuditTrailMovementRow[] = [];

  // Master Creation baseline
  events.push({
    id: `ev-item-master-${item.id}`,
    date: normalizeIsoDate(item.lastUpdated),
    stage: 'Item Master Registered',
    category: 'master',
    docNumber: item.code,
    title: `${item.name} (${item.size || 'Standard'})`,
    description: `Category: ${item.category} · Base UoM: ${item.uom} · Status: ${item.status} · Reorder threshold: ${DEFAULT_REORDER_LEVEL} ${item.uom}.`,
    statusText: item.status,
  });

  let totalOrdered = 0;
  let totalWarehouseIn = 0;
  let totalDirectShip = 0;
  let totalSoldWarehouse = 0;
  let latestRate = 0;
  let latestRateDate = '';

  const considerRate = (rate: number, date: string) => {
    if (Number.isFinite(rate) && rate > 0 && (!latestRateDate || date >= latestRateDate)) {
      latestRate = rate;
      latestRateDate = date;
    }
  };

  // All Purchase Orders containing this SKU
  for (const po of data.purchaseOrders) {
    const poDate = normalizeIsoDate(po.purchaseDate || po.createdAt);
    for (const line of po.items || []) {
      if (line.itemCode.trim().toUpperCase() !== sku) continue;
      const qty = Number(line.orderedQty ?? line.qty ?? 0);
      totalOrdered += qty;
      considerRate(Number(line.receivingRate || line.rate || 0), poDate);

      events.push({
        id: `ev-item-po-${po.id}-${line.id}`,
        date: poDate,
        timestamp: po.createdAt,
        stage: 'Purchase Order Raised',
        category: 'po',
        docNumber: po.poNumber,
        title: `Ordered ${qty} ${line.uom} from ${po.vendorName}`,
        description: `Unit Rate ${formatIndianINR(line.rate)} + ${line.gstPercent}% GST · PO Status: ${po.status}.`,
        amountText: formatIndianINR(line.amount),
        qtyText: `${qty} ${line.uom}`,
        statusText: po.status,
      });

      movements.push({
        id: `mv-po-${po.id}-${line.id}`,
        date: poDate,
        type: 'PO Ordered',
        docNumber: po.poNumber,
        partyName: po.vendorName,
        qtyDelta: 0,
        displayQty: `${qty} ${line.uom}`,
        rate: Number(line.rate || 0),
        amount: Number(line.amount || 0),
        status: po.status,
      });
    }
  }

  // All GRNs containing this SKU
  for (const grn of data.grnRecords) {
    const grnDate = normalizeIsoDate(grn.receivingDate || grn.createdAt);
    for (const line of grn.items || []) {
      if (line.itemCode.trim().toUpperCase() !== sku) continue;
      const recQty = Number(line.receivedQuantity || 0);
      const isWarehouse = grn.mode === 'Warehouse';
      if (isWarehouse) totalWarehouseIn += recQty;
      else totalDirectShip += recQty;
      considerRate(Number(line.receivedRate || line.orderedRate || 0), grnDate);

      events.push({
        id: `ev-item-grn-${grn.id}-${line.id}`,
        date: grnDate,
        timestamp: grn.createdAt,
        stage: isWarehouse ? 'Warehouse Stock Received (GRN)' : 'Direct Shipment GRN',
        category: 'grn',
        docNumber: grn.rcvNumber,
        title: `Received ${recQty} ${line.uom} from ${grn.vendorName}`,
        description: `${isWarehouse ? 'Added to Warehouse Stock' : `Direct shipped to ${grn.targetCustomerName || 'Customer'}`} · PO ${line.poNumber} · Challan ${grn.challanNo || '—'}.`,
        amountText: formatIndianINR(line.amount),
        qtyText: isWarehouse ? `+${recQty} ${line.uom}` : `${recQty} ${line.uom}`,
        statusText: grn.status,
      });

      movements.push({
        id: `mv-grn-${grn.id}-${line.id}`,
        date: grnDate,
        type: isWarehouse ? 'GRN Inward' : 'Direct Ship',
        docNumber: grn.rcvNumber,
        partyName: grn.vendorName,
        qtyDelta: isWarehouse ? recQty : 0,
        displayQty: isWarehouse ? `+${recQty} ${line.uom}` : `${recQty} ${line.uom}`,
        rate: Number(line.receivedRate || line.orderedRate || 0),
        amount: Number(line.amount || 0),
        status: grn.status,
      });
    }
  }

  // All Vendor Bills containing this SKU
  for (const bill of data.vendorBills) {
    const billDate = normalizeIsoDate(bill.billDate || bill.createdAt);
    for (const line of bill.items || []) {
      if (line.itemCode.trim().toUpperCase() !== sku) continue;
      const qty = Number(line.receivedQuantity || line.orderedQuantity || 0);
      const rate = Number(line.receivedRate || line.orderedRate || 0);
      considerRate(rate, billDate);

      events.push({
        id: `ev-item-bill-${bill.id}-${line.id}`,
        date: billDate,
        timestamp: bill.createdAt,
        stage: 'Vendor Bill Booked',
        category: 'bill',
        docNumber: bill.billNumber,
        title: `Invoiced ${qty} ${line.uom} by ${bill.vendorName}`,
        description: `Final billed rate ${formatIndianINR(rate)} + ${line.gstPercent}% GST · GRN ${bill.rcvNumber}.`,
        amountText: formatIndianINR(line.amount),
        qtyText: `${qty} ${line.uom}`,
        statusText: bill.status,
      });

      movements.push({
        id: `mv-bill-${bill.id}-${line.id}`,
        date: billDate,
        type: 'Vendor Bill',
        docNumber: bill.billNumber,
        partyName: bill.vendorName,
        qtyDelta: 0,
        displayQty: `${qty} ${line.uom}`,
        rate,
        amount: Number(line.amount || 0),
        status: bill.status,
      });
    }
  }

  // All Sale Orders containing this SKU
  for (const so of data.saleOrders) {
    const soDate = normalizeIsoDate(so.orderDate || so.createdAt);
    for (const line of so.items || []) {
      if (line.itemCode.trim().toUpperCase() !== sku) continue;
      const qty = Number(line.qty || 0);
      if (so.affectsWarehouseStock) totalSoldWarehouse += qty;
      considerRate(Number(line.rate || 0), soDate);

      events.push({
        id: `ev-item-so-${so.id}-${line.id}`,
        date: soDate,
        timestamp: so.createdAt,
        stage: so.affectsWarehouseStock ? 'Warehouse Stock Sold (SO)' : 'Party-to-Party Sale',
        category: 'sale-order',
        docNumber: `INV-${so.soNumber}`,
        title: `Sold ${qty} ${line.uom} to ${so.customerName}`,
        description: `${so.orderType} Order (${so.soNumber}) · Sale Rate ${formatIndianINR(line.rate)} + ${line.gstPercent}% GST.`,
        amountText: formatIndianINR(line.amount),
        qtyText: so.affectsWarehouseStock ? `-${qty} ${line.uom}` : `${qty} ${line.uom}`,
        statusText: so.status,
      });

      movements.push({
        id: `mv-so-${so.id}-${line.id}`,
        date: soDate,
        type: 'Sale Outward',
        docNumber: `INV-${so.soNumber}`,
        partyName: so.customerName,
        qtyDelta: so.affectsWarehouseStock ? -qty : 0,
        displayQty: so.affectsWarehouseStock ? `-${qty} ${line.uom}` : `${qty} ${line.uom}`,
        rate: Number(line.rate || 0),
        amount: Number(line.amount || 0),
        status: so.status,
      });
    }
  }

  // All Marketing Field Stock Issues & Returns containing this SKU
  for (const issue of data.marketingStockIssues || []) {
    if (!issue.deductedFromMainInventory) continue;
    if (issue.itemCode.trim().toUpperCase() !== sku) continue;
    const rawQty = Number(issue.quantity || 0);
    if (!Number.isFinite(rawQty) || rawQty === 0) continue;
    const isReturn = rawQty < 0;
    const absQty = Math.abs(rawQty);
    const issueDate = normalizeIsoDate(issue.issueDate || issue.createdAt);
    if (isReturn) totalWarehouseIn += absQty;
    else totalSoldWarehouse += absQty;

    events.push({
      id: `ev-item-mkt-${issue.id}`,
      date: issueDate,
      timestamp: issue.createdAt,
      stage: isReturn ? 'Marketing Field Stock Returned' : 'Marketing Field Stock Issued',
      category: 'stock',
      docNumber: issue.issueNumber,
      title: isReturn
        ? `Returned ${absQty} ${issue.uom} from ${issue.employeeName}`
        : `Issued ${absQty} ${issue.uom} to ${issue.employeeName}`,
      description: issue.notes || `Processed by ${issue.issuedByName}.`,
      qtyText: isReturn ? `+${absQty} ${issue.uom}` : `-${absQty} ${issue.uom}`,
      statusText: isReturn ? 'Returned' : 'Issued',
    });

    movements.push({
      id: `mv-mkt-${issue.id}`,
      date: issueDate,
      type: isReturn ? 'Marketing Return' : 'Marketing Issue',
      docNumber: issue.issueNumber,
      partyName: issue.employeeName,
      qtyDelta: isReturn ? absQty : -absQty,
      displayQty: isReturn ? `+${absQty} ${issue.uom}` : `-${absQty} ${issue.uom}`,
      rate: latestRate,
      amount: Number((absQty * latestRate).toFixed(2)),
      status: isReturn ? 'Returned' : 'Issued',
    });
  }

  // All Manual Stock Movements & Indent Clearances containing this SKU
  for (const mov of data.manualStockMovements || []) {
    if (mov.itemCode.trim().toUpperCase() !== sku) continue;
    const qty = Math.abs(Number(mov.quantity || 0));
    if (qty <= 0) continue;
    const movDate = normalizeIsoDate(mov.date || mov.createdAt);
    const isIn = mov.direction === 'IN';
    if (isIn) totalWarehouseIn += qty;
    else totalSoldWarehouse += qty;
    considerRate(Number(mov.rate || 0), movDate);
    const effRate = Number(mov.rate || 0) > 0 ? Number(mov.rate) : latestRate;
    const effAmount = Number((qty * effRate).toFixed(2));

    events.push({
      id: `ev-item-man-${mov.id}`,
      date: movDate,
      timestamp: mov.createdAt,
      stage: mov.movementType,
      category: 'stock',
      docNumber: mov.docNumber,
      title: `${mov.movementType}: ${isIn ? '+' : '-'}${qty} ${mov.uom} (${mov.store})`,
      description: `${mov.partyOrUser}${mov.orderNo ? ` · Order ${mov.orderNo}` : ''}${
        mov.remarks ? ` · ${mov.remarks}` : ''
      }`,
      amountText: formatIndianINR(effAmount),
      qtyText: isIn ? `+${qty} ${mov.uom}` : `-${qty} ${mov.uom}`,
      statusText: mov.movementType === 'Indent Clearance' ? 'Cross-Verified' : 'Posted',
    });

    movements.push({
      id: `mv-man-${mov.id}`,
      date: movDate,
      type:
        mov.movementType === 'Indent Clearance'
          ? 'Indent Clearance'
          : isIn
          ? 'Manual Stock IN'
          : 'Manual Stock OUT',
      docNumber: mov.docNumber,
      partyName: mov.partyOrUser,
      qtyDelta: isIn ? qty : -qty,
      displayQty: isIn ? `+${qty} ${mov.uom}` : `-${qty} ${mov.uom}`,
      rate: effRate,
      amount: effAmount,
      status: mov.movementType === 'Indent Clearance' ? 'Cross-Verified' : 'Posted',
    });
  }

  const stockValue = Number((Math.max(0, onHandQty) * latestRate).toFixed(2));
  movements.sort((a, b) => b.date.localeCompare(a.date));

  return {
    entityKind: 'Inventory Item',
    title: `${item.name} (${item.code})`,
    subtitle: `Complete Item Kundali — Procurement, Warehouse Inward, Billing & Sales Movement Audit Trail`,
    primaryDocNumber: item.code,
    statusBadge: `${health} · ${item.status}`,
    metrics: [
      {
        label: 'Warehouse On-Hand',
        value: `${formatIndianNumber(onHandQty, 0)} ${item.uom}`,
        subText: onHandQty <= 0 ? 'Zero stock (Reorder required)' : `Reorder level: ${DEFAULT_REORDER_LEVEL}`,
        tone: health === 'Healthy' ? 'positive' : health === 'Low Stock' ? 'warning' : 'negative',
      },
      {
        label: 'Latest Unit Rate',
        value: formatIndianINR(latestRate),
        subText: latestRate > 0 ? `Valuation ${formatIndianINR(stockValue)}` : 'No billed rate yet',
      },
      {
        label: 'Total Procured / In',
        value: `${totalWarehouseIn} ${item.uom}`,
        subText: `${totalOrdered} ordered · ${totalDirectShip} direct-shipped`,
      },
      {
        label: 'Total Sold (Out)',
        value: `${totalSoldWarehouse} ${item.uom}`,
        subText: `${movements.length} total ERP movement(s)`,
      },
    ],
    metadata: [
      { label: 'SKU Code', value: item.code, mono: true },
      { label: 'Size / Spec', value: item.size || '—' },
      { label: 'Category', value: item.category || 'Uncategorized' },
      { label: 'Base UoM', value: item.uom, mono: true },
      { label: 'Catalog Status', value: item.status },
      { label: 'Last Master Update', value: item.lastUpdated || '—', mono: true },
    ],
    timeline: sortEventsChronologically(events),
    movements,
  };
}

/**
 * 4. PAYMENTS & AGING AUDIT TRAIL ("Kahan se aaya: PO -> GRN -> Bill/SO -> Every Payment Receipt")
 */
export function buildPaymentAuditTrail(
  rowId: string,
  entryType: 'Vendor' | 'Sale Order' | 'Debit Note',
  data: ReportDatasetInput
): ReportAuditTrailDossier | null {
  const todayIso = data.todayIso || getTodayReportIso();
  const ledgerRows = buildPaymentLedgerRows(
    data.vendorBills,
    data.saleOrders,
    data.paymentTransactions,
    false
  );
  const ledgerRow = ledgerRows.find((r) => r.id === rowId && r.entryType === entryType);
  if (!ledgerRow) return null;

  const ageDays = ledgerRow.balanceDue > 0.01 ? computeDaysBetween(ledgerRow.date, todayIso) : 0;
  const agingBucket = getAgingBucket(ledgerRow.balanceDue, ageDays);
  const partyMeta = findPartyMeta(ledgerRow.partyName, data);

  const events: AuditTrailEvent[] = [];
  let lineItems: AuditTrailLineItem[] = [];
  let originSummary = ledgerRow.sourceRef;

  if (entryType === 'Vendor') {
    const bill = data.vendorBills.find((b) => b.id === rowId || b.billNumber === ledgerRow.docNumber);
    const linkedGrn = bill
      ? data.grnRecords.find((g) => g.id === bill.grnId || g.rcvNumber === bill.rcvNumber)
      : undefined;
    const poNumbers = new Set<string>([
      ...(bill?.linkedPoNumbers || []),
      ...(linkedGrn?.linkedPoNumbers || []),
    ]);
    const linkedPos = data.purchaseOrders.filter(
      (po) =>
        poNumbers.has(po.poNumber) ||
        (linkedGrn && linkedGrn.linkedPoIds.includes(po.id)) ||
        (bill && po.generatedBillNumber === bill.billNumber)
    );

    if (linkedPos.length > 0) {
      originSummary = linkedPos.map((p) => p.poNumber).join(', ');
    }

    // 1. Origin PO(s)
    for (const po of linkedPos) {
      events.push({
        id: `ev-pay-po-${po.id}`,
        date: normalizeIsoDate(po.purchaseDate || po.createdAt),
        timestamp: po.createdAt,
        stage: 'Origin Purchase Order Cut',
        category: 'po',
        docNumber: po.poNumber,
        title: `PO raised with ${po.vendorName}`,
        description: `${po.items.length} item(s) ordered · PO Value ${formatIndianINR(po.grandTotal)} · Current PO Status: ${po.status}.`,
        amountText: formatIndianINR(po.grandTotal),
        statusText: po.status,
      });
    }

    // 2. Linked GRN
    if (linkedGrn) {
      events.push({
        id: `ev-pay-grn-${linkedGrn.id}`,
        date: normalizeIsoDate(linkedGrn.receivingDate || linkedGrn.createdAt),
        timestamp: linkedGrn.createdAt,
        stage: 'Goods Received (GRN)',
        category: 'grn',
        docNumber: linkedGrn.rcvNumber,
        title: `GRN ${linkedGrn.mode} · Challan ${linkedGrn.challanNo || '—'}`,
        description: `Received ${linkedGrn.totalUnitsReceived} of ${linkedGrn.totalUnitsOrdered} unit(s).`,
        amountText: formatIndianINR(linkedGrn.totalAmount),
        statusText: linkedGrn.status,
      });
    }

    // 3. Vendor Bill
    events.push({
      id: `ev-pay-bill-${ledgerRow.id}`,
      date: ledgerRow.date,
      timestamp: bill?.createdAt,
      stage: 'Vendor Bill Posted to Payment Ledger',
      category: 'bill',
      docNumber: ledgerRow.docNumber,
      title: `Payable created for ${ledgerRow.partyName}`,
      description: `Subtotal ${formatIndianINR(ledgerRow.subtotal)} + GST (${ledgerRow.gstPercent}%) ${formatIndianINR(ledgerRow.gstAmount)} = ${formatIndianINR(ledgerRow.totalAmount)}. Source: ${ledgerRow.sourceRef}.`,
      amountText: formatIndianINR(ledgerRow.totalAmount),
      statusText: bill?.status || 'Posted',
    });

    if (bill?.items && bill.items.length > 0) {
      lineItems = bill.items.map((it) => ({
        id: it.id,
        code: it.itemCode,
        name: it.itemName,
        subText: `${it.itemSize || '—'} · PO ${it.poNumber}`,
        uom: it.uom,
        orderedQty: it.orderedQuantity,
        qty: it.receivedQuantity,
        rate: it.receivedRate,
        gstPercent: it.gstPercent,
        amount: it.amount,
      }));
    }
  } else {
    // Sale Order Receivable
    const so = data.saleOrders.find((s) => s.id === rowId);
    if (so?.linkedPoNumbers && so.linkedPoNumbers.length > 0) {
      const originPos = data.purchaseOrders.filter((p) => so.linkedPoNumbers!.includes(p.poNumber));
      for (const po of originPos) {
        events.push({
          id: `ev-ar-po-${po.id}`,
          date: normalizeIsoDate(po.purchaseDate || po.createdAt),
          timestamp: po.createdAt,
          stage: 'Origin Purchase Order (Party-to-Party)',
          category: 'po',
          docNumber: po.poNumber,
          title: `Source PO with ${po.vendorName}`,
          description: `Supplied goods directly for customer Sale Order ${so.soNumber}.`,
          amountText: formatIndianINR(po.grandTotal),
          statusText: po.status,
        });
      }
    }
    if (so?.linkedGrnNumber) {
      const linkedGrn = data.grnRecords.find((g) => g.rcvNumber === so.linkedGrnNumber);
      if (linkedGrn) {
        events.push({
          id: `ev-ar-grn-${linkedGrn.id}`,
          date: normalizeIsoDate(linkedGrn.receivingDate || linkedGrn.createdAt),
          timestamp: linkedGrn.createdAt,
          stage: 'Direct Shipment GRN',
          category: 'grn',
          docNumber: linkedGrn.rcvNumber,
          title: `Direct dispatch to ${so.customerName}`,
          description: `${linkedGrn.totalUnitsReceived} unit(s) received & forwarded.`,
          amountText: formatIndianINR(linkedGrn.totalAmount),
          statusText: linkedGrn.status,
        });
      }
    }

    events.push({
      id: `ev-ar-so-${ledgerRow.id}`,
      date: ledgerRow.date,
      timestamp: so?.createdAt,
      stage: 'Sales Invoice Posted to Receivable Ledger',
      category: 'sale-order',
      docNumber: ledgerRow.docNumber,
      title: `Receivable created for ${ledgerRow.partyName}`,
      description: `${so?.orderType || 'Direct'} Sale Order · Taxable ${formatIndianINR(ledgerRow.subtotal)} + GST ${formatIndianINR(ledgerRow.gstAmount)}.`,
      amountText: formatIndianINR(ledgerRow.totalAmount),
      statusText: so?.status || 'Invoiced',
    });

    if (so?.items && so.items.length > 0) {
      lineItems = so.items.map((it) => ({
        id: it.id,
        code: it.itemCode,
        name: it.itemName,
        subText: it.itemSize || '—',
        uom: it.uom,
        qty: it.qty,
        rate: it.rate,
        gstPercent: it.gstPercent,
        amount: it.amount,
      }));
    }
  }

  // All payment settlements against this document
  for (const tx of ledgerRow.transactions) {
    events.push({
      id: `ev-pay-tx-${tx.id}`,
      date: normalizeIsoDate(tx.paymentDate || tx.createdAt),
      timestamp: tx.createdAt,
      stage:
        entryType === 'Vendor'
          ? tx.isAdvance
            ? 'Advance Paid to Vendor'
            : 'Payment Made to Vendor'
          : tx.isAdvance
            ? 'Advance Received from Customer'
            : 'Payment Received from Customer',
      category: 'payment',
      docNumber: tx.referenceNo || tx.docNumber,
      title: `${formatIndianINR(tx.amount)} via ${tx.paymentMode}`,
      description: `Ref: ${tx.referenceNo || '—'}${tx.remarks ? ` · ${tx.remarks}` : ''}`,
      amountText: formatIndianINR(tx.amount),
      statusText: 'Settled',
    });
  }

  return {
    entityKind: 'Payment Ledger',
    title: `${ledgerRow.docNumber} — ${ledgerRow.partyName}`,
    subtitle: `${
      entryType === 'Vendor' ? 'Accounts Payable' : 'Accounts Receivable'
    } Origin-to-Settlement Audit Trail`,
    primaryDocNumber: ledgerRow.docNumber,
    statusBadge: `${ledgerRow.status} · ${agingBucket}`,
    metrics: [
      {
        label: entryType === 'Vendor' ? 'Total Billed' : 'Total Invoiced',
        value: formatIndianINR(ledgerRow.totalAmount),
        subText: `GST ${formatIndianINR(ledgerRow.gstAmount)}`,
      },
      {
        label: entryType === 'Vendor' ? 'Total Paid' : 'Total Received',
        value: formatIndianINR(ledgerRow.paidAmount),
        subText: `${ledgerRow.transactions.length} transaction(s)`,
        tone: ledgerRow.paidAmount > 0 ? 'positive' : 'default',
      },
      {
        label: 'Balance Due',
        value: formatIndianINR(ledgerRow.balanceDue),
        subText: ledgerRow.status,
        tone: ledgerRow.balanceDue > 0.01 ? 'negative' : 'positive',
      },
      {
        label: 'Document Age',
        value: ledgerRow.balanceDue > 0.01 ? `${ageDays} Day(s)` : 'Settled',
        subText: agingBucket,
        tone: ageDays > 30 ? 'warning' : 'default',
      },
    ],
    metadata: [
      { label: entryType === 'Vendor' ? 'Vendor' : 'Customer', value: ledgerRow.partyName },
      { label: 'GSTIN', value: partyMeta?.gstNumber || '—', mono: true },
      { label: 'Document Date', value: ledgerRow.date, mono: true },
      { label: 'Origin Reference', value: originSummary, mono: true },
      { label: 'Ledger Type', value: ledgerRow.subLabel },
      { label: 'Phone', value: partyMeta?.phoneNumber || '—', mono: true },
    ],
    timeline: sortEventsChronologically(events),
    lineItems,
  };
}

/**
 * 5. TALLY VENDOR VOUCHER FULL AUDIT TRAIL (Purchase Bill OR Payment Voucher -> full PO/GRN/Bill/Payment chain)
 */
export function buildVendorVoucherAuditTrail(
  voucher: TallyVoucherEntry,
  data: ReportDatasetInput
): ReportAuditTrailDossier {
  if (voucher.vchType === 'Purchase') {
    const matchedBill = data.vendorBills.find(
      (b) => `vch-bill-${b.id}` === voucher.id || b.billNumber === voucher.vchNumber
    );
    if (matchedBill) {
      const paymentDossier = buildPaymentAuditTrail(matchedBill.id, 'Vendor', data);
      if (paymentDossier) {
        return {
          ...paymentDossier,
          entityKind: 'Vendor Tally Voucher',
          subtitle: `Tally Purchase Voucher (${voucher.vchNumber}) — Complete PO → GRN → Bill → Payment Audit Trail`,
        };
      }
    }
  } else {
    // Payment voucher: find the underlying bill it settled so user sees complete origin trail!
    const matchedTx = data.paymentTransactions.find((tx) => `vch-pay-${tx.id}` === voucher.id);
    if (matchedTx) {
      const paymentDossier = buildPaymentAuditTrail(matchedTx.docId, 'Vendor', data);
      if (paymentDossier) {
        return {
          ...paymentDossier,
          entityKind: 'Vendor Tally Voucher',
          title: `Payment ${voucher.vchNumber} — ${voucher.vendorName}`,
          subtitle: `Tally Payment Voucher of ${formatIndianINR(voucher.debit)} via ${voucher.paymentMode || 'Bank'} — Full Origin PO, GRN & Bill Trail`,
          primaryDocNumber: voucher.vchNumber,
          remarks: matchedTx.remarks || voucher.remarks,
        };
      }
    }
  }

  // Fallback standalone voucher dossier
  return {
    entityKind: 'Vendor Tally Voucher',
    title: `${voucher.vchNumber} — ${voucher.vendorName}`,
    subtitle: `${voucher.vchType} Voucher (${voucher.date})`,
    primaryDocNumber: voucher.vchNumber,
    statusBadge: `${voucher.vchType} · ${formatTallyBalance(voucher.runningBalance).formatted}`,
    metrics: [
      {
        label: voucher.vchType === 'Purchase' ? 'Credit (Bill)' : 'Debit (Paid)',
        value: formatIndianINR(voucher.vchType === 'Purchase' ? voucher.credit : voucher.debit),
      },
      {
        label: 'Running Balance',
        value: formatTallyBalance(voucher.runningBalance).formatted,
        tone: voucher.runningBalance > 0.01 ? 'negative' : 'positive',
      },
    ],
    metadata: [
      { label: 'Vendor', value: voucher.vendorName },
      { label: 'Voucher Date', value: voucher.date, mono: true },
      { label: 'Particulars', value: voucher.particulars },
      { label: 'Reference', value: voucher.reference, mono: true },
    ],
    timeline: [
      {
        id: voucher.id,
        date: voucher.date,
        stage: voucher.vchType === 'Purchase' ? 'Purchase Voucher' : 'Payment Voucher',
        category: voucher.vchType === 'Purchase' ? 'bill' : 'payment',
        docNumber: voucher.vchNumber,
        title: voucher.particulars,
        description: voucher.reference,
        amountText: formatIndianINR(voucher.vchType === 'Purchase' ? voucher.credit : voucher.debit),
      },
    ],
    lineItems: voucher.lineItems?.map((it, idx) => ({
      id: `${voucher.id}-${idx}`,
      code: it.itemCode,
      name: it.itemName,
      subText: it.itemSize,
      uom: it.uom,
      qty: it.qty,
      rate: it.rate,
      gstPercent: it.gstPercent,
      amount: it.amount,
    })),
    remarks: voucher.remarks,
  };
}

/**
 * 6. FULL VENDOR ACCOUNT KUNDALI (All POs, GRNs, Bills & Payments for a Vendor in one unified timeline)
 */
export function buildVendorAccountAuditTrail(
  vendorLedger: TallyVendorLedgerSummary,
  data: ReportDatasetInput
): ReportAuditTrailDossier {
  const vendorKey = vendorLedger.vendorKey;
  const partyMeta = findPartyMeta(vendorLedger.vendorName, data);

  const vendorPos = data.purchaseOrders.filter(
    (po) => po.vendorName.trim().toLowerCase() === vendorKey
  );
  const vendorGrns = data.grnRecords.filter(
    (g) => g.vendorName.trim().toLowerCase() === vendorKey
  );
  const vendorBills = data.vendorBills.filter(
    (b) => b.vendorName.trim().toLowerCase() === vendorKey
  );
  const vendorPayments = data.paymentTransactions.filter(
    (tx) => tx.entryType === 'Vendor' && tx.partyName.trim().toLowerCase() === vendorKey
  );

  const events: AuditTrailEvent[] = [];

  for (const po of vendorPos) {
    events.push({
      id: `va-po-${po.id}`,
      date: normalizeIsoDate(po.purchaseDate || po.createdAt),
      timestamp: po.createdAt,
      stage: 'Purchase Order Raised',
      category: 'po',
      docNumber: po.poNumber,
      title: `PO ${po.poNumber} (${po.items.length} item(s))`,
      description: `Status: ${po.status} · Subtotal ${formatIndianINR(po.subtotal)} + GST ${formatIndianINR(po.totalGst)}.`,
      amountText: formatIndianINR(po.grandTotal),
      statusText: po.status,
    });
  }

  for (const grn of vendorGrns) {
    events.push({
      id: `va-grn-${grn.id}`,
      date: normalizeIsoDate(grn.receivingDate || grn.createdAt),
      timestamp: grn.createdAt,
      stage: 'Goods Received (GRN)',
      category: 'grn',
      docNumber: grn.rcvNumber,
      title: `${grn.mode} Receiving · Challan ${grn.challanNo || '—'}`,
      description: `Linked PO(s): ${grn.linkedPoNumbers.join(', ') || '—'} · Received ${grn.totalUnitsReceived} unit(s).`,
      amountText: formatIndianINR(grn.totalAmount),
      statusText: grn.status,
    });
  }

  for (const bill of vendorBills) {
    events.push({
      id: `va-bill-${bill.id}`,
      date: normalizeIsoDate(bill.billDate || bill.createdAt),
      timestamp: bill.createdAt,
      stage: 'Vendor Bill Booked (Cr)',
      category: 'bill',
      docNumber: bill.billNumber,
      title: `Purchase Bill ${bill.billNumber}`,
      description: `GRN ${bill.rcvNumber} · PO(s): ${bill.linkedPoNumbers.join(', ') || '—'}.`,
      amountText: formatIndianINR(bill.grandTotal),
      statusText: bill.status,
    });
  }

  for (const tx of vendorPayments) {
    events.push({
      id: `va-pay-${tx.id}`,
      date: normalizeIsoDate(tx.paymentDate || tx.createdAt),
      timestamp: tx.createdAt,
      stage: 'Payment Settled (Dr)',
      category: 'payment',
      docNumber: tx.referenceNo || tx.docNumber,
      title: `Paid ${formatIndianINR(tx.amount)} via ${tx.paymentMode}`,
      description: `Against ${tx.docNumber}${tx.remarks ? ` · ${tx.remarks}` : ''}`,
      amountText: formatIndianINR(tx.amount),
      statusText: 'Paid',
    });
  }

  const bal = formatTallyBalance(vendorLedger.closingBalance);

  return {
    entityKind: 'Vendor Account',
    title: `${vendorLedger.vendorName} — Complete Vendor Kundali`,
    subtitle: `Every Purchase Order, GRN, Final Bill, and Payment Voucher in chronological order`,
    primaryDocNumber: partyMeta?.code || vendorLedger.vendorName,
    statusBadge: `Closing ${bal.formatted}`,
    metrics: [
      {
        label: 'Closing Balance',
        value: bal.formatted,
        subText: bal.side === 'Cr' ? 'Net Payable to Vendor' : 'Advance / Receivable',
        tone: vendorLedger.closingBalance > 0.01 ? 'negative' : 'positive',
      },
      {
        label: 'Total Credit (Bills)',
        value: formatIndianINR(vendorLedger.totalCredit),
        subText: `${vendorBills.length} bill(s)`,
      },
      {
        label: 'Total Debit (Paid)',
        value: formatIndianINR(vendorLedger.totalDebit),
        subText: `${vendorPayments.length} payment(s)`,
        tone: 'positive',
      },
      {
        label: 'POs & GRNs',
        value: `${vendorPos.length} PO / ${vendorGrns.length} GRN`,
        subText: `${events.length} total audit event(s)`,
      },
    ],
    metadata: [
      { label: 'Vendor Name', value: vendorLedger.vendorName },
      { label: 'GSTIN', value: vendorLedger.gstNumber, mono: true },
      { label: 'Phone', value: vendorLedger.phoneNumber, mono: true },
      { label: 'Address', value: partyMeta?.address || '—' },
      { label: 'Party Code', value: partyMeta?.code || '—', mono: true },
      { label: 'Last Activity', value: vendorLedger.lastActivityDate, mono: true },
    ],
    timeline: sortEventsChronologically(events),
  };
}
