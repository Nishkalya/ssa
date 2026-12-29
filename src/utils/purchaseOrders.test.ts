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
  getAvailablePOsForReceiving,
  validateGrnSubmission,
  isPOApproved,
  getPOActionVisibility,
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

test('calculatePOCounts counts states accurately including pendingReceiving and Closed', () => {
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
    {
      id: 'po-4',
      poNumber: 'PO-104',
      vendorName: 'Vendor 4',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 400,
      totalGst: 0,
      grandTotal: 400,
      status: 'Closed',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  const counts = calculatePOCounts(orders);
  assert.equal(counts.allReport, 4);
  assert.equal(counts.pendingApproval, 1);
  assert.equal(counts.pendingSendingVendor, 1);
  assert.equal(counts.pendingReceiving, 1);
  assert.equal(counts.completeReceiving, 1);
  assert.equal(filterPurchaseOrders(orders, 'Complete Receiving', '').length, 1);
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

test('reconcilePurchaseOrdersWithGRN reconciles over-quantities, rates, extra items, totals, and transitions PO to Closed', () => {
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

  assert.equal(reconciled[0].status, 'Closed');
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

test('getAvailablePOsForReceiving excludes POs with active GRNs or Closed status and filters by locked vendor', () => {
  const orders: PurchaseOrder[] = [
    {
      id: 'po-1',
      poNumber: 'PO-101',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 100,
      totalGst: 0,
      grandTotal: 100,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-2',
      poNumber: 'PO-102',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 200,
      totalGst: 0,
      grandTotal: 200,
      status: 'Pending Approval',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-3',
      poNumber: 'PO-103',
      vendorName: 'Vendor Beta',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 300,
      totalGst: 0,
      grandTotal: 300,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-4',
      poNumber: 'PO-104',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 400,
      totalGst: 0,
      grandTotal: 400,
      status: 'Closed',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  // PO-101 already has a Pending Approval GRN -> immediately excluded
  const grns = [
    {
      id: 'grn-1',
      status: 'Pending Approval',
      linkedPoIds: ['po-1'],
      linkedPoNumbers: ['PO-101'],
    },
  ];

  const allAvailable = getAvailablePOsForReceiving(orders, grns);
  assert.deepEqual(
    allAvailable.map((p) => p.poNumber),
    ['PO-102', 'PO-103']
  );

  // Locked to Vendor Alpha -> strictly excludes Vendor Beta
  const vendorAlphaOnly = getAvailablePOsForReceiving(orders, grns, 'Vendor Alpha');
  assert.deepEqual(
    vendorAlphaOnly.map((p) => p.poNumber),
    ['PO-102']
  );
});

test('validateGrnSubmission blocks duplicate PO receiving and cross-vendor PO mixing', () => {
  const orders: PurchaseOrder[] = [
    {
      id: 'po-1',
      poNumber: 'PO-101',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 100,
      totalGst: 0,
      grandTotal: 100,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-2',
      poNumber: 'PO-102',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 150,
      totalGst: 0,
      grandTotal: 150,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-3',
      poNumber: 'PO-103',
      vendorName: 'Vendor Beta',
      purchaseDate: '12/09/2026',
      items: [],
      subtotal: 200,
      totalGst: 0,
      grandTotal: 200,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  // 1. Valid multi-PO selection for same vendor
  const sameVendorRes = validateGrnSubmission({
    selectedPoIds: ['po-1', 'po-2'],
    stackedItems: [
      { poId: 'po-1', poNumber: 'PO-101' },
      { poId: 'po-2', poNumber: 'PO-102' },
    ],
    orders,
    existingGrns: [],
    lockedVendorName: 'Vendor Alpha',
  });
  assert.equal(sameVendorRes.valid, true);
  assert.equal(sameVendorRes.resolvedVendorName, 'Vendor Alpha');

  // 2. Blocked: mixing two different vendors in one GRN
  const mixedVendorRes = validateGrnSubmission({
    selectedPoIds: ['po-1', 'po-3'],
    stackedItems: [
      { poId: 'po-1', poNumber: 'PO-101' },
      { poId: 'po-3', poNumber: 'PO-103' },
    ],
    orders,
    existingGrns: [],
    lockedVendorName: 'Vendor Alpha',
  });
  assert.equal(mixedVendorRes.valid, false);
  assert.match(mixedVendorRes.error || '', /one vendor/i);

  // 3. Blocked: PO already has an active GRN
  const duplicateRes = validateGrnSubmission({
    selectedPoIds: ['po-1'],
    stackedItems: [{ poId: 'po-1', poNumber: 'PO-101' }],
    orders,
    existingGrns: [
      {
        id: 'grn-existing',
        status: 'Pending Approval',
        linkedPoIds: ['po-1'],
        linkedPoNumbers: ['PO-101'],
      },
    ],
    lockedVendorName: 'Vendor Alpha',
  });
  assert.equal(duplicateRes.valid, false);
  assert.match(duplicateRes.error || '', /already been received or closed/i);
});

test('reconcilePurchaseOrdersWithGRN closes multiple linked POs from the same vendor and handles empty item codes', () => {
  const orders: PurchaseOrder[] = [
    {
      id: 'po-1',
      poNumber: 'PO-201',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [
        {
          id: 'l-1',
          itemCode: '',
          itemName: 'CUSTOM BOARD',
          itemSize: '10X10',
          rate: 40,
          gstPercent: 18,
          uom: 'SHEET',
          qty: 2,
          amount: 94.4,
        },
      ],
      subtotal: 80,
      totalGst: 14.4,
      grandTotal: 94.4,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
    {
      id: 'po-2',
      poNumber: 'PO-202',
      vendorName: 'Vendor Alpha',
      purchaseDate: '12/09/2026',
      items: [
        {
          id: 'l-2',
          itemCode: 'ITM-09',
          itemName: 'PACKING TAPE',
          itemSize: '2 INCH',
          rate: 30,
          gstPercent: 0,
          uom: 'ROLL',
          qty: 3,
          amount: 90,
        },
      ],
      subtotal: 90,
      totalGst: 0,
      grandTotal: 90,
      status: 'Pending Receiving',
      createdAt: '',
      lastUpdated: 'Today',
    },
  ];

  const reconciled = reconcilePurchaseOrdersWithGRN(
    orders,
    ['po-1', 'po-2'],
    [
      {
        id: 'g-1',
        poId: 'po-1',
        poNumber: 'PO-201',
        itemCode: '',
        itemName: 'CUSTOM BOARD',
        itemSize: '10X10',
        uom: 'SHEET',
        orderedQuantity: 2,
        receivedQuantity: 5,
        orderedRate: 40,
        receivedRate: 40,
        gstPercent: 18,
      },
      {
        id: 'g-2',
        poId: 'po-2',
        poNumber: 'PO-202',
        itemCode: 'ITM-09',
        itemName: 'PACKING TAPE',
        itemSize: '2 INCH',
        uom: 'ROLL',
        orderedQuantity: 3,
        receivedQuantity: 4,
        orderedRate: 30,
        receivedRate: 30,
        gstPercent: 0,
      },
    ],
    'RCV-010',
    'BILL-010'
  );

  assert.equal(reconciled[0].status, 'Closed');
  assert.equal(reconciled[0].items[0].qty, 5);
  assert.equal(reconciled[0].grandTotal, 236);
  assert.equal(reconciled[1].status, 'Closed');
  assert.equal(reconciled[1].items[0].qty, 4);
  assert.equal(reconciled[1].grandTotal, 120);
});

test('isPOApproved and getPOActionVisibility hide Print, PDF, Vendor Debit-Credit Ledger, and Convert to Bill until approved while keeping Delete accessible', () => {
  for (const unapprovedStatus of ['Draft', 'Pending Approval'] as const) {
    assert.equal(isPOApproved({ status: unapprovedStatus }), false);
    const hidden = getPOActionVisibility(
      { status: unapprovedStatus },
      { canDeletePO: true, hasReceivingRoute: true }
    );
    assert.equal(hidden.canPrint, false);
    assert.equal(hidden.canDownloadPdf, false);
    assert.equal(hidden.canViewDebitCreditLedger, false);
    assert.equal(hidden.canConvertToBill, false);
    assert.equal(hidden.canApprove, true);
    assert.equal(hidden.canDelete, true);
  }

  for (const approvedOpenStatus of [
    'Pending Sending Vendor',
    'Pending Receiving',
    'Complete Receiving',
  ] as const) {
    assert.equal(isPOApproved({ status: approvedOpenStatus }), true);
    const visible = getPOActionVisibility(
      { status: approvedOpenStatus },
      { canDeletePO: true, hasReceivingRoute: true }
    );
    assert.equal(visible.canPrint, true);
    assert.equal(visible.canDownloadPdf, true);
    assert.equal(visible.canViewDebitCreditLedger, true);
    assert.equal(visible.canConvertToBill, true);
    assert.equal(visible.canApprove, false);
    assert.equal(visible.canDelete, true);
  }

  const closedVis = getPOActionVisibility(
    { status: 'Closed' },
    { canDeletePO: true, hasReceivingRoute: true }
  );
  assert.equal(closedVis.canPrint, true);
  assert.equal(closedVis.canDownloadPdf, true);
  assert.equal(closedVis.canViewDebitCreditLedger, true);
  assert.equal(closedVis.canConvertToBill, false);
  assert.equal(closedVis.canDelete, true);

  const nonAdminVis = getPOActionVisibility(
    { status: 'Pending Approval' },
    { canDeletePO: false, hasReceivingRoute: true }
  );
  assert.equal(nonAdminVis.canDelete, false);
});

