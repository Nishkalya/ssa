import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalBillingVouchers,
  buildReconciliationReasons,
  calculateBillingTallyMetrics,
  canPunchBillingRow,
  formatDuplicateTallyMessage,
  generateTallyJsonPackage,
  generateTallyPrimeXml,
  normalizeCloudErpPayload,
  reconcileLocalWithCloudErp,
} from './billingTally';
import { parseTallyXmlVouchers } from './tallyConnector';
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

test('INV-927 missing in Tally reports exact invoice number reason and persists Verified status after resolution', () => {
  const locals = buildLocalBillingVouchers({
    vendorBills: [],
    saleOrders: [
      {
        ...SALE_ORDERS[0],
        id: 'so-927',
        soNumber: '927',
        orderDate: '2026-12-31',
        customerName: 'Apex Distributors',
        subtotal: 10000,
        totalGst: 500,
        grandTotal: 10500,
      },
    ],
    debitCreditNotes: [],
    partyList: PARTIES,
    paymentTransactions: [],
  });

  // Before verification: Missing in Cloud -> Mismatch with exact INV-927 reason
  const [beforeRow] = reconcileLocalWithCloudErp(locals, [], true, []);
  assert.equal(beforeRow.local.voucherNo, 'INV-927');
  assert.equal(beforeRow.matchState, 'Missing in Cloud');
  assert.equal(beforeRow.syncStatus, 'Mismatch');
  assert.equal(beforeRow.diffs[0].field, 'Invoice Number');
  assert.equal(canPunchBillingRow(beforeRow, []), false);

  const beforeReasons = buildReconciliationReasons(beforeRow, {
    cloudConnected: true,
    cloudRecords: [],
    tallyCompanyName: 'Shobhit Enterprises',
  });
  assert.equal(beforeReasons.length, 1);
  assert.match(beforeReasons[0].message, /invoice number 927 not in Tally/i);
  assert.match(beforeReasons[0].message, /31-Dec-2026/);

  const beforeMetrics = calculateBillingTallyMetrics([beforeRow]);
  assert.equal(beforeMetrics.verifiedCount, 0);
  assert.equal(beforeMetrics.mismatchCount, 1);

  // After "Resolve Mismatch & Verify" is saved -> Verified persists & Verified · Ready increments by 1
  const verifiedPunch: TallyPunchRecord[] = [
    {
      id: 'tp-so-927',
      voucherId: 'so-927',
      voucherNo: 'INV-927',
      category: 'Sales Invoice',
      status: 'Verified',
      verifiedBy: 'Admin',
      verifiedAt: '2026-12-31T10:00:00.000Z',
      resolvedMismatch: true,
      resolvedReason: beforeReasons[0].message,
    },
  ];
  const [afterRow] = reconcileLocalWithCloudErp(locals, [], true, verifiedPunch);
  assert.equal(afterRow.syncStatus, 'Verified');
  assert.equal(canPunchBillingRow(afterRow, []), true);

  const afterMetrics = calculateBillingTallyMetrics([afterRow]);
  assert.equal(afterMetrics.verifiedCount, 1);
  assert.equal(afterMetrics.mismatchCount, 0);
});

test('buildReconciliationReasons reports exact partial match, line item/qty/rate, connection, and duplicate reasons', () => {
  const locals = buildLocalBillingVouchers({
    vendorBills: [],
    saleOrders: [
      {
        ...SALE_ORDERS[0],
        id: 'so-927-p',
        soNumber: '927',
        orderDate: '2026-12-31',
        customerName: 'Apex Distributors',
        subtotal: 2000,
        totalGst: 100,
        grandTotal: 2100,
        items: [
          {
            id: 'li-1',
            itemName: 'Turmeric 500g',
            itemCode: 'SKU-001',
            itemSize: '500g',
            qty: 10,
            rate: 200,
            uom: 'PCS',
            gstPercent: 5,
            amount: 2100,
          },
        ],
      },
    ],
    debitCreditNotes: [],
    partyList: PARTIES,
    paymentTransactions: [],
  });

  // Partial match in Tally: same normalized number 927, different party, date, amount, and line qty/rate
  const tallyXml = `
    <ENVELOPE><VOUCHER>
      <DATE>20261230</DATE>
      <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
      <VOUCHERNUMBER>927</VOUCHERNUMBER>
      <PARTYLEDGERNAME>Other Party</PARTYLEDGERNAME>
      <AMOUNT>-1890.00</AMOUNT>
      <ALLINVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Turmeric 500g</STOCKITEMNAME>
        <BILLEDQTY>-8 PCS</BILLEDQTY>
        <RATE>-225.00/PCS</RATE>
        <AMOUNT>-1800.00</AMOUNT>
      </ALLINVENTORYENTRIES.LIST>
    </VOUCHER></ENVELOPE>
  `;
  const parsedTally = parseTallyXmlVouchers(tallyXml);
  assert.equal(parsedTally.length, 1);
  assert.equal(parsedTally[0].lineItems?.[0].quantity, 8);
  assert.equal(parsedTally[0].lineItems?.[0].rate, 225);

  const [partialRow] = reconcileLocalWithCloudErp(locals, parsedTally, true, []);
  assert.equal(partialRow.matchState, 'Missing in Cloud');
  assert.ok(partialRow.diffs.some((d) => d.field === 'Party'));
  assert.ok(partialRow.diffs.some((d) => d.field === 'Date'));
  assert.ok(partialRow.diffs.some((d) => d.field === 'Amount'));
  assert.ok(partialRow.diffs.some((d) => d.field === 'Item / Qty / Rate'));

  const partialReasons = buildReconciliationReasons(partialRow, {
    cloudConnected: true,
    cloudRecords: parsedTally,
    tallyCompanyName: 'Shobhit Enterprises',
  });
  assert.ok(partialReasons.some((r) => r.message.includes('Party mismatch')));
  assert.ok(partialReasons.some((r) => r.message.includes('31-Dec-2026') && r.message.includes('30-Dec-2026')));
  assert.ok(partialReasons.some((r) => r.message.includes('Qty 10 vs 8') && r.message.includes('Rate ₹200.00 vs ₹225.00')));

  // Connection error classification: Timeout, Company not loaded, Tally not connected
  const timeoutReasons = buildReconciliationReasons(partialRow, {
    cloudConnected: false,
    cloudRecords: [],
    diagnostic: {
      ok: false,
      code: 'TALLY_TIMEOUT',
      via: 'server-proxy',
      targetUrl: 'http://103.49.124.156:9472',
      summary: 'Timed out after 8s',
      actionHint: '',
    },
  });
  assert.ok(timeoutReasons.some((r) => r.message.startsWith('Timeout: Timed out after 8s')));

  const companyReasons = buildReconciliationReasons(partialRow, {
    cloudConnected: false,
    cloudRecords: [],
    diagnostic: {
      ok: false,
      code: 'TALLY_COMPANY_NOT_LOADED',
      via: 'server-proxy',
      targetUrl: 'http://103.49.124.156:9472',
      summary: 'Shobhit Enterprises not open in Tally',
      actionHint: '',
    },
  });
  assert.ok(companyReasons.some((r) => r.message.startsWith('Company not loaded:')));

  const disconnectedReasons = buildReconciliationReasons(partialRow, {
    cloudConnected: false,
    cloudRecords: [],
    lastError: 'ECONNREFUSED',
  });
  assert.ok(disconnectedReasons.some((r) => r.message.startsWith('Tally not connected: ECONNREFUSED')));

  // Duplicate voucher on same normalized number and date blocks punching with exact message
  assert.equal(formatDuplicateTallyMessage('INV-927', '2026-12-31'), 'Already in Tally: voucher 927 on 31-Dec-2026');
  const dupCloud: CloudErpVoucherRecord[] = [
    { ...parsedTally[0], date: '2026-12-31' },
  ];
  const [dupRow] = reconcileLocalWithCloudErp(locals, dupCloud, true, [
    {
      id: 'tp-dup',
      voucherId: 'so-927-p',
      voucherNo: 'INV-927',
      category: 'Sales Invoice',
      status: 'Verified',
      verifiedAt: '2026-12-31T10:00:00.000Z',
    },
  ]);
  assert.equal(dupRow.duplicateInTally, true);
  assert.equal(canPunchBillingRow(dupRow, dupCloud), false);
  const dupReasons = buildReconciliationReasons(dupRow, {
    cloudConnected: true,
    cloudRecords: dupCloud,
  });
  assert.ok(dupReasons.some((r) => r.message === 'Already in Tally: voucher 927 on 31-Dec-2026'));
});
