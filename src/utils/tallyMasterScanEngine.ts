import { ItemRecord } from '../types/itemManagement';
import { PartyRecord, PartyType } from '../types/partyManagement';

export interface TallyScannedStockItem {
  tallyGuid: string;
  name: string;
  stockGroup: string;
  unit: string;
  openingQty?: number;
  closingQty?: number;
}

export interface TallyScannedParty {
  tallyGuid: string;
  name: string;
  parentGroup: string;
  partyType: PartyType;
  gstNumber?: string;
  phoneNumber?: string;
  email?: string;
  address?: string;
}

export interface TallyMasterScanListSummary {
  found: number;
  created: number;
  updated: number;
  errors: number;
  errorDetails: string[];
}

export interface TallyMasterScanResponse {
  ok: boolean;
  offline?: boolean;
  error?: string;
  companyName?: string;
  targetUrl?: string;
  scannedAt?: string;
  stockItems: TallyScannedStockItem[];
  parties: TallyScannedParty[];
  warnings?: string[];
}

export const TALLY_OFFLINE_MESSAGE =
  'Tally not reachable. Open the company in Tally and try again.';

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

function extractAllXmlTags(block: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const values: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(block)) !== null) {
    const val = decodeXmlEntities(match[1].trim());
    if (val) values.push(val);
  }
  return values;
}

function extractXmlAttr(openTag: string, attrName: string): string {
  const re = new RegExp(`${attrName}="([^"]*)"`, 'i');
  const m = openTag.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

function parseNumber(raw: string): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

// ============================================================================
// READ-ONLY TALLYPRIME XML EXPORT BUILDERS (NEVER WRITES TO TALLY)
// ============================================================================

export function buildTallyGroupsExportXml(companyName: string): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPMasterScanGroups</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPMasterScanGroups" ISMODIFY="No">
            <TYPE>Group</TYPE>
            <FETCH>NAME, PARENT</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyStockItemsExportXml(companyName: string): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPMasterScanStockItems</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPMasterScanStockItems" ISMODIFY="No">
            <TYPE>StockItem</TYPE>
            <FETCH>GUID, NAME, PARENT, BASEUNITS, OPENINGBALANCE, CLOSINGBALANCE</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function buildTallyPartyLedgersExportXml(companyName: string): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <VERSION>1</VERSION>
    <TALLYREQUEST>Export</TALLYREQUEST>
    <TYPE>Collection</TYPE>
    <ID>ERPMasterScanLedgers</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPMasterScanLedgers" ISMODIFY="No">
            <TYPE>Ledger</TYPE>
            <FETCH>GUID, NAME, PARENT, PARTYGSTIN, LEDGERPHONE, LEDGERMOBILE, EMAIL, ADDRESS.LIST</FETCH>
          </COLLECTION>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

// ============================================================================
// XML PARSERS & GROUP HIERARCHY CLASSIFICATION
// ============================================================================

export function parseTallyGroupsHierarchyXml(xmlText: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!xmlText || typeof xmlText !== 'string') return map;

  const regex = /<GROUP\b([^>]*)>([\s\S]*?)<\/GROUP>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xmlText)) !== null) {
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const name = extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME');
    const parent = extractXmlTag(block, 'PARENT');
    if (name) {
      map[name.trim().toLowerCase()] = (parent || '').trim();
    }
  }
  return map;
}

/**
 * Walks Tally's group parent hierarchy to classify Sundry Debtors -> Customer
 * and Sundry Creditors -> Vendor (including nested sub-groups under them).
 * Returns null for non-party ledgers (Bank, Cash, Tax, Revenue, Expense, etc.).
 */
export function classifyTallyPartyGroup(
  parentGroup: string,
  groupParentMap: Record<string, string> = {}
): PartyType | null {
  let current = String(parentGroup || '').trim();
  const visited = new Set<string>();

  for (let depth = 0; depth < 16 && current; depth++) {
    const lower = current.toLowerCase();
    if (visited.has(lower)) break;
    visited.add(lower);

    if (lower === 'sundry debtors' || lower.includes('sundry debtor')) {
      return 'Customer';
    }
    if (lower === 'sundry creditors' || lower.includes('sundry creditor')) {
      return 'Vendor';
    }

    const nextParent = groupParentMap[lower];
    if (!nextParent || nextParent.toLowerCase() === 'primary') {
      break;
    }
    current = nextParent.trim();
  }

  return null;
}

export function parseTallyMasterScanStockItemsXml(xmlText: string): TallyScannedStockItem[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<STOCKITEM\b([^>]*)>([\s\S]*?)<\/STOCKITEM>/gi;
  const results: TallyScannedStockItem[] = [];
  const seenGuids = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(xmlText)) !== null) {
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const name = (extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME')).trim();
    if (!name) continue;

    const rawGuid = extractXmlTag(block, 'GUID').trim();
    const tallyGuid = rawGuid || `tally-item:${name.toLowerCase()}`;
    const guidKey = tallyGuid.toLowerCase();
    if (seenGuids.has(guidKey)) continue;
    seenGuids.add(guidKey);

    const stockGroup = extractXmlTag(block, 'PARENT').trim() || 'Primary';
    const rawClosing = extractXmlTag(block, 'CLOSINGBALANCE');
    const unitMatch = rawClosing.match(/[A-Za-z]+$/);
    const unit = extractXmlTag(block, 'BASEUNITS').trim() || (unitMatch ? unitMatch[0] : 'PCS');
    const openingQty = parseNumber(extractXmlTag(block, 'OPENINGBALANCE'));
    const closingQty = parseNumber(rawClosing);

    results.push({
      tallyGuid,
      name,
      stockGroup,
      unit: unit || 'PCS',
      openingQty,
      closingQty,
    });
  }

  return results;
}

export function parseTallyMasterScanPartiesXml(
  xmlText: string,
  groupParentMap: Record<string, string> = {}
): TallyScannedParty[] {
  if (!xmlText || typeof xmlText !== 'string') return [];
  const regex = /<LEDGER\b([^>]*)>([\s\S]*?)<\/LEDGER>/gi;
  const results: TallyScannedParty[] = [];
  const seenGuids = new Set<string>();
  let match: RegExpExecArray | null;

  while ((match = regex.exec(xmlText)) !== null) {
    const openAttrs = match[1] || '';
    const block = match[2] || '';
    const name = (extractXmlAttr(openAttrs, 'NAME') || extractXmlTag(block, 'NAME')).trim();
    if (!name) continue;

    const parentGroup = extractXmlTag(block, 'PARENT').trim() || 'Primary';
    const partyType = classifyTallyPartyGroup(parentGroup, groupParentMap);
    if (!partyType) continue;

    const rawGuid = extractXmlTag(block, 'GUID').trim();
    const tallyGuid = rawGuid || `tally-party:${name.toLowerCase()}`;
    const guidKey = tallyGuid.toLowerCase();
    if (seenGuids.has(guidKey)) continue;
    seenGuids.add(guidKey);

    const gstNumber = extractXmlTag(block, 'PARTYGSTIN').trim().toUpperCase() || undefined;
    const mobile = extractXmlTag(block, 'LEDGERMOBILE').trim();
    const phone = extractXmlTag(block, 'LEDGERPHONE').trim();
    const phoneNumber = mobile || phone || undefined;
    const email = extractXmlTag(block, 'EMAIL').trim() || undefined;
    const addressLines = extractAllXmlTags(block, 'ADDRESS');
    const address = addressLines.length > 0 ? addressLines.join(', ') : undefined;

    results.push({
      tallyGuid,
      name,
      parentGroup,
      partyType,
      gstNumber,
      phoneNumber,
      email,
      address,
    });
  }

  return results;
}

// ============================================================================
// DETERMINISTIC GUID-MATCHED MERGE ENGINES (ZERO DUPLICATES, ZERO DELETES)
// ============================================================================

function allocateNextSequentialCode(prefix: string, usedCodes: Set<string>): string {
  let maxSeq = 0;
  const pattern = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const code of usedCodes) {
    const m = pattern.exec(code.trim());
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  let next = maxSeq + 1;
  let candidate = `${prefix}-${String(next).padStart(4, '0')}`;
  while (usedCodes.has(candidate.toUpperCase())) {
    next += 1;
    candidate = `${prefix}-${String(next).padStart(4, '0')}`;
  }
  usedCodes.add(candidate.toUpperCase());
  return candidate;
}

function makeDeterministicId(prefix: string, guid: string): string {
  const slug = guid
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${prefix}-${slug || Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Merges Tally stock items into ERP `ItemRecord[]` matched strictly by Tally GUID.
 * - Updates existing records with the same `tallyGuid`.
 * - Inserts new records with `source: 'tally_import'` and deterministic collision-free codes.
 * - Never deletes any existing item and never creates duplicates on repeated runs.
 */
export function mergeTallyStockItemsByGuid(
  existingItems: ItemRecord[],
  tallyItems: TallyScannedStockItem[]
): {
  nextItems: ItemRecord[];
  changedRecords: ItemRecord[];
  summary: TallyMasterScanListSummary;
} {
  const nextItems = existingItems.map((item) => ({ ...item }));
  const indexByGuid = new Map<string, number>();
  const usedCodes = new Set<string>();
  const usedIds = new Set<string>();

  for (let i = 0; i < nextItems.length; i++) {
    const item = nextItems[i];
    if (item.code) usedCodes.add(item.code.trim().toUpperCase());
    if (item.id) usedIds.add(item.id);
    if (item.tallyGuid && item.tallyGuid.trim()) {
      indexByGuid.set(item.tallyGuid.trim().toLowerCase(), i);
    }
  }

  let created = 0;
  let updated = 0;
  let errors = 0;
  const errorDetails: string[] = [];
  const changedRecords: ItemRecord[] = [];
  const seenBatchGuids = new Set<string>();

  for (const incoming of tallyItems) {
    const name = String(incoming.name || '').trim();
    const guid = String(incoming.tallyGuid || '').trim();

    if (!name || !guid) {
      errors += 1;
      errorDetails.push(`Stock item skipped: missing ${!name ? 'name' : 'Tally GUID'}`);
      continue;
    }

    const guidKey = guid.toLowerCase();
    if (seenBatchGuids.has(guidKey)) {
      continue;
    }
    seenBatchGuids.add(guidKey);

    const stockGroup = String(incoming.stockGroup || '').trim() || 'Primary';
    const unit = String(incoming.unit || '').trim() || 'PCS';

    try {
      const existingIdx = indexByGuid.get(guidKey);
      if (existingIdx !== undefined) {
        const existing = nextItems[existingIdx];
        const updatedRecord: ItemRecord = {
          ...existing,
          name,
          category: stockGroup,
          uom: unit || existing.uom || 'PCS',
          tallyGuid: guid,
          source: existing.source || 'tally_import',
          lastUpdated: 'Today',
        };
        nextItems[existingIdx] = updatedRecord;
        changedRecords.push(updatedRecord);
        updated += 1;
      } else {
        let id = makeDeterministicId('item-tally', guid);
        let suffix = 1;
        while (usedIds.has(id)) {
          id = `${makeDeterministicId('item-tally', guid)}-${suffix++}`;
        }
        usedIds.add(id);

        const code = allocateNextSequentialCode('SKU', usedCodes);
        const newRecord: ItemRecord = {
          id,
          code,
          name,
          size: '',
          category: stockGroup,
          uom: unit,
          lastUpdated: 'Today',
          status: 'Active',
          tallyGuid: guid,
          source: 'tally_import',
        };
        nextItems.push(newRecord);
        indexByGuid.set(guidKey, nextItems.length - 1);
        changedRecords.push(newRecord);
        created += 1;
      }
    } catch (err) {
      errors += 1;
      errorDetails.push(`${name}: ${err instanceof Error ? err.message : 'Unexpected merge error'}`);
    }
  }

  return {
    nextItems,
    changedRecords,
    summary: {
      found: tallyItems.length,
      created,
      updated,
      errors,
      errorDetails,
    },
  };
}

/**
 * Merges Tally parties (Sundry Debtors & Sundry Creditors) into ERP `PartyRecord[]`
 * matched strictly by Tally GUID.
 * - Updates existing records with the same `tallyGuid`.
 * - Inserts new records with `source: 'tally_import'` and deterministic collision-free codes.
 * - Never deletes any existing party and never creates duplicates on repeated runs.
 */
export function mergeTallyPartiesByGuid(
  existingParties: PartyRecord[],
  tallyParties: TallyScannedParty[]
): {
  nextParties: PartyRecord[];
  changedRecords: PartyRecord[];
  summary: TallyMasterScanListSummary;
} {
  const nextParties = existingParties.map((party) => ({ ...party }));
  const indexByGuid = new Map<string, number>();
  const usedCodes = new Set<string>();
  const usedIds = new Set<string>();

  for (let i = 0; i < nextParties.length; i++) {
    const party = nextParties[i];
    if (party.code) usedCodes.add(party.code.trim().toUpperCase());
    if (party.id) usedIds.add(party.id);
    if (party.tallyGuid && party.tallyGuid.trim()) {
      indexByGuid.set(party.tallyGuid.trim().toLowerCase(), i);
    }
  }

  let created = 0;
  let updated = 0;
  let errors = 0;
  const errorDetails: string[] = [];
  const changedRecords: PartyRecord[] = [];
  const seenBatchGuids = new Set<string>();

  for (const incoming of tallyParties) {
    const name = String(incoming.name || '').trim();
    const guid = String(incoming.tallyGuid || '').trim();

    if (!name || !guid) {
      errors += 1;
      errorDetails.push(`Party skipped: missing ${!name ? 'name' : 'Tally GUID'}`);
      continue;
    }

    const guidKey = guid.toLowerCase();
    if (seenBatchGuids.has(guidKey)) {
      continue;
    }
    seenBatchGuids.add(guidKey);

    const partyType: PartyType =
      incoming.partyType === 'Customer' || incoming.partyType === 'Both'
        ? incoming.partyType
        : 'Vendor';

    try {
      const existingIdx = indexByGuid.get(guidKey);
      if (existingIdx !== undefined) {
        const existing = nextParties[existingIdx];
        const updatedRecord: PartyRecord = {
          ...existing,
          name,
          partyType,
          gstNumber: incoming.gstNumber || existing.gstNumber,
          phoneNumber: incoming.phoneNumber || existing.phoneNumber,
          address: incoming.address || existing.address,
          email: incoming.email || existing.email,
          parentGroup: incoming.parentGroup || existing.parentGroup,
          tallyGuid: guid,
          source: existing.source || 'tally_import',
          lastUpdated: 'Today',
        };
        nextParties[existingIdx] = updatedRecord;
        changedRecords.push(updatedRecord);
        updated += 1;
      } else {
        let id = makeDeterministicId('pty-tally', guid);
        let suffix = 1;
        while (usedIds.has(id)) {
          id = `${makeDeterministicId('pty-tally', guid)}-${suffix++}`;
        }
        usedIds.add(id);

        const prefix = partyType === 'Customer' ? 'CUST' : 'VND';
        const code = allocateNextSequentialCode(prefix, usedCodes);
        const newRecord: PartyRecord = {
          id,
          code,
          name,
          partyType,
          gstNumber: incoming.gstNumber,
          phoneNumber: incoming.phoneNumber,
          address: incoming.address,
          email: incoming.email,
          parentGroup: incoming.parentGroup,
          lastUpdated: 'Today',
          status: 'Active',
          tallyGuid: guid,
          source: 'tally_import',
        };
        nextParties.push(newRecord);
        indexByGuid.set(guidKey, nextParties.length - 1);
        changedRecords.push(newRecord);
        created += 1;
      }
    } catch (err) {
      errors += 1;
      errorDetails.push(`${name}: ${err instanceof Error ? err.message : 'Unexpected merge error'}`);
    }
  }

  return {
    nextParties,
    changedRecords,
    summary: {
      found: tallyParties.length,
      created,
      updated,
      errors,
      errorDetails,
    },
  };
}
