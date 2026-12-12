import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExecutiveSummaryReport,
  buildInventoryValuationReport,
  buildPaymentsAgingReport,
  buildProcurementGrnReport,
  buildReportHubMetrics,
  buildSalesInvoicesReport,
  buildVendorLedgerTallyReport,
  formatIndianINR,
  formatTallyBalance,
  generateReportCsv,
  isDateInRange,
  ReportDatasetInput,
} from './reports';
import { ReportGlobalFilters } from '../types/reports';

const SAMPLE_DATA: ReportDatasetInput = {
  todayIso: '2026-12-12',
  itemsList: [
    {
      id: 'item-1',
      code: 'PIPE-01',
      name: 'HDPE Conduit Pipe',
      size: '50mm',
      category: 'Pipes',
      uom: 'ROLL',
      lastUpdated: '2026-12-01',
      status: 'Active',
    },
    {
      id: 'item-2',
      code: 'VALVE-02',
      name: 'Brass Ball Valve',
      size: '1 Inch',
      category: 'Fittings',
      uom: 'PCS',
      lastUpdated: '2026-12-05',
      status: 'Active',
    },
    {
      id: 'item-3',
      code: 'TAPE-03',
      name: 'PTFE Seal Tape',
      size: '12mm',
      category: 'Consumables',
      uom: 'BOX',
      lastUpdated: '2026-12-08',
      status: 'Inactive',
    },
  ],
  partyList: [
    {
      id: 'party-v1',
      code: 'VND-001',
      name: 'Apex Industrial Polymers',
      partyType: 'Vendor',
      gstNumber: '09AABCA1234F1Z5',
      phoneNumber: '9876543210',
      lastUpdated: '2026-12-01',
      status: 'Active',
    },
    {
      id: 'party-v2',
      code: 'VND-002',
      name: 'Shree Balaji Valves',
      partyType: 'Vendor',
      gstNumber: '07BBBBB5678G1Z2',
      phoneNumber: '9811122233',
      lastUpdated: '2026-12-02',
      status: 'Active',
    },
    {
      id: 'party-c1',
      code: 'CST-001',
      name: 'Metro Infra Contractors',
      partyType: 'Customer',
      lastUpdated: '2026-12-03',
      status: 'Active',
    },
  ],
  purchaseOrders: [
    {
      id: 'po-1',
      poNumber: 'PO-2026-001',
      vendorId: 'party-v1',
      vendorName: 'Apex Industrial Polymers',
      purchaseDate: '2026-11-10',
      items: [
        {
          id: 'poi-1',
          itemCode: 'PIPE-01',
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
      reconciledGrnNumber: 'RCV-001',
      generatedBillNumber: 'BILL-001',
      createdAt: '2026-11-10T10:00:00Z',
      lastUpdated: '2026-11-12T10:00:00Z',
    },
    {
      id: 'po-2',
      poNumber: 'PO-2026-002',
      vendorId: 'party-v2',
      vendorName: 'Shree Balaji Valves',
      purchaseDate: '2026-12-05',
      items: [
        {
          id: 'poi-2',
          itemCode: 'VALVE-02',
          itemName: 'Brass Ball Valve',
          itemSize: '1 Inch',
          rate: 500,
          gstPercent: 18,
          uom: 'PCS',
          qty: 100,
          orderedQty: 100,
          amount: 59000,
        },
      ],
      subtotal: 50000,
      totalGst: 9000,
      grandTotal: 59000,
      status: 'Pending Receiving',
      createdAt: '2026-12-05T10:00:00Z',
      lastUpdated: '2026-12-05T10:00:00Z',
    },
  ],
  grnRecords: [
    {
      id: 'grn-1',
      rcvNumber: 'RCV-001',
      mode: 'Warehouse',
      vendorName: 'Apex Industrial Polymers',
      receivingDate: '2026-11-12',
      challanNo: 'CH-101',
      remarks: '',
      linkedPoIds: ['po-1'],
      linkedPoNumbers: ['PO-2026-001'],
      items: [
        {
          id: 'gi-1',
          poId: 'po-1',
          poNumber: 'PO-2026-001',
          itemCode: 'PIPE-01',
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
      generatedBillNumber: 'BILL-001',
      createdAt: '2026-11-12T10:00:00Z',
    },
  ],
  vendorBills: [
    {
      id: 'vb-1',
      billNumber: 'BILL-001',
      grnId: 'grn-1',
      rcvNumber: 'RCV-001',
      vendorName: 'Apex Industrial Polymers',
      billDate: '2026-11-12',
      linkedPoNumbers: ['PO-2026-001'],
      subtotal: 50000,
      totalGst: 9000,
      grandTotal: 59000,
      items: [
        {
          id: 'gi-1',
          poId: 'po-1',
          poNumber: 'PO-2026-001',
          itemCode: 'PIPE-01',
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
      createdAt: '2026-11-12T11:00:00Z',
    },
    {
      id: 'vb-2',
      billNumber: 'BILL-002',
      grnId: 'grn-2',
      rcvNumber: 'RCV-002',
      vendorName: 'Apex Industrial Polymers',
      billDate: '2026-12-03',
      linkedPoNumbers: ['PO-2026-009'],
      subtotal: 80000,
      totalGst: 14400,
      grandTotal: 94400,
      items: [],
      status: 'Sent to Payment',
      createdAt: '2026-12-03T11:00:00Z',
    },
  ],
  saleOrders: [
    {
      id: 'so-1',
      soNumber: 'SO-2026-001',
      orderDate: '2026-10-01',
      customerId: 'party-c1',
      customerName: 'Metro Infra Contractors',
      deliveryAddress: 'Noida Sector 62',
      orderType: 'Direct',
      status: 'Completed',
      items: [
        {
          id: 'soi-1',
          itemCode: 'PIPE-01',
          itemName: 'HDPE Conduit Pipe',
          itemSize: '50mm',
          uom: 'ROLL',
          qty: 20,
          rate: 1200,
          gstPercent: 18,
          amount: 28320,
        },
      ],
      subtotal: 24000,
      totalGst: 4320,
      grandTotal: 28320,
      affectsWarehouseStock: true,
      createdAt: '2026-10-01T09:00:00Z',
      lastUpdated: '2026-10-02T09:00:00Z',
    },
  ],
  warehouseStock: {
    'PIPE-01': 30,
    'VALVE-02': 5,
    'TAPE-03': 0,
  },
  paymentTransactions: [
    {
      id: 'pay-1',
      docId: 'vb-1',
      docNumber: 'BILL-001',
      entryType: 'Vendor',
      partyName: 'Apex Industrial Polymers',
      paymentDate: '2026-11-20',
      amount: 21340,
      isAdvance: false,
      paymentMode: 'NEFT/RTGS',
      referenceNo: 'UTR-998811',
      remarks: 'Part payment',
      createdAt: '2026-11-20T12:00:00Z',
    },
    {
      id: 'pay-2',
      docId: 'so-1',
      docNumber: 'INV-SO-2026-001',
      entryType: 'Sale Order',
      partyName: 'Metro Infra Contractors',
      paymentDate: '2026-10-15',
      amount: 10000,
      isAdvance: false,
      paymentMode: 'UPI',
      referenceNo: 'UPI-5544',
      remarks: 'Initial receipt',
      createdAt: '2026-10-15T12:00:00Z',
    },
  ],
};

const ALL_FILTERS: ReportGlobalFilters = {
  search: '',
  dateRange: 'all',
  party: 'ALL',
};

test('formatIndianINR and formatTallyBalance format Indian currency and Cr/Dr sides accurately', () => {
  assert.equal(formatIndianINR(132060), '₹1,32,060.00');
  assert.equal(formatIndianINR(0, true), '+₹0.00');
  assert.equal(formatIndianINR(-4500.5, true), '-₹4,500.50');

  const cr = formatTallyBalance(132060);
  assert.equal(cr.formatted, '₹1,32,060.00 Cr');
  assert.equal(cr.side, 'Cr');

  const dr = formatTallyBalance(-5000);
  assert.equal(dr.formatted, '₹5,000.00 Dr');
  assert.equal(dr.side, 'Dr');
});

test('isDateInRange accurately evaluates Indian FY, this-month, and rolling windows', () => {
  assert.equal(isDateInRange('2026-12-03', 'this-month', '2026-12-12'), true);
  assert.equal(isDateInRange('2026-11-20', 'this-month', '2026-12-12'), false);
  assert.equal(isDateInRange('2026-11-20', 'last-30-days', '2026-12-12'), true);
  assert.equal(isDateInRange('2026-05-10', 'this-fy', '2026-12-12'), true);
  assert.equal(isDateInRange('2026-02-15', 'this-fy', '2026-12-12'), false);
});

test('buildProcurementGrnReport computes ordered vs received units and fulfillment %', () => {
  const rows = buildProcurementGrnReport(SAMPLE_DATA, ALL_FILTERS);
  assert.equal(rows.length, 2);

  const po1 = rows.find((r) => r.poNumber === 'PO-2026-001');
  assert.ok(po1);
  assert.equal(po1.orderedUnits, 50);
  assert.equal(po1.receivedUnits, 50);
  assert.equal(po1.fulfillmentPct, 100);
  assert.equal(po1.linkedGrnCount, 1);
  assert.equal(po1.billNumber, 'BILL-001');

  const po2 = rows.find((r) => r.poNumber === 'PO-2026-002');
  assert.ok(po2);
  assert.equal(po2.receivedUnits, 0);
  assert.equal(po2.fulfillmentPct, 0);
});

test('buildInventoryValuationReport derives live rates, stock health, and valuation', () => {
  const rows = buildInventoryValuationReport(SAMPLE_DATA, ALL_FILTERS);
  assert.equal(rows.length, 3);

  const pipe = rows.find((r) => r.itemCode === 'PIPE-01');
  assert.ok(pipe);
  assert.equal(pipe.onHandQty, 30);
  assert.equal(pipe.unitRate, 1000);
  assert.equal(pipe.stockValue, 30000);
  assert.equal(pipe.health, 'Healthy');

  const valve = rows.find((r) => r.itemCode === 'VALVE-02');
  assert.ok(valve);
  assert.equal(valve.unitRate, 500);
  assert.equal(valve.stockValue, 2500);
  assert.equal(valve.health, 'Low Stock');

  const tape = rows.find((r) => r.itemCode === 'TAPE-03');
  assert.ok(tape);
  assert.equal(tape.health, 'Out of Stock');
  assert.equal(tape.stockValue, 0);
});

test('buildPaymentsAgingReport calculates open balances and aging buckets', () => {
  const rows = buildPaymentsAgingReport(SAMPLE_DATA, ALL_FILTERS);
  assert.equal(rows.length, 3);

  const soRow = rows.find((r) => r.docNumber === 'INV-SO-2026-001');
  assert.ok(soRow);
  assert.equal(soRow.balanceDue, 18320);
  assert.equal(soRow.ageDays, 72);
  assert.equal(soRow.agingBucket, '61-90 Days');
});

test('buildVendorLedgerTallyReport builds chronological running balances and month-wise summaries', () => {
  const ledgers = buildVendorLedgerTallyReport(SAMPLE_DATA, ALL_FILTERS);
  assert.equal(ledgers.length, 1);

  const apex = ledgers[0];
  assert.equal(apex.vendorName, 'Apex Industrial Polymers');
  assert.equal(apex.totalCredit, 153400); // 59000 + 94400
  assert.equal(apex.totalDebit, 21340);
  assert.equal(apex.closingBalance, 132060);
  assert.equal(apex.balanceSide, 'Cr');
  assert.equal(apex.months.length, 2);

  // Nov 2026: +59000 Cr - 21340 Dr = 37660 Cr
  assert.equal(apex.months[0].monthKey, '2026-11');
  assert.equal(apex.months[0].closingBalance, 37660);
  // Dec 2026: 37660 + 94400 Cr = 132060 Cr
  assert.equal(apex.months[1].monthKey, '2026-12');
  assert.equal(apex.months[1].closingBalance, 132060);

  // Voucher running balances
  assert.equal(apex.vouchers.length, 3);
  assert.equal(apex.vouchers[0].runningBalance, 59000);
  assert.equal(apex.vouchers[1].runningBalance, 37660);
  assert.equal(apex.vouchers[2].runningBalance, 132060);
});

test('buildExecutiveSummaryReport & buildReportHubMetrics aggregate all 6 hub cards', () => {
  const proc = buildProcurementGrnReport(SAMPLE_DATA, ALL_FILTERS);
  const sales = buildSalesInvoicesReport(SAMPLE_DATA, ALL_FILTERS);
  const inv = buildInventoryValuationReport(SAMPLE_DATA, ALL_FILTERS);
  const pay = buildPaymentsAgingReport(SAMPLE_DATA, ALL_FILTERS);
  const tally = buildVendorLedgerTallyReport(SAMPLE_DATA, ALL_FILTERS);

  const exec = buildExecutiveSummaryReport(proc, sales, inv, pay, tally);
  const hub = buildReportHubMetrics(exec, proc, sales, inv, pay, tally);

  assert.equal(hub.executive.areasCount, 5);
  assert.equal(hub.executive.netCashflow, -11340); // 10000 collected - 21340 paid
  assert.equal(hub.procurement.poCount, 2);
  assert.equal(hub.procurement.grnLinkedCount, 1);
  assert.equal(hub.sales.invoiceCount, 1);
  assert.equal(hub.inventory.itemCount, 3);
  assert.equal(hub.inventory.totalStockValue, 32500);
  assert.equal(hub.vendorLedger.netClosingBalance, 132060);
  assert.equal(hub.vendorLedger.vendorCount, 1);
});

test('generateReportCsv escapes commas and quotes properly', () => {
  const csv = generateReportCsv(['Name', 'Note'], [['Apex, "India"', 'Line 1']]);
  assert.equal(csv, 'Name,Note\n"Apex, ""India""",Line 1');
});
