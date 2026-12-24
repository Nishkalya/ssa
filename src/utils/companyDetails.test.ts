import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCompanyDetailRecord,
  DEFAULT_COMPANY_PROFILES,
  deleteCompanyDetailRecord,
  formatCompanyFullAddress,
  getActiveCompanyProfile,
  setDefaultCompanyProfile,
  updateCompanyDetailRecord,
  validateCompanyDetailInput,
} from './companyDetails';
import { generatePurchaseOrderPdfBytes, generateSaleOrderPdfBytes } from './erpPdfGenerator';

test('validateCompanyDetailInput enforces required fields, duplicates, and 15-char GSTIN', () => {
  const existing = [...DEFAULT_COMPANY_PROFILES];

  const missingName = validateCompanyDetailInput(
    {
      companyName: '',
      gstNumber: '',
      phoneNumber: '',
      email: '',
      billingAddress: 'Plot 12',
      shippingAddress: '',
      city: 'Jaipur',
      state: 'Rajasthan',
      isDefault: false,
    },
    existing
  );
  assert.equal(missingName.valid, false);

  const dupName = validateCompanyDetailInput(
    {
      companyName: 'shobhit sales agencies',
      gstNumber: '',
      phoneNumber: '',
      email: '',
      billingAddress: 'Plot 12',
      shippingAddress: '',
      city: 'Jaipur',
      state: 'Rajasthan',
      isDefault: false,
    },
    existing
  );
  assert.equal(dupName.valid, false);

  const badGst = validateCompanyDetailInput(
    {
      companyName: 'Shobhit Foods LLP',
      gstNumber: '08SHORT',
      phoneNumber: '9829011111',
      email: 'ops@shobhitfoods.in',
      billingAddress: 'Plot 12, RIICO',
      shippingAddress: '',
      city: 'Jaipur',
      state: 'Rajasthan',
      isDefault: true,
    },
    existing
  );
  assert.equal(badGst.valid, false);

  const valid = validateCompanyDetailInput(
    {
      companyName: 'Shobhit Foods LLP',
      gstNumber: '08AAACS9988K1Z4',
      phoneNumber: '9829011111',
      email: 'ops@shobhitfoods.in',
      billingAddress: 'Plot 12, RIICO',
      shippingAddress: '',
      city: 'Jaipur',
      state: 'Rajasthan',
      isDefault: true,
    },
    existing
  );
  assert.equal(valid.valid, true);
});

test('create, update, setDefault, and delete maintain a single active default company cleanly', () => {
  const { companies: afterAdd, created } = createCompanyDetailRecord(
    {
      companyName: 'Shobhit Foods LLP',
      gstNumber: '08AAACS9988K1Z4',
      phoneNumber: '+91 98290 11223',
      email: 'billing@shobhitfoods.in',
      billingAddress: 'Plot 45, Sitapura Industrial Area',
      shippingAddress: 'Warehouse B, Sitapura',
      city: 'Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      pincode: '302022',
      isDefault: true,
    },
    DEFAULT_COMPANY_PROFILES,
    'Vishal'
  );

  assert.equal(afterAdd.length, 2);
  assert.equal(getActiveCompanyProfile(afterAdd).id, created.id);
  assert.equal(afterAdd.filter((c) => c.isDefault).length, 1);

  const { companies: afterUpdate, updated } = updateCompanyDetailRecord(
    afterAdd,
    created.id,
    {
      companyName: 'SHOBHIT FOODS INDIA LLP',
      gstNumber: '08AAACS9988K1Z4',
      phoneNumber: '+91 98290 11223',
      email: 'billing@shobhitfoods.in',
      billingAddress: 'Plot 45, Sitapura Industrial Area',
      shippingAddress: 'Warehouse B, Sitapura',
      city: 'Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      pincode: '302022',
      isDefault: true,
    },
    'Vishal'
  );
  assert.equal(updated?.companyName, 'SHOBHIT FOODS INDIA LLP');
  assert.match(formatCompanyFullAddress(updated!), /Sitapura Industrial Area, Jaipur, Rajasthan \(08\), 302022/);

  const switched = setDefaultCompanyProfile(afterUpdate, DEFAULT_COMPANY_PROFILES[0].id, 'Vishal');
  assert.equal(getActiveCompanyProfile(switched).id, DEFAULT_COMPANY_PROFILES[0].id);

  // Deleting the current default promotes the remaining profile to default
  const { companies: afterDelete, deleted } = deleteCompanyDetailRecord(
    switched,
    DEFAULT_COMPANY_PROFILES[0].id
  );
  assert.equal(deleted?.id, DEFAULT_COMPANY_PROFILES[0].id);
  assert.equal(afterDelete.length, 1);
  assert.equal(afterDelete[0].isDefault, true);
  assert.equal(getActiveCompanyProfile(afterDelete).companyName, 'SHOBHIT FOODS INDIA LLP');
});

test('PO and Sale Order PDF billing formats dynamically print the saved Company Detail', () => {
  const { created } = createCompanyDetailRecord(
    {
      companyName: 'SHREE RAM SPICES ENTERPRISES',
      gstNumber: '08BBBCM7788P1Z2',
      phoneNumber: '+91 98290 55443',
      email: 'accounts@shreeramspices.in',
      billingAddress: 'F-24 Vishwakarma Industrial Area',
      shippingAddress: 'Godown 3, VKI Jaipur',
      city: 'Jaipur',
      state: 'Rajasthan',
      stateCode: '08',
      pincode: '302013',
      isDefault: true,
    },
    [],
    'Vishal'
  );

  const poPdfBytes = generatePurchaseOrderPdfBytes(
    {
      id: 'po-test-1',
      poNumber: 'PO-901',
      vendorName: 'Apex Packaging & Boards',
      companyProfileId: created.id,
      companyName: created.companyName,
      purchaseDate: '24/12/2026',
      items: [
        {
          id: 'i1',
          itemCode: 'ITM-01',
          itemName: 'Packing Tape',
          itemSize: '1 inch',
          rate: 50,
          gstPercent: 18,
          uom: 'ROLL',
          qty: 10,
          amount: 590,
        },
      ],
      subtotal: 500,
      totalGst: 90,
      grandTotal: 590,
      status: 'Pending Approval',
      createdBy: 'Vishal',
      createdAt: '2026-12-24T00:00:00.000Z',
      lastUpdated: 'Today',
    },
    'Vishal',
    created
  );
  const poPdfText = new TextDecoder().decode(poPdfBytes);
  assert.match(poPdfText, /SHREE RAM SPICES ENTERPRISES/);
  assert.match(poPdfText, /GSTIN: 08BBBCM7788P1Z2/);
  assert.match(poPdfText, /Godown 3, VKI Jaipur/);
  assert.match(poPdfText, /Created by: Vishal/);

  const soPdfBytes = generateSaleOrderPdfBytes(
    {
      id: 'so-test-1',
      soNumber: 'SO-901',
      orderDate: '24/12/2026',
      orderType: 'Direct',
      customerName: 'Sunil Meena',
      deliveryAddress: 'Jaipur',
      affectsWarehouseStock: true,
      items: [
        {
          id: 'i1',
          itemCode: 'ITM-01',
          itemName: 'Black Pepper',
          itemSize: '1 KG',
          rate: 600,
          gstPercent: 5,
          uom: 'KG',
          qty: 2,
          amount: 1260,
        },
      ],
      subtotal: 1200,
      totalGst: 60,
      grandTotal: 1260,
      status: 'Pending Dispatch',
      createdBy: 'Vishal',
      createdAt: '2026-12-24T00:00:00.000Z',
      lastUpdated: 'Today',
    },
    'Vishal',
    created
  );
  const soPdfText = new TextDecoder().decode(soPdfBytes);
  assert.match(soPdfText, /SHREE RAM SPICES ENTERPRISES/);
  assert.match(soPdfText, /GSTIN: 08BBBCM7788P1Z2/);
});
