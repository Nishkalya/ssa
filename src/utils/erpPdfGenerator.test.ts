import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generatePaymentReceiptPdfBytes,
  generatePurchaseOrderPdfBytes,
  generateSaleOrderPdfBytes,
  generateVendorBillPdfBytes,
} from './erpPdfGenerator';

test('Every generated ERP PDF (PO, SO, Vendor Bill, Payment Receipt) embeds Created by user attribution', () => {
  const poPdf = new TextDecoder().decode(
    generatePurchaseOrderPdfBytes({
      id: 'po-1',
      poNumber: 'PO-101',
      vendorName: 'Shree Masala',
      purchaseDate: '2026-12-20',
      items: [
        {
          id: 'li-1',
          itemCode: 'SP-001',
          itemName: 'Black Pepper',
          itemSize: '1KG',
          uom: 'KGS',
          qty: 20,
          rate: 500,
          gstPercent: 5,
          amount: 10500,
        },
      ],
      subtotal: 10000,
      totalGst: 500,
      grandTotal: 10500,
      status: 'Pending Sending Vendor',
      createdBy: 'Vishal',
      approvedBy: 'Admin Lead',
      createdAt: '2026-12-20T08:00:00.000Z',
      lastUpdated: 'Today',
    })
  );
  assert.ok(poPdf.startsWith('%PDF-1.4'));
  assert.ok(poPdf.includes('PO-101'));
  assert.ok(poPdf.includes('Created by: Vishal'));
  assert.ok(poPdf.includes('Approved by: Admin Lead'));
  assert.ok(poPdf.includes('%%EOF'));

  const soPdf = new TextDecoder().decode(
    generateSaleOrderPdfBytes({
      id: 'so-1',
      soNumber: 'SO-201',
      orderDate: '2026-12-20',
      customerName: 'Sunil Meena',
      deliveryAddress: 'Jaipur',
      orderType: 'Direct',
      status: 'Completed',
      items: [
        {
          id: 'sli-1',
          itemCode: 'SP-001',
          itemName: 'Black Pepper',
          itemSize: '1KG',
          uom: 'KGS',
          qty: 5,
          rate: 600,
          gstPercent: 5,
          amount: 3150,
        },
      ],
      subtotal: 3000,
      totalGst: 150,
      grandTotal: 3150,
      affectsWarehouseStock: true,
      createdBy: 'Priya',
      createdAt: '2026-12-20T09:00:00.000Z',
      lastUpdated: 'Today',
    })
  );
  assert.ok(soPdf.startsWith('%PDF-1.4'));
  assert.ok(soPdf.includes('SO-201'));
  assert.ok(soPdf.includes('Created by: Priya'));

  const billPdf = new TextDecoder().decode(
    generateVendorBillPdfBytes({
      id: 'bill-1',
      billNumber: 'BILL-003',
      grnId: 'grn-3',
      rcvNumber: 'RCV-003',
      vendorName: 'Shree Masala',
      billDate: '2026-12-20',
      linkedPoNumbers: ['PO-101'],
      subtotal: 10000,
      totalGst: 500,
      grandTotal: 10500,
      items: [],
      status: 'Generated',
      createdBy: 'Rohan',
      createdAt: '2026-12-20T10:00:00.000Z',
    })
  );
  assert.ok(billPdf.startsWith('%PDF-1.4'));
  assert.ok(billPdf.includes('BILL-003'));
  assert.ok(billPdf.includes('Created by: Rohan'));

  const receiptPdf = new TextDecoder().decode(
    generatePaymentReceiptPdfBytes(
      {
        id: 'bill-1',
        docNumber: 'BILL-003',
        subLabel: 'Vendor Purchase Bill',
        entryType: 'Vendor',
        date: '2026-12-20',
        partyName: 'Shree Masala',
        sourceRef: 'PO-101',
        subtotal: 10000,
        gstPercent: 5,
        gstAmount: 500,
        totalAmount: 10500,
        paidAmount: 6000,
        balanceDue: 4500,
        advanceAmount: 0,
        status: 'Partial Paid',
        transactions: [
          {
            id: 'tx-1',
            docId: 'bill-1',
            docNumber: 'BILL-003',
            entryType: 'Vendor',
            partyName: 'Shree Masala',
            paymentDate: '2026-12-20',
            amount: 6000,
            isAdvance: false,
            paymentMode: 'UPI',
            referenceNo: 'PAYTM-9911',
            remarks: 'Part payment',
            createdBy: 'Neha',
            createdAt: '2026-12-20T11:00:00.000Z',
          },
        ],
      },
      null,
      'Vishal'
    )
  );
  assert.ok(receiptPdf.startsWith('%PDF-1.4'));
  assert.ok(receiptPdf.includes('BILL-003'));
  assert.ok(receiptPdf.includes('Neha'));
  assert.ok(receiptPdf.includes('Created by: Vishal'));
});
