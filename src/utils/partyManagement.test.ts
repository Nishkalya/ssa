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
} from './partyManagement';

test('Initial party records match screenshot counts', () => {
  const counts = calculatePartyCounts(INITIAL_PARTIES);
  assert.equal(counts.total, 2);
  assert.equal(counts.customer, 2);
  assert.equal(counts.vendor, 0);
  assert.equal(counts.both, 0);
  assert.equal(counts.active, 2);
  assert.equal(counts.inactive, 0);
});

test('Filter parties by tab works as expected', () => {
  const all = filterParties(INITIAL_PARTIES, 'All', '');
  assert.equal(all.length, 2);

  const customer = filterParties(INITIAL_PARTIES, 'Customer', '');
  assert.equal(customer.length, 2);

  const vendor = filterParties(INITIAL_PARTIES, 'Vendor', '');
  assert.equal(vendor.length, 0);

  const search = filterParties(INITIAL_PARTIES, 'All', 'Apex');
  assert.equal(search.length, 1);
  assert.equal(search[0].code, 'VND-001');
});

test('Toggle party status updates active counts and record status', () => {
  const toggled = togglePartyStatus(INITIAL_PARTIES, 'pty-1');
  assert.equal(toggled.find((p) => p.id === 'pty-1')?.status, 'Inactive');

  const counts = calculatePartyCounts(toggled);
  assert.equal(counts.active, 1);
  assert.equal(counts.inactive, 1);
});

test('validatePartyForm catches missing required fields and invalid formats', () => {
  // Empty fields
  const err1 = validatePartyForm({});
  assert.equal(!!err1.partyType, true);
  assert.equal(!!err1.name, true);

  // Invalid GST
  const err2 = validatePartyForm({
    partyType: 'Vendor',
    code: 'VND-003',
    name: 'Apex Corp',
    gstNumber: '1234',
  });
  assert.equal(!!err2.gstNumber, true);

  // Valid party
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
  const added = createParty(INITIAL_PARTIES, {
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
  const edited = updateParty(INITIAL_PARTIES, 'pty-1', {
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
