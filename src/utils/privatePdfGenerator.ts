import { PrivateInvoice, PrivateSettings } from '../types/privateCashInventory';

function escapePdfText(input: string): string {
  // Replace non-ASCII symbols (like ₹) with ASCII "Rs." for standard Helvetica Type1 PDF compatibility
  const ascii = input
    .replace(/₹/g, 'Rs. ')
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
  const clean = str.slice(0, width);
  return clean + ' '.repeat(Math.max(0, width - clean.length));
}

function padLeft(str: string, width: number): string {
  const clean = str.slice(0, width);
  return ' '.repeat(Math.max(0, width - clean.length)) + clean;
}

/**
 * Generates a valid, self-contained binary PDF 1.4 document (A4) for a Private Non-GST Invoice
 * or Private Sale Challan (Kaccha Challan) without requiring popups or external dependencies.
 */
export function generatePrivateInvoicePdfBytes(
  invoice: PrivateInvoice,
  settings: PrivateSettings,
  mode: 'INVOICE' | 'CHALLAN' = 'INVOICE',
  createdBy?: string
): Uint8Array {
  const docHeading =
    mode === 'CHALLAN' ? 'PRIVATE SALE CHALLAN (KACCHA CHALLAN)' : 'PRIVATE NON-GST INVOICE';
  const docNumber = mode === 'CHALLAN' ? invoice.challanNumber : invoice.invoiceNumber;

  const commands: string[] = [];
  let y = 795;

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

  // Top Header Box
  drawText(settings.businessTitle.toUpperCase() || 'PRIVATE CASH & INVENTORY', 42, y, 'F2', 15);
  y -= 18;
  drawText(docHeading, 42, y, 'F2', 11);
  drawText(`Doc No: ${docNumber}`, 390, y, 'F2', 10);
  y -= 15;
  drawText(
    mode === 'CHALLAN'
      ? `Linked Invoice: ${invoice.invoiceNumber}`
      : `Linked Challan: ${invoice.challanNumber}`,
    42,
    y,
    'F1',
    9
  );
  drawText(`Date: ${invoice.invoiceDate}`, 390, y, 'F1', 9);
  y -= 10;
  drawLine(42, y, 553, y, 1.2);
  y -= 18;

  // Customer Block
  drawText('BILL / DELIVER TO:', 42, y, 'F2', 9);
  drawText(`Payment Mode: ${invoice.paymentMode}`, 390, y, 'F1', 9);
  y -= 14;
  drawText(invoice.customerName, 42, y, 'F2', 11);
  drawText(`Status: ${invoice.status}`, 390, y, 'F2', 9);
  y -= 13;
  if (invoice.customerMobile) {
    drawText(`Mobile: ${invoice.customerMobile}`, 42, y, 'F1', 9);
    y -= 13;
  }
  if (invoice.customerAddress) {
    drawText(`Address: ${invoice.customerAddress.slice(0, 75)}`, 42, y, 'F1', 9);
    y -= 13;
  }

  y -= 8;
  drawLine(42, y, 553, y, 0.8);
  y -= 15;

  // Line Items Table Header (Monospace Courier F3 for clean column alignment)
  const headerLine =
    padRight('#', 3) +
    padRight('ITEM DESCRIPTION', 30) +
    padLeft('QTY', 8) +
    padRight(' UNIT', 7) +
    padLeft('RATE', 11) +
    padLeft('DISC', 10) +
    padLeft('AMOUNT', 13);
  drawText(headerLine, 42, y, 'F3', 8.5);
  y -= 8;
  drawLine(42, y, 553, y, 0.6);
  y -= 14;

  // Rows
  invoice.items.forEach((line, idx) => {
    if (y < 140) return; // keep cleanly on A4 single page
    const rowStr =
      padRight(String(idx + 1), 3) +
      padRight(`${line.itemCode} ${line.itemName}`, 30) +
      padLeft(line.quantity.toFixed(2), 8) +
      padRight(` ${line.unit}`, 7) +
      padLeft(line.rate.toFixed(2), 11) +
      padLeft(line.discount.toFixed(2), 10) +
      padLeft(line.lineTotal.toFixed(2), 13);
    drawText(rowStr, 42, y, 'F3', 8.5);
    y -= 14;
  });

  y -= 4;
  drawLine(42, y, 553, y, 0.8);
  y -= 18;

  // Totals Summary Block
  drawText(`Subtotal:`, 360, y, 'F1', 10);
  drawText(formatPdfMoney(invoice.subtotal), 460, y, 'F1', 10);
  y -= 15;
  drawText(`Discount:`, 360, y, 'F1', 10);
  drawText(formatPdfMoney(invoice.discount), 460, y, 'F1', 10);
  y -= 15;
  drawLine(360, y + 4, 553, y + 4, 0.6);
  drawText(`GRAND TOTAL:`, 360, y - 6, 'F2', 11);
  drawText(formatPdfMoney(invoice.totalAmount), 460, y - 6, 'F2', 11);
  y -= 22;
  drawText(`Received / Paid:`, 360, y, 'F1', 10);
  drawText(formatPdfMoney(invoice.paidAmount), 460, y, 'F1', 10);
  y -= 15;
  drawText(`Pending Balance:`, 360, y, 'F2', 10);
  drawText(formatPdfMoney(invoice.pendingAmount), 460, y, 'F2', 10);
  y -= 26;

  if (invoice.notes) {
    drawText(`Notes: ${invoice.notes.slice(0, 85)}`, 42, y, 'F1', 9);
    y -= 20;
  }

  drawLine(42, 72, 553, 72, 0.5);
  const creatorName = (invoice as { createdBy?: string }).createdBy || createdBy || 'Admin';
  drawText(`Created by: ${creatorName}`, 42, 58, 'F2', 8.5);
  drawText(
    'Non-GST Private Record | Independent Private Cash & Inventory Module',
    42,
    46,
    'F1',
    7.5
  );
  drawText('Authorized Signatory', 450, 58, 'F2', 8.5);

  const streamContent = commands.join('\n');

  // Construct minimal valid PDF 1.4 object table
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

export function downloadPrivateInvoicePdf(
  invoice: PrivateInvoice,
  settings: PrivateSettings,
  mode: 'INVOICE' | 'CHALLAN' = 'INVOICE',
  createdBy?: string
): void {
  const bytes = generatePrivateInvoicePdfBytes(invoice, settings, mode, createdBy);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const fileDocNo = (mode === 'CHALLAN' ? invoice.challanNumber : invoice.invoiceNumber).replace(
    /[^A-Za-z0-9_-]/g,
    '_'
  );
  a.href = url;
  a.download = `${fileDocNo}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
