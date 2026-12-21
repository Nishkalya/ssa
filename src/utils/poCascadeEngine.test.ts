import test from 'node:test';
import assert from 'node:assert/strict';
import {
  executeGrnCascadeDelete,
  executePurchaseOrderCascadeDelete,
  previewGrnCascadeImpact,
  previewPurchaseOrderCascadeImpact,
  PurchaseOrderCascadeState,
} from './poCascadeEngine';
import { buildInventoryLedgerSnapshot } from './inventoryLedger';
import { buildPaymentLedgerRows } from './paymentLedger';
import { ItemRecord } from '../types/itemManagement';

const ADMIN_ACTOR = { id: 'user-1', name: 'Vishal', role: 'Admin' };

const ITEMS: ItemRecord[] = [
  {
    id: 'it-1',
    code: 'SP-001',
    name: 'Black Pepper',
    size: '1KG',
    category: 'Spices',
    uom: 'KGS',
    status: 'Active',
    lastUpdated: '2026-12-10',
  },
  {
    id: 'it-2',
    code: 'SP-002',
    name: 'Cloves',
    size: '1KG',
    category: 'Spices',
    uom: 'KGS',
    status: 'Active',
    lastUpdated: '2026-12-10',
  },
];

function makeSinglePoState(): PurchaseOrderCascadeState {
  return {
    purchaseOrders: [
      {
        id: 'po-1',
        poNumber: 'PO-101',
        vendorId: 'v-1',
        vendorName: 'Shree Masala',
        purchaseDate: '2026-12-10',
        status: 'Closed',
        reconciledGrnNumber: 'RCV-001',
        generatedBillNumber: 'BILL-001',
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
        createdAt: '2026-12-10T09:00:00.000Z',
        lastUpdated: '2026-12-10',
      },
      {
        id: 'po-2',
        poNumber: 'PO-102',
        vendorId: 'v-2',
        vendorName: 'Royal Traders',
        purchaseDate: '2026-12-11',
        status: 'Closed',
        reconciledGrnNumber: 'RCV-002',
        generatedBillNumber: 'BILL-002',
        items: [
          {
            id: 'li-2',
            itemCode: 'SP-002',
            itemName: 'Cloves',
            itemSize: '1KG',
            rate: 800,
            gstPercent: 5,
            uom: 'KGS',
            qty: 10,
            amount: 8400,
          },
        ],
        subtotal: 8000,
        totalGst: 400,
        grandTotal: 8400,
        createdAt: '2026-12-11T09:00:00.000Z',
        lastUpdated: '2026-12-11',
      },
    ],
    grnRecords: [
      {
        id: 'grn-1',
        rcvNumber: 'RCV-001',
        mode: 'Warehouse',
        vendorName: 'Shree Masala',
        receivingDate: '2026-12-11',
        challanNo: 'CH-1',
        remarks: '',
        linkedPoIds: ['po-1'],
        linkedPoNumbers: ['PO-101'],
        items: [
          {
            id: 'gi-1',
            poId: 'po-1',
            poNumber: 'PO-101',
            itemCode: 'SP-001',
            itemName: 'Black Pepper',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 20,
            receivedQuantity: 20,
            orderedRate: 500,
            receivedRate: 500,
            gstPercent: 5,
            amount: 10500,
          },
        ],
        totalUnitsOrdered: 20,
        totalUnitsReceived: 20,
        subtotal: 10000,
        totalGst: 500,
        totalAmount: 10500,
        hasDiscrepancy: false,
        status: 'Completed',
        generatedBillNumber: 'BILL-001',
        createdAt: '2026-12-11T10:00:00.000Z',
      },
      {
        id: 'grn-2',
        rcvNumber: 'RCV-002',
        mode: 'Warehouse',
        vendorName: 'Royal Traders',
        receivingDate: '2026-12-12',
        challanNo: 'CH-2',
        remarks: '',
        linkedPoIds: ['po-2'],
        linkedPoNumbers: ['PO-102'],
        items: [
          {
            id: 'gi-2',
            poId: 'po-2',
            poNumber: 'PO-102',
            itemCode: 'SP-002',
            itemName: 'Cloves',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 10,
            receivedQuantity: 10,
            orderedRate: 800,
            receivedRate: 800,
            gstPercent: 5,
            amount: 8400,
          },
        ],
        totalUnitsOrdered: 10,
        totalUnitsReceived: 10,
        subtotal: 8000,
        totalGst: 400,
        totalAmount: 8400,
        hasDiscrepancy: false,
        status: 'Completed',
        generatedBillNumber: 'BILL-002',
        createdAt: '2026-12-12T10:00:00.000Z',
      },
    ],
    vendorBills: [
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
        items: [
          {
            id: 'gi-1',
            poId: 'po-1',
            poNumber: 'PO-101',
            itemCode: 'SP-001',
            itemName: 'Black Pepper',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 20,
            receivedQuantity: 20,
            orderedRate: 500,
            receivedRate: 500,
            gstPercent: 5,
            amount: 10500,
          },
        ],
        status: 'Sent to Payment',
        createdAt: '2026-12-11T11:00:00.000Z',
      },
      {
        id: 'vb-2',
        billNumber: 'BILL-002',
        grnId: 'grn-2',
        rcvNumber: 'RCV-002',
        vendorName: 'Royal Traders',
        billDate: '2026-12-12',
        linkedPoNumbers: ['PO-102'],
        subtotal: 8000,
        totalGst: 400,
        grandTotal: 8400,
        items: [],
        status: 'Sent to Payment',
        createdAt: '2026-12-12T11:00:00.000Z',
      },
    ],
    paymentTransactions: [
      {
        id: 'tx-1',
        docId: 'vb-1',
        docNumber: 'BILL-001',
        entryType: 'Vendor',
        partyName: 'Shree Masala',
        paymentDate: '2026-12-13',
        amount: 6000,
        isAdvance: false,
        paymentMode: 'NEFT/RTGS',
        referenceNo: 'UTR-101',
        remarks: 'Part payment',
        createdAt: '2026-12-13T10:00:00.000Z',
      },
      {
        id: 'tx-2',
        docId: 'vb-2',
        docNumber: 'BILL-002',
        entryType: 'Vendor',
        partyName: 'Royal Traders',
        paymentDate: '2026-12-14',
        amount: 8400,
        isAdvance: false,
        paymentMode: 'UPI',
        referenceNo: 'UPI-202',
        remarks: 'Settled',
        createdAt: '2026-12-14T10:00:00.000Z',
      },
    ],
    manualStockMovements: [
      {
        id: 'mov-1',
        docNumber: 'MOV-001',
        date: '2026-12-11',
        itemId: 'it-1',
        itemCode: 'SP-001',
        itemName: 'Black Pepper',
        itemSize: '1KG',
        uom: 'KGS',
        movementType: 'Stock Adjustment',
        direction: 'IN',
        quantity: 2,
        rate: 500,
        store: 'Godown A',
        orderNo: 'PO-101',
        partyOrUser: 'Vishal',
        createdBy: 'Vishal',
        createdAt: '2026-12-11T12:00:00.000Z',
      },
      {
        id: 'mov-2',
        docNumber: 'MOV-002',
        date: '2026-12-12',
        itemId: 'it-2',
        itemCode: 'SP-002',
        itemName: 'Cloves',
        itemSize: '1KG',
        uom: 'KGS',
        movementType: 'Stock IN',
        direction: 'IN',
        quantity: 5,
        rate: 800,
        store: 'Godown A',
        orderNo: 'OPENING',
        partyOrUser: 'Vishal',
        createdBy: 'Vishal',
        createdAt: '2026-12-12T12:00:00.000Z',
      },
    ],
    saleOrders: [],
  };
}

test('Deleting a PO cascades across GRN, Warehouse Inventory Stock, Manual Movements, Vendor Bill, Payment Ledger, and Audit Logs without touching unrelated POs', () => {
  const initialState = makeSinglePoState();

  // Verify stock & payment ledger BEFORE deletion
  const beforeInv = buildInventoryLedgerSnapshot({
    itemsList: ITEMS,
    grnRecords: initialState.grnRecords,
    saleOrders: initialState.saleOrders,
    marketingStockIssues: [],
    manualMovements: initialState.manualStockMovements,
    purchaseOrders: initialState.purchaseOrders,
    vendorBills: initialState.vendorBills,
  });
  assert.equal(beforeInv.warehouseStock['SP-001'], 22); // 20 from GRN-1 + 2 from MOV-1
  assert.equal(beforeInv.warehouseStock['SP-002'], 15); // 10 from GRN-2 + 5 from MOV-2

  const preview = previewPurchaseOrderCascadeImpact(initialState, 'po-1');
  assert.ok(preview);
  assert.deepEqual(preview.removedGrnIds, ['grn-1']);
  assert.deepEqual(preview.removedVendorBillIds, ['vb-1']);
  assert.deepEqual(preview.removedPaymentIds, ['tx-1']);
  assert.deepEqual(preview.removedManualMovementIds, ['mov-1']);
  assert.equal(preview.reversedPaymentTotal, 6000);
  assert.equal(preview.totalReversedUnits, 22);

  // Execute cascade delete on PO-101
  const res = executePurchaseOrderCascadeDelete(initialState, 'po-1', ADMIN_ACTOR);
  assert.equal(res.found, true);
  assert.equal(res.deletedPo?.poNumber, 'PO-101');

  // Unrelated PO-102 records remain 100% intact
  assert.deepEqual(res.nextState.purchaseOrders.map((p) => p.id), ['po-2']);
  assert.deepEqual(res.nextState.grnRecords.map((g) => g.id), ['grn-2']);
  assert.deepEqual(res.nextState.vendorBills.map((b) => b.id), ['vb-2']);
  assert.deepEqual(res.nextState.paymentTransactions.map((t) => t.id), ['tx-2']);
  assert.deepEqual(res.nextState.manualStockMovements.map((m) => m.id), ['mov-2']);

  // Verify Warehouse Inventory Snapshot AFTER deletion immediately reverses SP-001 back to 0 while SP-002 stays 15
  const afterInv = buildInventoryLedgerSnapshot({
    itemsList: ITEMS,
    grnRecords: res.nextState.grnRecords,
    saleOrders: res.nextState.saleOrders,
    marketingStockIssues: [],
    manualMovements: res.nextState.manualStockMovements,
    purchaseOrders: res.nextState.purchaseOrders,
    vendorBills: res.nextState.vendorBills,
  });
  assert.equal(afterInv.warehouseStock['SP-001'] || 0, 0);
  assert.equal(afterInv.warehouseStock['SP-002'], 15);

  // Verify Payment Ledger AFTER deletion removes BILL-001 completely
  const afterLedger = buildPaymentLedgerRows(
    res.nextState.vendorBills,
    res.nextState.saleOrders,
    res.nextState.paymentTransactions,
    false
  );
  assert.equal(afterLedger.length, 1);
  assert.equal(afterLedger[0].docNumber, 'BILL-002');

  // Verify immutable audit trail entries generated
  assert.ok(res.deletionAuditLog);
  assert.equal(res.deletionAuditLog.recordTitle, 'PO-101');
  assert.equal(res.deletionAuditLog.userRole, 'Admin');
  assert.equal(res.lifecycleAuditLogs[0].action, 'DELETED');
  assert.ok(res.lifecycleAuditLogs.some((l) => l.action === 'CASCADING_REVERSAL' && l.moduleKey === 'inventory'));
  assert.ok(res.lifecycleAuditLogs.some((l) => l.action === 'CASCADING_REVERSAL' && l.moduleKey === 'payment'));
});

test('Deleting one PO from a multi-PO consolidated GRN & Vendor Bill trims only that PO and recalculates remaining totals', () => {
  const state: PurchaseOrderCascadeState = {
    purchaseOrders: makeSinglePoState().purchaseOrders,
    grnRecords: [
      {
        id: 'grn-multi',
        rcvNumber: 'RCV-MULTI',
        mode: 'Warehouse',
        vendorName: 'Shree Masala',
        receivingDate: '2026-12-12',
        challanNo: 'CH-M',
        remarks: '',
        linkedPoIds: ['po-1', 'po-2'],
        linkedPoNumbers: ['PO-101', 'PO-102'],
        items: [
          {
            id: 'gm-1',
            poId: 'po-1',
            poNumber: 'PO-101',
            itemCode: 'SP-001',
            itemName: 'Black Pepper',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 20,
            receivedQuantity: 20,
            orderedRate: 500,
            receivedRate: 500,
            gstPercent: 5,
            amount: 10500,
          },
          {
            id: 'gm-2',
            poId: 'po-2',
            poNumber: 'PO-102',
            itemCode: 'SP-002',
            itemName: 'Cloves',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 10,
            receivedQuantity: 10,
            orderedRate: 800,
            receivedRate: 800,
            gstPercent: 5,
            amount: 8400,
          },
        ],
        totalUnitsOrdered: 30,
        totalUnitsReceived: 30,
        subtotal: 18000,
        totalGst: 900,
        totalAmount: 18900,
        hasDiscrepancy: false,
        status: 'Completed',
        generatedBillNumber: 'BILL-MULTI',
        createdAt: '2026-12-12T10:00:00.000Z',
      },
    ],
    vendorBills: [
      {
        id: 'vb-multi',
        billNumber: 'BILL-MULTI',
        grnId: 'grn-multi',
        rcvNumber: 'RCV-MULTI',
        vendorName: 'Shree Masala',
        billDate: '2026-12-12',
        linkedPoNumbers: ['PO-101', 'PO-102'],
        subtotal: 18000,
        totalGst: 900,
        grandTotal: 18900,
        items: [
          {
            id: 'gm-1',
            poId: 'po-1',
            poNumber: 'PO-101',
            itemCode: 'SP-001',
            itemName: 'Black Pepper',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 20,
            receivedQuantity: 20,
            orderedRate: 500,
            receivedRate: 500,
            gstPercent: 5,
            amount: 10500,
          },
          {
            id: 'gm-2',
            poId: 'po-2',
            poNumber: 'PO-102',
            itemCode: 'SP-002',
            itemName: 'Cloves',
            itemSize: '1KG',
            uom: 'KGS',
            orderedQuantity: 10,
            receivedQuantity: 10,
            orderedRate: 800,
            receivedRate: 800,
            gstPercent: 5,
            amount: 8400,
          },
        ],
        status: 'Sent to Payment',
        createdAt: '2026-12-12T11:00:00.000Z',
      },
    ],
    paymentTransactions: [],
    manualStockMovements: [],
    saleOrders: [],
  };

  const res = executePurchaseOrderCascadeDelete(state, 'po-1', ADMIN_ACTOR);
  assert.equal(res.summary?.removedGrnIds.length, 0);
  assert.deepEqual(res.summary?.recalculatedGrnIds, ['grn-multi']);
  assert.deepEqual(res.summary?.recalculatedVendorBillIds, ['vb-multi']);

  // Remaining consolidated GRN & Bill reflect ONLY PO-102 (10 KGS Cloves, ₹8,400)
  assert.equal(res.nextState.grnRecords.length, 1);
  assert.deepEqual(res.nextState.grnRecords[0].linkedPoNumbers, ['PO-102']);
  assert.equal(res.nextState.grnRecords[0].totalUnitsReceived, 10);
  assert.equal(res.nextState.grnRecords[0].totalAmount, 8400);

  assert.equal(res.nextState.vendorBills.length, 1);
  assert.deepEqual(res.nextState.vendorBills[0].linkedPoNumbers, ['PO-102']);
  assert.equal(res.nextState.vendorBills[0].grandTotal, 8400);
});

test('Deleting a PO linked to a Direct Shipment GRN also removes the auto-linked Party-to-Party Sale Order and its customer receipt', () => {
  const base = makeSinglePoState();
  const state: PurchaseOrderCascadeState = {
    purchaseOrders: [base.purchaseOrders[0]],
    grnRecords: [
      {
        ...base.grnRecords[0],
        mode: 'Direct Shipment',
        linkedSoNumber: 'SO-901',
      },
    ],
    vendorBills: [base.vendorBills[0]],
    manualStockMovements: [],
    saleOrders: [
      {
        id: 'so-auto-1',
        soNumber: 'SO-901',
        orderDate: '2026-12-11',
        customerName: 'Apex Mart',
        deliveryAddress: 'Jaipur',
        orderType: 'Party-to-Party',
        status: 'Completed',
        items: [],
        subtotal: 12000,
        totalGst: 600,
        grandTotal: 12600,
        affectsWarehouseStock: false,
        linkedGrnId: 'grn-1',
        linkedGrnNumber: 'RCV-001',
        linkedPoNumbers: ['PO-101'],
        createdAt: '2026-12-11T10:30:00.000Z',
        lastUpdated: '2026-12-11',
      },
    ],
    paymentTransactions: [
      base.paymentTransactions[0],
      {
        id: 'tx-ar-1',
        docId: 'so-auto-1',
        docNumber: 'INV-SO-901',
        entryType: 'Sale Order',
        partyName: 'Apex Mart',
        paymentDate: '2026-12-12',
        amount: 12600,
        isAdvance: false,
        paymentMode: 'Bank Transfer',
        referenceNo: 'NEFT-SO',
        remarks: '',
        createdAt: '2026-12-12T10:00:00.000Z',
      },
    ],
  };

  const res = executePurchaseOrderCascadeDelete(state, 'po-1', ADMIN_ACTOR);
  assert.deepEqual(res.summary?.removedSaleOrderIds, ['so-auto-1']);
  assert.deepEqual(res.summary?.removedPaymentIds, ['tx-1', 'tx-ar-1']);
  assert.equal(res.summary?.reversedPaymentTotal, 18600);
  assert.equal(res.nextState.saleOrders.length, 0);
  assert.equal(res.nextState.paymentTransactions.length, 0);
  assert.ok(res.lifecycleAuditLogs.some((l) => l.moduleKey === 'sale-orders'));
});

test('Deleting a GRN cascades cleanup across Warehouse stock, Vendor Bill, Payment Ledger, reopens linked PO, and preserves full audit snapshot', () => {
  const initialState = makeSinglePoState();

  const preview = previewGrnCascadeImpact(initialState, 'grn-2');
  assert.ok(preview);
  assert.equal(preview.rcvNumber, 'RCV-002');
  assert.deepEqual(preview.removedVendorBillNumbers, ['BILL-002']);
  assert.deepEqual(preview.removedPaymentIds, ['tx-2']);
  assert.equal(preview.reversedPaymentTotal, 8400);
  assert.equal(preview.totalReversedUnits, 10);
  assert.deepEqual(preview.reopenedPoNumbers, ['PO-102']);

  const res = executeGrnCascadeDelete(initialState, 'grn-2', ADMIN_ACTOR);
  assert.equal(res.found, true);
  assert.equal(res.deletedGrn?.rcvNumber, 'RCV-002');

  // GRN-2, BILL-002, tx-2 are gone; GRN-1, BILL-001, tx-1 stay intact
  assert.deepEqual(res.nextState.grnRecords.map((g) => g.id), ['grn-1']);
  assert.deepEqual(res.nextState.vendorBills.map((b) => b.id), ['vb-1']);
  assert.deepEqual(res.nextState.paymentTransactions.map((t) => t.id), ['tx-1']);

  // PO-102 is reopened to Pending Receiving while PO-101 remains Closed
  const reopenedPo = res.nextState.purchaseOrders.find((p) => p.id === 'po-2');
  const untouchedPo = res.nextState.purchaseOrders.find((p) => p.id === 'po-1');
  assert.equal(reopenedPo?.status, 'Pending Receiving');
  assert.equal(reopenedPo?.reconciledGrnNumber, undefined);
  assert.equal(reopenedPo?.generatedBillNumber, undefined);
  assert.equal(untouchedPo?.status, 'Closed');

  // Warehouse inventory reverses 10 KGS Cloves (leaving 5 KGS from unrelated opening movement)
  const afterInv = buildInventoryLedgerSnapshot({
    itemsList: ITEMS,
    grnRecords: res.nextState.grnRecords,
    saleOrders: res.nextState.saleOrders,
    marketingStockIssues: [],
    manualMovements: res.nextState.manualStockMovements,
    purchaseOrders: res.nextState.purchaseOrders,
    vendorBills: res.nextState.vendorBills,
  });
  assert.equal(afterInv.warehouseStock['SP-002'], 5);
  assert.equal(afterInv.warehouseStock['SP-001'], 22);

  // Permanent audit log captures DELETED + CASCADING_REVERSAL + snapshotJson
  assert.ok(res.deletionAuditLog);
  assert.equal(res.deletionAuditLog.recordTitle, 'RCV-002');
  assert.equal(res.lifecycleAuditLogs[0].action, 'DELETED');
  assert.ok(res.lifecycleAuditLogs[0].snapshotJson?.includes('RCV-002'));
  assert.ok(res.lifecycleAuditLogs.some((l) => l.action === 'CASCADING_REVERSAL' && l.moduleKey === 'inventory'));
  assert.ok(res.lifecycleAuditLogs.some((l) => l.action === 'CASCADING_REVERSAL' && l.moduleKey === 'payment'));
});

