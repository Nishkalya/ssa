import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TALLY_OFFLINE_MESSAGE,
  buildTallyGroupsExportXml,
  buildTallyPartyLedgersExportXml,
  buildTallyStockItemsExportXml,
  classifyTallyPartyGroup,
  mergeTallyPartiesByGuid,
  mergeTallyStockItemsByGuid,
  parseTallyGroupsHierarchyXml,
  parseTallyMasterScanPartiesXml,
  parseTallyMasterScanStockItemsXml,
} from './tallyMasterScanEngine';
import {
  mapItemRecordToRow,
  mapPartyRecordToRow,
  mapRowToItemRecord,
  mapRowToPartyRecord,
  mergeHydratedRecords,
} from './supabaseMapper';
import { buildUnifiedMasterRecords } from './masterCreation';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';

test('Tally XML builders are strictly read-only Export requests and fetch GUID', () => {
  const groupsXml = buildTallyGroupsExportXml('SHOBHIT SALES AGENCIES');
  const stockXml = buildTallyStockItemsExportXml('SHOBHIT SALES AGENCIES');
  const ledgersXml = buildTallyPartyLedgersExportXml('SHOBHIT SALES AGENCIES');

  for (const xml of [groupsXml, stockXml, ledgersXml]) {
    assert.match(xml, /<TALLYREQUEST>Export<\/TALLYREQUEST>/);
    assert.doesNotMatch(xml, /<TALLYREQUEST>Import<\/TALLYREQUEST>/i);
    assert.match(xml, /SHOBHIT SALES AGENCIES/);
  }
  assert.match(stockXml, /GUID/);
  assert.match(ledgersXml, /GUID/);
  assert.match(ledgersXml, /PARTYGSTIN/);
  assert.match(ledgersXml, /ADDRESS\.LIST/);
});

test('Parses group hierarchy and classifies nested Sundry Debtors and Sundry Creditors accurately', () => {
  const groupsXml = `
    <ENVELOPE>
      <GROUP NAME="Trade Debtors"><PARENT>Sundry Debtors</PARENT></GROUP>
      <GROUP NAME="North Zone Dealers"><PARENT>Trade Debtors</PARENT></GROUP>
      <GROUP NAME="Tape Suppliers"><PARENT>Sundry Creditors</PARENT></GROUP>
      <GROUP NAME="Bank Accounts"><PARENT>Current Assets</PARENT></GROUP>
    </ENVELOPE>
  `;
  const hierarchy = parseTallyGroupsHierarchyXml(groupsXml);
  assert.equal(classifyTallyPartyGroup('Sundry Debtors', hierarchy), 'Customer');
  assert.equal(classifyTallyPartyGroup('North Zone Dealers', hierarchy), 'Customer');
  assert.equal(classifyTallyPartyGroup('Sundry Creditors', hierarchy), 'Vendor');
  assert.equal(classifyTallyPartyGroup('Tape Suppliers', hierarchy), 'Vendor');
  assert.equal(classifyTallyPartyGroup('Bank Accounts', hierarchy), null);
  assert.equal(classifyTallyPartyGroup('Duties & Taxes', hierarchy), null);
});

test('Parses stock items and party ledgers XML including GUID, phone, email, and address', () => {
  const stockXml = `
    <ENVELOPE>
      <STOCKITEM NAME="BOPP TAPE 48MM">
        <GUID>guid-item-001</GUID>
        <PARENT>Packaging Tapes</PARENT>
        <BASEUNITS>ROLL</BASEUNITS>
        <OPENINGBALANCE>100 ROLL</OPENINGBALANCE>
        <CLOSINGBALANCE>150 ROLL</CLOSINGBALANCE>
      </STOCKITEM>
    </ENVELOPE>
  `;
  const items = parseTallyMasterScanStockItemsXml(stockXml);
  assert.equal(items.length, 1);
  assert.equal(items[0].tallyGuid, 'guid-item-001');
  assert.equal(items[0].stockGroup, 'Packaging Tapes');
  assert.equal(items[0].unit, 'ROLL');

  const ledgersXml = `
    <ENVELOPE>
      <LEDGER NAME="Apex Packaging Pvt Ltd">
        <GUID>guid-party-001</GUID>
        <PARENT>Sundry Creditors</PARENT>
        <PARTYGSTIN>07AAECA1234F1Z5</PARTYGSTIN>
        <LEDGERMOBILE>9811001122</LEDGERMOBILE>
        <EMAIL>accounts@apex.in</EMAIL>
        <ADDRESS.LIST>
          <ADDRESS>Plot 14, Okhla Industrial Area</ADDRESS>
          <ADDRESS>New Delhi 110020</ADDRESS>
        </ADDRESS.LIST>
      </LEDGER>
      <LEDGER NAME="Sharma Hardware Store">
        <GUID>guid-party-002</GUID>
        <PARENT>Sundry Debtors</PARENT>
        <LEDGERPHONE>011-22334455</LEDGERPHONE>
      </LEDGER>
      <LEDGER NAME="HDFC Bank">
        <GUID>guid-bank-001</GUID>
        <PARENT>Bank Accounts</PARENT>
      </LEDGER>
    </ENVELOPE>
  `;
  const parties = parseTallyMasterScanPartiesXml(ledgersXml, {});
  assert.equal(parties.length, 2);
  assert.equal(parties[0].partyType, 'Vendor');
  assert.equal(parties[0].gstNumber, '07AAECA1234F1Z5');
  assert.equal(parties[0].phoneNumber, '9811001122');
  assert.equal(parties[0].email, 'accounts@apex.in');
  assert.equal(parties[0].address, 'Plot 14, Okhla Industrial Area, New Delhi 110020');
  assert.equal(parties[1].partyType, 'Customer');
  assert.equal(parties[1].phoneNumber, '011-22334455');
});

test('mergeTallyStockItemsByGuid inserts new, updates existing by GUID, never deletes, and creates zero duplicates on re-run', () => {
  const manualItem: ItemRecord = {
    id: 'item-manual-1',
    code: 'ITM-01',
    name: 'MANUAL ITEM',
    size: '10MM',
    category: 'Manual Group',
    uom: 'PCS',
    lastUpdated: 'Yesterday',
    status: 'Active',
    source: 'manual',
  };

  const scanned = [
    { tallyGuid: 'guid-a', name: 'BOPP Tape 48mm', stockGroup: 'Tapes', unit: 'ROLL' },
    { tallyGuid: 'guid-b', name: 'Kraft Paper Roll', stockGroup: 'Paper', unit: 'KG' },
  ];

  // First run
  const run1 = mergeTallyStockItemsByGuid([manualItem], scanned);
  assert.equal(run1.summary.found, 2);
  assert.equal(run1.summary.created, 2);
  assert.equal(run1.summary.updated, 0);
  assert.equal(run1.summary.errors, 0);
  assert.equal(run1.nextItems.length, 3); // 1 manual + 2 tally
  assert.ok(run1.nextItems.some((i) => i.id === 'item-manual-1'));
  assert.equal(run1.nextItems.filter((i) => i.source === 'tally_import').length, 2);

  // Second run with updated name/group for guid-a -> zero duplicates, 0 created, 2 updated
  const run2 = mergeTallyStockItemsByGuid(run1.nextItems, [
    { tallyGuid: 'guid-a', name: 'BOPP Tape 48mm Clear', stockGroup: 'Adhesives', unit: 'ROLL' },
    { tallyGuid: 'guid-b', name: 'Kraft Paper Roll', stockGroup: 'Paper', unit: 'KG' },
  ]);
  assert.equal(run2.summary.found, 2);
  assert.equal(run2.summary.created, 0);
  assert.equal(run2.summary.updated, 2);
  assert.equal(run2.summary.errors, 0);
  assert.equal(run2.nextItems.length, 3);
  const updatedA = run2.nextItems.find((i) => i.tallyGuid === 'guid-a');
  assert.equal(updatedA?.name, 'BOPP Tape 48mm Clear');
  assert.equal(updatedA?.category, 'Adhesives');
});

test('mergeTallyPartiesByGuid inserts Debtors/Creditors, preserves manual parties, and creates zero duplicates on re-run', () => {
  const manualParty: PartyRecord = {
    id: 'party-manual-1',
    code: 'VND-001',
    name: 'Local Manual Vendor',
    partyType: 'Vendor',
    lastUpdated: 'Yesterday',
    status: 'Active',
    source: 'manual',
  };

  const scanned = [
    {
      tallyGuid: 'p-guid-1',
      name: 'Apex Packaging',
      parentGroup: 'Sundry Creditors',
      partyType: 'Vendor' as const,
      gstNumber: '07AAECA1234F1Z5',
    },
    {
      tallyGuid: 'p-guid-2',
      name: 'Metro Mart',
      parentGroup: 'Sundry Debtors',
      partyType: 'Customer' as const,
      phoneNumber: '9999000011',
    },
  ];

  const run1 = mergeTallyPartiesByGuid([manualParty], scanned);
  assert.equal(run1.summary.found, 2);
  assert.equal(run1.summary.created, 2);
  assert.equal(run1.summary.updated, 0);
  assert.equal(run1.nextParties.length, 3);
  assert.equal(run1.nextParties.find((p) => p.tallyGuid === 'p-guid-1')?.code, 'VND-0002');
  assert.equal(run1.nextParties.find((p) => p.tallyGuid === 'p-guid-2')?.code, 'CUST-0001');

  const run2 = mergeTallyPartiesByGuid(run1.nextParties, scanned);
  assert.equal(run2.summary.created, 0);
  assert.equal(run2.summary.updated, 2);
  assert.equal(run2.nextParties.length, 3);
});

test('Supabase mapper & hydration preserve tallyGuid and source without duplicating records', () => {
  const nowIso = '2026-12-30T10:00:00.000Z';
  const item: ItemRecord = {
    id: 'item-tally-guid-a',
    code: 'SKU-0001',
    name: 'BOPP Tape',
    size: '',
    category: 'Tapes',
    uom: 'ROLL',
    lastUpdated: 'Today',
    status: 'Active',
    tallyGuid: 'guid-a',
    source: 'tally_import',
  };
  const itemRow = mapItemRecordToRow(item, nowIso);
  assert.equal(itemRow.tally_guid, 'guid-a');
  assert.equal(itemRow.source, 'tally_import');
  const hydratedItem = mapRowToItemRecord(itemRow);
  assert.equal(hydratedItem.tallyGuid, 'guid-a');
  assert.equal(hydratedItem.source, 'tally_import');

  // Simulate legacy relational row lacking tally_guid/source merged with ssa_erp_store snapshot
  const legacyRelRow = mapRowToItemRecord({ ...itemRow, tally_guid: null, source: null });
  const mergedItems = mergeHydratedRecords([legacyRelRow], [item]);
  assert.equal(mergedItems.length, 1);
  assert.equal(mergedItems[0].tallyGuid, 'guid-a');
  assert.equal(mergedItems[0].source, 'tally_import');

  const party: PartyRecord = {
    id: 'pty-tally-guid-1',
    code: 'CUST-0001',
    name: 'Metro Mart',
    partyType: 'Customer',
    email: 'metro@mart.in',
    parentGroup: 'Sundry Debtors',
    lastUpdated: 'Today',
    status: 'Active',
    tallyGuid: 'p-guid-1',
    source: 'tally_import',
  };
  const partyRow = mapPartyRecordToRow(party, nowIso);
  assert.equal(partyRow.tally_guid, 'p-guid-1');
  assert.equal(partyRow.email, 'metro@mart.in');
  assert.equal(partyRow.parent_group, 'Sundry Debtors');
  const roundTrippedParty = mapRowToPartyRecord(partyRow);
  assert.equal(roundTrippedParty.tallyGuid, 'p-guid-1');
  assert.equal(roundTrippedParty.source, 'tally_import');

  const unified = buildUnifiedMasterRecords({
    masterRecords: [],
    itemsList: [item],
    partyList: [party],
  });
  assert.equal(unified.length, 2);
  assert.equal(TALLY_OFFLINE_MESSAGE, 'Tally not reachable. Open the company in Tally and try again.');
});
