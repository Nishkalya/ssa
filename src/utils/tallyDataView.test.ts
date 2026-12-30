import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTallyCostCentersRequestXml,
  buildTallyLedgersRequestXml,
  buildTallyOutstandingBillsRequestXml,
  buildTallyStockSummaryRequestXml,
  buildTallyVoucherStatsRequestXml,
  createEmptyTallyDataSnapshot,
  deriveGodownStockRows,
  deriveGstReportRows,
  deriveTrialBalanceRows,
  exportTallyTabToCsv,
  filterTallyCostCenters,
  filterTallyDayBookVouchers,
  filterTallyGodownStock,
  filterTallyGstReports,
  filterTallyLedgers,
  filterTallyOutstandingBills,
  filterTallyStockSummary,
  filterTallyTrialBalance,
  getBillAgingBucket,
  parseTallyCostCentersXml,
  parseTallyDayBookVouchersXml,
  parseTallyLedgersXml,
  parseTallyOutstandingBillsXml,
  parseTallyStockSummaryXml,
  parseTallyVoucherStatsXml,
  resolveSystemConnectivityDisplay,
  TALLY_DATA_MODULES,
} from './tallyDataView';

test('TallyPrime XML request builders include company escaping and optional compact dates', () => {
  const ledgersXml = buildTallyLedgersRequestXml('Shobhit & Sons', '2026-04-01', '2026-12-31');
  assert.match(ledgersXml, /<SVCURRENTCOMPANY>Shobhit &amp; Sons<\/SVCURRENTCOMPANY>/);
  assert.match(ledgersXml, /<SVFROMDATE>20260401<\/SVFROMDATE>/);
  assert.match(ledgersXml, /<SVTODATE>20261231<\/SVTODATE>/);
  assert.match(ledgersXml, /<TYPE>Ledger<\/TYPE>/);

  const billsXml = buildTallyOutstandingBillsRequestXml('Shobhit Enterprises');
  assert.match(billsXml, /<TYPE>Bill<\/TYPE>/);
  assert.doesNotMatch(billsXml, /<SVFROMDATE>/);

  const stockXml = buildTallyStockSummaryRequestXml('Shobhit Enterprises', '2026-04-01');
  assert.match(stockXml, /<TYPE>StockItem<\/TYPE>/);
  assert.match(stockXml, /<SVFROMDATE>20260401<\/SVFROMDATE>/);

  const ccXml = buildTallyCostCentersRequestXml('Shobhit Enterprises');
  assert.match(ccXml, /<TYPE>CostCentre<\/TYPE>/);

  const vchXml = buildTallyVoucherStatsRequestXml('Shobhit Enterprises');
  assert.match(vchXml, /<TYPE>Voucher<\/TYPE>/);
});

test('parseTallyLedgersXml converts TallyPrime Dr/Cr sign conventions accurately', () => {
  const xml = `
    <ENVELOPE>
      <BODY>
        <DATA>
          <COLLECTION>
            <LEDGER NAME="Sunil Meena">
              <PARENT>Sundry Debtors</PARENT>
              <PARTYGSTIN>08AAACS1234F1Z2</PARTYGSTIN>
              <OPENINGBALANCE>-15000.00</OPENINGBALANCE>
              <TDEBITTOTAL>45000.00</TDEBITTOTAL>
              <TCREDITTOTAL>25000.00</TCREDITTOTAL>
              <CLOSINGBALANCE>-35000.00</CLOSINGBALANCE>
              <LASTVOUCHERDATE>20261215</LASTVOUCHERDATE>
              <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
            </LEDGER>
            <LEDGER NAME="Shree Shayma Masala">
              <PARENT>Sundry Creditors</PARENT>
              <OPENINGBALANCE>0</OPENINGBALANCE>
              <TDEBITTOTAL>10000</TDEBITTOTAL>
              <TCREDITTOTAL>28500</TCREDITTOTAL>
              <CLOSINGBALANCE>18500.00</CLOSINGBALANCE>
              <LASTVOUCHERDATE>20261210</LASTVOUCHERDATE>
              <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
            </LEDGER>
          </COLLECTION>
        </DATA>
      </BODY>
    </ENVELOPE>
  `;

  const ledgers = parseTallyLedgersXml(xml);
  assert.equal(ledgers.length, 2);
  assert.equal(ledgers[0].name, 'Sunil Meena');
  assert.equal(ledgers[0].balanceType, 'Dr');
  assert.equal(ledgers[0].closingBalance, 35000);
  assert.equal(ledgers[0].lastActivityDate, '2026-12-15');
  assert.equal(ledgers[1].name, 'Shree Shayma Masala');
  assert.equal(ledgers[1].balanceType, 'Cr');
  assert.equal(ledgers[1].closingBalance, 18500);
});

test('parseTallyOutstandingBillsXml computes Receivable/Payable, due dates, and overdue days', () => {
  const xml = `
    <ENVELOPE>
      <COLLECTION>
        <BILL NAME="INV-2026-0041">
          <PARENT>Sunil Meena</PARENT>
          <BILLDATE>20261101</BILLDATE>
          <BILLCREDITPERIOD>15 Days</BILLCREDITPERIOD>
          <OPENINGBALANCE>-12500</OPENINGBALANCE>
          <CLOSINGBALANCE>-7500</CLOSINGBALANCE>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        </BILL>
        <BILL NAME="PO-BILL-009">
          <PARENT>Ganshyam Sharma</PARENT>
          <BILLDATE>20261218</BILLDATE>
          <DUEDATE>20261230</DUEDATE>
          <OPENINGBALANCE>5540</OPENINGBALANCE>
          <CLOSINGBALANCE>5540</CLOSINGBALANCE>
          <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
        </BILL>
        <BILL NAME="CLEARED-001">
          <PARENT>Zero Balance Co</PARENT>
          <BILLDATE>20261201</BILLDATE>
          <CLOSINGBALANCE>0</CLOSINGBALANCE>
        </BILL>
      </COLLECTION>
    </ENVELOPE>
  `;

  const bills = parseTallyOutstandingBillsXml(xml, '2026-12-23');
  assert.equal(bills.length, 2); // Zero closing balance skipped

  assert.equal(bills[0].billRef, 'INV-2026-0041');
  assert.equal(bills[0].billType, 'Receivable');
  assert.equal(bills[0].dueDate, '2026-11-16');
  assert.equal(bills[0].status, 'Overdue');
  assert.equal(bills[0].overdueDays, 37);
  assert.equal(bills[0].pendingAmount, 7500);

  assert.equal(bills[1].billRef, 'PO-BILL-009');
  assert.equal(bills[1].billType, 'Payable');
  assert.equal(bills[1].dueDate, '2026-12-30');
  assert.equal(bills[1].status, 'Current');
  assert.equal(bills[1].overdueDays, 0);
});

test('parseTallyStockSummaryXml, parseTallyCostCentersXml, and parseTallyVoucherStatsXml parse TallyPrime XML cleanly', () => {
  const stockXml = `
    <COLLECTION>
      <STOCKITEM NAME="Black Pepper (Kali Mirch)">
        <PARENT>Spices</PARENT>
        <BASEUNITS>KGS</BASEUNITS>
        <OPENINGBALANCE>20 KGS</OPENINGBALANCE>
        <INWARDQTY>50 KGS</INWARDQTY>
        <OUTWARDQTY>35 KGS</OUTWARDQTY>
        <CLOSINGBALANCE>35 KGS</CLOSINGBALANCE>
        <CLOSINGRATE>640.00/KGS</CLOSINGRATE>
        <CLOSINGVALUE>22400.00</CLOSINGVALUE>
      </STOCKITEM>
    </COLLECTION>
  `;
  const stock = parseTallyStockSummaryXml(stockXml);
  assert.equal(stock.length, 1);
  assert.equal(stock[0].itemName, 'Black Pepper (Kali Mirch)');
  assert.equal(stock[0].unit, 'KGS');
  assert.equal(stock[0].closingQty, 35);
  assert.equal(stock[0].closingValue, 22400);

  const ccXml = `
    <COLLECTION>
      <COSTCENTRE NAME="Jaipur Wholesale Division">
        <CATEGORY>Sales Channels</CATEGORY>
        <PARENT>Primary</PARENT>
        <REVENUE>420000</REVENUE>
        <EXPENSE>115000</EXPENSE>
        <VOUCHERCOUNT>48</VOUCHERCOUNT>
      </COSTCENTRE>
    </COLLECTION>
  `;
  const centers = parseTallyCostCentersXml(ccXml);
  assert.equal(centers.length, 1);
  assert.equal(centers[0].netMargin, 305000);
  assert.equal(centers[0].voucherCount, 48);

  const vchXml = `
    <COLLECTION>
      <VOUCHER><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Payment</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Debit Note</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Credit Note</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Journal</VOUCHERTYPENAME></VOUCHER>
      <VOUCHER><VOUCHERTYPENAME>Contra</VOUCHERTYPENAME></VOUCHER>
    </COLLECTION>
  `;
  const stats = parseTallyVoucherStatsXml(vchXml);
  assert.equal(stats.totalVouchers, 9);
  assert.equal(stats.sales, 2);
  assert.equal(stats.purchase, 1);
  assert.equal(stats.payment, 1);
  assert.equal(stats.receipt, 1);
  assert.equal(stats.debitNote, 1);
  assert.equal(stats.creditNote, 1);
  assert.equal(stats.journal, 1);
  assert.equal(stats.other, 1);
});

test('filter functions apply search, date range, and voucher type filters accurately and export CSV', () => {
  const empty = createEmptyTallyDataSnapshot();
  assert.equal(empty.companyName, 'Shobhit Enterprises');
  assert.equal(empty.serverUrl, 'http://103.49.124.156:9472');

  const ledgers = parseTallyLedgersXml(`
    <LEDGER NAME="Sunil Meena"><PARENT>Sundry Debtors</PARENT><CLOSINGBALANCE>-1000</CLOSINGBALANCE><LASTVOUCHERDATE>20261215</LASTVOUCHERDATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME></LEDGER>
    <LEDGER NAME="Shree Shayma"><PARENT>Sundry Creditors</PARENT><CLOSINGBALANCE>2000</CLOSINGBALANCE><LASTVOUCHERDATE>20261101</LASTVOUCHERDATE><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME></LEDGER>
  `);
  const filteredL = filterTallyLedgers(ledgers, {
    searchQuery: 'sunil',
    fromDate: '2026-12-01',
    toDate: '2026-12-31',
    voucherType: 'Sales',
  });
  assert.equal(filteredL.length, 1);
  assert.equal(filteredL[0].name, 'Sunil Meena');

  const bills = parseTallyOutstandingBillsXml(
    `
      <BILL NAME="INV-1"><PARENT>Sunil</PARENT><BILLDATE>20261212</BILLDATE><CLOSINGBALANCE>-4500</CLOSINGBALANCE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME></BILL>
      <BILL NAME="PUR-2"><PARENT>Vendor A</PARENT><BILLDATE>20261214</BILLDATE><CLOSINGBALANCE>8000</CLOSINGBALANCE><VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME></BILL>
    `,
    '2026-12-23'
  );
  const filteredB = filterTallyOutstandingBills(bills, {
    searchQuery: '',
    fromDate: '2026-12-10',
    toDate: '2026-12-20',
    voucherType: 'Purchase',
  });
  assert.equal(filteredB.length, 1);
  assert.equal(filteredB[0].billRef, 'PUR-2');

  const stock = parseTallyStockSummaryXml(`
    <STOCKITEM NAME="Cloves"><PARENT>Spices</PARENT><BASEUNITS>KGS</BASEUNITS><CLOSINGBALANCE>12 KGS</CLOSINGBALANCE><CLOSINGRATE>900</CLOSINGRATE><CLOSINGVALUE>10800</CLOSINGVALUE></STOCKITEM>
  `);
  assert.equal(
    filterTallyStockSummary(stock, { searchQuery: 'clove', fromDate: '', toDate: '', voucherType: 'ALL' }).length,
    1
  );

  const centers = parseTallyCostCentersXml(`
    <COSTCENTRE NAME="Logistics"><CATEGORY>Ops</CATEGORY><PARENT>Primary</PARENT><REVENUE>0</REVENUE><EXPENSE>24000</EXPENSE><VOUCHERCOUNT>5</VOUCHERCOUNT></COSTCENTRE>
  `);
  assert.equal(
    filterTallyCostCenters(centers, { searchQuery: 'logi', fromDate: '', toDate: '', voucherType: 'ALL' }).length,
    1
  );

  const csv = exportTallyTabToCsv('outstanding-bills', {
    ledgers,
    outstandingBills: filteredB,
    stockSummary: stock,
    costCenters: centers,
  });
  assert.match(csv, /^Bill Ref,Party Name,Type,Voucher Type/);
  assert.match(csv, /PUR-2,Vendor A,Payable,Purchase/);
});

test('resolveSystemConnectivityDisplay distinguishes live online latency from offline timeouts and empty replies', () => {
  const checking = resolveSystemConnectivityDisplay({
    isSyncing: false,
    isCheckingLink: true,
    liveStatus: 'checking',
    liveLatencyMs: null,
  });
  assert.equal(checking.state, 'checking');
  assert.equal(checking.label, 'Checking...');
  assert.equal(checking.isReachable, false);

  const online = resolveSystemConnectivityDisplay({
    isSyncing: false,
    isCheckingLink: false,
    liveStatus: 'online',
    liveLatencyMs: 241,
  });
  assert.equal(online.state, 'online');
  assert.equal(online.latencyLabel, '241 ms');
  assert.equal(online.isReachable, true);

  const offlineTimeout = resolveSystemConnectivityDisplay({
    isSyncing: false,
    isCheckingLink: false,
    liveStatus: 'offline',
    liveLatencyMs: 8004,
    diagnosticCode: 'TALLY_TIMEOUT',
    timeoutSec: 8,
  });
  assert.equal(offlineTimeout.state, 'offline');
  assert.equal(offlineTimeout.latencyLabel, 'Timeout (8s)');
  assert.equal(offlineTimeout.isReachable, false);

  const offlineEmpty = resolveSystemConnectivityDisplay({
    isSyncing: false,
    isCheckingLink: false,
    liveStatus: 'offline',
    liveLatencyMs: 120,
    diagnosticCode: 'TALLY_EMPTY_RESPONSE',
  });
  assert.equal(offlineEmpty.latencyLabel, 'Empty reply');

  const degraded = resolveSystemConnectivityDisplay({
    isSyncing: false,
    isCheckingLink: false,
    liveStatus: 'degraded',
    liveLatencyMs: 1450,
  });
  assert.equal(degraded.state, 'degraded');
  assert.equal(degraded.isReachable, true);
});

test('TALLY_DATA_MODULES exposes 9 unique Tally modules with unique keyboard shortcuts 1-9', () => {
  assert.equal(TALLY_DATA_MODULES.length, 9);
  const ids = new Set(TALLY_DATA_MODULES.map((m) => m.id));
  const keys = new Set(TALLY_DATA_MODULES.map((m) => m.shortcutKey));
  assert.equal(ids.size, 9);
  assert.equal(keys.size, 9);
  assert.deepEqual(
    TALLY_DATA_MODULES.map((m) => m.id),
    [
      'ledgers',
      'outstanding-bills',
      'stock-summary',
      'cost-centers',
      'day-book',
      'trial-balance',
      'godown-stock',
      'gst-reports',
      'history-changes',
    ]
  );
});

test('parseTallyDayBookVouchersXml, getBillAgingBucket, and derived Tally reports (Trial Balance, Godown Stock, GST) compute cleanly', () => {
  const dayBookXml = `
    <COLLECTION>
      <VOUCHER VCHTYPE="Sales">
        <DATE>20261218</DATE>
        <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
        <VOUCHERNUMBER>INV-104</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Sunil Meena</PARTYLEDGERNAME>
        <REFERENCE>SO-22</REFERENCE>
        <NARRATION>Spices wholesale dispatch</NARRATION>
        <AMOUNT>-24500.00</AMOUNT>
      </VOUCHER>
      <VOUCHER VCHTYPE="Payment">
        <DATE>20261220</DATE>
        <VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>
        <VOUCHERNUMBER>PAY-09</VOUCHERNUMBER>
        <PARTYLEDGERNAME>Shree Shayma Masala</PARTYLEDGERNAME>
        <ALLLEDGERENTRIES.LIST><AMOUNT>12000.00</AMOUNT></ALLLEDGERENTRIES.LIST>
      </VOUCHER>
    </COLLECTION>
  `;
  const vouchers = parseTallyDayBookVouchersXml(dayBookXml);
  assert.equal(vouchers.length, 2);
  // Sorted newest first
  assert.equal(vouchers[0].voucherNumber, 'PAY-09');
  assert.equal(vouchers[0].amount, 12000);
  assert.equal(vouchers[1].voucherNumber, 'INV-104');
  assert.equal(vouchers[1].amount, 24500);

  const filteredVouchers = filterTallyDayBookVouchers(vouchers, {
    searchQuery: 'sunil',
    fromDate: '2026-12-01',
    toDate: '2026-12-31',
    voucherType: 'Sales',
  });
  assert.equal(filteredVouchers.length, 1);
  assert.equal(filteredVouchers[0].voucherNumber, 'INV-104');

  assert.equal(getBillAgingBucket(0), 'Current');
  assert.equal(getBillAgingBucket(12), '1-30d');
  assert.equal(getBillAgingBucket(45), '31-60d');
  assert.equal(getBillAgingBucket(75), '61-90d');
  assert.equal(getBillAgingBucket(120), '90+d');

  const ledgers = parseTallyLedgersXml(`
    <LEDGER NAME="Sunil Meena">
      <PARENT>Sundry Debtors</PARENT>
      <PARTYGSTIN>08AAACS1234F1Z2</PARTYGSTIN>
      <OPENINGBALANCE>-5000</OPENINGBALANCE>
      <TDEBITTOTAL>15000</TDEBITTOTAL>
      <TCREDITTOTAL>10000</TCREDITTOTAL>
      <CLOSINGBALANCE>-10000</CLOSINGBALANCE>
    </LEDGER>
    <LEDGER NAME="Output CGST @9%">
      <PARENT>Duties &amp; Taxes</PARENT>
      <OPENINGBALANCE>0</OPENINGBALANCE>
      <TDEBITTOTAL>2000</TDEBITTOTAL>
      <TCREDITTOTAL>9500</TCREDITTOTAL>
      <CLOSINGBALANCE>7500</CLOSINGBALANCE>
    </LEDGER>
    <LEDGER NAME="Output SGST @9%">
      <PARENT>Duties &amp; Taxes</PARENT>
      <OPENINGBALANCE>0</OPENINGBALANCE>
      <TDEBITTOTAL>2000</TDEBITTOTAL>
      <TCREDITTOTAL>9500</TCREDITTOTAL>
      <CLOSINGBALANCE>7500</CLOSINGBALANCE>
    </LEDGER>
  `);

  const tb = deriveTrialBalanceRows(ledgers);
  assert.equal(tb.length, 2);
  const dutiesRow = tb.find((r) => r.groupName === 'Duties & Taxes');
  assert.ok(dutiesRow);
  assert.equal(dutiesRow.ledgerCount, 2);
  assert.equal(dutiesRow.closingCredit, 15000);
  assert.equal(
    filterTallyTrialBalance(tb, { searchQuery: 'debtor', fromDate: '', toDate: '', voucherType: 'ALL' })
      .length,
    1
  );

  const gstRows = deriveGstReportRows(ledgers);
  assert.equal(gstRows.length, 3);
  assert.equal(gstRows[0].category, 'Tax Ledger');
  assert.equal(gstRows[0].taxHead, 'CGST');
  assert.equal(gstRows[2].category, 'GSTIN Party');
  assert.equal(
    filterTallyGstReports(gstRows, { searchQuery: '08AAACS', fromDate: '', toDate: '', voucherType: 'ALL' })
      .length,
    1
  );

  const stock = parseTallyStockSummaryXml(`
    <STOCKITEM NAME="Cardamom">
      <PARENT>Spices</PARENT>
      <GODOWNNAME>Jaipur Central Godown</GODOWNNAME>
      <BASEUNITS>KGS</BASEUNITS>
      <CLOSINGBALANCE>25 KGS</CLOSINGBALANCE>
      <CLOSINGRATE>1800</CLOSINGRATE>
      <CLOSINGVALUE>45000</CLOSINGVALUE>
    </STOCKITEM>
    <STOCKITEM NAME="Turmeric">
      <PARENT>Spices</PARENT>
      <BASEUNITS>KGS</BASEUNITS>
      <CLOSINGBALANCE>40 KGS</CLOSINGBALANCE>
      <CLOSINGRATE>180</CLOSINGRATE>
      <CLOSINGVALUE>7200</CLOSINGVALUE>
    </STOCKITEM>
  `);
  const godownRows = deriveGodownStockRows(stock);
  assert.equal(godownRows.length, 2);
  assert.equal(godownRows[0].godownName, 'Jaipur Central Godown');
  assert.equal(godownRows[1].godownName, 'Main Location');
  assert.equal(
    filterTallyGodownStock(
      godownRows,
      { searchQuery: '', fromDate: '', toDate: '', voucherType: 'ALL' },
      'Jaipur Central Godown'
    ).length,
    1
  );

  // Verify CSV exports for all 4 new tabs
  assert.match(
    exportTallyTabToCsv('day-book', {
      ledgers,
      outstandingBills: [],
      stockSummary: stock,
      costCenters: [],
      dayBookVouchers: vouchers,
    }),
    /^Date,Voucher No,Voucher Type,Party Name/
  );
  assert.match(
    exportTallyTabToCsv('trial-balance', {
      ledgers,
      outstandingBills: [],
      stockSummary: stock,
      costCenters: [],
      trialBalance: tb,
    }),
    /^Account Group,Ledgers,Opening Dr,Opening Cr/
  );
  assert.match(
    exportTallyTabToCsv('godown-stock', {
      ledgers,
      outstandingBills: [],
      stockSummary: stock,
      costCenters: [],
      godownStock: godownRows,
    }),
    /^Godown \/ Location,Stock Item,Group/
  );
  assert.match(
    exportTallyTabToCsv('gst-reports', {
      ledgers,
      outstandingBills: [],
      stockSummary: stock,
      costCenters: [],
      gstReports: gstRows,
    }),
    /^Name,Group,Tax Head,GSTIN/
  );
});


