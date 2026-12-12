import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUPABASE_SCHEMA_MAPPINGS,
  mapMasterRecordToRow,
  mapItemRecordToRow,
  mapPartyRecordToRow,
  mapPurchaseOrderToRow,
  mapGrnRecordToRow,
  mapVendorBillToRow,
  mapErpUserToRow,
  mapSaleOrderToRow,
  mapSaleOrderItemsToRows,
  toIsoTimestamp,
  toNumeric,
  collectLocalStorageMigrationPlan,
  executeMigrationPlan,
  StorageLike,
} from './supabaseMapper';

const NOW_ISO = '2026-12-10T10:00:00.000Z';

function parseSqlTableColumns(sql: string, tableName: string): string[] {
  const regex = new RegExp(
    `CREATE TABLE IF NOT EXISTS public\\.${tableName}\\s*\\(([\\s\\S]*?)\\);`,
    'i'
  );
  const match = sql.match(regex);
  assert.ok(match, `Table public.${tableName} should exist in supabase_schema.sql`);
  return match[1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('--'))
    .map((line) => line.split(/\s+/)[0]);
}

test('all mapped table columns match supabase_schema.sql exact definitions', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase_schema.sql');
  const sql = fs.readFileSync(sqlPath, 'utf-8');

  // Verify ssa_erp_store columns
  const storeCols = parseSqlTableColumns(sql, 'ssa_erp_store');
  assert.deepEqual(storeCols, ['store_key', 'payload', 'updated_at']);

  for (const mapping of SUPABASE_SCHEMA_MAPPINGS) {
    const sqlCols = parseSqlTableColumns(sql, mapping.tableName);
    assert.deepEqual(
      [...mapping.columns],
      sqlCols,
      `Mapped columns for ${mapping.tableName} must match supabase_schema.sql exactly`
    );
  }
});

test('toNumeric and toIsoTimestamp coerce edge cases safely', () => {
  assert.equal(toNumeric('125.456'), 125.46);
  assert.equal(toNumeric(undefined, 0), 0);
  assert.equal(toNumeric(NaN, 5), 5);
  assert.equal(toIsoTimestamp('2026-12-10T08:00:00.000Z', NOW_ISO), '2026-12-10T08:00:00.000Z');
  assert.equal(toIsoTimestamp('Today', NOW_ISO), NOW_ISO);
  assert.equal(toIsoTimestamp('', NOW_ISO), NOW_ISO);
});

test('individual relational mappers produce exact snake_case columns', () => {
  const masterRow = mapMasterRecordToRow(
    {
      id: 'm-1',
      code: 'ITM-001',
      name: 'PVC Film',
      subText: 'Transparent',
      type: 'Items',
      typeLabel: 'Item',
      lastUpdated: 'Today',
      status: 'Active',
    },
    NOW_ISO
  );
  assert.deepEqual(Object.keys(masterRow), [
    'id',
    'code',
    'name',
    'sub_text',
    'type',
    'type_label',
    'last_updated',
    'status',
    'updated_at',
  ]);
  assert.equal(masterRow.sub_text, 'Transparent');

  const itemRow = mapItemRecordToRow(
    {
      id: 'i-1',
      code: 'ITM-001',
      name: 'PVC Film',
      size: '48 inch',
      category: 'Films',
      uom: 'ROLL',
      lastUpdated: 'Today',
      status: 'Active',
    },
    NOW_ISO
  );
  assert.deepEqual(Object.keys(itemRow), [
    'id',
    'code',
    'name',
    'size',
    'category',
    'uom',
    'last_updated',
    'status',
    'updated_at',
  ]);

  const partyRow = mapPartyRecordToRow(
    {
      id: 'p-1',
      code: 'VND-001',
      name: 'Apex Traders',
      partyType: 'Vendor',
      gstNumber: '07AAAAA0000A1Z5',
      phoneNumber: '9876543210',
      address: 'Delhi',
      lastUpdated: 'Today',
      status: 'Active',
    },
    NOW_ISO
  );
  assert.equal(partyRow.party_type, 'Vendor');
  assert.equal(partyRow.gst_number, '07AAAAA0000A1Z5');

  const poRow = mapPurchaseOrderToRow(
    {
      id: 'po-1',
      poNumber: 'PO-2026-001',
      vendorName: 'Apex Traders',
      purchaseDate: '2026-12-10',
      items: [],
      subtotal: 1000,
      totalGst: 180,
      grandTotal: 1180,
      status: 'Pending Approval',
      reconciledGrnNumber: 'RCV-001',
      generatedBillNumber: 'BILL-001',
      createdAt: 'Today',
      lastUpdated: 'Today',
    },
    NOW_ISO
  );
  assert.equal(poRow.po_number, 'PO-2026-001');
  assert.equal(poRow.grand_total, 1180);
  assert.equal(poRow.created_at, NOW_ISO);

  const grnRow = mapGrnRecordToRow(
    {
      id: 'grn-1',
      rcvNumber: 'RCV-001',
      mode: 'Warehouse',
      vendorName: 'Apex Traders',
      receivingDate: '12/10/2026',
      challanNo: 'CH-10',
      remarks: 'Checked',
      linkedPoIds: ['po-1'],
      linkedPoNumbers: ['PO-2026-001'],
      items: [],
      totalUnitsOrdered: 10,
      totalUnitsReceived: 12,
      subtotal: 1200,
      totalGst: 216,
      totalAmount: 1416,
      hasDiscrepancy: true,
      status: 'Completed',
      generatedBillNumber: 'BILL-001',
      createdAt: NOW_ISO,
    },
    NOW_ISO
  );
  assert.equal(grnRow.rcv_number, 'RCV-001');
  assert.equal(grnRow.total_units_received, 12);
  assert.equal(grnRow.has_discrepancy, true);

  const billRow = mapVendorBillToRow(
    {
      id: 'bill-1',
      billNumber: 'BILL-001',
      grnId: 'grn-1',
      rcvNumber: 'RCV-001',
      vendorName: 'Apex Traders',
      billDate: '12/10/2026',
      linkedPoNumbers: ['PO-2026-001'],
      subtotal: 1200,
      totalGst: 216,
      grandTotal: 1416,
      items: [],
      status: 'Generated',
      createdAt: NOW_ISO,
    },
    NOW_ISO
  );
  assert.equal(billRow.bill_number, 'BILL-001');
  assert.equal(billRow.grand_total, 1416);

  const userRow = mapErpUserToRow(
    {
      id: 'u-1',
      name: 'Vishal',
      userId: 'Vishal',
      passwordHash: 'pbkdf2$100000$abcd$ef01',
      role: 'Admin',
      status: 'Active',
      isCurrentUser: true,
    },
    NOW_ISO
  );
  assert.equal(userRow.user_id, 'Vishal');
  assert.equal(userRow.password_hash, 'pbkdf2$100000$abcd$ef01');
  assert.equal(userRow.is_current_user, true);
  assert.equal((userRow.permissions as Record<string, unknown>).__passwordHash, undefined);

  const soRow = mapSaleOrderToRow(
    {
      id: 'so-1',
      soNumber: 'SO-101',
      orderDate: '12/10/2026',
      customerId: 'pty-1',
      customerName: 'Apex Packaging & Boards',
      deliveryAddress: 'Plot 42, New Delhi',
      orderType: 'Party-to-Party',
      status: 'Pending Dispatch',
      subtotal: 1000,
      totalGst: 180,
      grandTotal: 1180,
      affectsWarehouseStock: false,
      linkedGrnId: 'grn-1',
      linkedGrnNumber: 'RCV-001',
      linkedPoNumbers: ['PO-101'],
      remarks: 'Direct ship',
      createdAt: NOW_ISO,
      lastUpdated: 'Today',
    },
    NOW_ISO
  );
  assert.equal(soRow.so_number, 'SO-101');
  assert.equal(soRow.affects_warehouse_stock, false);
  assert.equal(soRow.linked_grn_number, 'RCV-001');

  const soItemRows = mapSaleOrderItemsToRows(
    [
      {
        id: 'so-1',
        createdAt: NOW_ISO,
        items: [
          {
            id: 'soi-1',
            itemId: 'item-3',
            itemCode: 'ITM-01',
            itemName: 'Tape',
            itemSize: '1 INCH',
            uom: 'ROLL',
            qty: 10,
            rate: 100,
            gstPercent: 18,
            amount: 1180,
          },
        ],
      },
    ],
    NOW_ISO
  );
  assert.equal(soItemRows.length, 1);
  assert.equal(soItemRows[0].sale_order_id, 'so-1');
  assert.equal(soItemRows[0].gst_percent, 18);
});

test('collectLocalStorageMigrationPlan and executeMigrationPlan upsert all keys with exact counts', async () => {
  const storeData: Record<string, string> = {
    ssa_master_records: JSON.stringify([
      { id: 'm1', code: 'M-1', name: 'Master 1', type: 'Items', typeLabel: 'Item', lastUpdated: 'Today', status: 'Active' },
      { id: 'm2', code: 'M-2', name: 'Master 2', type: 'Party', typeLabel: 'Party', lastUpdated: 'Today', status: 'Active' },
    ]),
    ssa_items_list: JSON.stringify([
      { id: 'i1', code: 'ITM-1', name: 'Item 1', size: '10m', category: 'Cat', uom: 'ROLL', lastUpdated: 'Today', status: 'Active' },
    ]),
    ssa_parties_list: JSON.stringify([
      { id: 'p1', code: 'PTY-1', name: 'Vendor 1', partyType: 'Vendor', lastUpdated: 'Today', status: 'Active' },
    ]),
    ssa_purchase_orders: JSON.stringify([
      { id: 'po1', poNumber: 'PO-001', vendorName: 'Vendor 1', purchaseDate: '2026-12-10', items: [], subtotal: 100, totalGst: 18, grandTotal: 118, status: 'Pending Approval', createdAt: NOW_ISO, lastUpdated: 'Today' },
    ]),
    ssa_grn_records: JSON.stringify([
      { id: 'g1', rcvNumber: 'RCV-001', mode: 'Warehouse', vendorName: 'Vendor 1', receivingDate: '2026-12-10', linkedPoIds: ['po1'], linkedPoNumbers: ['PO-001'], items: [], totalUnitsOrdered: 1, totalUnitsReceived: 1, subtotal: 100, totalGst: 18, totalAmount: 118, hasDiscrepancy: false, status: 'Pending Approval', createdAt: NOW_ISO },
    ]),
    ssa_vendor_bills: JSON.stringify([]),
    ssa_erp_users: JSON.stringify([
      { id: 'u1', name: 'Vishal', userId: 'Vishal', role: 'Admin', status: 'Active', isCurrentUser: true },
    ]),
    ssa_sale_orders: JSON.stringify([
      {
        id: 'so1',
        soNumber: 'SO-101',
        orderDate: '12/10/2026',
        customerName: 'Apex Packaging & Boards',
        deliveryAddress: 'New Delhi',
        orderType: 'Direct',
        status: 'Pending Dispatch',
        subtotal: 500,
        totalGst: 90,
        grandTotal: 590,
        affectsWarehouseStock: true,
        items: [
          {
            id: 'soi1',
            itemCode: 'ITM-01',
            itemName: 'Tape',
            itemSize: '1 INCH',
            uom: 'ROLL',
            qty: 10,
            rate: 50,
            gstPercent: 18,
            amount: 590,
          },
        ],
        createdAt: NOW_ISO,
        lastUpdated: 'Today',
      },
    ]),
    ssa_payment_transactions: JSON.stringify([
      {
        id: 'pay1',
        docId: 'so1',
        docNumber: 'INV-SO-101',
        entryType: 'Sale Order',
        partyName: 'Apex Packaging & Boards',
        paymentDate: '2026-12-10',
        amount: 590,
        isAdvance: false,
        paymentMode: 'UPI',
        referenceNo: 'UPI123',
        remarks: 'Paid',
        createdAt: NOW_ISO,
      },
    ]),
  };

  const mockStorage: StorageLike = {
    getItem: (key: string) => storeData[key] ?? null,
  };

  const plan = collectLocalStorageMigrationPlan(mockStorage, NOW_ISO);
  assert.equal(plan.length, 15);

  const upsertedStores: string[] = [];
  const upsertedTables: Record<string, number> = {};

  const summary = await executeMigrationPlan(
    plan,
    {
      upsertStore: async (storeKey) => {
        upsertedStores.push(storeKey);
        return { error: null };
      },
      upsertTable: async (tableName, rows) => {
        upsertedTables[tableName] = rows.length;
        return { error: null };
      },
    },
    NOW_ISO
  );

  assert.equal(summary.success, true);
  assert.equal(summary.totalRecordsFound, 10);
  assert.equal(summary.totalRecordsSynced, 10);
  assert.equal(summary.tablesSynced, 15);
  assert.equal(upsertedStores.length, 14);
  assert.deepEqual(upsertedTables, {
    ssa_master_records: 2,
    ssa_items: 1,
    ssa_parties: 1,
    ssa_purchase_orders: 1,
    ssa_grn_records: 1,
    ssa_erp_users: 1,
    sale_orders: 1,
    sale_order_items: 1,
    ssa_payment_transactions: 1,
  });
  assert.equal(summary.logEntry.level, 'success');
  assert.equal(summary.logEntry.recordsSynced, 10);
});

test('executeMigrationPlan reports partial status when relational table fails but store succeeds', async () => {
  const mockStorage: StorageLike = {
    getItem: (key: string) =>
      key === 'ssa_purchase_orders'
        ? JSON.stringify([
            {
              id: 'po1',
              poNumber: 'PO-001',
              vendorName: 'Vendor 1',
              purchaseDate: '2026-12-10',
              items: [],
              subtotal: 100,
              totalGst: 18,
              grandTotal: 118,
              status: 'Pending Approval',
              createdAt: NOW_ISO,
              lastUpdated: 'Today',
            },
          ])
        : null,
  };

  const plan = collectLocalStorageMigrationPlan(mockStorage, NOW_ISO);
  const summary = await executeMigrationPlan(
    plan,
    {
      upsertStore: async () => ({ error: null }),
      upsertTable: async (tableName) =>
        tableName === 'ssa_purchase_orders'
          ? { error: 'relation "public.ssa_purchase_orders" does not exist' }
          : { error: null },
    },
    NOW_ISO
  );

  assert.equal(summary.success, true);
  assert.equal(summary.logEntry.level, 'warning');
  const poRes = summary.tableResults.find((r) => r.tableName === 'ssa_purchase_orders');
  assert.equal(poRes?.status, 'partial');
  assert.equal(poRes?.relationalSynced, false);
});

test('reverse relational mappers hydrate records directly from snake_case Supabase tables', async () => {
  const {
    mapRelationalRowsForStoreKey,
    mergeHydratedRecords,
  } = await import('./supabaseMapper');

  const items = mapRelationalRowsForStoreKey('ssa_items_list', [
    {
      id: 'itm-db-1',
      code: 'ITM-101',
      name: 'BOPP Tape Clear',
      size: '2 INCH',
      category: 'Packaging',
      uom: 'ROLL',
      last_updated: 'Today',
      status: 'Active',
    },
  ]) as Array<Record<string, any>>;

  assert.equal(items.length, 1);
  assert.equal(items[0].code, 'ITM-101');
  assert.equal(items[0].lastUpdated, 'Today');

  const parties = mapRelationalRowsForStoreKey('ssa_parties_list', [
    {
      id: 'pty-db-1',
      code: 'VND-009',
      name: 'Shree Balaji Polymers',
      party_type: 'Vendor',
      gst_number: '07AAAAA0000A1Z5',
      phone_number: '9876543210',
      address: 'Delhi',
      last_updated: 'Today',
      status: 'Active',
    },
  ]) as Array<Record<string, any>>;

  assert.equal(parties.length, 1);
  assert.equal(parties[0].partyType, 'Vendor');
  assert.equal(parties[0].gstNumber, '07AAAAA0000A1Z5');

  const saleOrders = mapRelationalRowsForStoreKey(
    'ssa_sale_orders',
    [
      {
        id: 'so-db-1',
        so_number: 'SO-2026-001',
        order_date: '2026-12-10',
        customer_id: 'pty-db-1',
        customer_name: 'Shree Balaji Polymers',
        delivery_address: 'Delhi',
        order_type: 'Direct',
        status: 'Pending Dispatch',
        subtotal: 1000,
        total_gst: 180,
        grand_total: 1180,
        affects_warehouse_stock: true,
        linked_po_numbers: [],
        created_at: NOW_ISO,
        last_updated: 'Today',
      },
    ],
    [
      {
        id: 'soi-db-1',
        sale_order_id: 'so-db-1',
        item_id: 'itm-db-1',
        item_code: 'ITM-101',
        item_name: 'BOPP Tape Clear',
        item_size: '2 INCH',
        uom: 'ROLL',
        qty: 10,
        rate: 100,
        gst_percent: 18,
        amount: 1180,
      },
    ]
  ) as Array<Record<string, any>>;

  assert.equal(saleOrders.length, 1);
  assert.equal(saleOrders[0].soNumber, 'SO-2026-001');
  assert.equal(saleOrders[0].items.length, 1);
  assert.equal(saleOrders[0].items[0].itemCode, 'ITM-101');

  // Merging relational rows with store snapshot deduplicates by id and preserves extra snapshot items
  const merged = mergeHydratedRecords(
    [
      { id: 'so-db-1', soNumber: 'SO-2026-001', items: [] },
      { id: 'so-db-2', soNumber: 'SO-2026-002', items: [{ id: 'x' }] },
    ],
    [
      { id: 'so-db-1', soNumber: 'SO-2026-001', items: [{ id: 'from-snap' }] },
      { id: 'so-snap-3', soNumber: 'SO-2026-003', items: [] },
    ]
  );
  assert.equal(merged.length, 3);
  assert.deepEqual(merged[0].items, [{ id: 'from-snap' }]);
  assert.equal(merged[2].id, 'so-snap-3');
});
