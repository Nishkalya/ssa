import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUPLICATE_TALLY_VOUCHER_MESSAGE,
  findExistingTallyVoucher,
  findMatchedTallyVoucher,
  normalizePartyName,
  normalizeVoucherNo,
  parseTallyPositiveNumber,
  parseTallySignedDebitCreditAmount,
  voucherNumbersMatch,
} from './voucherMatching';
import {
  canPunchBillingRow,
  normalizeCloudErpPayload,
  reconcileLocalWithCloudErp,
} from './billingTally';
import {
  CloudErpVoucherRecord,
  LocalBillingVoucher,
  TallyPunchRecord,
} from '../types/billingTally';
import { computeTallyDashboardMetrics } from './tallyDashboard';
import { parseTallySalesOrdersXml } from './salesOrderSyncEngine';

function makeLocalVoucher(overrides: Partial<LocalBillingVoucher> = {}): LocalBillingVoucher {
  return {
    id: 'local-inv-927',
    voucherNo: 'INV-927',
    category: 'Sales Invoice',
    tallyVoucherType: 'Sales',
    date: '2026-12-31',
    partyName: 'Apex Distributors',
    subtotal: 10000,
    cgstAmount: 250,
    sgstAmount: 250,
    gstPercent: 5,
    gstAmount: 500,
    totalAmount: 10500,
    paidAmount: 0,
    balanceDue: 10500,
    paymentStatus: 'Unpaid',
    sourceRef: 'SO-927',
    referenceTags: [],
    linkedPayments: [],
    lineItems: [],
    narration: 'Sales Invoice INV-927',
    ...overrides,
  };
}

function makeCloudVoucher(overrides: Partial<CloudErpVoucherRecord> = {}): CloudErpVoucherRecord {
  return {
    id: 'cloud-927',
    voucherNo: '927',
    category: 'Sales Invoice',
    date: '2026-12-31',
    partyName: 'Apex Distributors',
    sourceRef: '927',
    subtotal: 10000,
    gstAmount: 500,
    totalAmount: 10500,
    syncedAt: '2026-12-31T09:00:00Z',
    ...overrides,
  };
}

test('normalizeVoucherNo and voucherNumbersMatch handle required cases', () => {
  // Required test cases
  assert.equal(normalizeVoucherNo('INV-927'), '927');
  assert.equal(normalizeVoucherNo('927'), '927');
  assert.equal(voucherNumbersMatch('INV-927', '927'), true);

  assert.equal(normalizeVoucherNo('SO-0012'), '12');
  assert.equal(normalizeVoucherNo('0012'), '12');
  assert.equal(voucherNumbersMatch('SO-0012', '0012'), true);

  assert.equal(voucherNumbersMatch('927', '928'), false);

  // Additional prefix, whitespace, case, and stacked-prefix variants
  assert.equal(voucherNumbersMatch('SJ-05', '5'), true);
  assert.equal(voucherNumbersMatch('PO-0042', '42'), true);
  assert.equal(voucherNumbersMatch('GRN-0008', '8'), true);
  assert.equal(voucherNumbersMatch('inv- 00927 ', '927'), true);
  assert.equal(voucherNumbersMatch('INV-SO-201', '201'), true);
  assert.equal(voucherNumbersMatch('INV-SO-0201', 'SO-201'), true);
  assert.equal(voucherNumbersMatch('', '927'), false);
  assert.equal(voucherNumbersMatch(null, undefined), false);
});

test('normalizePartyName collapses whitespace and ignores case', () => {
  assert.equal(normalizePartyName('  Apex   Distributors  '), 'apex distributors');
  assert.equal(normalizePartyName('APEX DISTRIBUTORS'), normalizePartyName('apex distributors'));
});

test('parseTallyPositiveNumber treats unsigned and negative Tally amounts/qty as positive', () => {
  assert.equal(parseTallyPositiveNumber('15000'), 15000);
  assert.equal(parseTallyPositiveNumber('-15000.50'), 15000.5);
  assert.equal(parseTallyPositiveNumber('₹15,000.00'), 15000);
  assert.equal(parseTallyPositiveNumber('-25 PCS'), 25);
  assert.equal(parseTallyPositiveNumber('25 PCS'), 25);
  assert.equal(parseTallyPositiveNumber(undefined), 0);
  assert.equal(parseTallyPositiveNumber(''), 0);
});

test('parseTallySignedDebitCreditAmount preserves minus only when explicitly present', () => {
  assert.equal(parseTallySignedDebitCreditAmount('1250.50'), 1250.5);
  assert.equal(parseTallySignedDebitCreditAmount('-1250.50'), -1250.5);
  assert.equal(parseTallySignedDebitCreditAmount('₹ 500.00'), 500);
  assert.equal(parseTallySignedDebitCreditAmount('-₹ 500.00'), -500);
});

test('findMatchedTallyVoucher matches only by normalized number, party, and date', () => {
  const local = makeLocalVoucher({
    voucherNo: 'INV-927',
    partyName: '  Apex   Distributors ',
    date: '2026-12-31',
  });

  // Matches when normalized number, party, and date all match
  assert.ok(
    findMatchedTallyVoucher(local, [
      makeCloudVoucher({
        voucherNo: '927',
        partyName: 'apex distributors',
        date: '20261231',
      }),
    ])
  );

  // Does NOT match by number alone (different party)
  assert.equal(
    findMatchedTallyVoucher(local, [
      makeCloudVoucher({
        voucherNo: '927',
        partyName: 'Other Traders Pvt Ltd',
        date: '2026-12-31',
      }),
    ]),
    null
  );

  // Does NOT match by number + party alone (different date)
  assert.equal(
    findMatchedTallyVoucher(local, [
      makeCloudVoucher({
        voucherNo: '927',
        partyName: 'Apex Distributors',
        date: '2026-12-30',
      }),
    ]),
    null
  );
});

test('reconcileLocalWithCloudErp marks INV-927 vs 927 as Matched even with unsigned/negative Tally amounts', () => {
  const local = makeLocalVoucher({
    voucherNo: 'INV-927',
    partyName: 'Apex Distributors',
    date: '2026-12-31',
    gstAmount: 500,
    totalAmount: 10500,
  });
  const cloud = normalizeCloudErpPayload([
    {
      voucherNo: '927',
      category: 'Sales Invoice',
      date: '20261231',
      partyName: '  apex   distributors ',
      subtotal: -10000,
      gstAmount: -500,
      totalAmount: -10500,
    },
  ]);

  const [row] = reconcileLocalWithCloudErp([local], cloud, true, []);
  assert.equal(row.matchState, 'Matched');
  assert.equal(row.diffs.length, 0);
  assert.equal(row.duplicateInTally, true);
  assert.equal(canPunchBillingRow(row, cloud), false);
});

test('reconcileLocalWithCloudErp shows real difference only when amount or GST differs', () => {
  const local = makeLocalVoucher({
    voucherNo: 'INV-927',
    totalAmount: 10500,
    gstAmount: 500,
  });
  const cloud = makeCloudVoucher({
    voucherNo: '927',
    totalAmount: 10000,
    gstAmount: 475,
  });

  const [row] = reconcileLocalWithCloudErp([local], [cloud], true, []);
  assert.equal(row.matchState, 'Mismatch');
  assert.equal(row.diffs.length, 2);
  assert.equal(row.diffs[0].field, 'Amount');
  assert.equal(row.diffs[0].delta, 500);
  assert.equal(row.diffs[1].field, 'GST');
  assert.equal(row.diffs[1].delta, 25);
});

test('existing Tally voucher with same normalized number and date blocks duplicate punch', () => {
  const local = makeLocalVoucher({
    id: 'local-inv-927',
    voucherNo: 'INV-927',
    date: '2026-12-31',
    partyName: 'Apex Distributors',
  });
  const existingTally = makeCloudVoucher({
    voucherNo: '927',
    date: '2026-12-31',
    partyName: 'Another Party',
  });
  const verifiedPunch: TallyPunchRecord[] = [
    {
      id: local.id,
      voucherId: local.id,
      voucherNo: local.voucherNo,
      category: local.category,
      status: 'Verified',
      verifiedAt: '2026-12-31T09:00:00Z',
      verifiedBy: 'Admin',
    },
  ];

  assert.equal(DUPLICATE_TALLY_VOUCHER_MESSAGE, 'This invoice already exists in Tally');
  assert.ok(findExistingTallyVoucher(local, [existingTally]));

  const [row] = reconcileLocalWithCloudErp([local], [existingTally], true, verifiedPunch);
  assert.equal(row.matchState, 'Missing in Cloud'); // Party differed, so not a full reconciliation match
  assert.equal(row.duplicateInTally, true); // Normalized number + date already exists in Tally
  assert.equal(canPunchBillingRow(row), false);
  assert.equal(canPunchBillingRow(row, [existingTally]), false);
});

test('Tally Dashboard Today matching requires normalized voucher number and party name', () => {
  const today = '2026-12-31';
  const result = computeTallyDashboardMetrics({
    vouchers: [
      {
        id: 'tv-1',
        voucherNumber: '927',
        voucherType: 'Sales',
        date: '20261231',
        partyName: 'Apex Distributors',
        amount: 10500,
        reference: '',
        narration: '',
        inventoryEntries: [],
        ledgerEntries: [],
        isCancelled: false,
      } as any,
    ],
    fromDate: today,
    toDate: today,
    now: new Date('2026-12-31T06:00:00Z'), // 2026-12-31 11:30 IST
    saleOrders: [
      { orderNumber: 'INV-927', orderDate: today, partyName: '  apex  distributors ' },
      { orderNumber: 'INV-927', orderDate: today, partyName: 'Wrong Party' },
    ],
    vendorBills: [],
  });

  // First order matches (INV-927 + Apex Distributors); second order must NOT match by number alone
  assert.equal(result.punchingSummary.punched, 1);
  assert.equal(result.punchingSummary.pending, 1);
});

test('parseTallySalesOrdersXml parses Tally quantities, rates, and amounts as positive numbers', () => {
  const xml = `
    <ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER>
        <GUID>guid-so-12</GUID>
        <ALTERID>42</ALTERID>
        <DATE>20261231</DATE>
        <VOUCHERNUMBER>0012</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Apex Distributors</PARTYLEDGERNAME>
        <ALLINVENTORYENTRIES.LIST>
          <STOCKITEMNAME>Turmeric 500g</STOCKITEMNAME>
          <BILLEDQTY>-10 PCS</BILLEDQTY>
          <RATE>-120.50/PCS</RATE>
          <AMOUNT>-1205.00</AMOUNT>
        </ALLINVENTORYENTRIES.LIST>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>
  `;
  const parsed = parseTallySalesOrdersXml(xml);
  assert.equal(parsed.length, 1);
  assert.equal(normalizeVoucherNo(parsed[0].orderNumber), '12');
  assert.equal(parsed[0].items[0].quantity, 10);
  assert.equal(parsed[0].items[0].rate, 120.5);
  assert.equal(parsed[0].items[0].amount, 1205);
});
