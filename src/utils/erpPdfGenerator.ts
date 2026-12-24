import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder } from '../types/saleOrders';
import { PaymentLedgerRow, PaymentTransaction } from '../types/payment';
import type { GRNRecord, VendorBillRecord } from '../components/PurchaseReceivingView';
import { formatAttributionTimestamp } from './auditTrail';
import { CompanyDetailProfile } from '../types/companyDetails';
import { DEFAULT_COMPANY_PROFILES, formatCompanyFullAddress } from './companyDetails';

function resolvePdfCompany(company?: CompanyDetailProfile | null): CompanyDetailProfile {
  return company || DEFAULT_COMPANY_PROFILES[0];
}

function escapePdfText(input: string): string {
  const ascii = String(input || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
  return ascii
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatPdfMoney(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return `Rs. ${num.toFixed(2)}`;
}

function padRight(str: string, width: number): string {
  const clean = String(str || '').slice(0, width);
  return clean + ' '.repeat(Math.max(0, width - clean.length));
}

function padLeft(str: string, width: number): string {
  const clean = String(str || '').slice(0, width);
  return ' '.repeat(Math.max(0, width - clean.length)) + clean;
}

function buildSinglePagePdf(commands: string[]): Uint8Array {
  const streamContent = commands.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `7 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

function makePdfHelpers() {
  const commands: string[] = [];
  const drawText = (
    text: string,
    x: number,
    yPos: number,
    font: 'F1' | 'F2' | 'F3' = 'F1',
    size: number = 10
  ) => {
    commands.push(`BT /${font} ${size} Tf ${x} ${yPos} Td (${escapePdfText(text)}) Tj ET`);
  };
  const drawLine = (x1: number, y1: number, x2: number, y2: number, width: number = 0.6) => {
    commands.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  const drawAttributionFooter = (
    createdBy: string,
    createdAt?: string,
    approvedBy?: string,
    companyName?: string
  ) => {
    drawLine(42, 74, 553, 74, 0.5);
    const creatorLabel = `Created by: ${createdBy || 'System'}`;
    const timePart = createdAt ? `  |  Timestamp: ${formatAttributionTimestamp(createdAt)}` : '';
    drawText(`${creatorLabel}${timePart}`, 42, 58, 'F2', 8.5);
    if (approvedBy) {
      drawText(`Approved by: ${approvedBy}`, 42, 45, 'F1', 8);
    }
    const footerBrand = (companyName || 'SHOBHIT SALES AGENCIES').slice(0, 32);
    drawText(footerBrand, 405, 58, 'F1', 8);
    drawText('Authorized Signatory', 446, 45, 'F2', 8.5);
  };
  return { commands, drawText, drawLine, drawAttributionFooter };
}

function triggerPdfDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a binary PDF 1.4 Purchase Order with permanent "Created by: [User Name]" footer.
 */
export function generatePurchaseOrderPdfBytes(
  po: PurchaseOrder,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): Uint8Array {
  const { commands, drawText, drawLine, drawAttributionFooter } = makePdfHelpers();
  const creator = po.createdBy || fallbackCreator;
  const activeCo = resolvePdfCompany(company);
  const billingName = (activeCo.companyName || po.companyName || 'SHOBHIT SALES AGENCIES').toUpperCase();
  const companyAddr = formatCompanyFullAddress(activeCo);
  let y = 795;

  drawText(billingName, 42, y, 'F2', 15);
  y -= 14;
  if (companyAddr || activeCo.gstNumber) {
    const metaLine = [
      activeCo.gstNumber ? `GSTIN: ${activeCo.gstNumber}` : '',
      activeCo.phoneNumber ? `Ph: ${activeCo.phoneNumber}` : '',
      activeCo.email ? activeCo.email : '',
    ]
      .filter(Boolean)
      .join(' | ');
    if (companyAddr) {
      drawText(companyAddr.slice(0, 88), 42, y, 'F1', 8.5);
      y -= 12;
    }
    if (metaLine) {
      drawText(metaLine.slice(0, 88), 42, y, 'F1', 8.5);
      y -= 14;
    }
  }
  drawText('PURCHASE ORDER', 42, y, 'F2', 11);
  drawText(`PO No: ${po.poNumber}`, 390, y, 'F2', 10);
  y -= 15;
  drawText(`Status: ${po.status}`, 42, y, 'F1', 9);
  drawText(`Date: ${po.purchaseDate}`, 390, y, 'F1', 9);
  y -= 10;
  drawLine(42, y, 553, y, 1.2);
  y -= 18;

  drawText('VENDOR / SUPPLIER:', 42, y, 'F2', 9);
  if (activeCo.shippingAddress) {
    drawText('SHIP TO:', 310, y, 'F2', 9);
  }
  y -= 14;
  drawText(po.vendorName, 42, y, 'F2', 11);
  if (activeCo.shippingAddress) {
    drawText(activeCo.shippingAddress.slice(0, 42), 310, y, 'F1', 9);
  }
  if (po.reconciledGrnNumber) {
    y -= 13;
    drawText(`Linked GRN: ${po.reconciledGrnNumber}`, 42, y, 'F1', 9);
  }
  y -= 14;
  drawLine(42, y, 553, y, 0.8);
  y -= 15;

  const headerLine =
    padRight('#', 3) +
    padRight('ITEM CODE & DESCRIPTION', 32) +
    padLeft('QTY', 8) +
    padRight(' UOM', 7) +
    padLeft('RATE', 11) +
    padLeft('GST%', 7) +
    padLeft('AMOUNT', 13);
  drawText(headerLine, 42, y, 'F3', 8.5);
  y -= 8;
  drawLine(42, y, 553, y, 0.6);
  y -= 14;

  po.items.forEach((line, idx) => {
    if (y < 145) return;
    const rowStr =
      padRight(String(idx + 1), 3) +
      padRight(`${line.itemCode} ${line.itemName}`, 32) +
      padLeft(String(line.qty), 8) +
      padRight(` ${line.uom}`, 7) +
      padLeft(line.rate.toFixed(2), 11) +
      padLeft(`${line.gstPercent}%`, 7) +
      padLeft(line.amount.toFixed(2), 13);
    drawText(rowStr, 42, y, 'F3', 8.5);
    y -= 14;
  });

  y -= 4;
  drawLine(42, y, 553, y, 0.8);
  y -= 18;

  drawText('Subtotal:', 360, y, 'F1', 10);
  drawText(formatPdfMoney(po.subtotal), 455, y, 'F1', 10);
  y -= 15;
  drawText('Total GST:', 360, y, 'F1', 10);
  drawText(formatPdfMoney(po.totalGst), 455, y, 'F1', 10);
  y -= 15;
  drawLine(360, y + 4, 553, y + 4, 0.6);
  drawText('GRAND TOTAL:', 360, y - 6, 'F2', 11);
  drawText(formatPdfMoney(po.grandTotal), 455, y - 6, 'F2', 11);

  drawAttributionFooter(creator, po.createdAt, po.approvedBy, billingName);
  return buildSinglePagePdf(commands);
}

export function downloadPurchaseOrderPdf(
  po: PurchaseOrder,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): void {
  const bytes = generatePurchaseOrderPdfBytes(po, fallbackCreator, company);
  const safeName = `${po.poNumber}_${po.vendorName}`.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerPdfDownload(bytes, `${safeName}.pdf`);
}

/**
 * Generates a binary PDF 1.4 Sale Order / Invoice with permanent "Created by: [User Name]" footer.
 */
export function generateSaleOrderPdfBytes(
  so: SaleOrder,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): Uint8Array {
  const { commands, drawText, drawLine, drawAttributionFooter } = makePdfHelpers();
  const creator = so.createdBy || fallbackCreator;
  const activeCo = resolvePdfCompany(company);
  const billingName = (activeCo.companyName || 'SHOBHIT SALES AGENCIES').toUpperCase();
  const companyAddr = formatCompanyFullAddress(activeCo);
  let y = 795;

  drawText(billingName, 42, y, 'F2', 15);
  y -= 14;
  if (companyAddr || activeCo.gstNumber) {
    const meta = [
      activeCo.gstNumber ? `GSTIN: ${activeCo.gstNumber}` : '',
      activeCo.phoneNumber ? `Ph: ${activeCo.phoneNumber}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    if (companyAddr) {
      drawText(companyAddr.slice(0, 88), 42, y, 'F1', 8.5);
      y -= 12;
    }
    if (meta) {
      drawText(meta.slice(0, 88), 42, y, 'F1', 8.5);
      y -= 14;
    }
  }
  drawText('SALE ORDER / TAX INVOICE', 42, y, 'F2', 11);
  drawText(`SO No: ${so.soNumber}`, 390, y, 'F2', 10);
  y -= 15;
  drawText(`Type: ${so.orderType} | Status: ${so.status}`, 42, y, 'F1', 9);
  drawText(`Date: ${so.orderDate}`, 390, y, 'F1', 9);
  y -= 10;
  drawLine(42, y, 553, y, 1.2);
  y -= 18;

  drawText('CUSTOMER / BILL TO:', 42, y, 'F2', 9);
  y -= 14;
  drawText(so.customerName, 42, y, 'F2', 11);
  y -= 13;
  if (so.deliveryAddress) {
    drawText(`Delivery Address: ${so.deliveryAddress.slice(0, 75)}`, 42, y, 'F1', 9);
    y -= 13;
  }
  drawLine(42, y, 553, y, 0.8);
  y -= 15;

  const headerLine =
    padRight('#', 3) +
    padRight('ITEM CODE & DESCRIPTION', 32) +
    padLeft('QTY', 8) +
    padRight(' UOM', 7) +
    padLeft('RATE', 11) +
    padLeft('GST%', 7) +
    padLeft('AMOUNT', 13);
  drawText(headerLine, 42, y, 'F3', 8.5);
  y -= 8;
  drawLine(42, y, 553, y, 0.6);
  y -= 14;

  so.items.forEach((line, idx) => {
    if (y < 145) return;
    const rowStr =
      padRight(String(idx + 1), 3) +
      padRight(`${line.itemCode} ${line.itemName}`, 32) +
      padLeft(String(line.qty), 8) +
      padRight(` ${line.uom}`, 7) +
      padLeft(line.rate.toFixed(2), 11) +
      padLeft(`${line.gstPercent}%`, 7) +
      padLeft(line.amount.toFixed(2), 13);
    drawText(rowStr, 42, y, 'F3', 8.5);
    y -= 14;
  });

  y -= 4;
  drawLine(42, y, 553, y, 0.8);
  y -= 18;

  drawText('Subtotal:', 360, y, 'F1', 10);
  drawText(formatPdfMoney(so.subtotal), 455, y, 'F1', 10);
  y -= 15;
  drawText('Total GST:', 360, y, 'F1', 10);
  drawText(formatPdfMoney(so.totalGst), 455, y, 'F1', 10);
  y -= 15;
  drawLine(360, y + 4, 553, y + 4, 0.6);
  drawText('GRAND TOTAL:', 360, y - 6, 'F2', 11);
  drawText(formatPdfMoney(so.grandTotal), 455, y - 6, 'F2', 11);

  drawAttributionFooter(creator, so.createdAt, undefined, billingName);
  return buildSinglePagePdf(commands);
}

export function downloadSaleOrderPdf(
  so: SaleOrder,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): void {
  const bytes = generateSaleOrderPdfBytes(so, fallbackCreator, company);
  const safeName = `${so.soNumber}_${so.customerName}`.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerPdfDownload(bytes, `${safeName}.pdf`);
}

/**
 * Generates a binary PDF 1.4 Vendor Purchase Bill with permanent "Created by: [User Name]" footer.
 */
export function generateVendorBillPdfBytes(
  bill: VendorBillRecord,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): Uint8Array {
  const { commands, drawText, drawLine, drawAttributionFooter } = makePdfHelpers();
  const creator = bill.createdBy || fallbackCreator;
  const activeCo = resolvePdfCompany(company);
  const billingName = (activeCo.companyName || 'SHOBHIT SALES AGENCIES').toUpperCase();
  let y = 795;

  drawText(billingName, 42, y, 'F2', 15);
  y -= 14;
  if (activeCo.gstNumber) {
    drawText(`GSTIN: ${activeCo.gstNumber}`, 42, y, 'F1', 8.5);
    y -= 14;
  } else {
    y -= 4;
  }
  drawText('FINAL VENDOR PURCHASE BILL', 42, y, 'F2', 11);
  drawText(`Bill No: ${bill.billNumber}`, 390, y, 'F2', 10);
  y -= 15;
  drawText(`GRN: ${bill.rcvNumber} | PO(s): ${bill.linkedPoNumbers.join(', ') || 'Direct'}`, 42, y, 'F1', 9);
  drawText(`Date: ${bill.billDate}`, 390, y, 'F1', 9);
  y -= 10;
  drawLine(42, y, 553, y, 1.2);
  y -= 18;

  drawText(`Vendor: ${bill.vendorName}`, 42, y, 'F2', 11);
  y -= 16;
  drawLine(42, y, 553, y, 0.8);
  y -= 15;

  const headerLine =
    padRight('#', 3) +
    padRight('ITEM DESCRIPTION', 32) +
    padLeft('QTY', 8) +
    padRight(' UOM', 7) +
    padLeft('RATE', 11) +
    padLeft('GST%', 7) +
    padLeft('AMOUNT', 13);
  drawText(headerLine, 42, y, 'F3', 8.5);
  y -= 8;
  drawLine(42, y, 553, y, 0.6);
  y -= 14;

  bill.items.forEach((line, idx) => {
    if (y < 145) return;
    const rowStr =
      padRight(String(idx + 1), 3) +
      padRight(`${line.itemCode} ${line.itemName}`, 32) +
      padLeft(String(line.receivedQuantity), 8) +
      padRight(` ${line.uom}`, 7) +
      padLeft(line.receivedRate.toFixed(2), 11) +
      padLeft(`${line.gstPercent}%`, 7) +
      padLeft(line.amount.toFixed(2), 13);
    drawText(rowStr, 42, y, 'F3', 8.5);
    y -= 14;
  });

  y -= 4;
  drawLine(42, y, 553, y, 0.8);
  y -= 18;

  drawText('Reconciled Subtotal:', 335, y, 'F1', 10);
  drawText(formatPdfMoney(bill.subtotal), 455, y, 'F1', 10);
  y -= 15;
  drawText('Total GST:', 335, y, 'F1', 10);
  drawText(formatPdfMoney(bill.totalGst), 455, y, 'F1', 10);
  y -= 15;
  drawLine(335, y + 4, 553, y + 4, 0.6);
  drawText('FINAL PAYABLE:', 335, y - 6, 'F2', 11);
  drawText(formatPdfMoney(bill.grandTotal), 455, y - 6, 'F2', 11);

  drawAttributionFooter(creator, bill.createdAt, undefined, billingName);
  return buildSinglePagePdf(commands);
}

export function downloadVendorBillPdf(
  bill: VendorBillRecord,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): void {
  const bytes = generateVendorBillPdfBytes(bill, fallbackCreator, company);
  const safeName = `${bill.billNumber}_${bill.vendorName}`.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerPdfDownload(bytes, `${safeName}.pdf`);
}

/**
 * Generates a binary PDF 1.4 Payment / Receipt Voucher with permanent "Created by: [User Name]" footer.
 */
export function generatePaymentReceiptPdfBytes(
  row: PaymentLedgerRow,
  tx?: PaymentTransaction | null,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): Uint8Array {
  const { commands, drawText, drawLine, drawAttributionFooter } = makePdfHelpers();
  const isVendor = row.entryType === 'Vendor';
  const creator = tx?.createdBy || row.createdBy || fallbackCreator;
  const activeCo = resolvePdfCompany(company);
  const billingName = (activeCo.companyName || 'SHOBHIT SALES AGENCIES').toUpperCase();
  let y = 795;

  drawText(billingName, 42, y, 'F2', 15);
  y -= 18;
  drawText(isVendor ? 'VENDOR PAYMENT VOUCHER' : 'CUSTOMER PAYMENT RECEIPT', 42, y, 'F2', 11);
  drawText(`Doc No: ${row.docNumber}`, 390, y, 'F2', 10);
  y -= 15;
  drawText(`Ref: ${row.sourceRef} | Status: ${row.status}`, 42, y, 'F1', 9);
  drawText(`Date: ${tx ? tx.paymentDate : row.date}`, 390, y, 'F1', 9);
  y -= 10;
  drawLine(42, y, 553, y, 1.2);
  y -= 20;

  drawText(`${isVendor ? 'Paid To (Vendor)' : 'Received From (Customer)'}: ${row.partyName}`, 42, y, 'F2', 11);
  y -= 18;
  drawText(`Invoice / Bill Total: ${formatPdfMoney(row.totalAmount)}`, 42, y, 'F1', 10);
  drawText(`Total Settled: ${formatPdfMoney(row.paidAmount)}`, 250, y, 'F1', 10);
  drawText(`Balance Due: ${formatPdfMoney(row.balanceDue)}`, 420, y, 'F2', 10);
  y -= 18;
  drawLine(42, y, 553, y, 0.8);
  y -= 16;

  const list = tx ? [tx] : row.transactions;
  const headerLine =
    padRight('DATE', 12) +
    padRight('MODE', 15) +
    padRight('REFERENCE / UTR', 20) +
    padRight('RECORDED BY', 18) +
    padLeft('AMOUNT', 14);
  drawText(headerLine, 42, y, 'F3', 8.5);
  y -= 8;
  drawLine(42, y, 553, y, 0.6);
  y -= 14;

  list.forEach((item) => {
    if (y < 140) return;
    const line =
      padRight(item.paymentDate, 12) +
      padRight(item.paymentMode, 15) +
      padRight(item.referenceNo || '-', 20) +
      padRight(item.createdBy || fallbackCreator, 18) +
      padLeft(item.amount.toFixed(2), 14);
    drawText(line, 42, y, 'F3', 8.5);
    y -= 14;
  });

  drawAttributionFooter(creator, tx?.createdAt || row.createdAt, undefined, billingName);
  return buildSinglePagePdf(commands);
}

export function downloadPaymentReceiptPdf(
  row: PaymentLedgerRow,
  tx?: PaymentTransaction | null,
  fallbackCreator: string = 'Admin',
  company?: CompanyDetailProfile | null
): void {
  const bytes = generatePaymentReceiptPdfBytes(row, tx, fallbackCreator, company);
  const safeName = `Receipt_${row.docNumber}_${row.partyName}`.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerPdfDownload(bytes, `${safeName}.pdf`);
}

export type { GRNRecord };
