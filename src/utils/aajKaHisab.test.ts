import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyVoucherForAajKaHisab,
  computeAajKaHisabSummary,
  formatAajKaHisabHeadline,
  formatCreatorLabel,
  formatSimpleInr,
  formatVoucherTimeLabel,
  MISSING_CREATOR_TEXT,
} from './aajKaHisab';
import {
  createEmptyTallyDataSnapshot,
  mergePreservingLastGoodSnapshot,
  parseTallyDayBookVouchersXml,
} from './tallyDataView';
import { TallyDayBookVoucherItem } from '../types/tallyDataView';

const IST_NOW = new Date('2026-12-31T06:00:00Z'); // 2026-12-31 11:30 AM IST

test('formatAajKaHisabHeadline returns exact Hindi text for zero, one, and multiple entries', () => {
  assert.equal(formatAajKaHisabHeadline('today', 0), 'आज अभी कुछ नहीं बना');
  assert.equal(formatAajKaHisabHeadline('today', 1), 'आज Tally में 1 चीज़ बनी');
  assert.equal(formatAajKaHisabHeadline('today', 4), 'आज Tally में 4 चीज़ें बनीं');
  assert.equal(formatAajKaHisabHeadline('yesterday', 0), 'कल कुछ नहीं बना');
  assert.equal(formatAajKaHisabHeadline('yesterday', 2), 'कल Tally में 2 चीज़ें बनीं');
});

test('formatCreatorLabel uses exact Hindi prefix or missing fallback', () => {
  assert.equal(formatCreatorLabel('Ramesh'), 'किसने बनाया: Ramesh');
  assert.equal(formatCreatorLabel('  '), MISSING_CREATOR_TEXT);
  assert.equal(formatCreatorLabel(undefined), 'टैली से नाम उपलब्ध नहीं');
});

test('computeAajKaHisabSummary groups loaded Day Book vouchers into 4 cards for आज and कल in IST', () => {
  const vouchers: TallyDayBookVoucherItem[] = [
    {
      id: 's1',
      date: '20261231',
      voucherNumber: '927',
      voucherType: 'Sales',
      partyName: 'Sharma Kirana',
      amount: -12000,
      enteredBy: 'Amit',
      voucherTime: '10:30',
    },
    {
      id: 'p1',
      date: '31-Dec-2026',
      voucherNumber: 'P-14',
      voucherType: 'Purchase',
      partyName: 'Gupta Wholesale',
      amount: 8500,
    },
    {
      id: 'r1',
      date: '2026-12-31',
      voucherNumber: 'RC-5',
      voucherType: 'Receipt',
      partyName: 'Verma Stores',
      amount: 5000,
      enteredBy: 'Suresh',
    },
    {
      id: 'py1',
      date: '2026-12-31',
      voucherNumber: 'PY-2',
      voucherType: 'Payment',
      partyName: 'Transport Co',
      amount: -2500,
    },
    // Excluded: cancelled voucher & sales order
    {
      id: 'c1',
      date: '2026-12-31',
      voucherNumber: '999',
      voucherType: 'Sales',
      partyName: 'Cancelled Party',
      amount: 99999,
      isCancelled: true,
    },
    {
      id: 'so1',
      date: '2026-12-31',
      voucherNumber: 'SO-1',
      voucherType: 'Sales Order',
      partyName: 'Order Only',
      amount: 4000,
    },
    // Yesterday entry (2026-12-30)
    {
      id: 'y1',
      date: '2026-12-30',
      voucherNumber: '926',
      voucherType: 'Sales',
      partyName: 'Yesterday Party',
      amount: 7200,
    },
  ];

  const today = computeAajKaHisabSummary({ vouchers, day: 'today', now: IST_NOW });
  assert.equal(today.targetDate, '2026-12-31');
  assert.equal(today.totalCount, 4);
  assert.equal(today.headlineText, 'आज Tally में 4 चीज़ें बनीं');
  assert.equal(today.cards.sales.count, 1);
  assert.equal(today.cards.sales.totalAmount, 12000);
  assert.equal(today.cards.sales.entries[0].timeLabel, '10:30 AM');
  assert.equal(today.cards.sales.entries[0].enteredBy, 'Amit');
  assert.equal(today.cards.purchase.count, 1);
  assert.equal(today.cards.purchase.totalAmount, 8500);
  assert.equal(today.cards.purchase.entries[0].enteredBy, '');
  assert.equal(today.cards.moneyIn.count, 1);
  assert.equal(today.cards.moneyIn.totalAmount, 5000);
  assert.equal(today.cards.moneyOut.count, 1);
  assert.equal(today.cards.moneyOut.totalAmount, 2500);

  const yesterday = computeAajKaHisabSummary({ vouchers, day: 'yesterday', now: IST_NOW });
  assert.equal(yesterday.targetDate, '2026-12-30');
  assert.equal(yesterday.totalCount, 1);
  assert.equal(yesterday.headlineText, 'कल Tally में 1 चीज़ बनी');
  assert.equal(yesterday.cards.sales.totalAmount, 7200);
});

test('computeAajKaHisabSummary handles empty state cleanly', () => {
  const empty = computeAajKaHisabSummary({ vouchers: [], day: 'today', now: IST_NOW });
  assert.equal(empty.totalCount, 0);
  assert.equal(empty.headlineText, 'आज अभी कुछ नहीं बना');
  assert.equal(empty.emptyText, 'आज अभी कुछ नहीं बना');
});

test('classifyVoucherForAajKaHisab, formatSimpleInr, and formatVoucherTimeLabel work cleanly', () => {
  assert.equal(classifyVoucherForAajKaHisab('Sales'), 'sales');
  assert.equal(classifyVoucherForAajKaHisab('Sales Order'), null);
  assert.equal(classifyVoucherForAajKaHisab('Purchase'), 'purchase');
  assert.equal(classifyVoucherForAajKaHisab('Receipt'), 'moneyIn');
  assert.equal(classifyVoucherForAajKaHisab('Payment'), 'moneyOut');
  assert.equal(classifyVoucherForAajKaHisab('Journal'), null);
  assert.equal(formatSimpleInr(12000), '₹12,000');
  assert.equal(formatSimpleInr(1250.5), '₹1,250.50');
  assert.equal(formatVoucherTimeLabel('14:05'), '2:05 PM');
  assert.equal(formatVoucherTimeLabel(''), '');
});

test('parseTallyDayBookVouchersXml extracts optional ENTEREDBY and VOUCHERTIME', () => {
  const xml = `
    <ENVELOPE><BODY><DATA><COLLECTION>
      <VOUCHER>
        <DATE>20261231</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>927</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Apex Mart</PARTYLEDGERNAME>
        <AMOUNT>-4500</AMOUNT>
        <ENTEREDBY>Rohan</ENTEREDBY>
        <VOUCHERTIME>11:20</VOUCHERTIME>
      </VOUCHER>
    </COLLECTION></DATA></BODY></ENVELOPE>
  `;
  const parsed = parseTallyDayBookVouchersXml(xml);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].enteredBy, 'Rohan');
  assert.equal(parsed[0].voucherTime, '11:20');
});

test('mergePreservingLastGoodSnapshot never replaces saved good data with an empty result', () => {
  const prev = {
    ...createEmptyTallyDataSnapshot(),
    fetchedAt: '2026-12-31T05:00:00Z',
    vouchers: [
      {
        id: 'saved-1',
        date: '2026-12-31',
        voucherNumber: '927',
        voucherType: 'Sales',
        partyName: 'Saved Party',
        amount: 5000,
      },
    ],
  };
  const emptyIncoming = {
    ...createEmptyTallyDataSnapshot(),
    fetchedAt: '2026-12-31T06:00:00Z',
    vouchers: [],
  };

  const merged = mergePreservingLastGoodSnapshot(prev, emptyIncoming);
  assert.equal(merged.vouchers?.length, 1);
  assert.equal(merged.vouchers?.[0].partyName, 'Saved Party');
  assert.equal(merged.fetchedAt, '2026-12-31T05:00:00Z');
});
