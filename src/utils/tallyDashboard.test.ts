import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  computeTallyDashboardMetrics,
  getKolkataDateOnly,
  getPresetDateRange,
  normalizeTallyDateToIso,
} from './tallyDashboard';
import { parseTallyDayBookVouchersXml } from './tallyDataView';

test('normalizeTallyDateToIso handles Tally compact, DD-MMM-YYYY, DD/MM/YYYY, and ISO dates without UTC off-by-one shifts', () => {
  assert.equal(normalizeTallyDateToIso('20261231'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('31-Dec-2026'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('31 Dec 2026'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('5-Jan-26'), '2026-01-05');
  assert.equal(normalizeTallyDateToIso('Dec 31, 2026'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('31/12/2026'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('31-12-2026'), '2026-12-31');
  assert.equal(normalizeTallyDateToIso('2026-12-31'), '2026-12-31');
  // 2026-12-30T20:00:00Z is 2026-12-31 01:30 IST
  assert.equal(normalizeTallyDateToIso('2026-12-30T20:00:00Z'), '2026-12-31');
  // Empty / invalid returns empty string (never fake fallback date)
  assert.equal(normalizeTallyDateToIso(''), '');
  assert.equal(normalizeTallyDateToIso('not-a-date'), '');
});

test('getKolkataDateOnly and preset ranges use pure Asia/Kolkata calendar math', () => {
  // 2026-12-30T19:00:00Z == 2026-12-31 00:30:00 IST
  const lateUtc = new Date('2026-12-30T19:00:00Z');
  assert.equal(getKolkataDateOnly(lateUtc), '2026-12-31');
  assert.equal(addDaysToIsoDate('2026-12-31', -1), '2026-12-30');
  assert.equal(addDaysToIsoDate('2026-01-01', -1), '2025-12-31');

  assert.deepEqual(getPresetDateRange('today', lateUtc), {
    fromDate: '2026-12-31',
    toDate: '2026-12-31',
  });
  assert.deepEqual(getPresetDateRange('yesterday', lateUtc), {
    fromDate: '2026-12-30',
    toDate: '2026-12-30',
  });
  assert.deepEqual(getPresetDateRange('last3', lateUtc), {
    fromDate: '2026-12-29',
    toDate: '2026-12-31',
  });
  assert.deepEqual(getPresetDateRange('last7', lateUtc), {
    fromDate: '2026-12-25',
    toDate: '2026-12-31',
  });
});

test('parseTallyDayBookVouchersXml parses DD-MMM-YYYY dates and inventory entry quantities', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <DATA>
          <COLLECTION>
            <VOUCHER VCHTYPE="Sales">
              <DATE>31-Dec-2026</DATE>
              <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
              <VOUCHERNUMBER>INV-901</VOUCHERNUMBER>
              <PARTYLEDGERNAME>Acme Traders</PARTYLEDGERNAME>
              <AMOUNT>-15000.00</AMOUNT>
              <ALLINVENTORYENTRIES.LIST>
                <STOCKITEMNAME>Kappa Board 2mm</STOCKITEMNAME>
                <ACTUALQTY> -50 PCS</ACTUALQTY>
                <RATE>200.00/PCS</RATE>
                <AMOUNT>10000.00</AMOUNT>
              </ALLINVENTORYENTRIES.LIST>
              <ALLINVENTORYENTRIES.LIST>
                <STOCKITEMNAME>Fevicol SH</STOCKITEMNAME>
                <BILLEDQTY>10 KG</BILLEDQTY>
                <RATE>500.00/KG</RATE>
                <AMOUNT>-5000.00</AMOUNT>
              </ALLINVENTORYENTRIES.LIST>
            </VOUCHER>
          </COLLECTION>
        </DATA>
      </BODY>
    </ENVELOPE>
  `;
  const vouchers = parseTallyDayBookVouchersXml(xml);
  assert.equal(vouchers.length, 1);
  assert.equal(vouchers[0].date, '2026-12-31');
  assert.equal(vouchers[0].amount, 15000);
  assert.equal(vouchers[0].inventoryEntries?.length, 2);
  assert.equal(vouchers[0].inventoryEntries?.[0].itemName, 'Kappa Board 2mm');
  assert.equal(vouchers[0].inventoryEntries?.[0].quantity, 50);
  assert.equal(vouchers[0].inventoryEntries?.[1].quantity, 10);
});

test('computeTallyDashboardMetrics sums Sales/Purchase absolute amounts & inventory quantities for Today and excludes cancelled/orders', () => {
  const now = new Date('2026-12-31T06:00:00Z'); // 11:30 IST on 2026-12-31
  const vouchers = [
    {
      id: 'v1',
      date: '20261231',
      voucherNumber: 'S-1',
      voucherType: 'Sales',
      partyName: 'Alpha Traders',
      amount: -10000,
      inventoryEntries: [
        { itemName: 'Item A', quantity: 20, rate: 500, amount: 10000 },
      ],
    },
    {
      id: 'v2',
      date: '31-Dec-2026',
      voucherNumber: 'S-2',
      voucherType: 'GST Sales',
      partyName: 'Beta Corp',
      amount: 25000,
      inventoryEntries: [
        { itemName: 'Item A', quantity: 30, rate: 500, amount: 15000 },
        { itemName: 'Item B', quantity: 10, rate: 1000, amount: 10000 },
      ],
    },
    {
      id: 'v3',
      date: '2026-12-31',
      voucherNumber: 'S-CANCEL',
      voucherType: 'Sales',
      partyName: 'Cancelled Party',
      amount: 9999,
      isCancelled: true,
    },
    {
      id: 'v4',
      date: '2026-12-31',
      voucherNumber: 'SO-1',
      voucherType: 'Sales Order',
      partyName: 'Order Only',
      amount: 50000,
    },
    {
      id: 'v5',
      date: '2026-12-31',
      voucherNumber: 'P-1',
      voucherType: 'Purchase',
      partyName: 'Supplier X',
      amount: -8000,
      inventoryEntries: [
        { itemName: 'Raw Board', quantity: 40, rate: 200, amount: 8000 },
      ],
    },
    {
      id: 'v6',
      date: '2026-12-30',
      voucherNumber: 'S-OLD',
      voucherType: 'Sales',
      partyName: 'Yesterday Party',
      amount: 12000,
    },
  ];

  const todayMetrics = computeTallyDashboardMetrics({
    vouchers,
    fromDate: '2026-12-31',
    toDate: '2026-12-31',
    now,
  });

  assert.equal(todayMetrics.loadedVoucherCount, 6);
  assert.equal(todayMetrics.loadedMinDate, '2026-12-30');
  assert.equal(todayMetrics.loadedMaxDate, '2026-12-31');
  assert.equal(todayMetrics.matchedVoucherCount, 4); // v1, v2, v4, v5 (v3 cancelled, v6 yesterday)
  assert.equal(todayMetrics.cancelledExcludedCount, 1);

  assert.equal(todayMetrics.salesVouchers.length, 2);
  assert.equal(todayMetrics.tallySalesTotal, 35000);
  assert.equal(todayMetrics.tallyItemsSoldQty, 60);
  assert.equal(todayMetrics.tallyItemsSoldDistinct, 2);

  assert.equal(todayMetrics.purchaseVouchers.length, 1);
  assert.equal(todayMetrics.tallyPurchaseTotal, 8000);
  assert.equal(todayMetrics.tallyItemsPurchasedQty, 40);
  assert.equal(todayMetrics.tallyItemsPurchasedDistinct, 1);

  assert.equal(todayMetrics.tallyNetMovement, 27000);
  // Sales by Party must be sorted highest value first (Beta Corp 25000 before Alpha Traders 10000)
  assert.equal(todayMetrics.salesByPartyRows[0].name, 'Beta Corp');
  assert.equal(todayMetrics.salesByPartyRows[1].name, 'Alpha Traders');

  // Empty period reports 0 matched vouchers while still keeping loaded date span
  const emptyMetrics = computeTallyDashboardMetrics({
    vouchers,
    fromDate: '2026-12-20',
    toDate: '2026-12-21',
    now,
  });
  assert.equal(emptyMetrics.matchedVoucherCount, 0);
  assert.equal(emptyMetrics.loadedVoucherCount, 6);
  assert.equal(emptyMetrics.loadedMinDate, '2026-12-30');
  assert.equal(emptyMetrics.loadedMaxDate, '2026-12-31');
});
