import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExecutiveDashboardData,
  formatCleanStockQty,
  formatDashboardDate,
  formatDashboardINR,
} from './executiveDashboard';
import { InventoryLedgerSnapshot } from '../types/inventory';
import { SaleOrder } from '../types/saleOrders';
import { PurchaseOrder } from '../types/purchaseOrders';
import { PaymentTransaction } from '../types/payment';
import { VendorBillSource } from './paymentLedger';

function makeEmptySnapshot(): InventoryLedgerSnapshot {
  return {
    entries: [],
    recentMovements: [],
    stockLedgerRows: [],
    warehouseStock: {},
    rateByCode: {},
    totalStockUnits: 0,
    trackedItemsCount: 0,
    totalMovementsCount: 0,
    totalInventoryValue: 0,
  };
}

test('formatCleanStockQty eliminates floating-point precision artifacts', () => {
  assert.equal(formatCleanStockQty(0.0999999999999998), '0.1');
  assert.equal(formatCleanStockQty(2.0), '2');
  assert.equal(formatCleanStockQty(0.25), '0.25');
  assert.equal(formatCleanStockQty(-0), '0');
});

test('formatDashboardINR formats Indian currency grouping cleanly', () => {
  assert.equal(formatDashboardINR(64165), '₹64,165');
  assert.equal(formatDashboardINR(125430), '₹1,25,430');
  assert.equal(formatDashboardINR(2465.5), '₹2,465.50');
  assert.equal(formatDashboardINR(0), '₹0');
});

test('formatDashboardDate formats ISO and DD/MM/YYYY dates to DD Mon YYYY', () => {
  assert.equal(formatDashboardDate('2026-12-16'), '16 Dec 2026');
  assert.equal(formatDashboardDate('19/08/2026'), '19 Aug 2026');
});

test('buildExecutiveDashboardData computes accurate live KPIs, quick audit, stock alerts, unpaid bills, categories, and recent tables', () => {
  const saleOrders: SaleOrder[] = [
    {
      id: 'so-1',
      soNumber: 'DIVI-NG-2026-0042',
      orderDate: '2026-12-16',
      customerId: 'c1',
      customerName: 'Vishal Jaat',
      deliveryAddress: 'Jaipur',
      orderType: 'Direct',
      affectsWarehouseStock: true,
      status: 'Pending Dispatch',
      items: [],
      subtotal: 1385,
      totalGst: 0,
      grandTotal: 1385,
      createdAt: '2026-12-16T09:00:00.000Z',
      lastUpdated: '2026-12-16T09:00:00.000Z',
    },
    {
      id: 'so-2',
      soNumber: 'DIVI-NG-2026-0043',
      orderDate: '2026-12-16',
      customerId: 'c1',
      customerName: 'Vishal Jaat',
      deliveryAddress: 'Jaipur',
      orderType: 'Direct',
      affectsWarehouseStock: true,
      status: 'Completed',
      items: [],
      subtotal: 1080,
      totalGst: 0,
      grandTotal: 1080,
      createdAt: '2026-12-16T11:00:00.000Z',
      lastUpdated: '2026-12-16T11:00:00.000Z',
    },
    {
      id: 'so-3',
      soNumber: 'DIVI-2026-0008',
      orderDate: '2026-10-30',
      customerId: 'c2',
      customerName: 'Sunil Meena',
      deliveryAddress: 'Kota',
      orderType: 'Direct',
      affectsWarehouseStock: true,
      status: 'Completed',
      items: [],
      subtotal: 640,
      totalGst: 0,
      grandTotal: 640,
      createdAt: '2026-10-30T10:00:00.000Z',
      lastUpdated: '2026-10-30T10:00:00.000Z',
    },
  ];

  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'po-1',
      poNumber: 'DIVI-NG-2026-0010',
      purchaseDate: '2026-12-14',
      vendorId: 'v1',
      vendorName: 'SHREE SHAYMA MASALA',
      status: 'Closed',
      items: [],
      subtotal: 4895,
      totalGst: 0,
      grandTotal: 4895,
      createdAt: '2026-12-14T08:00:00.000Z',
      lastUpdated: '2026-12-14T08:00:00.000Z',
    },
    {
      id: 'po-2',
      poNumber: 'DIVI-NG-2026-0011',
      purchaseDate: '2026-12-16',
      vendorId: 'v2',
      vendorName: 'GANSHYAM SHRAMA',
      status: 'Pending Receiving',
      items: [],
      subtotal: 5540,
      totalGst: 0,
      grandTotal: 5540,
      createdAt: '2026-12-16T08:00:00.000Z',
      lastUpdated: '2026-12-16T08:00:00.000Z',
    },
  ];

  const vendorBills: VendorBillSource[] = [
    {
      id: 'vb-1',
      billNumber: '01',
      rcvNumber: 'RCV-001',
      vendorName: 'GANSHYAM SHRAMA',
      billDate: '2026-08-19',
      linkedPoNumbers: ['DIVI-NG-2026-0011'],
      subtotal: 5540,
      totalGst: 0,
      grandTotal: 5540,
    },
    {
      id: 'vb-2',
      billNumber: '02',
      rcvNumber: 'RCV-002',
      vendorName: 'SHREE SHAYMA MASALA',
      billDate: '2026-12-14',
      linkedPoNumbers: ['DIVI-NG-2026-0010'],
      subtotal: 4895,
      totalGst: 0,
      grandTotal: 4895,
    },
  ];

  const paymentTransactions: PaymentTransaction[] = [
    {
      id: 'tx-1',
      docId: 'vb-2',
      docNumber: '02',
      entryType: 'Vendor',
      partyName: 'SHREE SHAYMA MASALA',
      paymentDate: '2026-12-15',
      amount: 4895,
      isAdvance: false,
      paymentMode: 'NEFT/RTGS',
      referenceNo: 'UTR1',
      remarks: '',
      createdAt: '2026-12-15T10:00:00.000Z',
    },
    {
      id: 'tx-2',
      docId: 'so-3',
      docNumber: 'INV-DIVI-2026-0008',
      entryType: 'Sale Order',
      partyName: 'Sunil Meena',
      paymentDate: '2026-11-01',
      amount: 640,
      isAdvance: false,
      paymentMode: 'UPI',
      referenceNo: 'UPI1',
      remarks: '',
      createdAt: '2026-11-01T10:00:00.000Z',
    },
  ];

  const inventorySnapshot: InventoryLedgerSnapshot = {
    ...makeEmptySnapshot(),
    trackedItemsCount: 3,
    totalInventoryValue: 55409,
    stockLedgerRows: [
      {
        itemId: 'i-1',
        code: 'SP-01',
        itemName: 'Black pepper (काली मिर्च)',
        size: '1KG',
        category: 'Spices',
        uom: 'KGS',
        location: 'Godown A',
        reorderLevel: 2,
        currentBalance: 0.0999999999999998,
        totalIn: 5,
        totalOut: 4.9,
        unitRate: 600,
        stockValue: 60,
        ledgerStatus: 'Low stock',
        storeBreakdown: [],
      },
      {
        itemId: 'i-2',
        code: 'SP-02',
        itemName: 'Cloves (लौंग)',
        size: '1KG',
        category: 'Spices',
        uom: 'KGS',
        location: 'Godown A',
        reorderLevel: 10,
        currentBalance: 55.349,
        totalIn: 60,
        totalOut: 4.651,
        unitRate: 1000,
        stockValue: 55349,
        ledgerStatus: 'In stock',
        storeBreakdown: [],
      },
      {
        itemId: 'i-3',
        code: 'MC-01',
        itemName: 'Sealing Machine',
        size: 'STD',
        category: 'Machinery',
        uom: 'PCS',
        location: 'Godown A',
        reorderLevel: 1,
        currentBalance: 0,
        totalIn: 1,
        totalOut: 1,
        unitRate: 12000,
        stockValue: 0,
        ledgerStatus: 'Out of stock',
        storeBreakdown: [],
      },
    ],
  };

  const data = buildExecutiveDashboardData({
    saleOrders,
    purchaseOrders,
    vendorBills,
    paymentTransactions,
    inventorySnapshot,
    todayIso: '2026-12-16',
  });

  // Today's Quick Audit
  assert.equal(data.quickAudit.todaySalesAmount, 2465);
  assert.equal(data.quickAudit.todayInvoicesCount, 2);
  assert.equal(data.quickAudit.pendingBillsCount, 1);
  assert.equal(data.quickAudit.pendingBillsAmount, 5540);
  assert.equal(data.quickAudit.lowStockCount, 2);
  assert.equal(data.quickAudit.outOfStockCount, 1);

  // KPIs
  assert.equal(data.kpis.totalSales, 3105);
  assert.equal(data.kpis.totalPurchases, 10435);
  assert.equal(data.kpis.stockValuation, 55409);
  assert.equal(data.kpis.skusInInventory, 3);
  assert.equal(data.kpis.receivables, 2465);
  assert.equal(data.kpis.payables, 5540);

  // Stock Alerts (Out of stock sorted first, floating point cleaned)
  assert.equal(data.stockAlerts.length, 2);
  assert.equal(data.stockAlerts[0].itemName, 'Sealing Machine');
  assert.equal(data.stockAlerts[0].isOutOfStock, true);
  assert.equal(data.stockAlerts[1].itemName, 'Black pepper (काली मिर्च)');
  assert.equal(data.stockAlerts[1].formattedQty, '0.1');

  // Unpaid Vendor Bills
  assert.equal(data.unpaidVendorBills.length, 1);
  assert.equal(data.unpaidVendorBills[0].billNumber, '01');
  assert.equal(data.unpaidVendorBills[0].vendorName, 'GANSHYAM SHRAMA');
  assert.equal(data.unpaidVendorBills[0].isOverdue, true);
  assert.equal(data.unpaidVendorBills[0].formattedDate, '19 Aug 2026');

  // Stock by Category
  assert.equal(data.stockByCategory.categories.length, 2);
  assert.equal(data.stockByCategory.categories[0].category, 'Spices');
  assert.equal(data.stockByCategory.categories[0].percentage, 100);
  assert.equal(data.stockByCategory.categories[1].category, 'Machinery');
  assert.equal(data.stockByCategory.categories[1].percentage, 0);

  // Recent Sales & POs sorted newest first
  assert.equal(data.recentSalesInvoices[0].invNo, 'DIVI-NG-2026-0043');
  assert.equal(data.recentPurchaseOrders[0].poNumber, 'DIVI-NG-2026-0011');
});

test('buildExecutiveDashboardData handles completely empty ERP state safely', () => {
  const data = buildExecutiveDashboardData({
    saleOrders: [],
    purchaseOrders: [],
    vendorBills: [],
    paymentTransactions: [],
    inventorySnapshot: makeEmptySnapshot(),
    todayIso: '2026-12-16',
  });

  assert.equal(data.quickAudit.todaySalesAmount, 0);
  assert.equal(data.quickAudit.todayInvoicesCount, 0);
  assert.equal(data.quickAudit.pendingBillsCount, 0);
  assert.equal(data.quickAudit.lowStockCount, 0);
  assert.equal(data.kpis.totalSales, 0);
  assert.equal(data.kpis.totalPurchases, 0);
  assert.equal(data.kpis.stockValuation, 0);
  assert.equal(data.kpis.receivables, 0);
  assert.equal(data.kpis.payables, 0);
  assert.deepEqual(data.stockAlerts, []);
  assert.deepEqual(data.unpaidVendorBills, []);
  assert.deepEqual(data.stockByCategory.categories, []);
  assert.deepEqual(data.recentSalesInvoices, []);
  assert.deepEqual(data.recentPurchaseOrders, []);
});
