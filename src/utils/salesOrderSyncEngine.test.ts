import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTallyCreateSalesOrderXml,
  canPushOrderToTally,
  evaluateTallyToErpSalesOrdersBatch,
  formatOrderNumber,
  parseTallyCreateSalesOrderResponseXml,
  parseTallySalesOrdersXml,
  validateErpSalesOrderDraft,
} from './salesOrderSyncEngine';
import {
  canAccessDeveloperConfig,
  canAccessModule,
  ERP_MODULES,
  getPermittedModules,
} from './userManagement';
import { ERPUser } from '../types/erp';
import {
  SyncedSalesOrder,
  TallyPartyMasterRef,
  TallyStockItemMasterRef,
} from '../types/adminAndSalesSync';

const PARTIES: TallyPartyMasterRef[] = [
  {
    id: 'p1',
    name: 'Sharma Distributors Pvt Ltd',
    tallyGuid: 'guid-party-sharma',
  },
  {
    id: 'p-no-guid',
    name: 'Unlinked Party',
    tallyGuid: '',
  },
];

const ITEMS: TallyStockItemMasterRef[] = [
  {
    id: 'i1',
    name: 'Fortune Sunlite Oil 1L',
    tallyGuid: 'guid-item-fortune',
    unit: 'BOX',
    defaultRate: 1840,
  },
  {
    id: 'i-no-guid',
    name: 'Unlinked Item',
    tallyGuid: '',
    unit: 'PCS',
  },
];

test('formatOrderNumber formats shared ERP/Tally single-source numbers cleanly', () => {
  assert.equal(formatOrderNumber('SO-', 1, 4), 'SO-0001');
  assert.equal(formatOrderNumber('SO-', 1042, 4), 'SO-1042');
});

test('validateErpSalesOrderDraft rejects missing party GUID, missing item GUID, and non-positive qty/rate', () => {
  const bad1 = validateErpSalesOrderDraft(
    {
      partyId: 'p-no-guid',
      orderDate: '2026-12-30',
      items: [{ stockItemId: 'i-no-guid', quantity: 0, rate: -50 }],
    },
    PARTIES,
    ITEMS
  );
  assert.equal(bad1.valid, false);
  if (!bad1.valid) {
    assert.ok(bad1.errors.some((e) => e.includes('missing a Tally GUID')));
    assert.ok(bad1.errors.some((e) => e.includes('Quantity must be greater than zero')));
    assert.ok(bad1.errors.some((e) => e.includes('Rate must be greater than zero')));
  }

  const good = validateErpSalesOrderDraft(
    {
      partyId: 'p1',
      orderDate: '2026-12-30',
      items: [{ stockItemId: 'i1', quantity: 5, rate: 1840 }],
    },
    PARTIES,
    ITEMS
  );
  assert.equal(good.valid, true);
  if (good.valid) {
    assert.equal(good.totalAmount, 9200);
  }
});

test('canPushOrderToTally prevents pushing the same ERP order_number twice once synced', () => {
  const syncedOrder: SyncedSalesOrder = {
    id: 'o1',
    orderNumber: 'SO-1001',
    origin: 'erp',
    tallyGuid: 'tally-guid-1001',
    partyId: 'p1',
    partyName: 'Sharma Distributors Pvt Ltd',
    partyTallyGuid: 'guid-party-sharma',
    orderDate: '2026-12-30',
    status: 'synced',
    narration: '',
    totalAmount: 9200,
    items: [],
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
  };

  const duplicateDraft: SyncedSalesOrder = {
    ...syncedOrder,
    id: 'o2',
    tallyGuid: null,
    status: 'draft',
  };

  const check = canPushOrderToTally(duplicateDraft, [syncedOrder, duplicateDraft]);
  assert.equal(check.allowed, false);
  assert.ok(check.reason?.includes('already synced'));
});

test('buildTallyCreateSalesOrderXml emits strict ACTION="Create" and response parser extracts GUID', () => {
  const order: SyncedSalesOrder = {
    id: 'o1',
    orderNumber: 'SO-1005',
    origin: 'erp',
    tallyGuid: null,
    partyId: 'p1',
    partyName: 'Sharma Distributors Pvt Ltd',
    partyTallyGuid: 'guid-party-sharma',
    orderDate: '2026-12-30',
    status: 'draft',
    narration: 'Urgent dispatch',
    totalAmount: 3680,
    items: [
      {
        id: 'li1',
        salesOrderId: 'o1',
        stockItemId: 'i1',
        stockItemName: 'Fortune Sunlite Oil 1L',
        stockItemTallyGuid: 'guid-item-fortune',
        quantity: 2,
        unit: 'BOX',
        rate: 1840,
        amount: 3680,
      },
    ],
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
  };

  const xml = buildTallyCreateSalesOrderXml(order, 'Shobhit Enterprises');
  assert.ok(xml.includes('VCHTYPE="Sales Order" ACTION="Create"'));
  assert.ok(!xml.includes('ACTION="Alter"'));
  assert.ok(!xml.includes('ACTION="Delete"'));
  assert.ok(xml.includes('<VOUCHERNUMBER>SO-1005</VOUCHERNUMBER>'));

  const parsedResp = parseTallyCreateSalesOrderResponseXml(
    '<RESPONSE><CREATED>1</CREATED><ERRORS>0</ERRORS><GUID>tally-new-guid-999</GUID></RESPONSE>'
  );
  assert.equal(parsedResp.ok, true);
  assert.equal(parsedResp.tallyGuid, 'tally-new-guid-999');
});

test('Tally -> ERP batch handles echo prevention, numbering conflict, missing party/item GUID, and Dry Run mode', () => {
  const existingErpOrder: SyncedSalesOrder = {
    id: 'erp-1',
    orderNumber: 'SO-1001',
    origin: 'erp',
    tallyGuid: 'guid-echo-1001',
    partyId: 'p1',
    partyName: 'Sharma Distributors Pvt Ltd',
    partyTallyGuid: 'guid-party-sharma',
    orderDate: '2026-12-30',
    status: 'synced',
    narration: '',
    totalAmount: 1840,
    items: [],
    createdAt: '2026-12-30T09:00:00Z',
    updatedAt: '2026-12-30T09:00:00Z',
  };

  const tallyXml = `<ENVELOPE><BODY><DATA><COLLECTION>
    <VOUCHER>
      <GUID>guid-echo-1001</GUID>
      <ALTERID>501</ALTERID>
      <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SO-1001</VOUCHERNUMBER>
      <DATE>20261230</DATE>
      <PARTYLEDGERNAME>Sharma Distributors Pvt Ltd</PARTYLEDGERNAME>
      <PARTYLEDGERGUID>guid-party-sharma</PARTYLEDGERGUID>
      <ALLINVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Fortune Sunlite Oil 1L</STOCKITEMNAME>
        <STOCKITEMGUID>guid-item-fortune</STOCKITEMGUID>
        <ACTUALQTY>1 BOX</ACTUALQTY>
        <RATE>1840/BOX</RATE>
        <AMOUNT>1840</AMOUNT>
      </ALLINVENTORYENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <GUID>guid-conflict-number</GUID>
      <ALTERID>502</ALTERID>
      <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SO-1001</VOUCHERNUMBER>
      <DATE>20261230</DATE>
      <PARTYLEDGERNAME>Sharma Distributors Pvt Ltd</PARTYLEDGERNAME>
      <PARTYLEDGERGUID>guid-party-sharma</PARTYLEDGERGUID>
      <ALLINVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Fortune Sunlite Oil 1L</STOCKITEMNAME>
        <STOCKITEMGUID>guid-item-fortune</STOCKITEMGUID>
        <ACTUALQTY>2 BOX</ACTUALQTY>
        <RATE>1840/BOX</RATE>
        <AMOUNT>3680</AMOUNT>
      </ALLINVENTORYENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <GUID>guid-missing-party</GUID>
      <ALTERID>503</ALTERID>
      <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SO-2001</VOUCHERNUMBER>
      <DATE>20261230</DATE>
      <PARTYLEDGERNAME>Unknown Trader XYZ</PARTYLEDGERNAME>
      <PARTYLEDGERGUID>guid-party-unknown</PARTYLEDGERGUID>
    </VOUCHER>
    <VOUCHER>
      <GUID>guid-missing-item</GUID>
      <ALTERID>504</ALTERID>
      <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SO-2002</VOUCHERNUMBER>
      <DATE>20261230</DATE>
      <PARTYLEDGERNAME>Sharma Distributors Pvt Ltd</PARTYLEDGERNAME>
      <PARTYLEDGERGUID>guid-party-sharma</PARTYLEDGERGUID>
      <ALLINVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Missing Soap Pack</STOCKITEMNAME>
        <STOCKITEMGUID>guid-item-missing</STOCKITEMGUID>
        <ACTUALQTY>5 PCS</ACTUALQTY>
        <RATE>100/PCS</RATE>
        <AMOUNT>500</AMOUNT>
      </ALLINVENTORYENTRIES.LIST>
    </VOUCHER>
    <VOUCHER>
      <GUID>guid-valid-tally-so</GUID>
      <ALTERID>505</ALTERID>
      <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
      <VOUCHERNUMBER>SO-2003</VOUCHERNUMBER>
      <DATE>20261230</DATE>
      <PARTYLEDGERNAME>Sharma Distributors Pvt Ltd</PARTYLEDGERNAME>
      <PARTYLEDGERGUID>guid-party-sharma</PARTYLEDGERGUID>
      <ALLINVENTORYENTRIES.LIST>
        <STOCKITEMNAME>Fortune Sunlite Oil 1L</STOCKITEMNAME>
        <STOCKITEMGUID>guid-item-fortune</STOCKITEMGUID>
        <ACTUALQTY>3 BOX</ACTUALQTY>
        <RATE>1840/BOX</RATE>
        <AMOUNT>5520</AMOUNT>
      </ALLINVENTORYENTRIES.LIST>
    </VOUCHER>
  </COLLECTION></DATA></BODY></ENVELOPE>`;

  const incoming = parseTallySalesOrdersXml(tallyXml);
  assert.equal(incoming.length, 5);

  // 1) Dry Run mode must NOT create orders, conflicts, or advance lastAlterId
  const dry = evaluateTallyToErpSalesOrdersBatch({
    incoming,
    existingOrders: [existingErpOrder],
    parties: PARTIES,
    stockItems: ITEMS,
    numberingMode: 'MANUAL',
    lastAlterId: 500,
    dryRun: true,
  });
  assert.equal(dry.createdOrders.length, 0);
  assert.equal(dry.newConflicts.length, 0);
  assert.equal(dry.nextLastAlterId, 500);
  assert.equal(dry.dryRunPreview.items.length, 5);
  assert.equal(dry.dryRunPreview.items[0].action, 'would_skip_echo');
  assert.equal(dry.dryRunPreview.items[1].action, 'conflict_numbering');
  assert.equal(dry.dryRunPreview.items[2].action, 'conflict_missing_master');
  assert.equal(dry.dryRunPreview.items[3].action, 'conflict_missing_master');
  assert.equal(dry.dryRunPreview.items[4].action, 'would_create');

  // 2) Live mode imports only the valid order, logs conflicts with missing names, and skips echo
  const live = evaluateTallyToErpSalesOrdersBatch({
    incoming,
    existingOrders: [existingErpOrder],
    parties: PARTIES,
    stockItems: ITEMS,
    numberingMode: 'AUTO',
    lastAlterId: 500,
    dryRun: false,
  });
  assert.equal(live.createdOrders.length, 1);
  assert.equal(live.createdOrders[0].orderNumber, 'SO-2003');
  assert.equal(live.createdOrders[0].origin, 'tally');
  assert.equal(live.createdOrders[0].status, 'synced');
  assert.equal(live.nextLastAlterId, 505);
  assert.equal(live.newConflicts.length, 3);
  assert.equal(live.newConflicts[0].type, 'numbering_conflict');
  assert.equal(live.newConflicts[1].type, 'missing_party_guid');
  assert.equal(live.newConflicts[1].missingName, 'Unknown Trader XYZ');
  assert.equal(live.newConflicts[2].type, 'missing_item_guid');
  assert.equal(live.newConflicts[2].missingName, 'Missing Soap Pack');
});

test('RBAC strictly restricts Admin Configuration to Admin role and hides it from Operator & Viewer', () => {
  const mkUser = (role: ERPUser['role']): ERPUser => ({
    id: `u-${role}`,
    name: role,
    userId: role.toLowerCase(),
    role,
    status: 'Active',
    createdAt: '2026-01-01',
    passwordHash: '',
    permissions: {
      // Even if someone attempts to force explicit permissions, Admin Configuration stays locked!
      'admin-configuration': {
        canRead: true,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        canApprove: true,
      },
    },
  });

  const admin = mkUser('Admin');
  const operator = mkUser('Operator');
  const viewer = mkUser('Viewer');

  assert.equal(canAccessModule(admin, 'admin-configuration'), true);
  assert.equal(canAccessDeveloperConfig(admin), true);
  assert.equal(canAccessModule(operator, 'admin-configuration'), false);
  assert.equal(canAccessDeveloperConfig(operator), false);
  assert.equal(canAccessModule(viewer, 'admin-configuration'), false);
  assert.equal(canAccessDeveloperConfig(viewer), false);

  assert.equal(
    getPermittedModules(operator, ERP_MODULES).some((m) => m.id === 'admin-configuration'),
    false
  );
  assert.equal(
    getPermittedModules(viewer, ERP_MODULES).some((m) => m.id === 'admin-configuration'),
    false
  );
  assert.equal(
    getPermittedModules(operator, ERP_MODULES).some((m) => m.id === 'sales-order-sync'),
    true
  );
  assert.equal(
    getPermittedModules(viewer, ERP_MODULES).some((m) => m.id === 'sales-order-sync'),
    true
  );
});
