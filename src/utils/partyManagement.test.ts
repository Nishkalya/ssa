import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PARTIES,
  calculatePartyCounts,
  filterParties,
  togglePartyStatus,
  createParty,
  updateParty,
  deleteParty,
  validatePartyForm,
  generateNextVendorCode,
  buildQuickVendorParty,
} from './partyManagement';
import { PartyRecord } from '../types/partyManagement';

const SAMPLE_PARTIES: PartyRecord[] = [
  {
    id: 'pty-1',
    code: 'VND-001',
    name: 'Apex Packaging & Boards',
    partyType: 'Customer',
    gstNumber: '07AAAAA0000A1Z5',
    phoneNumber: '9811023456',
    address: 'Plot 42, Industrial Area, Phase II, New Delhi',
    lastUpdated: 'Today',
    status: 'Active',
  },
  {
    id: 'pty-2',
    code: 'VND-002',
    name: 'National Adhesives & Tapes',
    partyType: 'Customer',
    gstNumber: '07BBBBB1111B1Z6',
    phoneNumber: '9811098765',
    address: 'B-12, Sector 5, Noida, Uttar Pradesh',
    lastUpdated: 'Today',
    status: 'Active',
  },
];

test('INITIAL_PARTIES starts empty after permanent data wipe', () => {
  assert.equal(INITIAL_PARTIES.length, 0);
  const counts = calculatePartyCounts(INITIAL_PARTIES);
  assert.deepEqual(counts, {
    total: 0,
    customer: 0,
    vendor: 0,
    both: 0,
    active: 0,
    inactive: 0,
  });
});

test('Filter parties by tab works as expected', () => {
  const all = filterParties(SAMPLE_PARTIES, 'All', '');
  assert.equal(all.length, 2);

  const customer = filterParties(SAMPLE_PARTIES, 'Customer', '');
  assert.equal(customer.length, 2);

  const vendor = filterParties(SAMPLE_PARTIES, 'Vendor', '');
  assert.equal(vendor.length, 0);

  const search = filterParties(SAMPLE_PARTIES, 'All', 'Apex');
  assert.equal(search.length, 1);
  assert.equal(search[0].code, 'VND-001');
});

test('Toggle party status updates active counts and record status', () => {
  const toggled = togglePartyStatus(SAMPLE_PARTIES, 'pty-1');
  assert.equal(toggled.find((p) => p.id === 'pty-1')?.status, 'Inactive');

  const counts = calculatePartyCounts(toggled);
  assert.equal(counts.active, 1);
  assert.equal(counts.inactive, 1);
});

test('validatePartyForm catches missing required fields and invalid formats', () => {
  const err1 = validatePartyForm({});
  assert.equal(!!err1.partyType, true);
  assert.equal(!!err1.name, true);

  const err2 = validatePartyForm({
    partyType: 'Vendor',
    code: 'VND-003',
    name: 'Apex Corp',
    gstNumber: '1234',
  });
  assert.equal(!!err2.gstNumber, true);

  const err3 = validatePartyForm({
    partyType: 'Vendor',
    code: 'VND-003',
    name: 'Apex Corp',
    gstNumber: '07AAAAA0000A1Z5',
    phoneNumber: '9876543210',
    address: '123 Industrial Area',
  });
  assert.deepEqual(err3, {});
});

test('Create new party adds party to directory with full fields', () => {
  const added = createParty(SAMPLE_PARTIES, {
    code: 'VND-003',
    name: 'Standard Corrugators Pvt Ltd',
    partyType: 'Vendor',
    gstNumber: '07AAAAA0000A1Z5',
    phoneNumber: '9876543210',
    address: 'Plot 55, Okhla Phase 3',
  });
  assert.equal(added.length, 3);
  assert.equal(added[0].name, 'Standard Corrugators Pvt Ltd');
  assert.equal(added[0].partyType, 'Vendor');
  assert.equal(added[0].gstNumber, '07AAAAA0000A1Z5');
  assert.equal(added[0].phoneNumber, '9876543210');

  const counts = calculatePartyCounts(added);
  assert.equal(counts.total, 3);
  assert.equal(counts.vendor, 1);
});

test('Update and delete party modify the directory properly', () => {
  const edited = updateParty(SAMPLE_PARTIES, 'pty-1', {
    name: 'Apex Boards Pvt Ltd',
    partyType: 'Both',
  });
  const target = edited.find((p) => p.id === 'pty-1');
  assert.equal(target?.name, 'Apex Boards Pvt Ltd');
  assert.equal(target?.partyType, 'Both');

  const remaining = deleteParty(edited, 'pty-1');
  assert.equal(remaining.length, 1);
  assert.equal(remaining.find((p) => p.id === 'pty-1'), undefined);
});

test('generateNextVendorCode avoids reserved and existing codes', () => {
  assert.equal(generateNextVendorCode([]), 'VND-003');
  assert.equal(generateNextVendorCode(SAMPLE_PARTIES), 'VND-003');
  const withHighCode: PartyRecord[] = [
    ...SAMPLE_PARTIES,
    {
      id: 'pty-9',
      code: 'VND-009',
      name: 'Metro Paper Mills',
      partyType: 'Vendor',
      lastUpdated: 'Today',
      status: 'Active',
    },
  ];
  assert.equal(generateNextVendorCode(withHighCode), 'VND-010');
});

test('buildQuickVendorParty validates duplicates and creates normalized vendor', () => {
  const dupCode = buildQuickVendorParty(SAMPLE_PARTIES, {
    partyType: 'Vendor',
    code: 'vnd-001',
    name: 'Fresh Packaging Co',
  });
  assert.equal(Boolean(dupCode.errors?.code), true);

  const dupName = buildQuickVendorParty(SAMPLE_PARTIES, {
    partyType: 'Vendor',
    code: 'VND-004',
    name: 'apex packaging & boards',
  });
  assert.equal(Boolean(dupName.errors?.name), true);

  const ok = buildQuickVendorParty(SAMPLE_PARTIES, {
    partyType: 'Vendor',
    code: '',
    name: 'Bharat Kraft Suppliers',
    gstNumber: '07CCCCC2222C1Z7',
    phoneNumber: '9810011223',
    address: 'Sector 63, Noida',
  });
  assert.equal(ok.errors, undefined);
  assert.equal(ok.party?.code, 'VND-003');
  assert.equal(ok.party?.name, 'Bharat Kraft Suppliers');
  assert.equal(ok.updatedParties?.length, 3);
});

