import {
  TallyCostCenterItem,
  TallyDataFilterCriteria,
  TallyDataSnapshot,
  TallyDataTab,
  TallyLedgerItem,
  TallyOutstandingBillItem,
  TallyStockSummaryItem,
  TallySyncFrequency,
  TallyVoucherBreakdown,
} from '../types/tallyDataView';
import { normalizeIsoDate } from './paymentLedger';

export const TALLY_DATA_SNAPSHOT_STORAGE_KEY = 'ssa_tally_data_view_snapshot';
export const TALLY_DATA_SYNC_FREQ_STORAGE_KEY = 'ssa_tally_data_view_sync_freq';

export const SYNC_FREQUENCY_MS: Record<TallySyncFrequency, number | null> = {
  manual: null,
  '30s': 30_000,
  '60s': 60_000,
  '300s': 300_000,
};

export const EMPTY_VOUCHER_BREAKDOWN: TallyVoucherBreakdown = {
  totalVouchers: 0,
  purchase: 0,
  sales: 0,
  payment: 0,
  receipt: 0,
  debitNote: 0,
  creditNote: 0,
  journal: 0,
  other: 0,
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function extractXmlTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function extractXmlAttr(openTag: string, attrName: string): string {
  const re = new RegExp(`${attrName}="([^"]*)"`, 'i');
  const m = openTag.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function parseTallyNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseTallyDate(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  return normalizeIsoDate(trimmed);
}

function toTallyCompactDate(isoDate?: string): string {
  const clean = String(isoDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean.replace(/-/g, '');
  }
  return '';
}

function buildDateStaticVars(fromDate?: string, toDate?: string): string {
  const fromCompact = toTallyCompactDate(fromDate);
  const toCompact = toTallyCompactDate(toDate);
  let xml = '';
  if (fromCompact) xml += `\n        <SVFROMDATE>${fromCompact}</SVFROMDATE>`;
  if (toCompact) xml += `\n        <SVTODATE>${toCompact}</SVTODATE>`;
  return xml;
}

// ============================================================================
// TALLYPRIME XML COLLECTION EXPORT REQUEST BUILDERS (Port 9472)
// ============================================================================

export function buildTallyLedgersRequestXml(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPTallyLedgers</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${buildDateStaticVars(fromDate, toDate)}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPTallyLedgers" ISMODIFY="No">
            <TYPE>Ledger</TYPE>
            <FETCH>NAME, PARENT, PARTYGSTIN, OPENINGBALANCE, CLOSINGBALANCE, TDEBITTOTAL, TCREDITTOTAL, LASTVOUCHERDATE</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyOutstandingBillsRequestXml(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPTallyOutstandingBills</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${buildDateStaticVars(fromDate, toDate)}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPTallyOutstandingBills" ISMODIFY="No">
            <TYPE>Bill</TYPE>
            <FETCH>NAME, PARENT, BILLDATE, BILLCREDITPERIOD, DUEDATE, OPENINGBALANCE, CLOSINGBALANCE, VOUCHERTYPENAME</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyStockSummaryRequestXml(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPTallyStockSummary</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${buildDateStaticVars(fromDate, toDate)}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPTallyStockSummary" ISMODIFY="No">
            <TYPE>StockItem</TYPE>
            <FETCH>NAME, PARENT, BASEUNITS, OPENINGBALANCE, INWARDQTY, OUTWARDQTY, CLOSINGBALANCE, CLOSINGRATE, CLOSINGVALUE</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyCostCentersRequestXml(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPTallyCostCenters</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${buildDateStaticVars(fromDate, toDate)}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPTallyCostCenters" ISMODIFY="No">
            <TYPE>CostCentre</TYPE>
            <FETCH>NAME, CATEGORY, PARENT, CLOSINGBALANCE, OPENINGBALANCE, REVENUE, EXPENSE, VOUCHERCOUNT</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyVoucherStatsRequestXml(
  companyName: string,
  fromDate?: string,
  toDate?: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPTallyVoucherSummary</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>${buildDateStaticVars(fromDate, toDate)}
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPTallyVoucherSummary" ISMODIFY="No">
            <TYPE>Voucher</TYPE>
            <FETCH>DATE, VOUCHERTYPENAME, VOUCHERNUMBER</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

// ============================================================================
// TALLYPRIME XML PARSERS
// ============================================================================

export function parseTallyLedgersXml(xmlText: string): TallyLedgerItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<LEDGER\b([^>]*)>([\s\S]*?)<\/LEDGER>/gi;
  const results: TallyLedgerItem[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xmlText)) !== null) {
    idx += 1;
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const name = extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME');
    if (!name) continue;

    const parentGroup = extractXmlTag(block, 'PARENT') || 'Primary';
    const gstin = extractXmlTag(block, 'PARTYGSTIN') || undefined;
    const openingRaw = parseTallyNumber(extractXmlTag(block, 'OPENINGBALANCE'));
    const closingRaw = parseTallyNumber(extractXmlTag(block, 'CLOSINGBALANCE'));
    const debitRaw = Math.abs(parseTallyNumber(extractXmlTag(block, 'TDEBITTOTAL')));
    const creditRaw = Math.abs(parseTallyNumber(extractXmlTag(block, 'TCREDITTOTAL')));
    const lastActivityDate =
      parseTallyDate(extractXmlTag(block, 'LASTVOUCHERDATE')) || undefined;
    const voucherType = extractXmlTag(block, 'VOUCHERTYPENAME') || undefined;

    // In TallyPrime XML: negative values denote Debit (Dr), positive denote Credit (Cr)
    const balanceType: 'Dr' | 'Cr' = closingRaw < 0 ? 'Dr' : 'Cr';

    results.push({
      id: `ledger-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      parentGroup,
      gstin,
      openingBalance: round2(Math.abs(openingRaw)),
      debitTotal: round2(debitRaw),
      creditTotal: round2(creditRaw),
      closingBalance: round2(Math.abs(closingRaw)),
      balanceType,
      lastActivityDate,
      voucherType,
    });
  }

  return results;
}

export function parseTallyOutstandingBillsXml(
  xmlText: string,
  referenceDateIso: string = new Date().toISOString().slice(0, 10)
): TallyOutstandingBillItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<BILL\b([^>]*)>([\s\S]*?)<\/BILL>/gi;
  const results: TallyOutstandingBillItem[] = [];
  const refMs = Date.parse(`${referenceDateIso}T00:00:00Z`);
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xmlText)) !== null) {
    idx += 1;
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const billRef = extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME');
    if (!billRef) continue;

    const partyName = extractXmlTag(block, 'PARENT') || 'Unknown Party';
    const billDate = parseTallyDate(extractXmlTag(block, 'BILLDATE')) || referenceDateIso;
    const explicitDue = parseTallyDate(extractXmlTag(block, 'DUEDATE'));
    const creditDays = Math.max(0, Math.round(parseTallyNumber(extractXmlTag(block, 'BILLCREDITPERIOD'))));

    let dueDate = explicitDue || billDate;
    if (!explicitDue && creditDays > 0 && /^\d{4}-\d{2}-\d{2}$/.test(billDate)) {
      const dueMs = Date.parse(`${billDate}T00:00:00Z`) + creditDays * 86_400_000;
      dueDate = new Date(dueMs).toISOString().slice(0, 10);
    }

    const openingRaw = parseTallyNumber(extractXmlTag(block, 'OPENINGBALANCE'));
    const closingRaw = parseTallyNumber(extractXmlTag(block, 'CLOSINGBALANCE'));
    const pendingAmount = round2(Math.abs(closingRaw));
    if (pendingAmount === 0) continue;

    // Negative closing balance in Tally = Receivable (Dr); Positive = Payable (Cr)
    const billType: 'Receivable' | 'Payable' = closingRaw < 0 ? 'Receivable' : 'Payable';
    const rawVType = extractXmlTag(block, 'VOUCHERTYPENAME');
    const voucherType = rawVType || (billType === 'Receivable' ? 'Sales' : 'Purchase');

    const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
    const overdueDays =
      Number.isFinite(refMs) && Number.isFinite(dueMs) && refMs > dueMs
        ? Math.floor((refMs - dueMs) / 86_400_000)
        : 0;

    results.push({
      id: `bill-${idx}-${billRef}`,
      billRef,
      partyName,
      billType,
      voucherType,
      billDate,
      dueDate,
      overdueDays,
      openingAmount: round2(Math.abs(openingRaw) || pendingAmount),
      pendingAmount,
      status: overdueDays > 0 ? 'Overdue' : 'Current',
    });
  }

  return results;
}

export function parseTallyStockSummaryXml(xmlText: string): TallyStockSummaryItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<STOCKITEM\b([^>]*)>([\s\S]*?)<\/STOCKITEM>/gi;
  const results: TallyStockSummaryItem[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xmlText)) !== null) {
    idx += 1;
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const itemName = extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME');
    if (!itemName) continue;

    const itemGroup = extractXmlTag(block, 'PARENT') || 'Primary';
    const rawClosingQty = extractXmlTag(block, 'CLOSINGBALANCE');
    const unitMatch = rawClosingQty.match(/[A-Za-z]+$/);
    const unit = extractXmlTag(block, 'BASEUNITS') || (unitMatch ? unitMatch[0] : 'PCS');

    const openingQty = round2(parseTallyNumber(extractXmlTag(block, 'OPENINGBALANCE')));
    const inwardQty = round2(Math.abs(parseTallyNumber(extractXmlTag(block, 'INWARDQTY'))));
    const outwardQty = round2(Math.abs(parseTallyNumber(extractXmlTag(block, 'OUTWARDQTY'))));
    const closingQty = round2(parseTallyNumber(rawClosingQty));
    const closingRate = round2(Math.abs(parseTallyNumber(extractXmlTag(block, 'CLOSINGRATE'))));
    const rawVal = Math.abs(parseTallyNumber(extractXmlTag(block, 'CLOSINGVALUE')));
    const closingValue = round2(rawVal || Math.abs(closingQty) * closingRate);
    const lastUpdatedDate = parseTallyDate(extractXmlTag(block, 'LASTUPDATEDDATE')) || undefined;
    const voucherType = extractXmlTag(block, 'VOUCHERTYPENAME') || undefined;

    results.push({
      id: `stock-${idx}-${itemName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      itemName,
      itemGroup,
      unit,
      openingQty,
      inwardQty,
      outwardQty,
      closingQty,
      closingRate,
      closingValue,
      lastUpdatedDate,
      voucherType,
    });
  }

  return results;
}

export function parseTallyCostCentersXml(xmlText: string): TallyCostCenterItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<COSTCENTRE\b([^>]*)>([\s\S]*?)<\/COSTCENTRE>/gi;
  const results: TallyCostCenterItem[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(xmlText)) !== null) {
    idx += 1;
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const name = extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME');
    if (!name) continue;

    const category = extractXmlTag(block, 'CATEGORY') || 'Primary Cost Category';
    const parentCenter = extractXmlTag(block, 'PARENT') || 'Primary';
    const closingRaw = parseTallyNumber(extractXmlTag(block, 'CLOSINGBALANCE'));
    const revRaw = Math.abs(parseTallyNumber(extractXmlTag(block, 'REVENUE')));
    const expRaw = Math.abs(parseTallyNumber(extractXmlTag(block, 'EXPENSE')));

    const allocatedRevenue = round2(revRaw || (closingRaw > 0 ? closingRaw : 0));
    const allocatedExpense = round2(expRaw || (closingRaw < 0 ? Math.abs(closingRaw) : 0));
    const netMargin = round2(allocatedRevenue - allocatedExpense);
    const voucherCount = Math.max(
      0,
      Math.round(parseTallyNumber(extractXmlTag(block, 'VOUCHERCOUNT')))
    );
    const lastVoucherDate = parseTallyDate(extractXmlTag(block, 'LASTVOUCHERDATE')) || undefined;
    const voucherType = extractXmlTag(block, 'VOUCHERTYPENAME') || undefined;

    results.push({
      id: `cc-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name,
      category,
      parentCenter,
      allocatedRevenue,
      allocatedExpense,
      netMargin,
      voucherCount,
      lastVoucherDate,
      voucherType,
    });
  }

  return results;
}

export function parseTallyVoucherStatsXml(xmlText: string): TallyVoucherBreakdown {
  const stats: TallyVoucherBreakdown = { ...EMPTY_VOUCHER_BREAKDOWN };
  if (!xmlText || typeof xmlText !== 'string') return stats;

  const voucherRegex = /<VOUCHER\b[^>]*>([\s\S]*?)<\/VOUCHER>/gi;
  let match: RegExpExecArray | null;
  while ((match = voucherRegex.exec(xmlText)) !== null) {
    const block = match[1] || '';
    const rawType = extractXmlTag(block, 'VOUCHERTYPENAME').toLowerCase();
    stats.totalVouchers += 1;
    if (rawType.includes('purchase')) stats.purchase += 1;
    else if (rawType.includes('sale')) stats.sales += 1;
    else if (rawType.includes('payment')) stats.payment += 1;
    else if (rawType.includes('receipt')) stats.receipt += 1;
    else if (rawType.includes('debit')) stats.debitNote += 1;
    else if (rawType.includes('credit')) stats.creditNote += 1;
    else if (rawType.includes('journal')) stats.journal += 1;
    else stats.other += 1;
  }

  return stats;
}

// ============================================================================
// SEARCH, DATE RANGE & VOUCHER TYPE FILTERING
// ============================================================================

function matchesDateRange(itemDate: string | undefined, fromDate: string, toDate: string): boolean {
  if (!fromDate && !toDate) return true;
  if (!itemDate) return true; // Master records without voucher dates stay visible unless dated
  if (fromDate && itemDate < fromDate) return false;
  if (toDate && itemDate > toDate) return false;
  return true;
}

function matchesVoucherType(
  itemVoucherType: string | undefined,
  filterType: TallyDataFilterCriteria['voucherType']
): boolean {
  if (filterType === 'ALL') return true;
  if (!itemVoucherType) return false;
  return itemVoucherType.toLowerCase().includes(filterType.toLowerCase());
}

export function filterTallyLedgers(
  items: TallyLedgerItem[],
  criteria: TallyDataFilterCriteria
): TallyLedgerItem[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (!matchesDateRange(item.lastActivityDate, criteria.fromDate, criteria.toDate)) return false;
    if (!matchesVoucherType(item.voucherType, criteria.voucherType)) return false;
    if (q) {
      const hay = `${item.name} ${item.parentGroup} ${item.gstin || ''} ${item.balanceType}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterTallyOutstandingBills(
  items: TallyOutstandingBillItem[],
  criteria: TallyDataFilterCriteria
): TallyOutstandingBillItem[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (!matchesDateRange(item.billDate, criteria.fromDate, criteria.toDate)) return false;
    if (!matchesVoucherType(item.voucherType, criteria.voucherType)) return false;
    if (q) {
      const hay = `${item.billRef} ${item.partyName} ${item.billType} ${item.voucherType} ${item.status}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterTallyStockSummary(
  items: TallyStockSummaryItem[],
  criteria: TallyDataFilterCriteria
): TallyStockSummaryItem[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (!matchesDateRange(item.lastUpdatedDate, criteria.fromDate, criteria.toDate)) return false;
    if (!matchesVoucherType(item.voucherType, criteria.voucherType)) return false;
    if (q) {
      const hay = `${item.itemName} ${item.itemGroup} ${item.unit}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterTallyCostCenters(
  items: TallyCostCenterItem[],
  criteria: TallyDataFilterCriteria
): TallyCostCenterItem[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (!matchesDateRange(item.lastVoucherDate, criteria.fromDate, criteria.toDate)) return false;
    if (!matchesVoucherType(item.voucherType, criteria.voucherType)) return false;
    if (q) {
      const hay = `${item.name} ${item.category} ${item.parentCenter}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function escapeCsvCell(val: string | number | undefined): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportTallyTabToCsv(
  tab: TallyDataTab,
  data: {
    ledgers: TallyLedgerItem[];
    outstandingBills: TallyOutstandingBillItem[];
    stockSummary: TallyStockSummaryItem[];
    costCenters: TallyCostCenterItem[];
  }
): string {
  if (tab === 'ledgers') {
    const header = [
      'Ledger Name',
      'Parent Group',
      'GSTIN',
      'Opening Balance',
      'Total Debit',
      'Total Credit',
      'Closing Balance',
      'Dr/Cr',
    ];
    const rows = data.ledgers.map((r) =>
      [
        r.name,
        r.parentGroup,
        r.gstin || '',
        r.openingBalance,
        r.debitTotal,
        r.creditTotal,
        r.closingBalance,
        r.balanceType,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  if (tab === 'outstanding-bills') {
    const header = [
      'Bill Ref',
      'Party Name',
      'Type',
      'Voucher Type',
      'Bill Date',
      'Due Date',
      'Overdue Days',
      'Opening Amount',
      'Pending Amount',
      'Status',
    ];
    const rows = data.outstandingBills.map((r) =>
      [
        r.billRef,
        r.partyName,
        r.billType,
        r.voucherType,
        r.billDate,
        r.dueDate,
        r.overdueDays,
        r.openingAmount,
        r.pendingAmount,
        r.status,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  if (tab === 'stock-summary') {
    const header = [
      'Stock Item',
      'Group',
      'Unit',
      'Opening Qty',
      'Inward Qty',
      'Outward Qty',
      'Closing Qty',
      'Rate',
      'Closing Value',
    ];
    const rows = data.stockSummary.map((r) =>
      [
        r.itemName,
        r.itemGroup,
        r.unit,
        r.openingQty,
        r.inwardQty,
        r.outwardQty,
        r.closingQty,
        r.closingRate,
        r.closingValue,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  const header = [
    'Cost Center',
    'Category',
    'Parent',
    'Revenue',
    'Expense',
    'Net Margin',
    'Vouchers',
  ];
  const rows = data.costCenters.map((r) =>
    [
      r.name,
      r.category,
      r.parentCenter,
      r.allocatedRevenue,
      r.allocatedExpense,
      r.netMargin,
      r.voucherCount,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export function createEmptyTallyDataSnapshot(params?: {
  companyName?: string;
  serverName?: string;
  serverUrl?: string;
}): TallyDataSnapshot {
  return {
    companyName: params?.companyName || 'Shobhit Enterprises',
    serverName: params?.serverName || 'WIN-1RM12NA6Q6E',
    serverUrl: params?.serverUrl || 'http://103.49.124.156:9472',
    fetchedAt: '',
    latencyMs: 0,
    connectivity: 'offline',
    voucherStats: { ...EMPTY_VOUCHER_BREAKDOWN },
    ledgers: [],
    outstandingBills: [],
    stockSummary: [],
    costCenters: [],
    partialWarnings: [],
  };
}

export type LiveSystemConnectivityState =
  | 'checking'
  | 'syncing'
  | 'online'
  | 'degraded'
  | 'offline'
  | 'standby';

export interface SystemConnectivityDisplay {
  state: LiveSystemConnectivityState;
  label: string;
  latencyLabel: string;
  isReachable: boolean;
}

/**
 * Pure presentation resolver for the Tally Data View "System Connectivity" card.
 * Prevents stale cached "Online" badges or misleading raw timeout durations (e.g. "8001 ms")
 * from appearing as healthy ping latency when TallyPrime is offline.
 */
export function resolveSystemConnectivityDisplay(params: {
  isSyncing: boolean;
  isCheckingLink: boolean;
  liveStatus: 'checking' | 'online' | 'degraded' | 'offline' | 'standby';
  liveLatencyMs: number | null;
  diagnosticCode?: string | null;
  timeoutSec?: number;
}): SystemConnectivityDisplay {
  const {
    isSyncing,
    isCheckingLink,
    liveStatus,
    liveLatencyMs,
    diagnosticCode,
    timeoutSec = 8,
  } = params;

  if (isSyncing) {
    return {
      state: 'syncing',
      label: 'Syncing...',
      latencyLabel:
        liveLatencyMs && liveLatencyMs > 0 && liveStatus === 'online'
          ? `${Math.round(liveLatencyMs)} ms`
          : '…',
      isReachable: liveStatus === 'online' || liveStatus === 'degraded',
    };
  }

  if (isCheckingLink || liveStatus === 'checking') {
    return {
      state: 'checking',
      label: 'Checking...',
      latencyLabel: '…',
      isReachable: false,
    };
  }

  if (liveStatus === 'online') {
    return {
      state: 'online',
      label: 'Online',
      latencyLabel:
        liveLatencyMs && liveLatencyMs > 0 ? `${Math.round(liveLatencyMs)} ms` : 'Connected',
      isReachable: true,
    };
  }

  if (liveStatus === 'degraded') {
    if (diagnosticCode === 'TALLY_MODAL_BLOCKED') {
      return {
        state: 'degraded',
        label: 'Modal Blocked',
        latencyLabel:
          liveLatencyMs && liveLatencyMs > 0 ? `${Math.round(liveLatencyMs)} ms · Lock` : 'Popup lock',
        isReachable: true,
      };
    }
    if (diagnosticCode === 'TALLY_COMPANY_NOT_LOADED') {
      return {
        state: 'degraded',
        label: 'Company Closed',
        latencyLabel:
          liveLatencyMs && liveLatencyMs > 0 ? `${Math.round(liveLatencyMs)} ms` : 'No company',
        isReachable: true,
      };
    }
    return {
      state: 'degraded',
      label: 'Degraded',
      latencyLabel:
        liveLatencyMs && liveLatencyMs > 0 ? `${Math.round(liveLatencyMs)} ms` : 'Partial',
      isReachable: true,
    };
  }

  if (liveStatus === 'offline') {
    if (diagnosticCode === 'TALLY_MODAL_BLOCKED') {
      return {
        state: 'degraded',
        label: 'Modal Blocked',
        latencyLabel: 'Popup lock',
        isReachable: true,
      };
    }
    if (diagnosticCode === 'TALLY_COMPANY_NOT_LOADED') {
      return {
        state: 'degraded',
        label: 'Company Closed',
        latencyLabel: 'No company',
        isReachable: true,
      };
    }
    let latencyLabel = 'Unreachable';
    if (diagnosticCode === 'TALLY_TIMEOUT' || diagnosticCode === 'TIMEOUT') {
      latencyLabel = `Timeout (${timeoutSec}s)`;
    } else if (diagnosticCode === 'TALLY_EMPTY_RESPONSE') {
      latencyLabel = 'Empty reply';
    } else if (diagnosticCode === 'TALLY_CONN_REFUSED') {
      latencyLabel = 'Port closed';
    }
    return {
      state: 'offline',
      label: 'Offline',
      latencyLabel,
      isReachable: false,
    };
  }

  return {
    state: 'standby',
    label: 'Standby',
    latencyLabel: '—',
    isReachable: false,
  };
}

