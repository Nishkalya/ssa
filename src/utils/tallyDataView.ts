import {
  TallyCostCenterItem,
  TallyDataFilterCriteria,
  TallyDataModuleDefinition,
  TallyDataSnapshot,
  TallyDataTab,
  TallyDayBookVoucherItem,
  TallyGodownStockRow,
  TallyGstReportRow,
  TallyLedgerItem,
  TallyOutstandingBillItem,
  TallyStockSummaryItem,
  TallySyncFrequency,
  TallyTrialBalanceRow,
  TallyVoucherBreakdown,
  TallyVoucherInventoryEntry,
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

/**
 * Extensible registry of Tally Data View modules.
 * Add a new Tally report by registering an entry here and mapping its table view.
 */
export const TALLY_DATA_MODULES: TallyDataModuleDefinition[] = [
  {
    id: 'ledgers',
    label: 'Ledgers',
    shortLabel: 'Ledgers',
    description: 'Party & account ledgers, balances, and statements',
    shortcutKey: '1',
    group: 'core',
  },
  {
    id: 'outstanding-bills',
    label: 'Outstanding Bills',
    shortLabel: 'Bills',
    description: 'Receivables, payables, due dates, and aging',
    shortcutKey: '2',
    group: 'core',
  },
  {
    id: 'stock-summary',
    label: 'Stock Summary',
    shortLabel: 'Stock',
    description: 'Item-wise stock quantities, rates, and valuations',
    shortcutKey: '3',
    group: 'core',
  },
  {
    id: 'cost-centers',
    label: 'Cost Centres',
    shortLabel: 'Cost Centres',
    description: 'Cost centre revenue, expense, and margin allocations',
    shortcutKey: '4',
    group: 'core',
  },
  {
    id: 'day-book',
    label: 'Vouchers / Day Book',
    shortLabel: 'Day Book',
    description: 'Daily sales, purchase, receipt, payment, and journal entries',
    shortcutKey: '5',
    group: 'reports',
  },
  {
    id: 'trial-balance',
    label: 'Trial Balance',
    shortLabel: 'Trial Balance',
    description: 'Group-wise opening, period Dr/Cr, and closing balances',
    shortcutKey: '6',
    group: 'reports',
  },
  {
    id: 'godown-stock',
    label: 'Godown Stock',
    shortLabel: 'Godowns',
    description: 'Location and warehouse-wise closing stock balances',
    shortcutKey: '7',
    group: 'reports',
  },
  {
    id: 'gst-reports',
    label: 'Tax / GST Reports',
    shortLabel: 'GST Reports',
    description: 'CGST, SGST, IGST duties & GSTIN-registered party ledgers',
    shortcutKey: '8',
    group: 'reports',
  },
  {
    id: 'history-changes',
    label: 'History / Changes',
    shortLabel: 'History',
    description: 'Tally change audit log, before/after diffs, stock & party impact, and email alerts',
    shortcutKey: '9',
    group: 'reports',
  },
  {
    id: 'dashboard',
    label: 'आज का हिसाब',
    shortLabel: 'आज का हिसाब',
    description: 'Aaj Ka Hisab — Today at a Glance (बिक्री, खरीद, पैसा आया, पैसा गया)',
    shortcutKey: '0',
    group: 'reports',
  },
];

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

const MONTH_NAME_TO_NUM: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function expandYear(rawYear: string): string {
  const y = rawYear.trim();
  if (y.length === 4) return y;
  if (y.length === 2) {
    const n = parseInt(y, 10);
    return String(n >= 70 ? 1900 + n : 2000 + n);
  }
  return y;
}

function formatValidatedIso(yearStr: string, monthNum: number, dayNum: number): string {
  const y = parseInt(yearStr, 10);
  if (!Number.isFinite(y) || y < 1900 || y > 2200) return '';
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return '';
  const dt = new Date(Date.UTC(y, monthNum - 1, dayNum));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== monthNum - 1 ||
    dt.getUTCDate() !== dayNum
  ) {
    return '';
  }
  return `${String(y).padStart(4, '0')}-${String(monthNum).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
}

/**
 * Normalizes any Tally or ERP date string to YYYY-MM-DD without UTC off-by-one shifts.
 * Supports YYYYMMDD, YYYY-MM-DD, ISO timestamps (converted to Asia/Kolkata if zoned),
 * YYYY/MM/DD, DD-MMM-YYYY, DD-MMM-YY, MMM DD, YYYY, DD/MM/YYYY, and DD-MM-YYYY.
 * Returns '' if empty or unparseable.
 */
export function normalizeTallyDateToIso(raw?: string | number | null): string {
  if (raw === undefined || raw === null) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  // YYYYMMDD (e.g. 20261231)
  if (/^\d{8}$/.test(trimmed)) {
    return formatValidatedIso(
      trimmed.slice(0, 4),
      parseInt(trimmed.slice(4, 6), 10),
      parseInt(trimmed.slice(6, 8), 10)
    );
  }

  // Exact YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s](.*))?$/);
  if (isoMatch) {
    const rest = (isoMatch[4] || '').trim();
    // If timestamp carries explicit timezone offset (Z or +hh:mm / -hh:mm), convert into Asia/Kolkata date
    if (rest && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rest)) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        try {
          return new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(parsed);
        } catch {
          // fall through to literal date part
        }
      }
    }
    return formatValidatedIso(isoMatch[1], parseInt(isoMatch[2], 10), parseInt(isoMatch[3], 10));
  }

  // DD-MMM-YYYY, DD MMM YYYY, DD-MMM-YY (e.g. 31-Dec-2026, 5 Jan 26)
  const dMonY = trimmed.match(/^(\d{1,2})[\s\-/.]([A-Za-z]+)[\s\-/.](\d{2,4})$/);
  if (dMonY) {
    const mon = MONTH_NAME_TO_NUM[dMonY[2].toLowerCase()];
    if (mon) {
      return formatValidatedIso(expandYear(dMonY[3]), parseInt(mon, 10), parseInt(dMonY[1], 10));
    }
  }

  // MMM DD, YYYY (e.g. Dec 31, 2026)
  const monDY = trimmed.match(/^([A-Za-z]+)[\s\-/.]+(\d{1,2}),?[\s\-/.]+(\d{2,4})$/);
  if (monDY) {
    const mon = MONTH_NAME_TO_NUM[monDY[1].toLowerCase()];
    if (mon) {
      return formatValidatedIso(expandYear(monDY[3]), parseInt(mon, 10), parseInt(monDY[2], 10));
    }
  }

  // DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (Indian order default)
  const dmy = trimmed.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmy) {
    let day = parseInt(dmy[1], 10);
    let month = parseInt(dmy[2], 10);
    if (month > 12 && day <= 12) {
      const tmp = day;
      day = month;
      month = tmp;
    }
    return formatValidatedIso(expandYear(dmy[3]), month, day);
  }

  // Last resort: check native Date.parse formatted in Asia/Kolkata (never toISOString!)
  const fallbackParsed = Date.parse(trimmed);
  if (!Number.isNaN(fallbackParsed)) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(fallbackParsed));
    } catch {
      return normalizeIsoDate(trimmed);
    }
  }

  return '';
}

function parseTallyDate(raw: string): string {
  return normalizeTallyDateToIso(raw);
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
            <FETCH>GUID, NAME, PARENT, PARTYGSTIN, LEDGERPHONE, LEDGERMOBILE, EMAIL, ADDRESS.LIST, OPENINGBALANCE, CLOSINGBALANCE, TDEBITTOTAL, TCREDITTOTAL, LASTVOUCHERDATE</FETCH>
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
            <FETCH>GUID, NAME, PARENT, BASEUNITS, GODOWNNAME, OPENINGBALANCE, INWARDQTY, OUTWARDQTY, CLOSINGBALANCE, CLOSINGRATE, CLOSINGVALUE</FETCH>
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
            <FETCH>DATE, VOUCHERTYPENAME, VOUCHERNUMBER, PARTYLEDGERNAME, AMOUNT, NARRATION, REFERENCE, ISCANCELLED, ENTEREDBY, ALTEREDBY, AUDITLIST.LIST, ALLINVENTORYENTRIES.LIST.STOCKITEMNAME, ALLINVENTORYENTRIES.LIST.ACTUALQTY, ALLINVENTORYENTRIES.LIST.BILLEDQTY, ALLINVENTORYENTRIES.LIST.RATE, ALLINVENTORYENTRIES.LIST.AMOUNT, INVENTORYENTRIES.LIST.STOCKITEMNAME, INVENTORYENTRIES.LIST.ACTUALQTY, INVENTORYENTRIES.LIST.BILLEDQTY, INVENTORYENTRIES.LIST.RATE, INVENTORYENTRIES.LIST.AMOUNT</FETCH>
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

    const tallyGuid = extractXmlTag(block, 'GUID') || undefined;
    const parentGroup = extractXmlTag(block, 'PARENT') || 'Primary';
    const gstin = extractXmlTag(block, 'PARTYGSTIN') || undefined;
    const phone =
      extractXmlTag(block, 'LEDGERMOBILE') ||
      extractXmlTag(block, 'LEDGERPHONE') ||
      undefined;
    const email = extractXmlTag(block, 'EMAIL') || undefined;
    const addressMatches = block.match(/<ADDRESS(?:\s[^>]*)?>([\s\S]*?)<\/ADDRESS>/gi) || [];
    const addressLines = addressMatches
      .map((line) => decodeXmlEntities(line.replace(/<[^>]+>/g, '').trim()))
      .filter(Boolean);
    const address = addressLines.length > 0 ? addressLines.join(', ') : undefined;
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
      tallyGuid,
      name,
      parentGroup,
      gstin,
      phone,
      email,
      address,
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

    const tallyGuid = extractXmlTag(block, 'GUID') || undefined;
    const itemGroup = extractXmlTag(block, 'PARENT') || 'Primary';
    const godown = extractXmlTag(block, 'GODOWNNAME') || 'Main Location';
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
      tallyGuid,
      itemName,
      itemGroup,
      godown,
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

function parseTallyInventoryEntries(block: string): TallyVoucherInventoryEntry[] {
  const entryRegex =
    /<(?:ALLINVENTORYENTRIES\.LIST|INVENTORYENTRIES\.LIST|INVENTORYENTRIESIN\.LIST|INVENTORYENTRIESOUT\.LIST)\b[^>]*>([\s\S]*?)<\/(?:ALLINVENTORYENTRIES\.LIST|INVENTORYENTRIES\.LIST|INVENTORYENTRIESIN\.LIST|INVENTORYENTRIESOUT\.LIST)>/gi;
  const entries: TallyVoucherInventoryEntry[] = [];
  let entryMatch: RegExpExecArray | null;
  while ((entryMatch = entryRegex.exec(block)) !== null) {
    const entryBlock = entryMatch[1] || '';
    const itemName = extractXmlTag(entryBlock, 'STOCKITEMNAME').trim();
    if (!itemName) continue;
    const rawQty =
      extractXmlTag(entryBlock, 'ACTUALQTY') ||
      extractXmlTag(entryBlock, 'BILLEDQTY') ||
      '';
    const qty = Math.abs(parseTallyNumber(rawQty));
    const unitMatch = rawQty.trim().match(/[A-Za-z]+(?:\.[A-Za-z]+)?$/);
    const unit = unitMatch ? unitMatch[0] : undefined;
    const rawRate = extractXmlTag(entryBlock, 'RATE');
    const rate = rawRate ? Math.abs(parseTallyNumber(rawRate)) : undefined;
    const rawAmt = extractXmlTag(entryBlock, 'AMOUNT');
    const amount = rawAmt ? Math.abs(parseTallyNumber(rawAmt)) : undefined;
    if (qty > 0 || (amount && amount > 0)) {
      entries.push({
        itemName,
        quantity: round2(qty),
        ...(unit ? { unit } : {}),
        ...(rate !== undefined && rate > 0 ? { rate: round2(rate) } : {}),
        ...(amount !== undefined && amount > 0 ? { amount: round2(amount) } : {}),
      });
    }
  }
  return entries;
}

export function parseTallyDayBookVouchersXml(xmlText: string): TallyDayBookVoucherItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const voucherRegex = /<VOUCHER\b([^>]*)>([\s\S]*?)<\/VOUCHER>/gi;
  const results: TallyDayBookVoucherItem[] = [];
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = voucherRegex.exec(xmlText)) !== null) {
    idx += 1;
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const voucherType =
      extractXmlTag(block, 'VOUCHERTYPENAME') ||
      extractXmlAttr(openAttrs, 'VCHTYPE') ||
      'Journal';
    const voucherNumber =
      extractXmlTag(block, 'VOUCHERNUMBER') ||
      extractXmlTag(block, 'REFERENCE') ||
      `VCH-${idx}`;
    const date = parseTallyDate(extractXmlTag(block, 'DATE')) || '';
    const partyName = extractXmlTag(block, 'PARTYLEDGERNAME') || 'General Ledger Entry';
    const reference = extractXmlTag(block, 'REFERENCE') || undefined;
    const narration = extractXmlTag(block, 'NARRATION') || undefined;
    const isCancelled = /^(yes|true|1)$/i.test(extractXmlTag(block, 'ISCANCELLED'));

    let amount = Math.abs(parseTallyNumber(extractXmlTag(block, 'AMOUNT')));
    if (amount === 0) {
      // Fallback to first non-zero ledger entry amount if header AMOUNT is absent
      const amountMatches = block.match(/<AMOUNT[^>]*>([^<]+)<\/AMOUNT>/gi) || [];
      for (const m of amountMatches) {
        const inner = m.replace(/<[^>]+>/g, '');
        const parsed = Math.abs(parseTallyNumber(inner));
        if (parsed > 0) {
          amount = parsed;
          break;
        }
      }
    }

    const inventoryEntries = parseTallyInventoryEntries(block);

    // Optional creator/user metadata from TallyPrime Edit Log or voucher header
    let enteredBy = '';
    let voucherTime = '';
    const auditMatches = block.match(/<AUDITLIST\.LIST\b[\s\S]*?<\/AUDITLIST\.LIST>/gi) || [];
    if (auditMatches.length > 0) {
      const latestAudit = auditMatches[auditMatches.length - 1];
      enteredBy =
        extractXmlTag(latestAudit, 'ENTEREDBY') ||
        extractXmlTag(latestAudit, 'USERNAME') ||
        extractXmlTag(latestAudit, 'ALTEREDBY') ||
        '';
      voucherTime =
        extractXmlTag(latestAudit, 'TIME') ||
        extractXmlTag(latestAudit, 'AUDITTIME') ||
        '';
    }
    if (!enteredBy) {
      enteredBy =
        extractXmlTag(block, 'ENTEREDBY') ||
        extractXmlTag(block, 'ALTEREDBY') ||
        extractXmlTag(block, 'USERNAME') ||
        '';
    }
    if (!voucherTime) {
      voucherTime =
        extractXmlTag(block, 'VOUCHERTIME') ||
        extractXmlTag(block, 'ENTRYTIME') ||
        '';
    }
    const cleanEnteredBy = enteredBy.trim() || undefined;
    const cleanVoucherTime = voucherTime.trim() || undefined;

    results.push({
      id: `vch-${idx}-${voucherNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      date,
      voucherNumber,
      voucherType,
      partyName,
      reference,
      narration,
      amount: round2(amount),
      isCancelled,
      ...(cleanEnteredBy ? { enteredBy: cleanEnteredBy } : {}),
      ...(cleanVoucherTime ? { voucherTime: cleanVoucherTime } : {}),
      ...(inventoryEntries.length > 0 ? { inventoryEntries } : {}),
    });
  }

  return results.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/**
 * Merges an incoming Tally snapshot with the previous good saved snapshot so that
 * empty arrays from transient/partial responses never wipe out last good saved data.
 */
export function mergePreservingLastGoodSnapshot(
  prev: TallyDataSnapshot,
  incoming: TallyDataSnapshot
): TallyDataSnapshot {
  const prevVouchers = Array.isArray(prev.vouchers) ? prev.vouchers : [];
  const nextVouchers = Array.isArray(incoming.vouchers) ? incoming.vouchers : [];
  const keepPrevVouchers = nextVouchers.length === 0 && prevVouchers.length > 0;

  const keepPrevLedgers = incoming.ledgers.length === 0 && prev.ledgers.length > 0;
  const keepPrevBills = incoming.outstandingBills.length === 0 && prev.outstandingBills.length > 0;
  const keepPrevStock = incoming.stockSummary.length === 0 && prev.stockSummary.length > 0;
  const keepPrevCost = incoming.costCenters.length === 0 && prev.costCenters.length > 0;

  const mergedVouchers = keepPrevVouchers ? prevVouchers : nextVouchers;
  const hasAnyIncomingData =
    nextVouchers.length > 0 ||
    incoming.ledgers.length > 0 ||
    incoming.outstandingBills.length > 0 ||
    incoming.stockSummary.length > 0 ||
    incoming.costCenters.length > 0;

  return {
    ...incoming,
    companyName: incoming.companyName || prev.companyName,
    serverName: incoming.serverName || prev.serverName,
    serverUrl: incoming.serverUrl || prev.serverUrl,
    fetchedAt: hasAnyIncomingData ? incoming.fetchedAt : prev.fetchedAt || incoming.fetchedAt,
    ledgers: keepPrevLedgers ? prev.ledgers : incoming.ledgers,
    outstandingBills: keepPrevBills ? prev.outstandingBills : incoming.outstandingBills,
    stockSummary: keepPrevStock ? prev.stockSummary : incoming.stockSummary,
    costCenters: keepPrevCost ? prev.costCenters : incoming.costCenters,
    vouchers: mergedVouchers,
    voucherStats:
      keepPrevVouchers && prev.voucherStats.totalVouchers > 0
        ? prev.voucherStats
        : incoming.voucherStats,
  };
}

export function getBillAgingBucket(overdueDays: number): 'Current' | '1-30d' | '31-60d' | '61-90d' | '90+d' {
  if (overdueDays <= 0) return 'Current';
  if (overdueDays <= 30) return '1-30d';
  if (overdueDays <= 60) return '31-60d';
  if (overdueDays <= 90) return '61-90d';
  return '90+d';
}

export function deriveTrialBalanceRows(ledgers: TallyLedgerItem[]): TallyTrialBalanceRow[] {
  const byGroup = new Map<string, TallyTrialBalanceRow>();
  for (const ledger of ledgers) {
    const groupName = ledger.parentGroup || 'Primary';
    const existing = byGroup.get(groupName) || {
      id: `tb-${groupName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      groupName,
      ledgerCount: 0,
      openingDebit: 0,
      openingCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDebit: 0,
      closingCredit: 0,
    };

    existing.ledgerCount += 1;
    if (ledger.balanceType === 'Dr') {
      existing.openingDebit = round2(existing.openingDebit + ledger.openingBalance);
      existing.closingDebit = round2(existing.closingDebit + ledger.closingBalance);
    } else {
      existing.openingCredit = round2(existing.openingCredit + ledger.openingBalance);
      existing.closingCredit = round2(existing.closingCredit + ledger.closingBalance);
    }
    existing.periodDebit = round2(existing.periodDebit + ledger.debitTotal);
    existing.periodCredit = round2(existing.periodCredit + ledger.creditTotal);

    byGroup.set(groupName, existing);
  }

  return Array.from(byGroup.values()).sort((a, b) => a.groupName.localeCompare(b.groupName));
}

export function deriveGodownStockRows(stockSummary: TallyStockSummaryItem[]): TallyGodownStockRow[] {
  return stockSummary
    .map((item) => ({
      id: `gd-${item.id}`,
      godownName: (item.godown || 'Main Location').trim() || 'Main Location',
      itemName: item.itemName,
      itemGroup: item.itemGroup,
      unit: item.unit,
      closingQty: item.closingQty,
      closingRate: item.closingRate,
      closingValue: item.closingValue,
      lastUpdatedDate: item.lastUpdatedDate,
    }))
    .sort((a, b) => a.godownName.localeCompare(b.godownName) || a.itemName.localeCompare(b.itemName));
}

export function deriveGstReportRows(ledgers: TallyLedgerItem[]): TallyGstReportRow[] {
  const rows: TallyGstReportRow[] = [];
  for (const ledger of ledgers) {
    const groupLc = (ledger.parentGroup || '').toLowerCase();
    const nameLc = (ledger.name || '').toLowerCase();
    const isTaxLedger =
      groupLc.includes('duties') ||
      groupLc.includes('tax') ||
      /\b(cgst|sgst|igst|utgst|gst|cess|tds|tcs|vat)\b/i.test(nameLc);
    const hasGstin = Boolean(ledger.gstin && ledger.gstin.trim().length > 0);

    if (!isTaxLedger && !hasGstin) continue;

    let taxHead = 'GSTIN Party';
    if (isTaxLedger) {
      if (/\bcgst\b/i.test(nameLc)) taxHead = 'CGST';
      else if (/\bsgst\b/i.test(nameLc)) taxHead = 'SGST';
      else if (/\bigst\b/i.test(nameLc)) taxHead = 'IGST';
      else if (/\bcess\b/i.test(nameLc)) taxHead = 'GST Cess';
      else if (/\b(tds|tcs)\b/i.test(nameLc)) taxHead = 'TDS / TCS';
      else taxHead = 'Duties & Taxes';
    }

    rows.push({
      id: `gst-${ledger.id}`,
      name: ledger.name,
      category: isTaxLedger ? 'Tax Ledger' : 'GSTIN Party',
      taxHead,
      gstin: ledger.gstin,
      parentGroup: ledger.parentGroup,
      debitTotal: ledger.debitTotal,
      creditTotal: ledger.creditTotal,
      netBalance: ledger.closingBalance,
      balanceType: ledger.balanceType,
      lastActivityDate: ledger.lastActivityDate,
    });
  }

  return rows.sort((a, b) => {
    if (a.category !== b.category) return a.category === 'Tax Ledger' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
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

export function filterTallyDayBookVouchers(
  items: TallyDayBookVoucherItem[],
  criteria: TallyDataFilterCriteria
): TallyDayBookVoucherItem[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (!matchesDateRange(item.date, criteria.fromDate, criteria.toDate)) return false;
    if (!matchesVoucherType(item.voucherType, criteria.voucherType)) return false;
    if (q) {
      const hay = `${item.voucherNumber} ${item.voucherType} ${item.partyName} ${item.reference || ''} ${item.narration || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterTallyTrialBalance(
  rows: TallyTrialBalanceRow[],
  criteria: TallyDataFilterCriteria
): TallyTrialBalanceRow[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) => row.groupName.toLowerCase().includes(q));
}

export function filterTallyGodownStock(
  rows: TallyGodownStockRow[],
  criteria: TallyDataFilterCriteria,
  selectedGodown = 'ALL'
): TallyGodownStockRow[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (selectedGodown !== 'ALL' && row.godownName !== selectedGodown) return false;
    if (!matchesDateRange(row.lastUpdatedDate, criteria.fromDate, criteria.toDate)) return false;
    if (q) {
      const hay = `${row.godownName} ${row.itemName} ${row.itemGroup} ${row.unit}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterTallyGstReports(
  rows: TallyGstReportRow[],
  criteria: TallyDataFilterCriteria
): TallyGstReportRow[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (!matchesDateRange(row.lastActivityDate, criteria.fromDate, criteria.toDate)) return false;
    if (q) {
      const hay = `${row.name} ${row.category} ${row.taxHead} ${row.gstin || ''} ${row.parentGroup}`.toLowerCase();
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
    dayBookVouchers?: TallyDayBookVoucherItem[];
    trialBalance?: TallyTrialBalanceRow[];
    godownStock?: TallyGodownStockRow[];
    gstReports?: TallyGstReportRow[];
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

  if (tab === 'cost-centers') {
    const header = [
      'Cost Centre',
      'Group',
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

  if (tab === 'day-book') {
    const header = ['Date', 'Voucher No', 'Voucher Type', 'Party Name', 'Reference', 'Narration', 'Amount'];
    const rows = (data.dayBookVouchers || []).map((r) =>
      [r.date, r.voucherNumber, r.voucherType, r.partyName, r.reference || '', r.narration || '', r.amount]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  if (tab === 'trial-balance') {
    const header = ['Account Group', 'Ledgers', 'Opening Dr', 'Opening Cr', 'Period Dr', 'Period Cr', 'Closing Dr', 'Closing Cr'];
    const rows = (data.trialBalance || []).map((r) =>
      [r.groupName, r.ledgerCount, r.openingDebit, r.openingCredit, r.periodDebit, r.periodCredit, r.closingDebit, r.closingCredit]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  if (tab === 'godown-stock') {
    const header = ['Godown / Location', 'Stock Item', 'Group', 'Unit', 'Closing Qty', 'Rate', 'Closing Value'];
    const rows = (data.godownStock || []).map((r) =>
      [r.godownName, r.itemName, r.itemGroup, r.unit, r.closingQty, r.closingRate, r.closingValue]
        .map(escapeCsvCell)
        .join(',')
    );
    return [header.join(','), ...rows].join('\n');
  }

  const header = ['Name', 'Group', 'Tax Head', 'GSTIN', 'Account Group', 'Total Debit', 'Total Credit', 'Net Balance', 'Dr/Cr'];
  const rows = (data.gstReports || []).map((r) =>
    [r.name, r.category, r.taxHead, r.gstin || '', r.parentGroup, r.debitTotal, r.creditTotal, r.netBalance, r.balanceType]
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
    vouchers: [],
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

