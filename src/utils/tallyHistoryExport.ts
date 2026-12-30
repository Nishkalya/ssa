import { TallyChangeRecord } from '../types/tallyHistory';
import {
  displayChangedBy,
  formatAlertTimestamp,
  formatIndianCurrency,
} from './tallyHistoryEngine';

function escapeXmlCell(value: string | number): string {
  const raw = String(value ?? '');
  // Neutralize leading spreadsheet formula triggers to protect Excel users
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildSpreadsheetXml(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const safeSheet = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'History';
  const headerXml = `<Row>${headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXmlCell(h)}</Data></Cell>`
    )
    .join('')}</Row>`;

  const bodyXml = rows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const isNum = typeof cell === 'number' && Number.isFinite(cell);
            return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${
              isNum ? cell : escapeXmlCell(cell)
            }</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#115E38" ss:Pattern="Solid"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${escapeXmlCell(safeSheet)}">
    <Table>
      ${headerXml}
      ${bodyXml}
    </Table>
  </Worksheet>
</Workbook>`;
}

function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// EXCEL (.xls SpreadsheetML) EXPORTS
// ============================================================================

export function buildHistoryListExcelXml(records: TallyChangeRecord[]): string {
  const headers = [
    'Time',
    'Change Type',
    'Voucher Type',
    'Voucher No',
    'Voucher Date',
    'Party Name',
    'Changed By',
    'Alter ID',
    'Amount Before (INR)',
    'Amount After (INR)',
    'Amount Changed (INR)',
    'High Risk',
    'Risk Reasons',
    'Tags',
    'Summary',
  ];

  const rows = records.map((r) => [
    formatAlertTimestamp(r.timestamp),
    r.changeType,
    r.voucherType,
    r.voucherNumber,
    r.voucherDate,
    r.partyName,
    displayChangedBy(r.changedBy),
    r.alterId,
    r.amountBefore,
    r.amountAfter,
    r.amountChanged,
    r.isHighRisk ? 'YES' : 'NO',
    r.highRiskReasons.join('; '),
    r.tags.join(', '),
    r.shortSummary,
  ]);

  return buildSpreadsheetXml('Tally History Changes', headers, rows);
}

export function exportHistoryListToExcel(records: TallyChangeRecord[]): void {
  const xml = buildHistoryListExcelXml(records);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  triggerFileDownload(blob, `tally-history-changes-${new Date().toISOString().slice(0, 10)}.xls`);
}

export function buildSingleRecordExcelXml(
  record: TallyChangeRecord,
  timeline: TallyChangeRecord[]
): string {
  const headers = ['Section', 'Field / Item', 'Before', 'After', 'Change / Notes'];
  const rows: Array<Array<string | number>> = [
    ['Overview', 'Voucher / Record Type', '', record.voucherType, ''],
    ['Overview', 'Voucher Number', '', record.voucherNumber, ''],
    ['Overview', 'Voucher Date', '', record.voucherDate, ''],
    ['Overview', 'Party Name', '', record.partyName, ''],
    ['Overview', 'Change Type', '', record.changeType, record.isHighRisk ? `HIGH RISK: ${record.highRiskReasons.join('; ')}` : 'Normal'],
    ['Overview', 'Changed By', '', displayChangedBy(record.changedBy), `Alter ID ${record.alterId}`],
    ['Overview', 'Change Time', '', formatAlertTimestamp(record.timestamp), record.shortSummary],
  ];

  for (const d of record.diffs) {
    rows.push(['Comparison', d.field, d.before || '—', d.after || '—', d.changed ? 'CHANGED' : 'Unchanged']);
  }

  for (const s of record.stockImpact) {
    rows.push([
      'Stock Impact',
      s.itemName,
      `${s.qtyBefore} ${s.unit}`,
      `${s.qtyAfter} ${s.unit}`,
      `${s.stockChange > 0 ? '+' : ''}${s.stockChange} ${s.unit}`,
    ]);
  }

  if (record.partyImpact) {
    rows.push([
      'Party Impact',
      record.partyImpact.partyName,
      formatIndianCurrency(record.partyImpact.outstandingBefore),
      formatIndianCurrency(record.partyImpact.outstandingAfter),
      formatIndianCurrency(record.partyImpact.difference),
    ]);
  }

  for (const ver of timeline) {
    rows.push([
      'Timeline',
      `${ver.changeType} (Alter ID ${ver.alterId})`,
      formatAlertTimestamp(ver.timestamp),
      displayChangedBy(ver.changedBy),
      ver.shortSummary,
    ]);
  }

  return buildSpreadsheetXml(`Change ${record.voucherNumber}`, headers, rows);
}

export function exportSingleRecordToExcel(
  record: TallyChangeRecord,
  timeline: TallyChangeRecord[]
): void {
  const xml = buildSingleRecordExcelXml(record, timeline);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const safeNum = record.voucherNumber.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerFileDownload(blob, `tally-change-${safeNum}.xls`);
}

// ============================================================================
// PURE BINARY PDF 1.4 EXPORTS (MULTI-PAGE SAFE, ZERO EXTERNAL DEPS)
// ============================================================================

function escapePdfText(input: string): string {
  const ascii = String(input || '')
    .replace(/₹/g, 'Rs. ')
    .replace(/→/g, '->')
    .replace(/[—–]/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ');
  return ascii
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

interface PdfLineSpec {
  text: string;
  font?: 'F1' | 'F2' | 'F3';
  size?: number;
  indent?: number;
}

function buildMultiPagePdf(title: string, subtitle: string, lines: PdfLineSpec[]): Uint8Array {
  const pagesCommands: string[][] = [];
  let currentCmds: string[] = [];
  let y = 800;

  const startPage = (pageNum: number) => {
    currentCmds = [];
    currentCmds.push(`BT /F2 13 Tf 40 806 Td (${escapePdfText(title)}) Tj ET`);
    currentCmds.push(`BT /F1 8.5 Tf 40 792 Td (${escapePdfText(subtitle)}   |   Page ${pageNum}) Tj ET`);
    currentCmds.push(`0.6 w 40 784 m 555 784 l S`);
    y = 768;
  };

  startPage(1);

  for (const line of lines) {
    const size = line.size || 8.5;
    const font = line.font || 'F1';
    const x = 40 + (line.indent || 0);
    const step = size + 4.5;

    if (y < 48) {
      pagesCommands.push(currentCmds);
      startPage(pagesCommands.length + 1);
    }

    currentCmds.push(`BT /${font} ${size} Tf ${x} ${y} Td (${escapePdfText(line.text.slice(0, 110))}) Tj ET`);
    y -= step;
  }
  pagesCommands.push(currentCmds);

  // Assemble PDF objects: 1=Catalog, 2=Pages, 3..5=Fonts, then pairs of (Page, Content)
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  const firstPageObj = 6;
  for (let i = 0; i < pagesCommands.length; i++) {
    pageObjNums.push(firstPageObj + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  pagesCommands.forEach((cmds, idx) => {
    const pageObj = firstPageObj + idx * 2;
    const contentObj = pageObj + 1;
    const stream = cmds.join('\n');
    objects.push(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}

export function buildHistoryListPdfBytes(records: TallyChangeRecord[]): Uint8Array {
  const lines: PdfLineSpec[] = [];
  lines.push({
    text: `Total Records: ${records.length}   |   Generated: ${formatAlertTimestamp(new Date().toISOString())}`,
    font: 'F2',
    size: 9,
  });
  lines.push({ text: '', size: 6 });

  records.forEach((r, idx) => {
    const riskTag = r.isHighRisk ? ' [HIGH RISK]' : '';
    lines.push({
      text: `${idx + 1}. [${r.changeType}] ${r.voucherType} #${r.voucherNumber} | ${r.partyName}${riskTag}`,
      font: 'F2',
      size: 9,
    });
    lines.push({
      text: `Time: ${formatAlertTimestamp(r.timestamp)} | Date: ${r.voucherDate} | By: ${displayChangedBy(r.changedBy)} | AlterID: ${r.alterId}`,
      font: 'F1',
      size: 8,
      indent: 10,
    });
    lines.push({
      text: `Summary: ${r.shortSummary} | Amt Before: ${formatIndianCurrency(r.amountBefore)} | After: ${formatIndianCurrency(r.amountAfter)}`,
      font: 'F3',
      size: 7.5,
      indent: 10,
    });
    if (r.tags.length > 0 || r.highRiskReasons.length > 0) {
      lines.push({
        text: `Tags: ${r.tags.join(', ') || 'None'}${r.highRiskReasons.length > 0 ? ` | Risk: ${r.highRiskReasons.join('; ')}` : ''}`,
        font: 'F1',
        size: 7.5,
        indent: 10,
      });
    }
    lines.push({ text: '', size: 4 });
  });

  return buildMultiPagePdf(
    'Tally History & Changes Audit Report',
    'Shobhit Sales Agencies ERP',
    lines
  );
}

export function exportHistoryListToPdf(records: TallyChangeRecord[]): void {
  const bytes = buildHistoryListPdfBytes(records);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  triggerFileDownload(blob, `tally-history-changes-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function buildSingleRecordPdfBytes(
  record: TallyChangeRecord,
  timeline: TallyChangeRecord[]
): Uint8Array {
  const lines: PdfLineSpec[] = [
    {
      text: `${record.voucherType} #${record.voucherNumber}  —  ${record.changeType}${record.isHighRisk ? '  [HIGH RISK]' : ''}`,
      font: 'F2',
      size: 11,
    },
    { text: `Party: ${record.partyName}   |   Voucher Date: ${record.voucherDate}`, font: 'F1', size: 9 },
    {
      text: `Changed By: ${displayChangedBy(record.changedBy)}   |   Time: ${formatAlertTimestamp(record.timestamp)}   |   Alter ID: ${record.alterId}`,
      font: 'F1',
      size: 8.5,
    },
    { text: `Summary: ${record.shortSummary}`, font: 'F2', size: 8.5 },
    { text: '', size: 6 },
    { text: 'FIELD COMPARISON (Field | Before | After)', font: 'F2', size: 9.5 },
  ];

  for (const d of record.diffs) {
    lines.push({
      text: `${d.changed ? '* ' : '  '}${d.field}: ${d.before || '-'}  ->  ${d.after || '-'}`,
      font: d.changed ? 'F2' : 'F1',
      size: 8.5,
      indent: 8,
    });
  }

  if (record.stockImpact.length > 0) {
    lines.push({ text: '', size: 6 });
    lines.push({ text: 'STOCK IMPACT', font: 'F2', size: 9.5 });
    for (const s of record.stockImpact) {
      lines.push({
        text: `${s.itemName}: Before ${s.qtyBefore} ${s.unit} | After ${s.qtyAfter} ${s.unit} | Stock Change ${s.stockChange > 0 ? '+' : ''}${s.stockChange} ${s.unit}`,
        font: 'F3',
        size: 8,
        indent: 8,
      });
    }
  }

  if (record.partyImpact) {
    lines.push({ text: '', size: 6 });
    lines.push({ text: 'PARTY IMPACT', font: 'F2', size: 9.5 });
    lines.push({
      text: `${record.partyImpact.partyName}: Before ${formatIndianCurrency(record.partyImpact.outstandingBefore)} | After ${formatIndianCurrency(record.partyImpact.outstandingAfter)} | Diff ${formatIndianCurrency(record.partyImpact.difference)}`,
      font: 'F3',
      size: 8,
      indent: 8,
    });
  }

  lines.push({ text: '', size: 6 });
  lines.push({ text: `VERSION TIMELINE (${timeline.length} version(s))`, font: 'F2', size: 9.5 });
  for (const v of timeline) {
    lines.push({
      text: `${formatAlertTimestamp(v.timestamp)} | ${v.changeType} | By ${displayChangedBy(v.changedBy)} | ${v.shortSummary}`,
      font: 'F1',
      size: 8,
      indent: 8,
    });
  }

  return buildMultiPagePdf(
    `Tally Change Record: ${record.voucherType} #${record.voucherNumber}`,
    'Shobhit Sales Agencies ERP',
    lines
  );
}

export function exportSingleRecordToPdf(
  record: TallyChangeRecord,
  timeline: TallyChangeRecord[]
): void {
  const bytes = buildSingleRecordPdfBytes(record, timeline);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const safeNum = record.voucherNumber.replace(/[^A-Za-z0-9_-]/g, '_');
  triggerFileDownload(blob, `tally-change-${safeNum}.pdf`);
}
