import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLineAmount,
  calculatePOTotals,
  calculatePOCounts,
  filterPurchaseOrders,
  createPurchaseOrder,
  changeLineItemProduct,
  reconcilePurchaseOrdersWithGRN,
  formatINR,
} from './purchaseOrders';
import { POLineItem, PurchaseOrder } from '../types/purchaseOrders';

test('calculateLineAmount calculates base and GST properly', () => {
  assert.equal(calculateLineAmount(20.3, 1, 0), 20.3);
  assert.equal(calculateLineAmount(100, 2, 18), 236);
});

test('calculatePOTotals computes subtotal, GST and grandTotal accurately', () => {
  const items: POLineItem[] = [
    {
      id: 'item-1',
      itemCode: 'ITM-01',
      itemName: 'ADHESIVE TAPE - ABRO MASKING',
      itemSize: '1 INCH X 25 MTR',
      rate: 20.3,
      gstPercent: 0,
      uom: 'ROLL',
      qty: 1,
      amount: 20.3,
    },
  ];

  const totals = calculatePOTotals(items);
  assert.equal(totals.subtotal, 20.3);
  assert.equal(totals.totalGst, 0);
  assert.equal(totals.grandTotal, 20.3);
  assert.equal(formatINR(totals.grandTotal), '₹20.30');
});

test('calculatePOCounts counts states accurately including pendingReceiving', () => {
  const orders: PurchaseOrder[] = [
    {
      id: 'po-1',
      poNumber: 'PO-101',
      vendorName: 'Apex Packaging',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 100,
      totalGst: 18,
      grandTotal: 118,
      status: 'Pending Approval',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-2',
      poNumber: 'PO-102',
      vendorName: 'National Adhesives',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 200,
      totalGst: 0,
      grandTotal: 200,
      status: 'Pending Sending Vendor',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-3',
      poNumber: 'PO-103',
      vendorName: 'Vendor 3',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 300,
      totalGst: 0,
      grandTotal: 300,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  const counts = calculatePOCounts(orders);
  assert.equal(counts.allReport, 3);
  assert.equal(counts.pendingApproval, 1);
  assert.equal(counts.pendingSendingVendor, 1);
  assert.equal(counts.pendingReceiving, 1);
  assert.equal(counts.completeReceiving, 0);
});

test('createPurchaseOrder adds order with calculated totals and default Pending Approval status', () => {
  const items: POLineItem[] = [
    {
      id: '1',
      itemCode: 'ITM-01',
      itemName: 'ADHESIVE TAPE',
      itemSize: '1 INCH',
      rate: 50,
      gstPercent: 12,
      uom: 'ROLL',
      qty: 2,
      amount: 112,
    },
  ];

  const list = createPurchaseOrder([], {
    poNumber: 'PO-103',
    vendorName: 'Test Vendor',
    purchaseDate: '12/09/2026',
    items,
  });

  assert.equal(list.length, 1);
  assert.equal(list[0].poNumber, 'PO-103');
  assert.equal(list[0].subtotal, 100);
  assert.equal(list[0].totalGst, 12);
  assert.equal(list[0].grandTotal, 112);
  assert.equal(list[0].status, 'Pending Approval');
});

test('changeLineItemProduct updates line item details and recalculates amount correctly', () => {
  const items: POLineItem[] = [
    {
      id: 'item-1',
      itemCode: 'ITM-01',
      itemName: 'ADHESIVE TAPE - ABRO MASKING',
      itemSize: '1 INCH X 25 MTR',
      rate: 20.3,
      gstPercent: 0,
      uom: 'ROLL',
      qty: 2,
      amount: 40.6,
    },
  ];

  const updated = changeLineItemProduct(items, 'item-1', {
    id: 'item-4',
    code: 'ITM-02',
    name: 'MUDA BOARD',
    size: '2.9 MM - 31X41 INCH',
    uom: 'SHEET',
  });

  assert.equal(updated.length, 1);
  assert.equal(updated[0].itemCode, 'ITM-02');
  assert.equal(updated[0].itemName, 'MUDA BOARD');
  assert.equal(updated[0].itemSize, '2.9 MM - 31X41 INCH');
  assert.equal(updated[0].uom, 'SHEET');
  assert.equal(updated[0].qty, 2);
  assert.equal(updated[0].rate, 20.3);
  assert.equal(updated[0].amount, 40.6);
});

test('reconcilePurchaseOrdersWithGRN reconciles over-quantities, rates, extra items, totals, and transitions PO to Complete Receiving', () => {
  const orders: PurchaseOrder[] = [
    {
      id: 'po-101',
      poNumber: 'PO-101',
      vendorName: 'Apex Packaging & Boards',
      purchaseDate: '12/09/2026',
      items: [
        {
          id: 'line-1',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE - ABRO MASKING',
          itemSize: '1 INCH X 25 MTR',
          rate: 20,
          gstPercent: 10,
          uom: 'ROLL',
          qty: 5,
          amount: 110,
        },
      ],
      subtotal: 100,
      totalGst: 10,
      grandTotal: 110,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  // Received 8 rolls instead of 5 at rate 25, plus an extra item (2 sheets @ 50 with 0% GST)
  const reconciled = reconcilePurchaseOrdersWithGRN(
    orders,
    ['po-101'],
    [
      {
        id: 'grn-1',
        poId: 'po-101',
        poNumber: 'PO-101',
        itemCode: 'ITM-01',
        itemName: 'ADHESIVE TAPE - ABRO MASKING',
        itemSize: '1 INCH X 25 MTR',
        uom: 'ROLL',
        orderedQuantity: 5,
        receivedQuantity: 8,
        orderedRate: 20,
        receivedRate: 25,
        gstPercent: 10,
      },
      {
        id: 'grn-extra-1',
        poNumber: 'EXTRA',
        itemCode: 'ITM-02',
        itemName: 'MUDA BOARD',
        itemSize: '2.9 MM',
        uom: 'SHEET',
        orderedQuantity: 0,
        receivedQuantity: 2,
        orderedRate: 50,
        receivedRate: 50,
        gstPercent: 0,
      },
    ],
    'RCV-001',
    'BILL-001'
  );

  assert.equal(reconciled[0].status, 'Complete Receiving');
  assert.equal(reconciled[0].reconciledGrnNumber, 'RCV-001');
  assert.equal(reconciled[0].generatedBillNumber, 'BILL-001');
  assert.equal(reconciled[0].items.length, 2);
  // First item: orderedQty preserved as 5, qty & receivingQty updated to 8, rate & receivingRate updated to 25
  assert.equal(reconciled[0].items[0].orderedQty, 5);
  assert.equal(reconciled[0].items[0].qty, 8);
  assert.equal(reconciled[0].items[0].receivingQty, 8);
  assert.equal(reconciled[0].items[0].orderedRate, 20);
  assert.equal(reconciled[0].items[0].rate, 25);
  assert.equal(reconciled[0].items[0].receivingRate, 25);
  // Subtotal: (8 * 25) + (2 * 50) = 200 + 100 = 300
  // GST: 200 * 10% = 20
  // GrandTotal: 320
  assert.equal(reconciled[0].subtotal, 300);
  assert.equal(reconciled[0].totalGst, 20);
  assert.equal(reconciled[0].grandTotal, 320);
});
