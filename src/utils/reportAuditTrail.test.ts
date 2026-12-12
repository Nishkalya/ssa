import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInventoryItemAuditTrail,
  buildPaymentAuditTrail,
  buildProcurementAuditTrail,
  buildSalesInvoiceAuditTrail,
  buildVendorAccountAuditTrail,
  buildVendorVoucherAuditTrail,
} from './reportAuditTrail';
import { buildVendorLedgerTallyReport, ReportDatasetInput } from './reports';

const DATA: ReportDatasetInput = {
  todayIso: '2026-12-12',
  itemsList: [
    {
      id: 'item-1',
      code: 'PIPE-50',
      name: 'HDPE Conduit Pipe',
      size: '50mm',
      category: 'Pipes',
      uom: 'ROLL',
      lastUpdated: '2026-11-01',
      status: 'Active',
    },
    {
      id: 'item-zero',
      code: 'GASKET-00',
      name: 'Rubber Flange Gasket',
      size: '2 Inch',
      category: 'Consumables',
      uom: 'PCS',
      lastUpdated: '2026-12-01',
      status: 'Active',
    },
  ],
  partyList: [
    {
      id: 'v-1',
      code: 'VND-01',
      name: 'Apex Polymers',
      partyType: 'Vendor',
      gstNumber: '09AAAAP1234F1Z1',
      phoneNumber: '9810011223',
      address: 'Okhla Phase II, New Delhi',
      lastUpdated: '2026-11-01',
      status: 'Active',
    },
    {
      id: 'c-1',
      code: 'CST-01',
      name: 'Metro Builders',
      partyType: 'Customer',
      gstNumber: '07BBBBM9876K1Z9',
      phoneNumber: '9899001122',
      address: 'Noida Sector 62',
      lastUpdated: '2026-11-01',
      status: 'Active',
    },
  ],
  purchaseOrders: [
    {
      id: 'po-1',
      poNumber: 'PO-2026-010',
      vendorId: 'v-1',
      vendorName: 'Apex Polymers',
      purchaseDate: '2026-11-10',
      items: [
        {
          id: 'poi-1',
          itemCode: 'PIPE-50',
          itemName: 'HDPE Conduit Pipe',
          itemSize: '50mm',
          rate: 1000,
          orderedRate: 1000,
          gstPercent: 18,
          uom: 'ROLL',
          qty: 50,
          orderedQty: 50,
          receivingQty: 50,
          amount: 59000,
        },
      ],
      subtotal: 50000,
      totalGst: 9000,
      grandTotal: 59000,
      status: 'Closed',
      reconciledGrnNumber: 'RCV-2026-010',
      generatedBillNumber: 'BILL-2026-010',
      createdAt: '2026-11-10T09:00:00Z',
      lastUpdated: '2026-11-12T10:00:00Z',
    },
  ],
  grnRecords: [
    {
      id: 'grn-1',
      rcvNumber: 'RCV-2026-010',
      mode: 'Warehouse',
      vendorName: 'Apex Polymers',
      receivingDate: '2026-11-12',
      challanNo: 'CH-8841',
      remarks: 'Received in good condition',
      linkedPoIds: ['po-1'],
      linkedPoNumbers: ['PO-2026-010'],
      items: [
        {
          id: 'gi-1',
          poId: 'po-1',
          poNumber: 'PO-2026-010',
          itemCode: 'PIPE-50',
          itemName: 'HDPE Conduit Pipe',
          itemSize: '50mm',
          uom: 'ROLL',
          orderedQuantity: 50,
          receivedQuantity: 50,
          orderedRate: 1000,
          receivedRate: 1000,
          gstPercent: 18,
          amount: 59000,
        },
      ],
      totalUnitsOrdered: 50,
      totalUnitsReceived: 50,
      subtotal: 50000,
      totalGst: 9000,
      totalAmount: 59000,
      hasDiscrepancy: false,
      status: 'Completed',
      generatedBillNumber: 'BILL-2026-010',
      createdAt: '2026-11-12T10:00:00Z',
    },
  ],
  vendorBills: [
    {
      id: 'vb-1',
      billNumber: 'BILL-2026-010',
      grnId: 'grn-1',
      rcvNumber: 'RCV-2026-010',
      vendorName: 'Apex Polymers',
      billDate: '2026-11-13',
      linkedPoNumbers: ['PO-2026-010'],
      subtotal: 50000,
      totalGst: 9000,
      grandTotal: 59000,
      items: [
        {
          id: 'gi-1',
          poId: 'po-1',
          poNumber: 'PO-2026-010',
          itemCode: 'PIPE-50',
          itemName: 'HDPE Conduit Pipe',
          itemSize: '50mm',
          uom: 'ROLL',
          orderedQuantity: 50,
          receivedQuantity: 50,
          orderedRate: 1000,
          receivedRate: 1000,
          gstPercent: 18,
          amount: 59000,
        },
      ],
      status: 'Sent to Payment',
      createdAt: '2026-11-13T11:00:00Z',
    },
  ],
  saleOrders: [
    {
      id: 'so-1',
      soNumber: 'SO-2026-005',
      orderDate: '2026-11-20',
      customerId: 'c-1',
      customerName: 'Metro Builders',
      deliveryAddress: 'Noida Sector 62',
      orderType: 'Direct',
      status: 'Completed',
      items: [
        {
          id: 'soi-1',
          itemCode: 'PIPE-50',
          itemName: 'HDPE Conduit Pipe',
          itemSize: '50mm',
          uom: 'ROLL',
          qty: 20,
          rate: 1250,
          gstPercent: 18,
          amount: 29500,
        },
      ],
      subtotal: 25000,
      totalGst: 4500,
      grandTotal: 29500,
      affectsWarehouseStock: true,
      createdAt: '2026-11-20T09:00:00Z',
      lastUpdated: '2026-11-21T10:00:00Z',
    },
  ],
  warehouseStock: {
    'PIPE-50': 30,
    'GASKET-00': 0,
  },
  paymentTransactions: [
    {
      id: 'pay-v1',
      docId: 'vb-1',
      docNumber: 'BILL-2026-010',
      entryType: 'Vendor',
      partyName: 'Apex Polymers',
      paymentDate: '2026-11-18',
      amount: 25000,
      isAdvance: false,
      paymentMode: 'NEFT/RTGS',
      referenceNo: 'UTR-7711',
      remarks: 'First tranche',
      createdAt: '2026-11-18T14:00:00Z',
    },
    {
      id: 'pay-c1',
      docId: 'so-1',
      docNumber: 'INV-SO-2026-005',
      entryType: 'Sale Order',
      partyName: 'Metro Builders',
      paymentDate: '2026-11-25',
      amount: 15000,
      isAdvance: false,
      paymentMode: 'UPI',
      referenceNo: 'UPI-2233',
      remarks: 'Part receipt',
      createdAt: '2026-11-25T16:00:00Z',
    },
  ],
};

test('buildProcurementAuditTrail traces full PO -> GRN -> Vendor Bill -> Payment chain', () => {
  const dossier = buildProcurementAuditTrail('po-1', DATA);
  assert.ok(dossier);
  assert.equal(dossier.timeline.length, 4);
  assert.deepEqual(
    dossier.timeline.map((e) => e.category),
    ['po', 'grn', 'bill', 'payment']
  );
  assert.equal(dossier.lineItems?.length, 1);
  assert.equal(dossier.metrics[2].value, '₹25,000.00');
  assert.equal(dossier.metrics[3].value, '₹34,000.00');
});

test('buildSalesInvoiceAuditTrail traces Sale Order invoice and customer collection', () => {
  const dossier = buildSalesInvoiceAuditTrail('so-1', DATA);
  assert.ok(dossier);
  assert.equal(dossier.primaryDocNumber, 'INV-SO-2026-005');
  assert.equal(dossier.timeline.length, 2);
  assert.equal(dossier.timeline[0].category, 'sale-order');
  assert.equal(dossier.timeline[1].category, 'payment');
  assert.equal(dossier.metrics[2].value, '₹14,500.00');
});

test('buildInventoryItemAuditTrail works for both active-stock and 0-stock items ("no maal")', () => {
  const activeDossier = buildInventoryItemAuditTrail('item-1', DATA);
  assert.ok(activeDossier);
  // Master + PO + GRN + Vendor Bill + Sale Order = 5 chronological audit events
  assert.equal(activeDossier.timeline.length, 5);
  assert.equal(activeDossier.movements?.length, 4);
  assert.equal(activeDossier.metrics[0].value, '30 ROLL');

  const zeroDossier = buildInventoryItemAuditTrail('item-zero', DATA);
  assert.ok(zeroDossier);
  assert.equal(zeroDossier.primaryDocNumber, 'GASKET-00');
  assert.equal(zeroDossier.metrics[0].value, '0 PCS');
  assert.equal(zeroDossier.timeline.length, 1);
  assert.equal(zeroDossier.movements?.length, 0);
});

test('buildPaymentAuditTrail traces Vendor payment back to origin PO, GRN, Bill, and settlements', () => {
  const dossier = buildPaymentAuditTrail('vb-1', 'Vendor', DATA);
  assert.ok(dossier);
  assert.deepEqual(
    dossier.timeline.map((e) => e.category),
    ['po', 'grn', 'bill', 'payment']
  );
  assert.equal(dossier.lineItems?.length, 1);
});

test('buildVendorVoucherAuditTrail & buildVendorAccountAuditTrail show complete Tally trail', () => {
  const ledgers = buildVendorLedgerTallyReport(DATA, { search: '', dateRange: 'all', party: 'ALL' });
  assert.equal(ledgers.length, 1);

  const paymentVoucher = ledgers[0].vouchers.find((v) => v.vchType === 'Payment');
  assert.ok(paymentVoucher);
  const vchDossier = buildVendorVoucherAuditTrail(paymentVoucher, DATA);
  assert.equal(vchDossier.timeline.length, 4);

  const acctDossier = buildVendorAccountAuditTrail(ledgers[0], DATA);
  assert.equal(acctDossier.timeline.length, 4);
  assert.equal(acctDossier.metrics[0].value, '₹34,000.00 Cr');
});
