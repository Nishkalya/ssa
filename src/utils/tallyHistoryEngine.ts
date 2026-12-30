import {
  EDIT_LOG_OFF_LABEL,
  EmailAlertMode,
  TallyChangeRecord,
  TallyChangeTag,
  TallyChangeType,
  TallyFieldDiff,
  TallyHistoryFilterCriteria,
  TallyHistoryRecordType,
  TallyHistorySettings,
  TallyHistorySummaryStats,
  TallyPartyImpact,
  TallyRecordSnapshot,
  TallyStockImpactItem,
  TallyStockLineSnapshot,
  TallyUserChangeReportRow,
} from '../types/tallyHistory';

export const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60 * 1000;
export const DEFAULT_PRODUCTION_ERP_URL = 'https://ssa.nishkalyaapp.workers.dev';

export function isAiStudioPreviewUrl(url: string): boolean {
  try {
    const hostname = new URL(String(url || '').trim()).hostname.toLowerCase();
    return (
      hostname === 'aistudio.google.com' ||
      hostname.endsWith('.aistudio.google.com') ||
      /^ais-(dev|pre)-/.test(hostname)
    );
  } catch {
    return false;
  }
}

function readEnvOriginUrl(): string {
  try {
    if (
      typeof process !== 'undefined' &&
      process.env &&
      typeof process.env.ORIGIN_URL === 'string'
    ) {
      return process.env.ORIGIN_URL.trim();
    }
  } catch {
    // ignore outside Node
  }
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const val = metaEnv?.ORIGIN_URL || metaEnv?.VITE_ORIGIN_URL;
    if (typeof val === 'string') return val.trim();
  } catch {
    // ignore outside Vite
  }
  return '';
}

/**
 * Resolves the public ERP origin URL used in email alert "Open in ERP" links.
 * Priority: ORIGIN_URL env var -> saved non-preview configuredUrl -> window.location.origin (browser only) -> production URL.
 * Always strips/ignores AI Studio preview URLs (aistudio.google.com, ais-dev-*, ais-pre-*).
 */
export function resolveErpOriginUrl(
  configuredUrl?: string,
  explicitEnvOrigin?: string
): string {
  const candidates = [
    explicitEnvOrigin,
    explicitEnvOrigin === undefined ? readEnvOriginUrl() : undefined,
    configuredUrl,
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined,
  ];

  for (const raw of candidates) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        !isAiStudioPreviewUrl(parsed.origin)
      ) {
        return parsed.origin;
      }
    } catch {
      // try next candidate
    }
  }

  return DEFAULT_PRODUCTION_ERP_URL;
}

export const DEFAULT_TALLY_HISTORY_SETTINGS: TallyHistorySettings = {
  syncIntervalMinutes: 3,
  reconcileIntervalMinutes: 60,
  highRiskAmountThreshold: 100000,
  highRiskOlderThanDays: 30,
  emailEnabled: true,
  emailMode: 'per-change',
  digestIntervalMinutes: 15,
  recipients: [],
  erpBaseUrl: '',
  smtp: {
    host: '',
    port: 587,
    username: '',
    hasPassword: false,
    senderName: 'Shobhit Sales Agencies ERP',
    senderAddress: '',
    tls: true,
  },
};

export function getTodayDateIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createDefaultHistoryFilters(now: Date = new Date()): TallyHistoryFilterCriteria {
  const today = getTodayDateIso(now);
  return {
    fromDate: today,
    toDate: today,
    voucherTypes: [],
    changeTypes: [],
    changedBy: '',
    partySearch: '',
    minAmount: '',
    maxAmount: '',
  };
}

export function formatIndianAmount(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return Math.round(safe).toLocaleString('en-IN');
}

export function formatIndianCurrency(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}₹${Math.abs(safe).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function displayChangedBy(changedBy?: string | null): string {
  const clean = String(changedBy || '').trim();
  return clean || EDIT_LOG_OFF_LABEL;
}

export function normalizeHistoryRecordType(rawType: string): TallyHistoryRecordType {
  const lower = String(rawType || '').trim().toLowerCase();
  if (lower.includes('stock journal') || lower.includes('manufacturing')) return 'Stock Journal';
  if (lower.includes('debit note')) return 'Debit Note';
  if (lower.includes('credit note')) return 'Credit Note';
  if (lower.includes('sales') || lower === 'sale') return 'Sales';
  if (lower.includes('purchase')) return 'Purchase';
  if (lower.includes('receipt')) return 'Receipt';
  if (lower.includes('payment')) return 'Payment';
  if (lower.includes('journal')) return 'Journal';
  if (lower.includes('party') || lower.includes('ledger')) return 'Party Master';
  if (lower.includes('stock item') || lower.includes('item master')) return 'Stock Item Master';
  return 'Journal';
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXml(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXml(m[1].trim()) : '';
}

function parseNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseTallyCompactDate(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return getTodayDateIso();
}

// ============================================================================
// 1. TALLY XML REQUEST BUILDERS FOR ALTER ID POLLING & GUID RECONCILIATION
// ============================================================================

export function buildTallyAlterIdVouchersRequestXml(
  companyName: string,
  lastAlterId: number
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  const safeAlterId = Math.max(0, Math.floor(Number(lastAlterId) || 0));
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPChangedVouchersByAlterId</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPChangedVouchersByAlterId" ISMODIFY="No">
            <TYPE>Voucher</TYPE>
            <FETCH>GUID, MASTERID, ALTERID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, PARTYLEDGERNAME, AMOUNT, NARRATION, REFERENCE, ENTEREDBY, ALTEREDBY, ALLLEDGERENTRIES.LIST, ALLINVENTORYENTRIES.LIST, AUDITLIST.LIST</FETCH>
            <FILTER>AlterIdGreaterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="AlterIdGreaterFilter">$AlterID &gt; ${safeAlterId}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyAlterIdLedgersRequestXml(
  companyName: string,
  lastAlterId: number
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  const safeAlterId = Math.max(0, Math.floor(Number(lastAlterId) || 0));
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPChangedLedgersByAlterId</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPChangedLedgersByAlterId" ISMODIFY="No">
            <TYPE>Ledger</TYPE>
            <FETCH>GUID, MASTERID, ALTERID, NAME, PARENT, PARTYGSTIN, OPENINGBALANCE, CLOSINGBALANCE, ENTEREDBY, ALTEREDBY, AUDITLIST.LIST</FETCH>
            <FILTER>AlterIdGreaterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="AlterIdGreaterFilter">$AlterID &gt; ${safeAlterId}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyAlterIdStockItemsRequestXml(
  companyName: string,
  lastAlterId: number
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  const safeAlterId = Math.max(0, Math.floor(Number(lastAlterId) || 0));
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPChangedStockItemsByAlterId</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPChangedStockItemsByAlterId" ISMODIFY="No">
            <TYPE>StockItem</TYPE>
            <FETCH>GUID, MASTERID, ALTERID, NAME, PARENT, BASEUNITS, OPENINGBALANCE, CLOSINGBALANCE, CLOSINGRATE, CLOSINGVALUE, ENTEREDBY, ALTEREDBY, AUDITLIST.LIST</FETCH>
            <FILTER>AlterIdGreaterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="AlterIdGreaterFilter">$AlterID &gt; ${safeAlterId}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyGuidListRequestXml(
  companyName: string,
  objectType: 'Voucher' | 'Ledger' | 'StockItem'
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPAll${objectType}Guids</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPAll${objectType}Guids" ISMODIFY="No">
            <TYPE>${objectType}</TYPE>
            <FETCH>GUID</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

// ============================================================================
// 2. TALLY XML PARSERS (WITH EDIT LOG EXTRACTION)
// ============================================================================

function extractEditLogUser(block: string): { user: string; editLogEnabled: boolean } {
  // Check TallyPrime Edit Log tags (AUDITLIST.LIST -> USERNAME / ALTEREDBY / ENTEREDBY)
  const auditMatches = block.match(/<AUDITLIST\.LIST\b[\s\S]*?<\/AUDITLIST\.LIST>/gi) || [];
  if (auditMatches.length > 0) {
    const latest = auditMatches[auditMatches.length - 1];
    const auditUser =
      extractTag(latest, 'USERNAME') ||
      extractTag(latest, 'ALTEREDBY') ||
      extractTag(latest, 'ENTEREDBY');
    if (auditUser) {
      return { user: auditUser, editLogEnabled: true };
    }
  }
  const directUser =
    extractTag(block, 'ALTEREDBY') ||
    extractTag(block, 'USERNAME') ||
    extractTag(block, 'ENTEREDBY');
  if (directUser) {
    return { user: directUser, editLogEnabled: true };
  }
  return { user: '', editLogEnabled: false };
}

export function parseTallyChangedVouchersXml(xmlText: string): {
  records: TallyRecordSnapshot[];
  editLogDetected: boolean;
} {
  const blocks = xmlText.match(/<VOUCHER\b[\s\S]*?<\/VOUCHER>/gi) || [];
  const records: TallyRecordSnapshot[] = [];
  let editLogDetected = false;

  for (const block of blocks) {
    const guid = extractTag(block, 'GUID');
    const alterId = Math.floor(parseNumber(extractTag(block, 'ALTERID')));
    if (!guid) continue;

    const rawType = extractTag(block, 'VOUCHERTYPENAME');
    const voucherType = normalizeHistoryRecordType(rawType);
    const voucherNumber = extractTag(block, 'VOUCHERNUMBER') || extractTag(block, 'MASTERID') || guid.slice(0, 8);
    const date = parseTallyCompactDate(extractTag(block, 'DATE'));
    const partyName =
      extractTag(block, 'PARTYLEDGERNAME') || extractTag(block, 'BASICBUYERNAME') || 'Cash / Counter';
    const narration = extractTag(block, 'NARRATION');
    const reference = extractTag(block, 'REFERENCE');

    let amount = Math.abs(parseNumber(extractTag(block, 'AMOUNT')));
    if (amount === 0) {
      const ledgerBlocks =
        block.match(/<(?:ALLLEDGERENTRIES|LEDGERENTRIES)\.LIST\b[\s\S]*?<\/(?:ALLLEDGERENTRIES|LEDGERENTRIES)\.LIST>/gi) ||
        [];
      for (const lb of ledgerBlocks) {
        const val = Math.abs(parseNumber(extractTag(lb, 'AMOUNT')));
        if (val > amount) amount = val;
      }
    }

    const invBlocks =
      block.match(
        /<(?:ALLINVENTORYENTRIES|INVENTORYENTRIES(?:IN|OUT)?)\.LIST\b[\s\S]*?<\/(?:ALLINVENTORYENTRIES|INVENTORYENTRIES(?:IN|OUT)?)\.LIST>/gi
      ) || [];
    const stockItems: TallyStockLineSnapshot[] = [];
    for (const ib of invBlocks) {
      const itemName = extractTag(ib, 'STOCKITEMNAME');
      if (!itemName) continue;
      const qtyRaw = extractTag(ib, 'ACTUALQTY') || extractTag(ib, 'BILLEDQTY');
      const qtyMatch = qtyRaw.match(/(-?[\d.,]+)\s*([A-Za-z]+)/);
      const quantity = qtyMatch ? Math.abs(parseNumber(qtyMatch[1])) : Math.abs(parseNumber(qtyRaw));
      const unit = qtyMatch ? qtyMatch[2] : 'PCS';
      const rateRaw = extractTag(ib, 'RATE');
      const rate = Math.abs(parseNumber(rateRaw.split('/')[0] || rateRaw));
      const lineAmount = Math.abs(parseNumber(extractTag(ib, 'AMOUNT')));
      stockItems.push({ itemName, quantity, unit, rate, amount: lineAmount });
    }

    const editLog = extractEditLogUser(block);
    if (editLog.editLogEnabled) editLogDetected = true;

    records.push({
      guid,
      masterId: extractTag(block, 'MASTERID') || undefined,
      alterId,
      recordKind: 'voucher',
      voucherType,
      voucherNumber,
      date,
      partyName,
      amount,
      narration: narration || undefined,
      reference: reference || undefined,
      stockItems: stockItems.length > 0 ? stockItems : undefined,
      changedBy: editLog.user || undefined,
    });
  }

  return { records, editLogDetected };
}

export function parseTallyChangedLedgersXml(xmlText: string): {
  records: TallyRecordSnapshot[];
  editLogDetected: boolean;
} {
  const blocks = xmlText.match(/<LEDGER\b[\s\S]*?<\/LEDGER>/gi) || [];
  const records: TallyRecordSnapshot[] = [];
  let editLogDetected = false;

  for (const block of blocks) {
    const guid = extractTag(block, 'GUID');
    if (!guid) continue;
    const alterId = Math.floor(parseNumber(extractTag(block, 'ALTERID')));
    const nameAttrMatch = block.match(/<LEDGER\b[^>]*NAME="([^"]+)"/i);
    const name = extractTag(block, 'NAME') || (nameAttrMatch ? decodeXml(nameAttrMatch[1]) : '');
    if (!name) continue;
    const parentGroup = extractTag(block, 'PARENT');
    const gstin = extractTag(block, 'PARTYGSTIN');
    const closingBalance = parseNumber(extractTag(block, 'CLOSINGBALANCE'));
    const editLog = extractEditLogUser(block);
    if (editLog.editLogEnabled) editLogDetected = true;

    records.push({
      guid,
      masterId: extractTag(block, 'MASTERID') || undefined,
      alterId,
      recordKind: 'party_master',
      voucherType: 'Party Master',
      voucherNumber: extractTag(block, 'MASTERID') || `LED-${guid.slice(0, 6).toUpperCase()}`,
      date: getTodayDateIso(),
      partyName: name,
      amount: Math.abs(closingBalance),
      partyClosingBalance: closingBalance,
      parentGroup: parentGroup || undefined,
      gstin: gstin || undefined,
      changedBy: editLog.user || undefined,
    });
  }

  return { records, editLogDetected };
}

export function parseTallyChangedStockItemsXml(xmlText: string): {
  records: TallyRecordSnapshot[];
  editLogDetected: boolean;
} {
  const blocks = xmlText.match(/<STOCKITEM\b[\s\S]*?<\/STOCKITEM>/gi) || [];
  const records: TallyRecordSnapshot[] = [];
  let editLogDetected = false;

  for (const block of blocks) {
    const guid = extractTag(block, 'GUID');
    if (!guid) continue;
    const alterId = Math.floor(parseNumber(extractTag(block, 'ALTERID')));
    const nameAttrMatch = block.match(/<STOCKITEM\b[^>]*NAME="([^"]+)"/i);
    const name = extractTag(block, 'NAME') || (nameAttrMatch ? decodeXml(nameAttrMatch[1]) : '');
    if (!name) continue;
    const parentGroup = extractTag(block, 'PARENT');
    const unit = extractTag(block, 'BASEUNITS') || 'PCS';
    const openingQty = parseNumber(extractTag(block, 'OPENINGBALANCE'));
    const closingQty = parseNumber(extractTag(block, 'CLOSINGBALANCE'));
    const closingRate = parseNumber(extractTag(block, 'CLOSINGRATE'));
    const closingValue = Math.abs(parseNumber(extractTag(block, 'CLOSINGVALUE')));
    const editLog = extractEditLogUser(block);
    if (editLog.editLogEnabled) editLogDetected = true;

    records.push({
      guid,
      masterId: extractTag(block, 'MASTERID') || undefined,
      alterId,
      recordKind: 'stock_item_master',
      voucherType: 'Stock Item Master',
      voucherNumber: extractTag(block, 'MASTERID') || `ITM-${guid.slice(0, 6).toUpperCase()}`,
      date: getTodayDateIso(),
      partyName: name,
      amount: closingValue,
      parentGroup: parentGroup || undefined,
      unit,
      openingQty,
      closingQty,
      closingRate,
      changedBy: editLog.user || undefined,
    });
  }

  return { records, editLogDetected };
}

export function parseTallyGuidsXml(xmlText: string): string[] {
  const matches = xmlText.match(/<GUID(?:\s[^>]*)?>([\s\S]*?)<\/GUID>/gi) || [];
  const set = new Set<string>();
  for (const m of matches) {
    const inner = decodeXml(m.replace(/<\/?GUID[^>]*>/gi, '').trim());
    if (inner) set.add(inner);
  }
  return Array.from(set);
}

// ============================================================================
// 3. CHANGE DETECTION, DIFFING, TAGS, RISK & IMPACT CALCULATIONS
// ============================================================================

function formatStockItemsSummary(items?: TallyStockLineSnapshot[]): string {
  if (!items || items.length === 0) return '—';
  return items
    .map((it) => `${it.itemName} (${it.quantity} ${it.unit} @ ₹${formatIndianAmount(it.rate)})`)
    .join('; ');
}

export function computeFieldDiffs(
  changeType: TallyChangeType,
  oldSnap: TallyRecordSnapshot | null,
  newSnap: TallyRecordSnapshot | null
): TallyFieldDiff[] {
  const ref = newSnap || oldSnap;
  if (!ref) return [];

  const fields: Array<{ key: string; label: string; get: (s: TallyRecordSnapshot) => string }> = [
    { key: 'voucherType', label: 'Voucher / Record Type', get: (s) => s.voucherType },
    { key: 'voucherNumber', label: 'Voucher / Master No.', get: (s) => s.voucherNumber },
    { key: 'date', label: 'Date', get: (s) => s.date },
    {
      key: 'partyName',
      label: ref.recordKind === 'stock_item_master' ? 'Item Name' : 'Party Name',
      get: (s) => s.partyName,
    },
    {
      key: 'amount',
      label: ref.recordKind === 'party_master' ? 'Closing Balance' : 'Amount',
      get: (s) => formatIndianCurrency(s.amount),
    },
  ];

  if (oldSnap?.reference || newSnap?.reference) {
    fields.push({ key: 'reference', label: 'Reference No.', get: (s) => s.reference || '—' });
  }
  if (oldSnap?.parentGroup || newSnap?.parentGroup) {
    fields.push({ key: 'parentGroup', label: 'Group', get: (s) => s.parentGroup || '—' });
  }
  if (oldSnap?.gstin || newSnap?.gstin) {
    fields.push({ key: 'gstin', label: 'GSTIN', get: (s) => s.gstin || '—' });
  }
  if (
    ref.recordKind === 'stock_item_master' ||
    oldSnap?.closingQty !== undefined ||
    newSnap?.closingQty !== undefined
  ) {
    fields.push({
      key: 'closingQty',
      label: 'Closing Quantity',
      get: (s) =>
        s.closingQty !== undefined ? `${s.closingQty} ${s.unit || 'PCS'}` : '—',
    });
    fields.push({
      key: 'closingRate',
      label: 'Rate',
      get: (s) => (s.closingRate !== undefined ? formatIndianCurrency(s.closingRate) : '—'),
    });
  }
  if ((oldSnap?.stockItems && oldSnap.stockItems.length > 0) || (newSnap?.stockItems && newSnap.stockItems.length > 0)) {
    fields.push({
      key: 'stockItems',
      label: 'Stock Items',
      get: (s) => formatStockItemsSummary(s.stockItems),
    });
  }
  if (oldSnap?.narration || newSnap?.narration) {
    fields.push({ key: 'narration', label: 'Narration', get: (s) => s.narration || '—' });
  }

  return fields.map((f) => {
    const before = changeType === 'NEW' ? '' : oldSnap ? f.get(oldSnap) : '';
    const after = changeType === 'DELETE' ? '' : newSnap ? f.get(newSnap) : '';
    const changed = changeType === 'NEW' || changeType === 'DELETE' ? true : before !== after;
    return {
      field: f.label,
      fieldKey: f.key,
      before,
      after,
      changed,
    };
  });
}

export function deriveChangeTags(
  changeType: TallyChangeType,
  oldSnap: TallyRecordSnapshot | null,
  newSnap: TallyRecordSnapshot | null
): TallyChangeTag[] {
  if (changeType !== 'EDIT' || !oldSnap || !newSnap) {
    return [];
  }
  const tags: TallyChangeTag[] = [];
  if (Math.abs((oldSnap.amount || 0) - (newSnap.amount || 0)) > 0.005) {
    tags.push('Amount changed');
  }
  if ((oldSnap.partyName || '').trim() !== (newSnap.partyName || '').trim()) {
    tags.push('Party changed');
  }
  const oldItems = formatStockItemsSummary(oldSnap.stockItems);
  const newItems = formatStockItemsSummary(newSnap.stockItems);
  if (
    oldItems !== newItems ||
    oldSnap.closingQty !== newSnap.closingQty ||
    oldSnap.closingRate !== newSnap.closingRate
  ) {
    tags.push('Stock item changed');
  }
  if ((oldSnap.date || '').trim() !== (newSnap.date || '').trim()) {
    tags.push('Date changed');
  }
  if ((oldSnap.narration || '').trim() !== (newSnap.narration || '').trim()) {
    tags.push('Narration changed');
  }
  return tags;
}

export function computeStockImpact(
  changeType: TallyChangeType,
  oldSnap: TallyRecordSnapshot | null,
  newSnap: TallyRecordSnapshot | null
): TallyStockImpactItem[] {
  const ref = newSnap || oldSnap;
  if (!ref) return [];
  const isStockVoucher =
    ref.voucherType === 'Sales' ||
    ref.voucherType === 'Purchase' ||
    ref.voucherType === 'Stock Journal';
  if (!isStockVoucher && ref.recordKind !== 'stock_item_master') return [];

  if (ref.recordKind === 'stock_item_master') {
    const qBefore = changeType === 'NEW' ? 0 : oldSnap?.closingQty ?? 0;
    const qAfter = changeType === 'DELETE' ? 0 : newSnap?.closingQty ?? 0;
    return [
      {
        itemName: ref.partyName,
        unit: ref.unit || 'PCS',
        qtyBefore: qBefore,
        qtyAfter: qAfter,
        stockChange: Number((qAfter - qBefore).toFixed(2)),
      },
    ];
  }

  // For Sales: outward reduces stock (-qty). For Purchase / Stock Journal: inward increases stock (+qty).
  const direction = ref.voucherType === 'Sales' ? -1 : 1;
  const itemMap = new Map<string, { unit: string; before: number; after: number }>();

  if (oldSnap?.stockItems) {
    for (const line of oldSnap.stockItems) {
      const prev = itemMap.get(line.itemName) || { unit: line.unit || 'PCS', before: 0, after: 0 };
      prev.before += line.quantity;
      itemMap.set(line.itemName, prev);
    }
  }
  if (newSnap?.stockItems) {
    for (const line of newSnap.stockItems) {
      const prev = itemMap.get(line.itemName) || { unit: line.unit || 'PCS', before: 0, after: 0 };
      prev.after += line.quantity;
      itemMap.set(line.itemName, prev);
    }
  }

  const out: TallyStockImpactItem[] = [];
  for (const [itemName, data] of itemMap.entries()) {
    const qtyBefore = changeType === 'NEW' ? 0 : Number(data.before.toFixed(2));
    const qtyAfter = changeType === 'DELETE' ? 0 : Number(data.after.toFixed(2));
    const voucherQtyDelta = qtyAfter - qtyBefore;
    const stockChange = Number((voucherQtyDelta * direction).toFixed(2));
    out.push({
      itemName,
      unit: data.unit,
      qtyBefore,
      qtyAfter,
      stockChange,
    });
  }
  return out;
}

export function computePartyImpact(
  changeType: TallyChangeType,
  oldSnap: TallyRecordSnapshot | null,
  newSnap: TallyRecordSnapshot | null
): TallyPartyImpact | null {
  const ref = newSnap || oldSnap;
  if (!ref || ref.recordKind === 'stock_item_master') return null;

  const baseOutstanding =
    oldSnap?.partyClosingBalance ?? newSnap?.partyClosingBalance ?? 0;

  if (ref.recordKind === 'party_master') {
    const before = changeType === 'NEW' ? 0 : oldSnap?.partyClosingBalance ?? oldSnap?.amount ?? 0;
    const after = changeType === 'DELETE' ? 0 : newSnap?.partyClosingBalance ?? newSnap?.amount ?? 0;
    return {
      partyName: ref.partyName,
      outstandingBefore: before,
      outstandingAfter: after,
      difference: Number((after - before).toFixed(2)),
    };
  }

  // Sales & Debit Note increase receivable; Receipt/Credit Note reduce receivable; Purchase increases payable.
  const amtBefore = changeType === 'NEW' ? 0 : oldSnap?.amount ?? 0;
  const amtAfter = changeType === 'DELETE' ? 0 : newSnap?.amount ?? 0;
  const delta = Number((amtAfter - amtBefore).toFixed(2));

  const outstandingBefore =
    oldSnap?.partyClosingBalance !== undefined
      ? oldSnap.partyClosingBalance
      : Number(Math.max(0, baseOutstanding - delta).toFixed(2));
  const outstandingAfter =
    newSnap?.partyClosingBalance !== undefined
      ? newSnap.partyClosingBalance
      : Number((outstandingBefore + delta).toFixed(2));

  return {
    partyName: ref.partyName,
    outstandingBefore,
    outstandingAfter,
    difference: Number((outstandingAfter - outstandingBefore).toFixed(2)),
  };
}

export function evaluateHighRisk(params: {
  changeType: TallyChangeType;
  voucherDate: string;
  amountBefore: number;
  amountAfter: number;
  detectedAtIso: string;
  highRiskAmountThreshold: number;
  highRiskOlderThanDays?: number;
  alwaysFlagDeletions?: boolean;
}): { isHighRisk: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const threshold = Math.max(0, Number(params.highRiskAmountThreshold) || 100000);
  const olderDays = Math.max(1, Number(params.highRiskOlderThanDays) || 30);
  const flagDeletions = params.alwaysFlagDeletions !== false;

  if (params.changeType === 'DELETE' && flagDeletions) {
    reasons.push('Deleted voucher/record');
  }

  if (params.changeType === 'EDIT') {
    const maxAmount = Math.max(Math.abs(params.amountBefore || 0), Math.abs(params.amountAfter || 0));
    if (maxAmount > threshold) {
      reasons.push(`Amount exceeds ₹${formatIndianAmount(threshold)}`);
    }

    if (params.voucherDate && /^\d{4}-\d{2}-\d{2}$/.test(params.voucherDate)) {
      const vDate = new Date(`${params.voucherDate}T00:00:00Z`).getTime();
      const dDate = new Date(params.detectedAtIso).getTime();
      if (Number.isFinite(vDate) && Number.isFinite(dDate)) {
        const ageDays = Math.floor((dDate - vDate) / (24 * 60 * 60 * 1000));
        if (ageDays > olderDays) {
          reasons.push(`Backdated edit (${ageDays} days old > ${olderDays} days)`);
        }
      }
    }
  }

  return { isHighRisk: reasons.length > 0, reasons };
}

export function buildShortSummary(
  changeType: TallyChangeType,
  oldSnap: TallyRecordSnapshot | null,
  newSnap: TallyRecordSnapshot | null,
  tags: TallyChangeTag[]
): string {
  if (changeType === 'NEW' && newSnap) {
    return `New ${newSnap.voucherType} · ₹${formatIndianAmount(newSnap.amount)}`;
  }
  if (changeType === 'DELETE' && oldSnap) {
    return `Deleted ${oldSnap.voucherType} · ₹${formatIndianAmount(oldSnap.amount)}`;
  }
  if (oldSnap && newSnap) {
    const parts: string[] = [];
    if (tags.includes('Amount changed')) {
      parts.push(`Amount ${formatIndianAmount(oldSnap.amount)} → ${formatIndianAmount(newSnap.amount)}`);
    }
    if (tags.includes('Party changed')) {
      parts.push(`Party ${oldSnap.partyName} → ${newSnap.partyName}`);
    }
    if (tags.includes('Date changed')) {
      parts.push(`Date ${oldSnap.date} → ${newSnap.date}`);
    }
    if (tags.includes('Stock item changed') && parts.length === 0) {
      parts.push('Stock items updated');
    }
    if (tags.includes('Narration changed') && parts.length === 0) {
      parts.push('Narration updated');
    }
    if (parts.length > 0) return parts.join(' · ');
    return `${newSnap.voucherType} updated`;
  }
  return 'Record updated';
}

export function buildChangeRecord(params: {
  id?: string;
  timestamp?: string;
  changeType: TallyChangeType;
  oldSnapshot: TallyRecordSnapshot | null;
  newSnapshot: TallyRecordSnapshot | null;
  settings: Pick<TallyHistorySettings, 'highRiskAmountThreshold' | 'highRiskOlderThanDays'> & {
    alwaysFlagDeletions?: boolean;
  };
  source?: 'live' | 'seed';
}): TallyChangeRecord {
  const ref = params.newSnapshot || params.oldSnapshot;
  if (!ref) {
    throw new Error('Cannot build TallyChangeRecord without oldSnapshot or newSnapshot.');
  }

  const timestamp = params.timestamp || new Date().toISOString();
  const amountBefore = params.changeType === 'NEW' ? 0 : params.oldSnapshot?.amount ?? 0;
  const amountAfter = params.changeType === 'DELETE' ? 0 : params.newSnapshot?.amount ?? 0;
  const amountChanged =
    params.changeType === 'NEW'
      ? Math.abs(amountAfter)
      : params.changeType === 'DELETE'
        ? Math.abs(amountBefore)
        : Math.abs(amountAfter - amountBefore);

  const diffs = computeFieldDiffs(params.changeType, params.oldSnapshot, params.newSnapshot);
  const tags = deriveChangeTags(params.changeType, params.oldSnapshot, params.newSnapshot);
  const stockImpact = computeStockImpact(params.changeType, params.oldSnapshot, params.newSnapshot);
  const partyImpact = computePartyImpact(params.changeType, params.oldSnapshot, params.newSnapshot);
  const risk = evaluateHighRisk({
    changeType: params.changeType,
    voucherDate: ref.date,
    amountBefore,
    amountAfter,
    detectedAtIso: timestamp,
    highRiskAmountThreshold: params.settings.highRiskAmountThreshold,
    highRiskOlderThanDays: params.settings.highRiskOlderThanDays,
    alwaysFlagDeletions: params.settings.alwaysFlagDeletions,
  });

  const changedBy = (params.newSnapshot?.changedBy || params.oldSnapshot?.changedBy || '').trim();
  const shortSummary = buildShortSummary(
    params.changeType,
    params.oldSnapshot,
    params.newSnapshot,
    tags
  );

  return {
    id:
      params.id ||
      `thc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    guid: ref.guid,
    timestamp,
    changeType: params.changeType,
    voucherType: ref.voucherType,
    voucherNumber: ref.voucherNumber,
    voucherDate: ref.date,
    partyName: ref.partyName,
    alterId: ref.alterId,
    changedBy,
    amountBefore,
    amountAfter,
    amountChanged: Number(amountChanged.toFixed(2)),
    shortSummary,
    isHighRisk: risk.isHighRisk,
    highRiskReasons: risk.reasons,
    tags,
    diffs,
    stockImpact,
    partyImpact,
    oldSnapshot: params.oldSnapshot,
    newSnapshot: params.newSnapshot,
    archived: false,
    source: params.source || 'live',
  };
}

/**
 * Processes incoming Tally snapshots (whose Alter ID > lastAlterId) against tracked records.
 * Stores snapshots only for changed records.
 */
export function processAlterIdSyncBatch(params: {
  incomingSnapshots: TallyRecordSnapshot[];
  trackedByGuid: Record<string, TallyRecordSnapshot>;
  lastAlterId: number;
  settings: Pick<TallyHistorySettings, 'highRiskAmountThreshold' | 'highRiskOlderThanDays'> & {
    alwaysFlagDeletions?: boolean;
  };
  timestamp?: string;
}): {
  newChanges: TallyChangeRecord[];
  nextTrackedByGuid: Record<string, TallyRecordSnapshot>;
  nextLastAlterId: number;
} {
  const nextTrackedByGuid: Record<string, TallyRecordSnapshot> = { ...params.trackedByGuid };
  const newChanges: TallyChangeRecord[] = [];
  let nextLastAlterId = params.lastAlterId;
  const nowIso = params.timestamp || new Date().toISOString();

  // Sort ascending by alterId so multi-version updates replay in order
  const sorted = [...params.incomingSnapshots].sort((a, b) => a.alterId - b.alterId);

  for (const incoming of sorted) {
    if (!incoming.guid) continue;
    if (incoming.alterId > nextLastAlterId) {
      nextLastAlterId = incoming.alterId;
    }
    const previous = nextTrackedByGuid[incoming.guid] || null;
    if (!previous) {
      newChanges.push(
        buildChangeRecord({
          timestamp: nowIso,
          changeType: 'NEW',
          oldSnapshot: null,
          newSnapshot: incoming,
          settings: params.settings,
          source: 'live',
        })
      );
      nextTrackedByGuid[incoming.guid] = incoming;
    } else if (incoming.alterId > previous.alterId) {
      newChanges.push(
        buildChangeRecord({
          timestamp: nowIso,
          changeType: 'EDIT',
          oldSnapshot: previous,
          newSnapshot: incoming,
          settings: params.settings,
          source: 'live',
        })
      );
      nextTrackedByGuid[incoming.guid] = incoming;
    }
  }

  return { newChanges, nextTrackedByGuid, nextLastAlterId };
}

/**
 * Reconciles GUIDs currently in Tally against GUIDs stored in ERP.
 * Any GUID present in ERP for the reconciled recordKind(s) but missing from Tally is classified as DELETE.
 */
export function reconcileDeletedGuids(params: {
  liveGuids: Set<string>;
  trackedByGuid: Record<string, TallyRecordSnapshot>;
  recordKinds: Array<'voucher' | 'party_master' | 'stock_item_master'>;
  settings: Pick<TallyHistorySettings, 'highRiskAmountThreshold' | 'highRiskOlderThanDays'> & {
    alwaysFlagDeletions?: boolean;
  };
  timestamp?: string;
}): {
  deleteChanges: TallyChangeRecord[];
  nextTrackedByGuid: Record<string, TallyRecordSnapshot>;
} {
  const nextTrackedByGuid: Record<string, TallyRecordSnapshot> = { ...params.trackedByGuid };
  const deleteChanges: TallyChangeRecord[] = [];
  const kindSet = new Set(params.recordKinds);
  const nowIso = params.timestamp || new Date().toISOString();

  for (const [guid, previous] of Object.entries(params.trackedByGuid)) {
    if (!kindSet.has(previous.recordKind)) continue;
    if (!params.liveGuids.has(guid)) {
      deleteChanges.push(
        buildChangeRecord({
          timestamp: nowIso,
          changeType: 'DELETE',
          oldSnapshot: previous,
          newSnapshot: null,
          settings: params.settings,
          source: 'live',
        })
      );
      delete nextTrackedByGuid[guid];
    }
  }

  return { deleteChanges, nextTrackedByGuid };
}

/**
 * Partitions records older than retentionYears (default 2 years) into the separate archive table.
 */
export function partitionRecordsForTwoYearArchive(
  records: TallyChangeRecord[],
  nowMs: number = Date.now(),
  retentionYears: number = 2
): {
  recent: TallyChangeRecord[];
  toArchive: TallyChangeRecord[];
} {
  const safeYears = Math.max(1, Math.floor(Number(retentionYears) || 2));
  const cutoffMs = nowMs - safeYears * 365 * 24 * 60 * 60 * 1000;
  const recent: TallyChangeRecord[] = [];
  const toArchive: TallyChangeRecord[] = [];

  for (const rec of records) {
    const ts = new Date(rec.timestamp).getTime();
    if (Number.isFinite(ts) && ts < cutoffMs) {
      toArchive.push({ ...rec, archived: true });
    } else {
      recent.push(rec);
    }
  }

  return { recent, toArchive };
}

// ============================================================================
// 4. FILTERING, SUMMARY STATS, TIMELINE & USER REPORT
// ============================================================================

export function filterHistoryChanges(
  changes: TallyChangeRecord[],
  filters: TallyHistoryFilterCriteria
): TallyChangeRecord[] {
  const from = (filters.fromDate || '').trim();
  const to = (filters.toDate || '').trim();
  const partyQ = (filters.partySearch || '').trim().toLowerCase();
  const minAmt = filters.minAmount.trim() !== '' ? Number(filters.minAmount) : null;
  const maxAmt = filters.maxAmount.trim() !== '' ? Number(filters.maxAmount) : null;

  return changes
    .filter((rec) => {
      const recDate = rec.timestamp.slice(0, 10);
      if (from && recDate < from) return false;
      if (to && recDate > to) return false;
      if (filters.voucherTypes.length > 0 && !filters.voucherTypes.includes(rec.voucherType)) {
        return false;
      }
      if (filters.changeTypes.length > 0 && !filters.changeTypes.includes(rec.changeType)) {
        return false;
      }
      if (filters.changedBy) {
        if (filters.changedBy === '__EDIT_LOG_OFF__') {
          if (rec.changedBy.trim() !== '') return false;
        } else if (rec.changedBy.trim().toLowerCase() !== filters.changedBy.trim().toLowerCase()) {
          return false;
        }
      }
      if (partyQ) {
        const hay = `${rec.partyName} ${rec.voucherNumber} ${rec.shortSummary}`.toLowerCase();
        if (!hay.includes(partyQ)) return false;
      }
      const effectiveAmount = Math.max(rec.amountAfter, rec.amountBefore, rec.amountChanged);
      if (minAmt !== null && Number.isFinite(minAmt) && effectiveAmount < minAmt) {
        return false;
      }
      if (maxAmt !== null && Number.isFinite(maxAmt) && effectiveAmount > maxAmt) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export function computeHistorySummaryStats(changes: TallyChangeRecord[]): TallyHistorySummaryStats {
  let newCount = 0;
  let editedCount = 0;
  let deletedCount = 0;
  let totalAmountChanged = 0;
  let highRiskCount = 0;

  for (const rec of changes) {
    if (rec.changeType === 'NEW') newCount += 1;
    else if (rec.changeType === 'EDIT') editedCount += 1;
    else if (rec.changeType === 'DELETE') deletedCount += 1;
    totalAmountChanged += Number.isFinite(rec.amountChanged) ? rec.amountChanged : 0;
    if (rec.isHighRisk) highRiskCount += 1;
  }

  return {
    newCount,
    editedCount,
    deletedCount,
    totalAmountChanged: Number(totalAmountChanged.toFixed(2)),
    highRiskCount,
  };
}

export function computeUserChangeReport(changes: TallyChangeRecord[]): TallyUserChangeReportRow[] {
  const map = new Map<string, TallyUserChangeReportRow>();

  for (const rec of changes) {
    const cleanUser = rec.changedBy.trim();
    const isEditLogOff = cleanUser === '';
    const key = isEditLogOff ? '__EDIT_LOG_OFF__' : cleanUser.toLowerCase();
    const label = isEditLogOff ? EDIT_LOG_OFF_LABEL : cleanUser;

    const existing = map.get(key) || {
      userLabel: label,
      isEditLogOff,
      newCount: 0,
      editedCount: 0,
      deletedCount: 0,
      totalCount: 0,
      highRiskCount: 0,
    };

    if (rec.changeType === 'NEW') existing.newCount += 1;
    else if (rec.changeType === 'EDIT') existing.editedCount += 1;
    else if (rec.changeType === 'DELETE') existing.deletedCount += 1;
    existing.totalCount += 1;
    if (rec.isHighRisk) existing.highRiskCount += 1;

    map.set(key, existing);
  }

  return Array.from(map.values()).sort(
    (a, b) => b.totalCount - a.totalCount || a.userLabel.localeCompare(b.userLabel)
  );
}

export function getRecordTimeline(
  allChanges: TallyChangeRecord[],
  guid: string
): TallyChangeRecord[] {
  return allChanges
    .filter((c) => c.guid === guid)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

export function extractDistinctUsers(changes: TallyChangeRecord[]): string[] {
  const set = new Set<string>();
  for (const c of changes) {
    const u = c.changedBy.trim();
    if (u) set.add(u);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

// ============================================================================
// 5. EMAIL ALERT FORMATTER (STRICT STRUCTURE + HTML ESCAPING)
// ============================================================================

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeHttpUrl(url: string): string {
  return resolveErpOriginUrl(url);
}

function formatSubjectVoucherType(voucherType: TallyHistoryRecordType): string {
  if (
    voucherType === 'Sales' ||
    voucherType === 'Purchase' ||
    voucherType === 'Receipt' ||
    voucherType === 'Payment' ||
    voucherType === 'Journal'
  ) {
    return `${voucherType} Voucher`;
  }
  return voucherType;
}

function formatSubjectChangeVerb(changeType: TallyChangeType): string {
  if (changeType === 'NEW') return 'Created';
  if (changeType === 'EDIT') return 'Edited';
  return 'Deleted';
}

function stripHeaderNewlines(raw: string): string {
  return String(raw || '').replace(/[\r\n]+/g, ' ').trim();
}

export function formatChangeAlertSubject(record: TallyChangeRecord): string {
  const vType = formatSubjectVoucherType(record.voucherType);
  const verb = formatSubjectChangeVerb(record.changeType);
  const user = displayChangedBy(record.changedBy);
  return stripHeaderNewlines(`${vType} ${record.voucherNumber} ${verb} by ${user}`);
}

export function formatAlertTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function buildSingleChangeEmailPayload(
  record: TallyChangeRecord,
  erpBaseUrl: string
): { subject: string; html: string; text: string } {
  const subject = formatChangeAlertSubject(record);
  const who = displayChangedBy(record.changedBy);
  const when = formatAlertTimestamp(record.timestamp);
  const voucherLabel = `${formatSubjectVoucherType(record.voucherType)} #${record.voucherNumber}`;
  const party = record.partyName || '—';

  const base = sanitizeSafeHttpUrl(erpBaseUrl);
  const openUrl = `${base.replace(/\/+$/, '')}/?module=tally-data-view&tab=history-changes&changeId=${encodeURIComponent(record.id)}`;

  const showStockImpact =
    (record.voucherType === 'Sales' || record.voucherType === 'Purchase') &&
    record.stockImpact.length > 0;

  const stockLinesText = showStockImpact
    ? record.stockImpact
        .map((s) => {
          const sign = s.stockChange > 0 ? '+' : '';
          return `${s.itemName}: ${sign}${s.stockChange} ${s.unit} (${s.qtyBefore} → ${s.qtyAfter})`;
        })
        .join('; ')
    : '';

  // Plain-text body in strict order
  const textParts: string[] = [
    `Who changed it: ${who}`,
    `When: ${when}`,
    `Voucher: ${voucherLabel}`,
    `Party: ${party}`,
    '',
  ];

  if (record.changeType === 'NEW') {
    textParts.push('New record');
  } else if (record.changeType === 'DELETE') {
    textParts.push('Deleted record');
  } else {
    textParts.push('Field | Before | After');
    for (const d of record.diffs) {
      const marker = d.changed ? ' *' : '';
      textParts.push(`${d.field}: ${d.before || '—'} -> ${d.after || '—'}${marker}`);
    }
  }

  if (showStockImpact) {
    textParts.push('', `Stock impact: ${stockLinesText}`);
  }
  textParts.push('', `Open in ERP: ${openUrl}`);

  // HTML body in strict order (simple, clear, works in every mail app)
  let middleSectionHtml = '';
  if (record.changeType === 'NEW') {
    middleSectionHtml = `<p style="margin:16px 0;padding:10px 14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;color:#065f46;font-weight:600;">New record</p>`;
  } else if (record.changeType === 'DELETE') {
    middleSectionHtml = `<p style="margin:16px 0;padding:10px 14px;background:#fef2f2;border:1px solid #fecaca;border-radius:6px;color:#991b1b;font-weight:600;">Deleted record</p>`;
  } else {
    const rowsHtml = record.diffs
      .map((d) => {
        const bg = d.changed ? 'background:#fef9c3;' : 'background:#ffffff;';
        return `<tr style="${bg}">
          <td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:600;color:#0f172a;">${escapeHtml(d.field)}</td>
          <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#475569;">${escapeHtml(d.before || '—')}</td>
          <td style="padding:8px 10px;border:1px solid #e2e8f0;color:#0f172a;font-weight:${d.changed ? '700' : '400'};">${escapeHtml(d.after || '—')}</td>
        </tr>`;
      })
      .join('');
    middleSectionHtml = `<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;">
      <thead>
        <tr style="background:#f8fafc;">
          <th align="left" style="padding:8px 10px;border:1px solid #e2e8f0;color:#334155;">Field</th>
          <th align="left" style="padding:8px 10px;border:1px solid #e2e8f0;color:#334155;">Before</th>
          <th align="left" style="padding:8px 10px;border:1px solid #e2e8f0;color:#334155;">After</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
  }

  const stockImpactHtml = showStockImpact
    ? `<p style="margin:12px 0;font-size:13px;color:#1e293b;"><strong>Stock impact:</strong> ${escapeHtml(stockLinesText)}</p>`
    : '';

  const html = `<!doctype html>
<html>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#0f172a;margin:0;padding:16px;background:#f8fafc;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:20px;">
    <p style="margin:0 0 6px;"><strong>Who changed it:</strong> ${escapeHtml(who)}</p>
    <p style="margin:0 0 6px;"><strong>When:</strong> ${escapeHtml(when)}</p>
    <p style="margin:0 0 6px;"><strong>Voucher:</strong> ${escapeHtml(voucherLabel)}</p>
    <p style="margin:0 0 12px;"><strong>Party:</strong> ${escapeHtml(party)}</p>
    ${middleSectionHtml}
    ${stockImpactHtml}
    <div style="margin-top:20px;">
      <a href="${escapeHtml(openUrl)}" style="display:inline-block;padding:10px 18px;background:#115e38;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">Open in ERP</a>
    </div>
  </div>
</body>
</html>`;

  return { subject, html, text: textParts.join('\n') };
}

export function buildDigestEmailPayload(
  records: TallyChangeRecord[],
  erpBaseUrl: string
): { subject: string; html: string; text: string } {
  const stats = computeHistorySummaryStats(records);
  const subject = stripHeaderNewlines(
    `Tally Changes Digest: ${records.length} change(s) (${stats.newCount} New, ${stats.editedCount} Edited, ${stats.deletedCount} Deleted)`
  );
  const base = sanitizeSafeHttpUrl(erpBaseUrl);
  const openUrl = `${base.replace(/\/+$/, '')}/?module=tally-data-view&tab=history-changes`;

  const rowsHtml = records
    .map(
      (r) => `<tr>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;">${escapeHtml(formatAlertTimestamp(r.timestamp))}</td>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;font-weight:600;">${escapeHtml(r.changeType)}</td>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;">${escapeHtml(r.voucherType)} #${escapeHtml(r.voucherNumber)}</td>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;">${escapeHtml(r.partyName)}</td>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;">${escapeHtml(displayChangedBy(r.changedBy))}</td>
        <td style="padding:7px 8px;border:1px solid #e2e8f0;">${escapeHtml(r.shortSummary)}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;margin:0;padding:16px;background:#f8fafc;">
  <div style="max-width:740px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:20px;">
    <p style="margin:0 0 12px;font-weight:700;font-size:16px;">Tally 15-Minute Change Digest</p>
    <p style="margin:0 0 14px;color:#475569;">New: ${stats.newCount} | Edited: ${stats.editedCount} | Deleted: ${stats.deletedCount} | High-Risk: ${stats.highRiskCount}</p>
    <table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px;">
      <thead>
        <tr style="background:#f8fafc;">
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">When</th>
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">Type</th>
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">Voucher</th>
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">Party</th>
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">Changed By</th>
          <th align="left" style="padding:7px 8px;border:1px solid #e2e8f0;">Summary</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="margin-top:20px;">
      <a href="${escapeHtml(openUrl)}" style="display:inline-block;padding:10px 18px;background:#115e38;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">Open in ERP</a>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Tally 15-Minute Change Digest`,
    `New: ${stats.newCount} | Edited: ${stats.editedCount} | Deleted: ${stats.deletedCount}`,
    '',
    ...records.map(
      (r) =>
        `[${r.changeType}] ${r.voucherType} #${r.voucherNumber} | ${r.partyName} | ${displayChangedBy(r.changedBy)} | ${r.shortSummary}`
    ),
    '',
    `Open in ERP: ${openUrl}`,
  ].join('\n');

  return { subject, html, text };
}

// ============================================================================
// 6. DETERMINISTIC INITIAL SEED DATA (TODAY'S SHOBHIT ENTERPRISES TIMELINE)
// ============================================================================

export function buildInitialSeedHistoryState(now: Date = new Date()): {
  changes: TallyChangeRecord[];
  trackedByGuid: Record<string, TallyRecordSnapshot>;
  lastAlterId: number;
} {
  const today = getTodayDateIso(now);
  const oldDateObj = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
  const olderThan30Days = getTodayDateIso(oldDateObj);

  const mkTime = (hoursAgo: number, minsAgo: number = 0) =>
    new Date(now.getTime() - (hoursAgo * 60 + minsAgo) * 60 * 1000).toISOString();

  const settings = {
    highRiskAmountThreshold: DEFAULT_TALLY_HISTORY_SETTINGS.highRiskAmountThreshold,
    highRiskOlderThanDays: DEFAULT_TALLY_HISTORY_SETTINGS.highRiskOlderThanDays,
  };

  // Multi-version Sales Voucher 125 (Created -> Edited amount & stock -> Edited narration)
  const sv125Guid = 'tally-guid-sales-125';
  const sv125v1: TallyRecordSnapshot = {
    guid: sv125Guid,
    alterId: 4101,
    recordKind: 'voucher',
    voucherType: 'Sales',
    voucherNumber: '125',
    date: today,
    partyName: 'Mahadev Traders',
    amount: 50000,
    narration: 'Regular hardware supply dispatch',
    partyClosingBalance: 120000,
    stockItems: [
      { itemName: 'UPVC Pipe 2 Inch', quantity: 100, unit: 'NOS', rate: 500, amount: 50000 },
    ],
    changedBy: 'Ramu',
  };
  const sv125v2: TallyRecordSnapshot = {
    ...sv125v1,
    alterId: 4104,
    amount: 65000,
    partyClosingBalance: 135000,
    stockItems: [
      { itemName: 'UPVC Pipe 2 Inch', quantity: 130, unit: 'NOS', rate: 500, amount: 65000 },
    ],
    changedBy: 'Ramu',
  };

  // High-risk Edit (> ₹1,00,000 AND older than 30 days) on Purchase Voucher 89
  const pv89Guid = 'tally-guid-purchase-89';
  const pv89v1: TallyRecordSnapshot = {
    guid: pv89Guid,
    alterId: 3902,
    recordKind: 'voucher',
    voucherType: 'Purchase',
    voucherNumber: 'PUR-089',
    date: olderThan30Days,
    partyName: 'Apex Sanitary Works Pvt Ltd',
    amount: 145000,
    narration: 'Bulk sanitary fittings lot #4',
    partyClosingBalance: 290000,
    stockItems: [
      { itemName: 'CP Brass Angle Valve', quantity: 500, unit: 'PCS', rate: 290, amount: 145000 },
    ],
    changedBy: 'Suresh',
  };
  const pv89v2: TallyRecordSnapshot = {
    ...pv89v1,
    alterId: 4108,
    amount: 162500,
    narration: 'Bulk sanitary fittings lot #4 — rate revised after debit adjustment',
    partyClosingBalance: 307500,
    stockItems: [
      { itemName: 'CP Brass Angle Valve', quantity: 500, unit: 'PCS', rate: 325, amount: 162500 },
    ],
    changedBy: 'Suresh',
  };

  // High-risk Delete (Debit Note DN-042) detected by GUID reconciliation
  const dn42Guid = 'tally-guid-dn-042';
  const dn42v1: TallyRecordSnapshot = {
    guid: dn42Guid,
    alterId: 4050,
    recordKind: 'voucher',
    voucherType: 'Debit Note',
    voucherNumber: 'DN-042',
    date: today,
    partyName: 'National Pipes & Fittings',
    amount: 28400,
    narration: 'Damaged batch return claim',
    partyClosingBalance: 84400,
    changedBy: 'Priya',
  };

  // New Receipt Voucher (Edit Log off example -> changedBy blank)
  const rc310Guid = 'tally-guid-rcpt-310';
  const rc310v1: TallyRecordSnapshot = {
    guid: rc310Guid,
    alterId: 4111,
    recordKind: 'voucher',
    voucherType: 'Receipt',
    voucherNumber: 'RCPT-310',
    date: today,
    partyName: 'Shree Ganesh Hardware',
    amount: 42000,
    narration: 'NEFT collection against Inv 118',
    partyClosingBalance: 18500,
    changedBy: '',
  };

  // Party Master Edit
  const pm01Guid = 'tally-guid-ledger-mahadev';
  const pm01v1: TallyRecordSnapshot = {
    guid: pm01Guid,
    alterId: 4010,
    recordKind: 'party_master',
    voucherType: 'Party Master',
    voucherNumber: 'LED-108',
    date: today,
    partyName: 'Mahadev Traders',
    amount: 120000,
    partyClosingBalance: 120000,
    parentGroup: 'Sundry Debtors',
    gstin: '09AABCM1234F1Z2',
    changedBy: 'Vishal',
  };
  const pm01v2: TallyRecordSnapshot = {
    ...pm01v1,
    alterId: 4115,
    partyName: 'Mahadev Traders (Kanpur)',
    amount: 135000,
    partyClosingBalance: 135000,
    changedBy: 'Vishal',
  };

  // Stock Journal Edit
  const sj14Guid = 'tally-guid-sj-014';
  const sj14v1: TallyRecordSnapshot = {
    guid: sj14Guid,
    alterId: 4088,
    recordKind: 'voucher',
    voucherType: 'Stock Journal',
    voucherNumber: 'SJ-014',
    date: today,
    partyName: 'Main Godown Transfer',
    amount: 18000,
    narration: 'Repacked into 20-piece cartons',
    stockItems: [
      { itemName: 'GI Elbow 1 Inch', quantity: 200, unit: 'PCS', rate: 90, amount: 18000 },
    ],
    changedBy: 'Ramu',
  };
  const sj14v2: TallyRecordSnapshot = {
    ...sj14v1,
    alterId: 4118,
    amount: 22500,
    stockItems: [
      { itemName: 'GI Elbow 1 Inch', quantity: 250, unit: 'PCS', rate: 90, amount: 22500 },
    ],
    changedBy: 'Ramu',
  };

  const changes: TallyChangeRecord[] = [
    buildChangeRecord({
      id: 'seed-ch-1',
      timestamp: mkTime(3, 40),
      changeType: 'NEW',
      oldSnapshot: null,
      newSnapshot: sv125v1,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-2',
      timestamp: mkTime(2, 15),
      changeType: 'EDIT',
      oldSnapshot: sv125v1,
      newSnapshot: sv125v2,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-3',
      timestamp: mkTime(1, 50),
      changeType: 'EDIT',
      oldSnapshot: pv89v1,
      newSnapshot: pv89v2,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-4',
      timestamp: mkTime(1, 10),
      changeType: 'DELETE',
      oldSnapshot: dn42v1,
      newSnapshot: null,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-5',
      timestamp: mkTime(0, 42),
      changeType: 'NEW',
      oldSnapshot: null,
      newSnapshot: rc310v1,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-6',
      timestamp: mkTime(0, 25),
      changeType: 'EDIT',
      oldSnapshot: pm01v1,
      newSnapshot: pm01v2,
      settings,
      source: 'seed',
    }),
    buildChangeRecord({
      id: 'seed-ch-7',
      timestamp: mkTime(0, 12),
      changeType: 'EDIT',
      oldSnapshot: sj14v1,
      newSnapshot: sj14v2,
      settings,
      source: 'seed',
    }),
  ].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const trackedByGuid: Record<string, TallyRecordSnapshot> = {
    [sv125Guid]: sv125v2,
    [pv89Guid]: pv89v2,
    [rc310Guid]: rc310v1,
    [pm01Guid]: pm01v2,
    [sj14Guid]: sj14v2,
  };

  return {
    changes,
    trackedByGuid,
    lastAlterId: 4118,
  };
}

export function normalizeSettingsMode(raw: unknown): EmailAlertMode {
  return raw === 'digest-15m' ? 'digest-15m' : 'per-change';
}
