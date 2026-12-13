import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInventoryLedgerSnapshot,
  buildItemLedgerReport,
  createManualStockMovementRecord,
  validateManualMovementInput,
} from './inventoryLedger';
import { ItemRecord } from '../types/itemManagement';
import { SaleOrder } from '../types/saleOrders';
import { MarketingStockIssue } from '../types/marketingSales';
import type { GRNRecord } from '../components/PurchaseReceivingView';
import { ManualStockMovement } from '../types/inventory';

const SAMPLE_ITEMS: ItemRecord[] = [
  {
    id: 'item-1',
    code: 'ITM-01',
    name: 'ADHESIVE TAPE - ABRO MASKING',
    size: '1 INCH X 25 MTR',
    category: 'Tapes',
    uom: 'ROLL',
    lastUpdated: '2026-12-01',
    status: 'Active',
  },
  {
    id: 'item-2',
    code: 'ITM-02',
    name: 'MUDA BOARD',
    size: '8X4 FT',
    category: 'Boards',
    uom: 'PCS',
    lastUpdated: '2026-12-01',
    status: 'Active',
  },
];

test('buildInventoryLedgerSnapshot aggregates GRN IN, Direct SO OUT, Marketing Issue/Return, and Manual Movements accurately', () => {
  const grns: GRNRecord[] = [
    {
      id: 'grn-1',
      rcvNumber: 'RCV-001',
      mode: 'Warehouse',
      vendorName: 'Abro Distributors',
      receivingDate: '2026-10-05',
      challanNo: 'CH-101',
      remarks: 'Initial inward lot',
      linkedPoIds: ['po-1'],
      linkedPoNumbers: ['PO-001'],
      items: [
        {
          id: 'gl-1',
          poId: 'po-1',
          poNumber: 'PO-001',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE - ABRO MASKING',
          itemSize: '1 INCH X 25 MTR',
          uom: 'ROLL',
          orderedQuantity: 100,
          receivedQuantity: 100,
          orderedRate: 20.3,
          receivedRate: 20.3,
          gstPercent: 18,
          amount: 2395.4,
        },
      ],
      totalUnitsOrdered: 100,
      totalUnitsReceived: 100,
      subtotal: 2030,
      totalGst: 365.4,
      totalAmount: 2395.4,
      hasDiscrepancy: false,
      status: 'Pending Send a Bill',
      createdAt: '2026-10-05T09:00:00.000Z',
    },
    // Pending Approval GRN must NOT impact stock yet
    {
      id: 'grn-pending',
      rcvNumber: 'RCV-002',
      mode: 'Warehouse',
      vendorName: 'Abro Distributors',
      receivingDate: '2026-11-01',
      challanNo: 'CH-102',
      remarks: '',
      linkedPoIds: ['po-2'],
      linkedPoNumbers: ['PO-002'],
      items: [
        {
          id: 'gl-2',
          poId: 'po-2',
          poNumber: 'PO-002',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE - ABRO MASKING',
          itemSize: '1 INCH X 25 MTR',
          uom: 'ROLL',
          orderedQuantity: 50,
          receivedQuantity: 50,
          orderedRate: 20.3,
          receivedRate: 20.3,
          gstPercent: 18,
          amount: 1197.7,
        },
      ],
      totalUnitsOrdered: 50,
      totalUnitsReceived: 50,
      subtotal: 1015,
      totalGst: 182.7,
      totalAmount: 1197.7,
      hasDiscrepancy: false,
      status: 'Pending Approval',
      createdAt: '2026-11-01T09:00:00.000Z',
    },
    // Direct Shipment GRN must NOT impact warehouse stock
    {
      id: 'grn-direct',
      rcvNumber: 'RCV-003',
      mode: 'Direct Shipment',
      vendorName: 'Board Suppliers',
      targetCustomerName: 'Metro Interiors',
      receivingDate: '2026-11-10',
      challanNo: 'CH-103',
      remarks: '',
      linkedPoIds: ['po-3'],
      linkedPoNumbers: ['PO-003'],
      items: [
        {
          id: 'gl-3',
          poId: 'po-3',
          poNumber: 'PO-003',
          itemCode: 'ITM-02',
          itemName: 'MUDA BOARD',
          itemSize: '8X4 FT',
          uom: 'PCS',
          orderedQuantity: 40,
          receivedQuantity: 40,
          orderedRate: 500,
          receivedRate: 500,
          gstPercent: 18,
          amount: 23600,
        },
      ],
      totalUnitsOrdered: 40,
      totalUnitsReceived: 40,
      subtotal: 20000,
      totalGst: 3600,
      totalAmount: 23600,
      hasDiscrepancy: false,
      status: 'Completed',
      createdAt: '2026-11-10T09:00:00.000Z',
    },
  ];

  const saleOrders: SaleOrder[] = [
    {
      id: 'so-1',
      soNumber: 'SO-101',
      orderDate: '2026-11-15',
      customerName: 'Apex Hardware',
      deliveryAddress: 'Noida',
      orderType: 'Direct',
      affectsWarehouseStock: true,
      status: 'Completed',
      items: [
        {
          id: 'sol-1',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE - ABRO MASKING',
          itemSize: '1 INCH X 25 MTR',
          uom: 'ROLL',
          rate: 25,
          qty: 30,
          gstPercent: 18,
          amount: 885,
        },
      ],
      subtotal: 750,
      totalGst: 135,
      grandTotal: 885,
      createdAt: '2026-11-15T10:00:00.000Z',
      lastUpdated: '2026-11-15',
    },
    // Party-to-Party SO must NOT deduct warehouse stock
    {
      id: 'so-2',
      soNumber: 'SO-102',
      orderDate: '2026-11-16',
      customerName: 'Metro Interiors',
      deliveryAddress: 'Delhi',
      orderType: 'Party-to-Party',
      affectsWarehouseStock: false,
      status: 'Completed',
      items: [
        {
          id: 'sol-2',
          itemCode: 'ITM-02',
          itemName: 'MUDA BOARD',
          itemSize: '8X4 FT',
          uom: 'PCS',
          rate: 550,
          qty: 40,
          gstPercent: 18,
          amount: 25960,
        },
      ],
      subtotal: 22000,
      totalGst: 3960,
      grandTotal: 25960,
      createdAt: '2026-11-16T10:00:00.000Z',
      lastUpdated: '2026-11-16',
    },
  ];

  const marketingIssues: MarketingStockIssue[] = [
    {
      id: 'iss-1',
      issueNumber: 'ISS-001',
      employeeId: 'emp-1',
      employeeName: 'Ravi',
      employeeUserId: 'ravi',
      itemCode: 'ITM-01',
      itemName: 'ADHESIVE TAPE - ABRO MASKING',
      itemSize: '1 INCH X 25 MTR',
      uom: 'ROLL',
      quantity: 20,
      issueDate: '2026-11-20',
      issuedByName: 'Vishal',
      deductedFromMainInventory: true,
      createdAt: '2026-11-20T11:00:00.000Z',
    },
    {
      id: 'ret-1',
      issueNumber: 'RET-001',
      employeeId: 'emp-1',
      employeeName: 'Ravi',
      employeeUserId: 'ravi',
      itemCode: 'ITM-01',
      itemName: 'ADHESIVE TAPE - ABRO MASKING',
      itemSize: '1 INCH X 25 MTR',
      uom: 'ROLL',
      quantity: -5,
      issueDate: '2026-11-25',
      issuedByName: 'Vishal',
      deductedFromMainInventory: true,
      createdAt: '2026-11-25T11:00:00.000Z',
    },
  ];

  const manualMovements: ManualStockMovement[] = [
    createManualStockMovementRecord(
      {
        itemCode: 'ITM-01',
        movementType: 'Indent Clearance',
        direction: 'OUT',
        quantity: 10,
        date: '2026-12-01',
        store: 'Godown A',
        rate: 20.3,
        orderNo: 'IND-88',
        partyOrUser: 'Production Floor',
        remarks: 'Verified indent',
      },
      SAMPLE_ITEMS[0],
      [],
      'Vishal'
    ),
  ];

  const snapshot = buildInventoryLedgerSnapshot({
    itemsList: SAMPLE_ITEMS,
    grnRecords: grns,
    saleOrders,
    marketingStockIssues: marketingIssues,
    manualMovements,
  });

  // ITM-01 balance: +100 (GRN) -30 (SO) -20 (Mkt Issue) +5 (Mkt Return) -10 (Indent) = 45
  assert.equal(snapshot.warehouseStock['ITM-01'], 45);
  // ITM-02 balance: Direct Ship GRN + Party-to-Party SO = 0 warehouse impact
  assert.equal(snapshot.warehouseStock['ITM-02'], 0);
  assert.equal(snapshot.totalStockUnits, 45);
  assert.equal(snapshot.trackedItemsCount, 2);
  assert.equal(snapshot.totalMovementsCount, 5);

  // Test Item Ledger date window with Opening Balance (from 2026-11-01 to 2026-12-13)
  const report = buildItemLedgerReport(snapshot, 'ITM-01', '2026-11-01', '2026-12-13', grns);
  assert.ok(report);
  assert.equal(report.openingQty, 100); // GRN on 2026-10-05 is before 2026-11-01
  assert.equal(report.totalInQty, 5); // Marketing return on 2026-11-25
  assert.equal(report.totalOutQty, 60); // 30 SO + 20 Mkt Issue + 10 Indent Clearance
  assert.equal(report.closingQty, 45);
  assert.equal(report.stockLedgerAsOfQty, 45);
  assert.equal(report.tallyDiff, 0);
  assert.equal(report.isTallied, true);
  assert.equal(report.transactions.length, 4);
  assert.equal(report.transactions[3].isIndentClearance, true);
  assert.equal(report.transactions[3].runningBalance, 45);
  assert.equal(report.outgoingMovements.length, 3);
});

test('validateManualMovementInput blocks OUT movement exceeding available stock', () => {
  const invalid = validateManualMovementInput(
    {
      itemCode: 'ITM-01',
      movementType: 'Stock OUT',
      direction: 'OUT',
      quantity: 12,
      date: '2026-12-13',
      store: 'Godown A',
      rate: 20,
      partyOrUser: 'Vishal',
    },
    SAMPLE_ITEMS,
    5
  );
  assert.equal(invalid.valid, false);
  assert.match(invalid.error || '', /Insufficient stock/i);

  const validIn = validateManualMovementInput(
    {
      itemCode: 'ITM-01',
      movementType: 'Stock IN',
      direction: 'IN',
      quantity: 25,
      date: '2026-12-13',
      store: 'Godown A',
      rate: 20.3,
      partyOrUser: 'Vishal',
    },
    SAMPLE_ITEMS,
    0
  );
  assert.equal(validIn.valid, true);
});
