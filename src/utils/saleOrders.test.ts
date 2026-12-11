import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_INITIAL_WAREHOUSE_STOCK,
  INITIAL_SALE_ORDERS,
  calculateSOLineAmount,
  calculateSOTotals,
  calculateSOCounts,
  filterSaleOrders,
  generateNextSONumber,
  getInitialWarehouseStock,
  getAvailableStockForSku,
  applySaleOrderWarehouseStockDelta,
  applyWarehouseGrnStockReceipt,
  createDirectSaleOrder,
  updateSaleOrder,
  deleteSaleOrder,
  upsertAutoLinkedSaleOrderFromGRN,
} from './saleOrders';
import { SaleOrderLineItem } from '../types/saleOrders';

const NOW_ISO = '2026-12-10T10:00:00.000Z';

test('calculateSOLineAmount and calculateSOTotals compute GST and grand totals accurately', () => {
  assert.equal(calculateSOLineAmount(100, 5, 18), 590);
  assert.equal(calculateSOLineAmount(20.5, 4, 12), 91.84);
  assert.equal(calculateSOLineAmount(-10, 2, 18), 0);

  const items: SaleOrderLineItem[] = [
    {
      id: 'i1',
      itemCode: 'ITM-01',
      itemName: 'Tape',
      itemSize: '1 INCH',
      uom: 'ROLL',
      qty: 10,
      rate: 50,
      gstPercent: 18,
      amount: 590,
    },
    {
      id: 'i2',
      itemCode: 'ITM-02',
      itemName: 'Board',
      itemSize: '31X41',
      uom: 'SHEET',
      qty: 5,
      rate: 100,
      gstPercent: 12,
      amount: 560,
    },
  ];
  const totals = calculateSOTotals(items);
  assert.deepEqual(totals, {
    subtotal: 1000,
    totalGst: 150,
    grandTotal: 1150,
  });
});

test('Direct Sale Order CRUD tracks and restores Warehouse Stock cleanly', () => {
  assert.equal(DEFAULT_INITIAL_WAREHOUSE_STOCK, 0);
  assert.equal(INITIAL_SALE_ORDERS.length, 0);

  const emptyStock = getInitialWarehouseStock(
    [{ code: 'ITM-01' }, { code: 'ITM-02' }],
    []
  );
  assert.equal(emptyStock['ITM-01'], 0);

  // Receive 120 units into warehouse stock via GRN
  const baseStock = applyWarehouseGrnStockReceipt(emptyStock, 'Warehouse', [
    { itemCode: 'ITM-01', receivedQuantity: 120 },
    { itemCode: 'ITM-02', receivedQuantity: 120 },
  ]);
  assert.equal(baseStock['ITM-01'], 120);

  // Create Direct SO consuming 15 units of ITM-01
  const { orders: afterCreate, created } = createDirectSaleOrder(
    [],
    {
      orderDate: '12/10/2026',
      customerName: 'Apex Packaging & Boards',
      deliveryAddress: 'Plot 42, Industrial Area, New Delhi',
      items: [
        {
          id: 'l1',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE',
          itemSize: '1 INCH',
          uom: 'ROLL',
          qty: 15,
          rate: 30,
          gstPercent: 18,
          amount: 531,
        },
      ],
    },
    NOW_ISO
  );

  assert.equal(created.soNumber, 'SO-101');
  assert.equal(created.orderType, 'Direct');
  assert.equal(created.affectsWarehouseStock, true);
  assert.equal(created.grandTotal, 531);

  const stockAfterCreate = applySaleOrderWarehouseStockDelta(baseStock, null, created);
  assert.equal(getAvailableStockForSku(stockAfterCreate, 'ITM-01'), 105);

  // Edit Direct SO to consume 25 units instead of 15
  const { orders: afterUpdate, previous, updated } = updateSaleOrder(afterCreate, created.id, {
    items: [{ ...created.items[0], qty: 25 }],
  });
  assert.ok(previous && updated);
  assert.equal(updated.subtotal, 750);
  const stockAfterUpdate = applySaleOrderWarehouseStockDelta(stockAfterCreate, previous, updated);
  assert.equal(getAvailableStockForSku(stockAfterUpdate, 'ITM-01'), 95);

  // Delete Direct SO restores full stock
  const { orders: afterDelete, deleted } = deleteSaleOrder(afterUpdate, created.id);
  assert.equal(afterDelete.length, 0);
  const stockAfterDelete = applySaleOrderWarehouseStockDelta(stockAfterUpdate, deleted, null);
  assert.equal(getAvailableStockForSku(stockAfterDelete, 'ITM-01'), 120);
});

test('Auto-Linked Sale Order from Direct Shipment GRN does NOT modify Warehouse Stock and is idempotent on approval', () => {
  const initialStock = getInitialWarehouseStock([{ code: 'ITM-01' }, { code: 'ITM-02' }], []);
  const { orders: baseOrders } = createDirectSaleOrder(
    [],
    {
      soNumber: 'SO-101',
      orderDate: '12/09/2026',
      customerName: 'Apex Packaging & Boards',
      deliveryAddress: 'Plot 42, Industrial Area, New Delhi',
      items: [
        {
          id: 'l-seed',
          itemCode: 'ITM-01',
          itemName: 'ADHESIVE TAPE',
          itemSize: '1 INCH',
          uom: 'ROLL',
          qty: 10,
          rate: 25,
          gstPercent: 18,
          amount: 295,
        },
      ],
    },
    NOW_ISO
  );

  // Standard Warehouse GRN should NOT create an auto-linked SO, and DOES add stock
  const warehouseGrnResult = upsertAutoLinkedSaleOrderFromGRN(baseOrders, {
    id: 'grn-wh-1',
    rcvNumber: 'RCV-001',
    mode: 'Warehouse',
    vendorName: 'National Adhesives & Tapes',
    receivingDate: '12/10/2026',
    linkedPoNumbers: ['PO-101'],
    status: 'Pending Approval',
    items: [
      {
        id: 'gi-1',
        itemCode: 'ITM-01',
        itemName: 'ADHESIVE TAPE',
        itemSize: '1 INCH',
        uom: 'ROLL',
        receivedQuantity: 50,
        receivedRate: 20,
        gstPercent: 18,
      },
    ],
  });
  assert.equal(warehouseGrnResult.linkedOrder, null);
  assert.equal(warehouseGrnResult.orders.length, baseOrders.length);

  const stockAfterWhGrn = applyWarehouseGrnStockReceipt(initialStock, 'Warehouse', [
    { itemCode: 'ITM-01', receivedQuantity: 50 },
  ]);
  assert.equal(stockAfterWhGrn['ITM-01'], DEFAULT_INITIAL_WAREHOUSE_STOCK + 50);

  // Direct Shipment GRN auto-generates Party-to-Party SO without touching Warehouse Stock
  const directGrnCreate = upsertAutoLinkedSaleOrderFromGRN(
    baseOrders,
    {
      id: 'grn-ds-1',
      rcvNumber: 'RCV-002',
      mode: 'Direct Shipment',
      vendorName: 'National Adhesives & Tapes',
      targetCustomerName: 'Apex Packaging & Boards',
      targetDeliveryAddress: 'Plot 42, Industrial Area, Phase II, New Delhi',
      receivingDate: '12/10/2026',
      linkedPoNumbers: ['PO-102'],
      status: 'Pending Approval',
      items: [
        {
          id: 'gi-2',
          itemCode: 'ITM-02',
          itemName: 'MUDA BOARD',
          itemSize: '2.9 MM',
          uom: 'SHEET',
          receivedQuantity: 40,
          receivedRate: 80,
          gstPercent: 12,
        },
      ],
    },
    NOW_ISO
  );

  assert.equal(directGrnCreate.isNew, true);
  assert.ok(directGrnCreate.linkedOrder);
  assert.equal(directGrnCreate.linkedOrder.soNumber, 'SO-102');
  assert.equal(directGrnCreate.linkedOrder.orderType, 'Party-to-Party');
  assert.equal(directGrnCreate.linkedOrder.affectsWarehouseStock, false);
  assert.equal(directGrnCreate.linkedOrder.linkedGrnNumber, 'RCV-002');
  assert.deepEqual(directGrnCreate.linkedOrder.linkedPoNumbers, ['PO-102']);
  assert.equal(directGrnCreate.linkedOrder.grandTotal, 3584);

  // Applying warehouse stock delta & receipt for Direct Shipment leaves stock untouched
  const stockAfterDsOrder = applySaleOrderWarehouseStockDelta(
    initialStock,
    null,
    directGrnCreate.linkedOrder
  );
  const stockAfterDsGrn = applyWarehouseGrnStockReceipt(stockAfterDsOrder, 'Direct Shipment', [
    { itemCode: 'ITM-02', receivedQuantity: 40 },
  ]);
  assert.equal(stockAfterDsGrn['ITM-02'], DEFAULT_INITIAL_WAREHOUSE_STOCK);

  // Approving the same Direct Shipment GRN updates existing linked SO instead of duplicating
  const directGrnApprove = upsertAutoLinkedSaleOrderFromGRN(
    directGrnCreate.orders,
    {
      id: 'grn-ds-1',
      rcvNumber: 'RCV-002',
      mode: 'Direct Shipment',
      vendorName: 'National Adhesives & Tapes',
      targetCustomerName: 'Apex Packaging & Boards',
      targetDeliveryAddress: 'Plot 42, Industrial Area, Phase II, New Delhi',
      receivingDate: '12/10/2026',
      linkedPoNumbers: ['PO-102'],
      status: 'Pending Send a Bill',
      items: [
        {
          id: 'gi-2',
          itemCode: 'ITM-02',
          itemName: 'MUDA BOARD',
          itemSize: '2.9 MM',
          uom: 'SHEET',
          receivedQuantity: 45,
          receivedRate: 80,
          gstPercent: 12,
        },
      ],
    },
    NOW_ISO
  );

  assert.equal(directGrnApprove.isNew, false);
  assert.equal(directGrnApprove.orders.length, directGrnCreate.orders.length);
  assert.equal(directGrnApprove.linkedOrder?.soNumber, 'SO-102');
  assert.equal(directGrnApprove.linkedOrder?.status, 'Completed');
  assert.equal(directGrnApprove.linkedOrder?.grandTotal, 4032);

  // Tab counts & filtering work across all 5 tabs + search
  const counts = calculateSOCounts(directGrnApprove.orders);
  assert.deepEqual(counts, {
    allOrders: 2,
    directOrders: 1,
    partyToPartyLinked: 1,
    pendingDispatch: 1,
    completed: 1,
  });

  assert.equal(filterSaleOrders(directGrnApprove.orders, 'Direct Orders', '').length, 1);
  assert.equal(filterSaleOrders(directGrnApprove.orders, 'Party-to-Party Linked', '').length, 1);
  assert.equal(filterSaleOrders(directGrnApprove.orders, 'All Sale Orders', 'RCV-002').length, 1);
  assert.equal(filterSaleOrders(directGrnApprove.orders, 'Completed', 'PO-102').length, 1);
  assert.equal(generateNextSONumber(directGrnApprove.orders), 'SO-103');
});
