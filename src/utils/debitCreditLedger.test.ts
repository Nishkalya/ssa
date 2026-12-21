import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDebitCreditLedger } from './debitCreditLedger';
import { PurchaseOrder } from '../types/purchaseOrders';
import { PaymentTransaction } from '../types/payment';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import type { VendorBillRecord } from '../components/PurchaseReceivingView';

const SAMPLE_POS: PurchaseOrder[] = [
  {
    id: 'po-1',
    poNumber: 'PO-101',
    vendorId: 'v-1',
    vendorName: 'Shree Masala',
    purchaseDate: '2026-12-01',
    status: 'Closed',
    items: [
      {
        id: 'li-1',
        itemCode: 'SP-001',
        itemName: 'Black Pepper',
        itemSize: '1KG',
        rate: 500,
        gstPercent: 5,
        uom: 'KGS',
        qty: 20,
        amount: 10500,
      },
    ],
    subtotal: 10000,
    totalGst: 500,
    grandTotal: 10500,
    createdBy: 'Vishal',
    createdAt: '2026-12-01T09:00:00.000Z',
    lastUpdated: '2026-12-01',
  },
  {
    id: 'po-2',
    poNumber: 'PO-102',
    vendorId: 'v-1',
    vendorName: 'Shree Masala',
    purchaseDate: '2026-12-05',
    status: 'Pending Receiving',
    items: [],
    subtotal: 2000,
    totalGst: 100,
    grandTotal: 2100,
    createdBy: 'Vishal',
    createdAt: '2026-12-05T09:00:00.000Z',
    lastUpdated: '2026-12-05',
  },
];

const SAMPLE_BILLS: VendorBillRecord[] = [
  {
    id: 'vb-1',
    billNumber: 'BILL-001',
    grnId: 'grn-1',
    rcvNumber: 'RCV-001',
    vendorName: 'Shree Masala',
    billDate: '2026-12-02',
    linkedPoNumbers: ['PO-101'],
    subtotal: 10000,
    totalGst: 500,
    grandTotal: 10500,
    items: [],
    status: 'Sent to Payment',
    createdBy: 'Vishal',
    createdAt: '2026-12-02T10:00:00.000Z',
  },
];

const SAMPLE_PAYMENTS: PaymentTransaction[] = [
  {
    id: 'tx-1',
    docId: 'vb-1',
    docNumber: 'BILL-001',
    entryType: 'Vendor',
    partyName: 'Shree Masala',
    paymentDate: '2026-12-04',
    amount: 6000,
    isAdvance: false,
    paymentMode: 'NEFT/RTGS',
    referenceNo: 'UTR-1001',
    remarks: 'Part payment',
    createdBy: 'Vishal',
    createdAt: '2026-12-04T11:00:00.000Z',
  },
];

const SAMPLE_NOTES: DebitCreditNoteRecord[] = [
  {
    id: 'dn-1',
    voucherNo: 'DN-001',
    noteType: 'Debit Note',
    date: '2026-12-06',
    partyName: 'Shree Masala',
    linkedPoNumber: 'PO-101',
    particulars: 'Shortage / damaged 2 KG',
    amount: 1050,
    status: 'Posted',
    createdBy: 'Vishal',
    createdByRole: 'Admin',
    createdAt: '2026-12-06T12:00:00.000Z',
  },
  {
    id: 'cn-1',
    voucherNo: 'CN-001',
    noteType: 'Credit Note',
    date: '2026-12-07',
    partyName: 'Shree Masala',
    linkedPoNumber: 'PO-101',
    particulars: 'Freight adjustment',
    amount: 450,
    status: 'Posted',
    createdBy: 'Vishal',
    createdByRole: 'Admin',
    createdAt: '2026-12-07T12:00:00.000Z',
  },
];

test('buildDebitCreditLedger calculates Opening, Total Debit, Total Credit, and chronological Running Balance without double-counting billed POs', () => {
  const ledger = buildDebitCreditLedger({
    purchaseOrders: SAMPLE_POS,
    vendorBills: SAMPLE_BILLS,
    paymentTransactions: SAMPLE_PAYMENTS,
    debitCreditNotes: SAMPLE_NOTES,
    vendorName: 'Shree Masala',
  });

  // PO-101 is superseded by BILL-001 (10500 Cr), PO-102 is open (2100 Cr), CN-001 (450 Cr) => Total Credit = 13050
  // Payment (6000 Dr) + DN-001 (1050 Dr) => Total Debit = 7050
  // Closing Balance = 13050 - 7050 = 6000 Cr
  assert.equal(ledger.openingBalance, 0);
  assert.equal(ledger.totalCredit, 13050);
  assert.equal(ledger.totalDebit, 7050);
  assert.equal(ledger.closingBalance, 6000);
  assert.equal(ledger.closingSide, 'Cr');
  assert.equal(ledger.rows.length, 5);
  assert.equal(ledger.rows[0].voucherNo, 'BILL-001');
  assert.equal(ledger.rows[0].runningBalance, 10500);
  assert.equal(ledger.rows[1].voucherNo, 'UTR-1001');
  assert.equal(ledger.rows[1].runningBalance, 4500);
  assert.equal(ledger.rows[4].voucherNo, 'CN-001');
  assert.equal(ledger.rows[4].runningBalance, 6000);
});

test('buildDebitCreditLedger carries forward Opening Balance when dateFrom filter is applied and supports Dr closing balance', () => {
  const ledger = buildDebitCreditLedger({
    purchaseOrders: SAMPLE_POS,
    vendorBills: SAMPLE_BILLS,
    paymentTransactions: [
      ...SAMPLE_PAYMENTS,
      {
        id: 'tx-over',
        docId: 'vb-1',
        docNumber: 'BILL-001',
        entryType: 'Vendor',
        partyName: 'Shree Masala',
        paymentDate: '2026-12-08',
        amount: 10000,
        isAdvance: true,
        paymentMode: 'UPI',
        referenceNo: 'ADV-1002',
        remarks: 'Advance overpayment',
        createdBy: 'Vishal',
        createdAt: '2026-12-08T10:00:00.000Z',
      },
    ],
    debitCreditNotes: SAMPLE_NOTES,
    vendorName: 'Shree Masala',
    dateFrom: '2026-12-05',
  });

  // Before 2026-12-05: BILL-001 (+10500) - UTR-1001 (-6000) = +4500 Opening Balance
  assert.equal(ledger.openingBalance, 4500);
  // Closing: 4500 + 2100 - 1050 + 450 - 10000 = -4000 (Dr)
  assert.equal(ledger.closingBalance, -4000);
  assert.equal(ledger.closingSide, 'Dr');
});
