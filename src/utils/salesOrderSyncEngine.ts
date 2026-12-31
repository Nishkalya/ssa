import {
  CreateSyncedSalesOrderInput,
  DryRunPreviewItem,
  DryRunPreviewResult,
  OrderNumberingMode,
  SalesOrderConflict,
  SalesOrderSyncLogRow,
  SyncedSalesOrder,
  SyncedSalesOrderItem,
  TallyPartyMasterRef,
  TallySalesOrderXmlItem,
  TallySalesOrderXmlRecord,
  TallyStockItemMasterRef,
} from '../types/adminAndSalesSync';
import {
  normalizeVoucherNo,
  parseTallyPositiveNumber,
} from './voucherMatching';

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

function parseTallyDateToIso(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (/^\d{8}$/.test(trimmed)) {
    return `${trimmed.slice(0, 4)}-${trimmed.slice(4, 6)}-${trimmed.slice(6, 8)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return new Date().toISOString().slice(0, 10);
}

function isoDateToTallyCompact(iso: string): string {
  const clean = String(iso || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean.replace(/-/g, '');
  return new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

export function formatOrderNumber(
  prefix: string,
  nextNumber: number,
  padLength: number = 4
): string {
  const safePrefix = String(prefix || 'SO-').trim();
  const safeNum = Math.max(1, Math.floor(Number(nextNumber) || 1));
  const safePad = Math.max(1, Math.min(8, Math.floor(Number(padLength) || 4)));
  return `${safePrefix}${String(safeNum).padStart(safePad, '0')}`;
}

export function validateErpSalesOrderDraft(
  input: CreateSyncedSalesOrderInput,
  parties: TallyPartyMasterRef[],
  stockItems: TallyStockItemMasterRef[]
):
  | {
      valid: true;
      party: TallyPartyMasterRef;
      resolvedItems: Array<{
        stockItem: TallyStockItemMasterRef;
        quantity: number;
        unit: string;
        rate: number;
        amount: number;
      }>;
      totalAmount: number;
    }
  | {
      valid: false;
      errors: string[];
    } {
  const errors: string[] = [];

  const party = parties.find((p) => p.id === input.partyId);
  if (!party) {
    errors.push('Selected party was not found in imported Tally masters.');
  } else if (!party.tallyGuid || !party.tallyGuid.trim()) {
    errors.push(`Party "${party.name}" is missing a Tally GUID.`);
  }

  if (!input.orderDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.orderDate)) {
    errors.push('Valid order date (YYYY-MM-DD) is required.');
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    errors.push('At least one stock item line is required.');
  }

  const resolvedItems: Array<{
    stockItem: TallyStockItemMasterRef;
    quantity: number;
    unit: string;
    rate: number;
    amount: number;
  }> = [];

  let totalAmount = 0;

  if (Array.isArray(input.items)) {
    input.items.forEach((line, idx) => {
      const stockItem = stockItems.find((s) => s.id === line.stockItemId);
      if (!stockItem) {
        errors.push(`Line ${idx + 1}: Stock item not found in imported Tally masters.`);
        return;
      }
      if (!stockItem.tallyGuid || !stockItem.tallyGuid.trim()) {
        errors.push(`Line ${idx + 1}: Stock item "${stockItem.name}" is missing a Tally GUID.`);
      }
      const qty = Number(line.quantity);
      const rate = Number(line.rate);
      if (!Number.isFinite(qty) || qty <= 0) {
        errors.push(`Line ${idx + 1} (${stockItem.name}): Quantity must be greater than zero.`);
      }
      if (!Number.isFinite(rate) || rate <= 0) {
        errors.push(`Line ${idx + 1} (${stockItem.name}): Rate must be greater than zero.`);
      }
      const amount = Number((Math.max(0, qty) * Math.max(0, rate)).toFixed(2));
      totalAmount = Number((totalAmount + amount).toFixed(2));
      resolvedItems.push({
        stockItem,
        quantity: qty,
        unit: (line.unit || stockItem.unit || 'PCS').trim(),
        rate,
        amount,
      });
    });
  }

  if (errors.length > 0 || !party) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    party,
    resolvedItems,
    totalAmount,
  };
}

/**
 * Prevents pushing any ERP-originated Sales Order twice if the same order_number
 * with origin 'erp' is already 'synced'.
 */
export function canPushOrderToTally(
  order: SyncedSalesOrder,
  allOrders: SyncedSalesOrder[]
): { allowed: boolean; reason?: string } {
  if (order.origin !== 'erp') {
    return {
      allowed: false,
      reason: 'Only ERP-originated Sales Orders can be pushed to Tally.',
    };
  }
  const normalizedNo = normalizeVoucherNo(order.orderNumber);
  const alreadySynced = allOrders.some(
    (o) =>
      o.origin === 'erp' &&
      normalizeVoucherNo(o.orderNumber) === normalizedNo &&
      o.status === 'synced'
  );
  if (alreadySynced) {
    return {
      allowed: false,
      reason: `Sales Order ${order.orderNumber} (origin: ERP) is already synced in Tally. Duplicate push blocked.`,
    };
  }
  return { allowed: true };
}

/**
 * Builds strict ACTION="Create" TallyPrime Sales Order XML.
 * NEVER edits or deletes existing Tally vouchers.
 */
export function buildTallyCreateSalesOrderXml(
  order: SyncedSalesOrder,
  companyName: string
): string {
  const safeCompany = escapeXml(companyName.trim() || 'Shobhit Enterprises');
  const tallyDate = isoDateToTallyCompact(order.orderDate);
  const safeOrderNo = escapeXml(order.orderNumber);
  const safeParty = escapeXml(order.partyName);
  const safeNarration = escapeXml(order.narration || `ERP Sales Order ${order.orderNumber}`);

  const inventoryEntriesXml = order.items
    .map((item) => {
      const safeItem = escapeXml(item.stockItemName);
      const safeUnit = escapeXml(item.unit || 'PCS');
      const amt = Number(item.amount).toFixed(2);
      return `          <ALLINVENTORYENTRIES.LIST>
            <STOCKITEMNAME>${safeItem}</STOCKITEMNAME>
            <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
            <RATE>${Number(item.rate).toFixed(2)}/${safeUnit}</RATE>
            <AMOUNT>${amt}</AMOUNT>
            <ACTUALQTY>${item.quantity} ${safeUnit}</ACTUALQTY>
            <BILLEDQTY>${item.quantity} ${safeUnit}</BILLEDQTY>
            <BATCHALLOCATIONS.LIST>
              <GODOWNNAME>Main Location</GODOWNNAME>
              <BATCHNAME>Primary Batch</BATCHNAME>
              <ORDERNO>${safeOrderNo}</ORDERNO>
              <ORDERDUEDATE>${tallyDate}</ORDERDUEDATE>
              <AMOUNT>${amt}</AMOUNT>
              <ACTUALQTY>${item.quantity} ${safeUnit}</ACTUALQTY>
              <BILLEDQTY>${item.quantity} ${safeUnit}</BILLEDQTY>
            </BATCHALLOCATIONS.LIST>
          </ALLINVENTORYENTRIES.LIST>`;
    })
    .join('\n');

  const totalFmt = Number(order.totalAmount).toFixed(2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>
        <TALLYMESSAGE xmlns:UDF="TallyUDF">
          <VOUCHER VCHTYPE="Sales Order" ACTION="Create" OBJVIEW="Invoice Voucher View">
            <DATE>${tallyDate}</DATE>
            <VOUCHERTYPENAME>Sales Order</VOUCHERTYPENAME>
            <VOUCHERNUMBER>${safeOrderNo}</VOUCHERNUMBER>
            <REFERENCE>${safeOrderNo}</REFERENCE>
            <PARTYLEDGERNAME>${safeParty}</PARTYLEDGERNAME>
            <NARRATION>${safeNarration}</NARRATION>
            <ISINVOICE>Yes</ISINVOICE>
            <ALLLEDGERENTRIES.LIST>
              <LEDGERNAME>${safeParty}</LEDGERNAME>
              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
              <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
              <AMOUNT>-${totalFmt}</AMOUNT>
            </ALLLEDGERENTRIES.LIST>
${inventoryEntriesXml}
          </VOUCHER>
        </TALLYMESSAGE>
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

export function parseTallyCreateSalesOrderResponseXml(xmlText: string): {
  ok: boolean;
  created: number;
  errors: number;
  tallyGuid: string | null;
  lineError: string | null;
} {
  const created = Math.floor(parseNumber(extractTag(xmlText, 'CREATED')));
  const errors = Math.floor(parseNumber(extractTag(xmlText, 'ERRORS')));
  const lineError = extractTag(xmlText, 'LINEERROR') || null;
  const guid =
    extractTag(xmlText, 'GUID') ||
    extractTag(xmlText, 'LASTVCHID') ||
    null;

  const ok = created > 0 && errors === 0 && !lineError;
  return {
    ok,
    created,
    errors,
    tallyGuid: guid,
    lineError,
  };
}

/**
 * Builds Tally XML request to poll Sales Order vouchers with Alter ID > lastAlterId.
 */
export function buildTallySalesOrdersAlterIdRequestXml(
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
    <ID>ERPSalesOrdersByAlterId</ID>
  </HEADER>
  <BODY>
    <DESC>
      <STATICVARIABLES>
        <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        <SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>
      </STATICVARIABLES>
      <TDL>
        <TDLMESSAGE>
          <COLLECTION NAME="ERPSalesOrdersByAlterId" ISMODIFY="No">
            <TYPE>Voucher</TYPE>
            <FETCH>GUID, ALTERID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER, REFERENCE, PARTYLEDGERNAME, PARTYLEDGERGUID, NARRATION, ALLINVENTORYENTRIES.LIST</FETCH>
            <FILTER>SalesOrderAlterFilter</FILTER>
          </COLLECTION>
          <SYSTEM TYPE="Formulae" NAME="SalesOrderAlterFilter">$VoucherTypeName = "Sales Order" AND $AlterID &gt; ${safeAlterId}</SYSTEM>
        </TDLMESSAGE>
      </TDL>
    </DESC>
  </BODY>
</ENVELOPE>`;
}

export function parseTallySalesOrdersXml(xmlText: string): TallySalesOrderXmlRecord[] {
  const blocks = xmlText.match(/<VOUCHER\b[\s\S]*?<\/VOUCHER>/gi) || [];
  const out: TallySalesOrderXmlRecord[] = [];

  for (const block of blocks) {
    const vType = extractTag(block, 'VOUCHERTYPENAME').toLowerCase();
    if (vType && !vType.includes('sales order')) continue;

    const guid = extractTag(block, 'GUID');
    if (!guid) continue;

    const alterId = Math.floor(parseNumber(extractTag(block, 'ALTERID')));
    const orderNumber =
      extractTag(block, 'VOUCHERNUMBER') || extractTag(block, 'REFERENCE') || '';
    const orderDate = parseTallyDateToIso(extractTag(block, 'DATE'));
    const partyName = extractTag(block, 'PARTYLEDGERNAME') || 'Unknown Party';
    const partyGuid =
      extractTag(block, 'PARTYLEDGERGUID') || extractTag(block, 'PARTYGUID') || undefined;
    const narration = extractTag(block, 'NARRATION') || '';

    const invBlocks =
      block.match(
        /<(?:ALLINVENTORYENTRIES|INVENTORYENTRIES(?:IN|OUT)?)\.LIST\b[\s\S]*?<\/(?:ALLINVENTORYENTRIES|INVENTORYENTRIES(?:IN|OUT)?)\.LIST>/gi
      ) || [];
    const items: TallySalesOrderXmlItem[] = [];
    for (const ib of invBlocks) {
      const stockItemName = extractTag(ib, 'STOCKITEMNAME');
      if (!stockItemName) continue;
      const stockItemGuid =
        extractTag(ib, 'STOCKITEMGUID') || extractTag(ib, 'ITEMGUID') || undefined;
      const qtyRaw = extractTag(ib, 'ACTUALQTY') || extractTag(ib, 'BILLEDQTY');
      const qtyMatch = qtyRaw.match(/(-?[\d.,]+)\s*([A-Za-z]+)/);
      const quantity = qtyMatch ? parseTallyPositiveNumber(qtyMatch[1]) : parseTallyPositiveNumber(qtyRaw);
      const unit = qtyMatch ? qtyMatch[2] : 'PCS';
      const rateRaw = extractTag(ib, 'RATE');
      const rate = parseTallyPositiveNumber(rateRaw.split('/')[0] || rateRaw);
      const amount = parseTallyPositiveNumber(extractTag(ib, 'AMOUNT')) || Number((quantity * rate).toFixed(2));
      items.push({
        stockItemName,
        stockItemGuid,
        quantity,
        unit,
        rate,
        amount,
      });
    }

    out.push({
      guid,
      alterId,
      orderNumber,
      orderDate,
      partyName,
      partyGuid,
      narration,
      items,
    });
  }

  return out.sort((a, b) => a.alterId - b.alterId);
}

/**
 * Pure two-way Tally -> ERP reconciliation engine.
 * - Echo prevention: skips any voucher whose tally_guid already exists in sales_orders.
 * - Conflict detection: rejects any voucher whose order_number already exists in ERP orders
 *   (in both AUTO and MANUAL numbering modes).
 * - Master GUID join: strictly matches Party & Stock Items by Tally GUID. Logs missing master
 *   conflicts with the exact missing name and creates nothing.
 * - Dry run mode: returns preview items without saving anything or advancing lastAlterId.
 */
export function evaluateTallyToErpSalesOrdersBatch(params: {
  incoming: TallySalesOrderXmlRecord[];
  existingOrders: SyncedSalesOrder[];
  parties: TallyPartyMasterRef[];
  stockItems: TallyStockItemMasterRef[];
  numberingMode: OrderNumberingMode;
  lastAlterId: number;
  dryRun: boolean;
  nowIso?: string;
  idFactory?: () => string;
}): {
  createdOrders: SyncedSalesOrder[];
  newConflicts: SalesOrderConflict[];
  newLogs: SalesOrderSyncLogRow[];
  nextLastAlterId: number;
  dryRunPreview: DryRunPreviewResult;
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const makeId =
    params.idFactory ||
    (() => `so-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const existingGuidSet = new Set(
    params.existingOrders
      .map((o) => (o.tallyGuid || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const existingOrderNoMap = new Map<string, SyncedSalesOrder>();
  for (const o of params.existingOrders) {
    existingOrderNoMap.set(normalizeVoucherNo(o.orderNumber), o);
  }

  const partyByGuid = new Map<string, TallyPartyMasterRef>();
  for (const p of params.parties) {
    if (p.tallyGuid) partyByGuid.set(p.tallyGuid.trim().toLowerCase(), p);
  }

  const itemByGuid = new Map<string, TallyStockItemMasterRef>();
  for (const it of params.stockItems) {
    if (it.tallyGuid) itemByGuid.set(it.tallyGuid.trim().toLowerCase(), it);
  }

  const createdOrders: SyncedSalesOrder[] = [];
  const newConflicts: SalesOrderConflict[] = [];
  const newLogs: SalesOrderSyncLogRow[] = [];
  const previewItems: DryRunPreviewItem[] = [];
  let nextLastAlterId = params.lastAlterId;

  for (const rec of params.incoming) {
    if (!params.dryRun && rec.alterId > nextLastAlterId) {
      nextLastAlterId = rec.alterId;
    }

    const normGuid = rec.guid.trim().toLowerCase();
    const normOrderNo = normalizeVoucherNo(rec.orderNumber);
    const totalAmount = Number(
      rec.items.reduce((sum, it) => sum + (Number(it.amount) || 0), 0).toFixed(2)
    );

    // 1. Echo prevention: skip if tally_guid already exists in sales_orders
    if (existingGuidSet.has(normGuid)) {
      previewItems.push({
        action: 'would_skip_echo',
        orderNumber: rec.orderNumber,
        tallyGuid: rec.guid,
        partyName: rec.partyName,
        orderDate: rec.orderDate,
        totalAmount,
        reason: 'Tally GUID already exists in ERP sales_orders (echo skipped).',
      });
      if (!params.dryRun) {
        newLogs.push({
          id: makeId(),
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber,
          tallyGuid: rec.guid,
          status: 'skipped',
          errorMessage: 'GUID already synced in ERP (echo prevented).',
          createdAt: nowIso,
        });
      }
      continue;
    }

    // 2. Numbering conflict check (in both AUTO and MANUAL modes)
    const conflictingOrder = existingOrderNoMap.get(normOrderNo);
    if (!normOrderNo || conflictingOrder) {
      const reason = !normOrderNo
        ? 'Tally Sales Order is missing a voucher/order number.'
        : `Order number "${rec.orderNumber}" is already used by ${
            conflictingOrder?.origin === 'erp' ? 'an ERP order' : 'an existing Tally order'
          } (${params.numberingMode} mode). Duplicate not created.`;

      previewItems.push({
        action: 'conflict_numbering',
        orderNumber: rec.orderNumber || '(blank)',
        tallyGuid: rec.guid,
        partyName: rec.partyName,
        orderDate: rec.orderDate,
        totalAmount,
        reason,
      });

      if (!params.dryRun) {
        newConflicts.push({
          id: makeId(),
          type: 'numbering_conflict',
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber || '(blank)',
          tallyGuid: rec.guid,
          details: reason,
          createdAt: nowIso,
        });
        newLogs.push({
          id: makeId(),
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber || '(blank)',
          tallyGuid: rec.guid,
          status: 'conflict',
          errorMessage: reason,
          createdAt: nowIso,
        });
      }
      continue;
    }

    // 3. Party GUID join key check
    const matchedParty = rec.partyGuid
      ? partyByGuid.get(rec.partyGuid.trim().toLowerCase())
      : undefined;

    if (!matchedParty) {
      const reason = `Party GUID not found in ERP masters for "${rec.partyName}"${
        rec.partyGuid ? ` (GUID: ${rec.partyGuid})` : ' (missing PARTYLEDGERGUID)'
      }. Order not created.`;

      previewItems.push({
        action: 'conflict_missing_master',
        orderNumber: rec.orderNumber,
        tallyGuid: rec.guid,
        partyName: rec.partyName,
        orderDate: rec.orderDate,
        totalAmount,
        reason,
      });

      if (!params.dryRun) {
        newConflicts.push({
          id: makeId(),
          type: 'missing_party_guid',
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber,
          tallyGuid: rec.guid,
          missingName: rec.partyName,
          details: reason,
          createdAt: nowIso,
        });
        newLogs.push({
          id: makeId(),
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber,
          tallyGuid: rec.guid,
          status: 'conflict',
          errorMessage: reason,
          createdAt: nowIso,
        });
      }
      continue;
    }

    // 4. Stock Item GUID join key check for every line item
    let missingItemName: string | null = null;
    let missingItemGuid: string | undefined;
    const mappedItems: SyncedSalesOrderItem[] = [];
    const orderId = makeId();

    for (const line of rec.items) {
      const matchedItem = line.stockItemGuid
        ? itemByGuid.get(line.stockItemGuid.trim().toLowerCase())
        : undefined;
      if (!matchedItem) {
        missingItemName = line.stockItemName;
        missingItemGuid = line.stockItemGuid;
        break;
      }
      mappedItems.push({
        id: makeId(),
        salesOrderId: orderId,
        stockItemId: matchedItem.id,
        stockItemName: matchedItem.name,
        stockItemTallyGuid: matchedItem.tallyGuid,
        quantity: line.quantity,
        unit: line.unit || matchedItem.unit || 'PCS',
        rate: line.rate,
        amount: Number(line.amount.toFixed(2)),
      });
    }

    if (missingItemName) {
      const reason = `Stock Item GUID not found in ERP masters for "${missingItemName}"${
        missingItemGuid ? ` (GUID: ${missingItemGuid})` : ' (missing STOCKITEMGUID)'
      }. Order not created.`;

      previewItems.push({
        action: 'conflict_missing_master',
        orderNumber: rec.orderNumber,
        tallyGuid: rec.guid,
        partyName: rec.partyName,
        orderDate: rec.orderDate,
        totalAmount,
        reason,
      });

      if (!params.dryRun) {
        newConflicts.push({
          id: makeId(),
          type: 'missing_item_guid',
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber,
          tallyGuid: rec.guid,
          missingName: missingItemName,
          details: reason,
          createdAt: nowIso,
        });
        newLogs.push({
          id: makeId(),
          direction: 'tally_to_erp',
          orderNumber: rec.orderNumber,
          tallyGuid: rec.guid,
          status: 'conflict',
          errorMessage: reason,
          createdAt: nowIso,
        });
      }
      continue;
    }

    // 5. Ready to create Tally-originated Sales Order in ERP
    previewItems.push({
      action: 'would_create',
      orderNumber: rec.orderNumber,
      tallyGuid: rec.guid,
      partyName: matchedParty.name,
      orderDate: rec.orderDate,
      totalAmount,
      reason: `Matched party & ${mappedItems.length} item(s) via Tally GUID. Ready to import.`,
    });

    if (!params.dryRun) {
      const created: SyncedSalesOrder = {
        id: orderId,
        orderNumber: rec.orderNumber,
        origin: 'tally',
        tallyGuid: rec.guid,
        partyId: matchedParty.id,
        partyName: matchedParty.name,
        partyTallyGuid: matchedParty.tallyGuid,
        orderDate: rec.orderDate,
        status: 'synced',
        narration: rec.narration,
        totalAmount,
        items: mappedItems,
        lastError: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      createdOrders.push(created);
      existingGuidSet.add(normGuid);
      existingOrderNoMap.set(normOrderNo, created);
      newLogs.push({
        id: makeId(),
        direction: 'tally_to_erp',
        orderNumber: rec.orderNumber,
        tallyGuid: rec.guid,
        status: 'synced',
        errorMessage: null,
        createdAt: nowIso,
      });
    }
  }

  return {
    createdOrders,
    newConflicts,
    newLogs,
    nextLastAlterId,
    dryRunPreview: {
      ranAt: nowIso,
      tallyOnline: true,
      message: params.dryRun
        ? `Dry run analyzed ${params.incoming.length} Tally Sales Order(s) without saving.`
        : `Processed ${params.incoming.length} Tally Sales Order(s): ${createdOrders.length} imported, ${newConflicts.length} conflict(s).`,
      items: previewItems,
    },
  };
}
