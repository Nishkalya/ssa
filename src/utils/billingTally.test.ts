import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalBillingVouchers,
  calculateBillingTallyMetrics,
  canPunchBillingRow,
  generateTallyJsonPackage,
  generateTallyPrimeXml,
  normalizeCloudErpPayload,
  reconcileLocalWithCloudErp,
} from './billingTally';
import type { VendorBillRecord } from '../components/PurchaseReceivingView';
import { SaleOrder } from '../types/saleOrders';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import { PartyRecord } from '../types/partyManagement';
import { PaymentTransaction } from '../types/payment';
import { CloudErpVoucherRecord, TallyPunchRecord } from '../types/billingTally';

const PARTIES: PartyRecord[] = [
  {
    id: 'p-1',
    code: 'VND-001',
    name: 'Shree Masala',
    partyType: 'Vendor',
    gstNumber: '08AABCS1429B1Z5',
    phoneNumber: '9829000001',
    address: 'Jaipur',
    status: 'Active',
    lastUpdated: '2026-12-10',
  },
  {
    id: 'p-2',
    code: 'CUS-001',
    name: 'Apex Mart',
    partyType: 'Customer',
    gstNumber: '08AADCA5521H1Z9',
    phoneNumber: '9829000002',
    address: 'Jaipur',
    status: 'Active',
    lastUpdated: '2026-12-10',
  },
];

const VENDOR_BILLS: VendorBillRecord[] = [
  {
    id: 'vb-1',
    billNumber: 'BILL-001',
    grnId: 'grn-1',
    rcvNumber: 'RCV-001',
    vendorName: 'Shree Masala',
    billDate: '2026-12-11',
    linkedPoNumbers: ['PO-101'],
    subtotal: 10000,
    totalGst: 500,
    grandTotal: 10500,
    items: [],
    status: 'Sent to Payment',
    createdBy: 'Vishal',
    createdAt: '2026-12-11T10:00:00.000Z',
  },
];

const SALE_ORDERS: SaleOrder[] = [
  {
    id: 'so-1',
    soNumber: 'SO-201',
    orderDate: '2026-12-12',
    customerName: 'Apex Mart',
    deliveryAddress: 'Jaipur',
    orderType: 'Direct',
    status: 'Completed',
    items: [],
    subtotal: 20000,
    totalGst: 1000,
    grandTotal: 21000,
    affectsWarehouseStock: true,
    createdBy: 'Vishal',
    createdAt: '2026-12-12T10:00:00.000Z',
    lastUpdated: '2026-12-12',
  },
  {
    id: 'so-pending',
    soNumber: 'SO-202',
    orderDate: '2026-12-13',
    customerName: 'Apex Mart',
    deliveryAddress: 'Jaipur',
    orderType: 'Direct',
    status: 'Pending Dispatch',
    items: [],
    subtotal: 5000,
    totalGst: 250,
    grandTotal: 5250,
    affectsWarehouseStock: true,
    createdBy: 'Vishal',
    createdAt: '2026-12-13T10:00:00.000Z',
    lastUpdated: '2026-12-13',
  },
];

const NOTES: DebitCreditNoteRecord[] = [
  {
    id: 'dn-1',
    voucherNo: 'DN-001',
    noteType: 'Debit Note',
    date: '2026-12-14',
    partyName: 'Shree Masala',
    linkedPoNumber: 'PO-101',
    linkedBillNumber: 'BILL-001',
    particulars: 'Rate difference & shortage',
    amount: 500,
    status: 'Posted',
    createdBy: 'Vishal',
    createdByRole: 'Admin',
    createdAt: '2026-12-14T10:00:00.000Z',
  },
  {
    id: 'dn-pending',
    voucherNo: 'DN-002',
    noteType: 'Debit Note',
    date: '2026-12-14',
    partyName: 'Shree Masala',
    particulars: 'Draft note',
    amount: 200,
    status: 'Pending',
    createdBy: 'Vishal',
    createdByRole: 'Admin',
    createdAt: '2026-12-14T11:00:00.000Z',
  },
];

const PAYMENTS: PaymentTransaction[] = [
  {
    id: 'tx-1',
    docId: 'vb-1',
    docNumber: 'BILL-001',
    entryType: 'Vendor',
    partyName: 'Shree Masala',
    paymentDate: '2026-12-15',
    amount: 6000,
    isAdvance: false,
    paymentMode: 'NEFT/RTGS',
    referenceNo: 'UTR-991',
    remarks: 'Part settlement',
    createdBy: 'Vishal',
    createdByRole: 'Admin',
    createdAt: '2026-12-15T09:00:00.000Z',
  },
];

test('buildLocalBillingVouchers routes finalized PO Vendor Bills, fulfilled SO Sales Invoices, and finalized Debit Notes with GST and payment links', () => {
  const vouchers = buildLocalBillingVouchers({
    vendorBills: VENDOR_BILLS,
    saleOrders: SALE_ORDERS,
    debitCreditNotes: NOTES,
    partyList: PARTIES,
    paymentTransactions: PAYMENTS,
  });

  // Should exclude Pending Dispatch SO-202 and Pending DN-002
  assert.equal(vouchers.length, 3);
  const purchase = vouchers.find((v) => v.voucherNo === 'BILL-001');
  const sales = vouchers.find((v) => v.voucherNo === 'INV-SO-201');
  const debitNote = vouchers.find((v) => v.voucherNo === 'DN-001');

  assert.ok(purchase);
  assert.equal(purchase.category, 'Purchase Bill');
  assert.equal(purchase.partyGstin, '08AABCS1429B1Z5');
  assert.equal(purchase.cgstAmount, 250);
  assert.equal(purchase.sgstAmount, 250);
  assert.equal(purchase.paidAmount, 6000);
  assert.equal(purchase.balanceDue, 4500);
  assert.equal(purchase.paymentStatus, 'Partial Paid');

  assert.ok(sales);
  assert.equal(sales.category, 'Sales Invoice');
  assert.equal(sales.totalAmount, 21000);

  assert.ok(debitNote);
  assert.equal(debitNote.category, 'Debit Note');
  assert.equal(debitNote.totalAmount, 500);
});

test('reconcileLocalWithCloudErp detects Matched, Mismatch (amount/GST), Missing in Cloud, and Punched to Tally statuses', () => {
  const locals = buildLocalBillingVouchers({
    vendorBills: VENDOR_BILLS,
    saleOrders: SALE_ORDERS,
    debitCreditNotes: NOTES,
    partyList: PARTIES,
    paymentTransactions: PAYMENTS,
  });

  const cloudRecords: CloudErpVoucherRecord[] = [
    {
      id: 'cl-1',
      voucherNo: 'BILL-001',
      category: 'Purchase Bill',
      date: '2026-12-11',
      partyName: 'Shree Masala',
      sourceRef: 'PO-101 · RCV-001',
      subtotal: 10000,
      gstAmount: 500,
      totalAmount: 10500,
      syncedAt: '2026-12-16T08:00:00.000Z',
    },
    {
      id: 'cl-2',
      voucherNo: 'INV-SO-201',
      category: 'Sales Invoice',
      date: '2026-12-12',
      partyName: 'Apex Mart',
      sourceRef: 'SO-201',
      subtotal: 19500,
      gstAmount: 975,
      totalAmount: 20475, // ₹525 mismatch!
      syncedAt: '2026-12-16T08:00:00.000Z',
    },
    // DN-001 intentionally missing in Cloud ERP
  ];

  const punchRecords: TallyPunchRecord[] = [
    {
      id: 'vb-1',
      voucherId: 'vb-1',
      voucherNo: 'BILL-001',
      category: 'Purchase Bill',
      status: 'Verified',
      verifiedBy: 'Vishal',
      verifiedAt: '2026-12-16T09:00:00.000Z',
    },
  ];

  const rows = reconcileLocalWithCloudErp(locals, cloudRecords, true, punchRecords);
  const billRow = rows.find((r) => r.local.voucherNo === 'BILL-001');
  const invRow = rows.find((r) => r.local.voucherNo === 'INV-SO-201');
  const dnRow = rows.find((r) => r.local.voucherNo === 'DN-001');

  assert.equal(billRow?.matchState, 'Matched');
  assert.equal(billRow?.syncStatus, 'Verified');

  assert.equal(invRow?.matchState, 'Mismatch');
  assert.equal(invRow?.syncStatus, 'Mismatch');
  assert.ok(invRow?.diffs.some((d) => d.field === 'Amount' && d.delta === 525));
  assert.ok(invRow?.diffs.some((d) => d.field === 'GST' && d.delta === 25));

  assert.equal(dnRow?.matchState, 'Missing in Cloud');
  assert.equal(dnRow?.syncStatus, 'Mismatch');

  const metrics = calculateBillingTallyMetrics(rows);
  assert.equal(metrics.totalBills, 3);
  assert.equal(metrics.verifiedCount, 1);
  assert.equal(metrics.mismatchCount, 2);
});

test('generateTallyPrimeXml and generateTallyJsonPackage package Purchase, Sales, Debit Note, GST, and linked Payment vouchers cleanly', () => {
  const locals = buildLocalBillingVouchers({
    vendorBills: VENDOR_BILLS,
    saleOrders: SALE_ORDERS,
    debitCreditNotes: NOTES,
    partyList: PARTIES,
    paymentTransactions: PAYMENTS,
  });
  const rows = reconcileLocalWithCloudErp(locals, [], false, []);
  const xml = generateTallyPrimeXml(rows, 'Shobhit Sales Agencies');

  assert.match(xml, /<TALLYREQUEST>Import Data<\/TALLYREQUEST>/);
  assert.match(xml, /<SVCURRENTCOMPANY>Shobhit Sales Agencies<\/SVCURRENTCOMPANY>/);
  assert.match(xml, /<VOUCHER VCHTYPE="Purchase" ACTION="Create">/);
  assert.match(xml, /<VOUCHER VCHTYPE="Sales" ACTION="Create">/);
  assert.match(xml, /<VOUCHER VCHTYPE="Debit Note" ACTION="Create">/);
  assert.match(xml, /<VOUCHER VCHTYPE="Payment" ACTION="Create">/);
  assert.match(xml, /Input CGST/);
  assert.match(xml, /Output SGST/);
  assert.match(xml, /UTR-991/);

  const jsonStr = generateTallyJsonPackage(rows, 'Shobhit Sales Agencies', 'Vishal');
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.summary.voucherCount, 3);
  assert.equal(parsed.summary.linkedPaymentsCount, 1);

  // Also test cloud payload normalizer
  const normalized = normalizeCloudErpPayload([
    { billNumber: 'BILL-001', vendorName: 'Shree Masala', billDate: '2026-12-11', subtotal: 10000, totalGst: 500, grandTotal: 10500 },
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].voucherNo, 'BILL-001');
  assert.equal(normalized[0].totalAmount, 10500);
});

test('buildLocalBillingVouchers preserves full invoice line items and canPunchBillingRow enforces verification before punching', () => {
  const salesWithLines: SaleOrder[] = [
    {
      ...SALE_ORDERS[0],
      items: [
        {
          id: 'sol-1',
          itemCode: 'ITM-501',
          itemName: 'Premium Cardamom 1kg',
          itemSize: '1 KG',
          rate: 2000,
          gstPercent: 5,
          uom: 'PKT',
          qty: 10,
          amount: 21000,
        },
      ],
    },
  ];
  const locals = buildLocalBillingVouchers({
    vendorBills: VENDOR_BILLS,
    saleOrders: salesWithLines,
    debitCreditNotes: NOTES,
    partyList: PARTIES,
    paymentTransactions: PAYMENTS,
  });

  const sales = locals.find((v) => v.voucherNo === 'INV-SO-201');
  assert.ok(sales);
  assert.equal(sales.lineItems?.length, 1);
  assert.equal(sales.lineItems?.[0].itemName, 'Premium Cardamom 1kg');
  assert.equal(sales.lineItems?.[0].quantity, 10);

  const debitNote = locals.find((v) => v.voucherNo === 'DN-001');
  assert.equal(debitNote?.lineItems?.length, 1);

  const rowsPending = reconcileLocalWithCloudErp(locals, [], false, []);
  const pendingSales = rowsPending.find((r) => r.local.voucherNo === 'INV-SO-201');
  assert.ok(pendingSales);
  assert.equal(pendingSales.syncStatus, 'Pending');
  assert.equal(canPunchBillingRow(pendingSales), false);

  const rowsVerified = reconcileLocalWithCloudErp(locals, [], false, [
    {
      id: 'so-1',
      voucherId: 'so-1',
      voucherNo: 'INV-SO-201',
      category: 'Sales Invoice',
      status: 'Verified',
      verifiedBy: 'Vishal',
      verifiedAt: '2026-12-16T09:00:00.000Z',
    },
  ]);
  const verifiedSales = rowsVerified.find((r) => r.local.voucherNo === 'INV-SO-201');
  assert.ok(verifiedSales);
  assert.equal(canPunchBillingRow(verifiedSales), true);

  const rowsMismatch = reconcileLocalWithCloudErp(
    locals,
    [
      {
        id: 'cl-mismatch',
        voucherNo: 'INV-SO-201',
        category: 'Sales Invoice',
        date: '2026-12-12',
        partyName: 'Apex Mart',
        sourceRef: 'SO-201',
        subtotal: 19000,
        gstAmount: 950,
        totalAmount: 19950,
        syncedAt: '2026-12-16T09:00:00.000Z',
      },
    ],
    true,
    []
  );
  const mismatchSales = rowsMismatch.find((r) => r.local.voucherNo === 'INV-SO-201');
  assert.ok(mismatchSales);
  assert.equal(mismatchSales.syncStatus, 'Mismatch');
  assert.equal(canPunchBillingRow(mismatchSales), false);
});

