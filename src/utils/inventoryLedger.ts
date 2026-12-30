import { ItemRecord } from '../types/itemManagement';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder, WarehouseStockMap } from '../types/saleOrders';
import { MarketingStockIssue } from '../types/marketingSales';
import type { GRNRecord, VendorBillRecord } from '../components/PurchaseReceivingView';
import {
  CreateManualMovementInput,
  InventoryLedgerEntry,
  InventoryLedgerSnapshot,
  ItemLedgerIncomingReceiptRow,
  ItemLedgerOutgoingRow,
  ItemLedgerReport,
  ItemLedgerStoreTallyRow,
  ManualStockMovement,
  StockLedgerAccountRow,
  StockLedgerHealth,
  StoreBalanceBreakdown,
} from '../types/inventory';

export const DEFAULT_INVENTORY_STORE = 'Godown A';
export const DEFAULT_INVENTORY_REORDER_LEVEL = 10;

export const COMMON_INVENTORY_STORES = [
  'Godown A',
  'Godown B',
  'Main Warehouse',
  'Showroom',
];

function roundQty(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(2));
}

function roundCurrency(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(2));
}

export function normalizeInventorySku(code: string | undefined | null): string {
  return (code || '').trim().toUpperCase();
}

export function normalizeInventoryIsoDate(raw?: string | null): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function getDefaultItemLedgerDateRange(todayIso?: string): {
  fromDate: string;
  toDate: string;
} {
  const toIso = normalizeInventoryIsoDate(todayIso || new Date().toISOString().slice(0, 10));
  const toDateObj = new Date(`${toIso}T00:00:00Z`);
  if (Number.isNaN(toDateObj.getTime())) {
    return { fromDate: toIso, toDate: toIso };
  }
  const fromDateObj = new Date(toDateObj.getTime() - 90 * 86_400_000);
  return {
    fromDate: fromDateObj.toISOString().slice(0, 10),
    toDate: toIso,
  };
}

export function generateNextMovementDocNumber(
  existingMovements: ManualStockMovement[],
  movementType: CreateManualMovementInput['movementType']
): string {
  const prefix = movementType === 'Indent Clearance' ? 'IND' : 'MOV';
  let maxSeq = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  for (const m of existingMovements) {
    const match = (m.docNumber || '').trim().match(regex);
    if (match) {
      const parsed = parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return `${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

export function validateManualMovementInput(
  input: CreateManualMovementInput,
  itemsList: ItemRecord[],
  currentAvailableStock: number
): { valid: boolean; error?: string } {
  const cleanCode = normalizeInventorySku(input.itemCode);
  if (!cleanCode) {
    return { valid: false, error: 'Please select an item.' };
  }
  const matchedItem = itemsList.find((i) => normalizeInventorySku(i.code) === cleanCode);
  if (!matchedItem) {
    return { valid: false, error: `Selected item "${input.itemCode}" does not exist in Item Master.` };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { valid: false, error: 'Quantity must be greater than 0.' };
  }
  if (!Number.isFinite(input.rate) || input.rate < 0) {
    return { valid: false, error: 'Unit rate cannot be negative.' };
  }
  if (input.direction === 'OUT' && input.quantity > currentAvailableStock + 0.0001) {
    return {
      valid: false,
      error: `Insufficient stock for ${matchedItem.code}. Available: ${roundQty(currentAvailableStock)} ${matchedItem.uom}.`,
    };
  }
  if (!input.store || !input.store.trim()) {
    return { valid: false, error: 'Store / Godown location is required.' };
  }
  return { valid: true };
}

export function createManualStockMovementRecord(
  input: CreateManualMovementInput,
  item: ItemRecord,
  existingMovements: ManualStockMovement[],
  createdBy: string
): ManualStockMovement {
  const nowIso = new Date().toISOString();
  const docNumber =
    input.docNumber?.trim() || generateNextMovementDocNumber(existingMovements, input.movementType);

  return {
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    docNumber,
    date: normalizeInventoryIsoDate(input.date),
    itemId: item.id,
    itemCode: item.code.trim(),
    itemName: item.name.trim(),
    itemSize: item.size || '',
    uom: item.uom || 'PCS',
    movementType: input.movementType,
    direction: input.direction,
    quantity: roundQty(Math.abs(input.quantity)),
    rate: roundCurrency(Math.max(0, input.rate || 0)),
    store: input.store.trim() || DEFAULT_INVENTORY_STORE,
    orderNo: input.orderNo?.trim() || '',
    partyOrUser: input.partyOrUser?.trim() || createdBy || 'Admin',
    remarks: input.remarks?.trim() || '',
    createdBy: createdBy || 'Admin',
    createdAt: nowIso,
  };
}

export interface InventoryLedgerDatasetInput {
  itemsList: ItemRecord[];
  grnRecords: GRNRecord[];
  saleOrders: SaleOrder[];
  marketingStockIssues: MarketingStockIssue[];
  manualMovements: ManualStockMovement[];
  purchaseOrders?: PurchaseOrder[];
  vendorBills?: VendorBillRecord[];
}

/**
 * Resolves the latest valuation rate per SKU across Vendor Bills, GRNs, Manual Movements, POs, and Sale Orders.
 */
export function buildSkuRateMap(input: InventoryLedgerDatasetInput): Record<string, number> {
  const rateByCode: Record<string, number> = {};

  const registerRate = (code: string | undefined, rate: number | undefined) => {
    const sku = normalizeInventorySku(code);
    const num = Number(rate || 0);
    if (sku && Number.isFinite(num) && num > 0 && rateByCode[sku] === undefined) {
      rateByCode[sku] = roundCurrency(num);
    }
  };

  for (const bill of input.vendorBills || []) {
    for (const line of bill.items || []) {
      registerRate(line.itemCode, line.receivedRate || line.orderedRate);
    }
  }
  for (const grn of input.grnRecords || []) {
    for (const line of grn.items || []) {
      registerRate(line.itemCode, line.receivedRate || line.orderedRate);
    }
  }
  // Most recent manual movements with explicit rate
  const sortedManual = [...(input.manualMovements || [])].sort((a, b) =>
    `${b.date}T${b.createdAt}`.localeCompare(`${a.date}T${a.createdAt}`)
  );
  for (const mov of sortedManual) {
    registerRate(mov.itemCode, mov.rate);
  }
  for (const po of input.purchaseOrders || []) {
    for (const line of po.items || []) {
      registerRate(line.itemCode, line.receivingRate || line.rate);
    }
  }
  for (const so of input.saleOrders || []) {
    for (const line of so.items || []) {
      registerRate(line.itemCode, line.rate);
    }
  }

  return rateByCode;
}

/**
 * Unified ERP Inventory Ledger Engine.
 * Aggregates every real inventory-impacting event across all modules:
 * 1. Approved Warehouse GRNs -> IN (Direct Shipment GRNs never touch warehouse stock)
 * 2. Direct Sale Orders -> OUT (Party-to-Party Linked SOs never touch warehouse stock)
 * 3. Marketing Field Stock Issues -> OUT, Marketing Unsold Stock Returns -> IN
 * 4. Manual Stock Movements (Stock IN, Stock OUT, Indent Clearance, Stock Adjustment) -> IN / OUT
 *
 * Guarantees single-source-of-truth TALLY:
 * Item Ledger Closing Balance === Stock Ledger Balance === WarehouseStockMap[SKU]
 */
export function buildInventoryLedgerSnapshot(
  input: InventoryLedgerDatasetInput
): InventoryLedgerSnapshot {
  const rateByCode = buildSkuRateMap(input);
  const itemBySku = new Map<string, ItemRecord>();
  for (const item of input.itemsList || []) {
    const sku = normalizeInventorySku(item.code);
    if (sku && !itemBySku.has(sku)) {
      itemBySku.set(sku, item);
    }
  }

  const entries: InventoryLedgerEntry[] = [];

  // 1. Approved Warehouse GRN Receipts -> Stock IN
  for (const grn of input.grnRecords || []) {
    if (grn.mode !== 'Warehouse') continue;
    // Only approved/reconciled Warehouse GRNs add to warehouse inventory
    if (grn.status === 'Pending Approval') continue;
    const grnDate = normalizeInventoryIsoDate(grn.receivingDate || grn.createdAt);

    for (const line of grn.items || []) {
      const qty = roundQty(line.receivedQuantity || 0);
      if (qty <= 0) continue;
      const sku = normalizeInventorySku(line.itemCode);
      if (!sku) continue;
      const master = itemBySku.get(sku);
      const rate = roundCurrency(
        Number(line.receivedRate || line.orderedRate || rateByCode[sku] || 0)
      );

      entries.push({
        id: `grn-${grn.id}-${line.id}`,
        source: 'grn',
        sourceRecordId: grn.id,
        date: grnDate,
        createdAt: grn.createdAt || `${grnDate}T09:00:00.000Z`,
        itemCode: master?.code || line.itemCode.trim(),
        itemName: master?.name || line.itemName || line.itemCode,
        itemSize: master?.size || line.itemSize || '',
        uom: master?.uom || line.uom || 'PCS',
        transactionLabel: 'GRN Receipt',
        docRef: grn.rcvNumber,
        orderNo: line.poNumber || (grn.linkedPoNumbers || []).join(', ') || '—',
        partyOrUser: grn.vendorName || 'Vendor',
        store: DEFAULT_INVENTORY_STORE,
        direction: 'IN',
        inQty: qty,
        outQty: 0,
        rate,
        value: roundCurrency(qty * rate),
        isIndentClearance: false,
        status: grn.status,
        remarks: grn.challanNo ? `Challan: ${grn.challanNo}${grn.remarks ? ` · ${grn.remarks}` : ''}` : grn.remarks,
        canDelete: false,
      });
    }
  }

  // 2. Direct Sale Orders -> Stock OUT (Party-to-Party orders do NOT impact warehouse stock)
  for (const so of input.saleOrders || []) {
    if (so.orderType !== 'Direct' || so.affectsWarehouseStock === false) continue;
    const soDate = normalizeInventoryIsoDate(so.orderDate || so.createdAt);

    for (const line of so.items || []) {
      const qty = roundQty(line.qty || 0);
      if (qty <= 0) continue;
      const sku = normalizeInventorySku(line.itemCode);
      if (!sku) continue;
      const master = itemBySku.get(sku);
      const rate = roundCurrency(Number(line.rate || rateByCode[sku] || 0));

      entries.push({
        id: `so-${so.id}-${line.id}`,
        source: 'sale-order',
        sourceRecordId: so.id,
        date: soDate,
        createdAt: so.createdAt || `${soDate}T12:00:00.000Z`,
        itemCode: master?.code || line.itemCode.trim(),
        itemName: master?.name || line.itemName || line.itemCode,
        itemSize: master?.size || line.itemSize || '',
        uom: master?.uom || line.uom || 'PCS',
        transactionLabel: 'Sale Order Dispatch',
        docRef: so.soNumber,
        orderNo: so.soNumber,
        partyOrUser: so.customerName || 'Customer',
        store: DEFAULT_INVENTORY_STORE,
        direction: 'OUT',
        inQty: 0,
        outQty: qty,
        rate,
        value: roundCurrency(qty * rate),
        isIndentClearance: false,
        status: so.status,
        remarks: so.deliveryAddress ? `Delivery: ${so.deliveryAddress}${so.remarks ? ` · ${so.remarks}` : ''}` : so.remarks,
        canDelete: false,
      });
    }
  }

  // 3. Marketing Field Stock Issues (OUT) & Unsold Stock Returns (IN)
  for (const issue of input.marketingStockIssues || []) {
    if (!issue.deductedFromMainInventory) continue;
    const rawQty = Number(issue.quantity || 0);
    if (!Number.isFinite(rawQty) || rawQty === 0) continue;

    const sku = normalizeInventorySku(issue.itemCode);
    if (!sku) continue;
    const master = itemBySku.get(sku);
    const issueDate = normalizeInventoryIsoDate(issue.issueDate || issue.createdAt);
    const isReturn = rawQty < 0;
    const absQty = roundQty(Math.abs(rawQty));
    const rate = roundCurrency(rateByCode[sku] || 0);

    entries.push({
      id: `mkt-${issue.id}`,
      source: isReturn ? 'marketing-return' : 'marketing-issue',
      sourceRecordId: issue.id,
      date: issueDate,
      createdAt: issue.createdAt || `${issueDate}T14:00:00.000Z`,
      itemCode: master?.code || issue.itemCode.trim(),
      itemName: master?.name || issue.itemName || issue.itemCode,
      itemSize: master?.size || issue.itemSize || '',
      uom: master?.uom || issue.uom || 'PCS',
      transactionLabel: isReturn ? 'Marketing Stock Return' : 'Marketing Stock Issue',
      docRef: issue.issueNumber,
      orderNo: '—',
      partyOrUser: issue.employeeName || issue.issuedByName || 'Field Sales',
      store: DEFAULT_INVENTORY_STORE,
      direction: isReturn ? 'IN' : 'OUT',
      inQty: isReturn ? absQty : 0,
      outQty: isReturn ? 0 : absQty,
      rate,
      value: roundCurrency(absQty * rate),
      isIndentClearance: false,
      status: isReturn ? 'Returned' : 'Issued',
      remarks: issue.notes || (isReturn ? 'Unsold field stock returned to warehouse' : `Issued by ${issue.issuedByName}`),
      canDelete: false,
    });
  }

  // 4. Manual Stock Movements (Stock IN, Stock OUT, Indent Clearance, Stock Adjustment)
  for (const mov of input.manualMovements || []) {
    const qty = roundQty(Math.abs(mov.quantity || 0));
    if (qty <= 0) continue;
    const sku = normalizeInventorySku(mov.itemCode);
    if (!sku) continue;
    const master = itemBySku.get(sku);
    const movDate = normalizeInventoryIsoDate(mov.date || mov.createdAt);
    const rate = roundCurrency(mov.rate > 0 ? mov.rate : rateByCode[sku] || 0);
    const isIn = mov.direction === 'IN';

    entries.push({
      id: `man-${mov.id}`,
      source: 'manual',
      sourceRecordId: mov.id,
      date: movDate,
      createdAt: mov.createdAt || `${movDate}T16:00:00.000Z`,
      itemCode: master?.code || mov.itemCode.trim(),
      itemName: master?.name || mov.itemName || mov.itemCode,
      itemSize: master?.size || mov.itemSize || '',
      uom: master?.uom || mov.uom || 'PCS',
      transactionLabel: mov.movementType,
      docRef: mov.docNumber,
      orderNo: mov.orderNo?.trim() || '—',
      partyOrUser: mov.partyOrUser || mov.createdBy || 'Admin',
      store: mov.store?.trim() || DEFAULT_INVENTORY_STORE,
      direction: mov.direction,
      inQty: isIn ? qty : 0,
      outQty: isIn ? 0 : qty,
      rate,
      value: roundCurrency(qty * rate),
      isIndentClearance: mov.movementType === 'Indent Clearance',
      status: mov.movementType === 'Indent Clearance' ? 'Cross-Verified' : 'Posted',
      remarks: mov.remarks || '',
      canDelete: true,
    });
  }

  // Sort all ledger entries chronologically ascending for ledger calculations
  entries.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.createdAt.localeCompare(b.createdAt);
  });

  // Aggregate balances per SKU and per Store
  const totalsBySku = new Map<
    string,
    {
      inQty: number;
      outQty: number;
      stores: Map<string, number>;
      primaryStore: string;
    }
  >();

  for (const entry of entries) {
    const sku = normalizeInventorySku(entry.itemCode);
    if (!totalsBySku.has(sku)) {
      totalsBySku.set(sku, {
        inQty: 0,
        outQty: 0,
        stores: new Map<string, number>(),
        primaryStore: entry.store || DEFAULT_INVENTORY_STORE,
      });
    }
    const agg = totalsBySku.get(sku)!;
    agg.inQty = roundQty(agg.inQty + entry.inQty);
    agg.outQty = roundQty(agg.outQty + entry.outQty);
    const storeName = entry.store || DEFAULT_INVENTORY_STORE;
    const prevStoreBal = agg.stores.get(storeName) || 0;
    agg.stores.set(storeName, roundQty(prevStoreBal + entry.inQty - entry.outQty));
    agg.primaryStore = storeName;
  }

  const warehouseStock: WarehouseStockMap = {};
  const stockLedgerRows: StockLedgerAccountRow[] = [];
  let totalStockUnits = 0;
  let totalInventoryValue = 0;

  // Preserve master item order (sorted cleanly by code so ITM-01..ITM-25 appear in natural order)
  const sortedItems = [...(input.itemsList || [])].sort((a, b) =>
    a.code.localeCompare(b.code, undefined, { numeric: true, sensitivity: 'base' })
  );

  for (const item of sortedItems) {
    const sku = normalizeInventorySku(item.code);
    const agg = totalsBySku.get(sku);
    const totalIn = agg ? agg.inQty : 0;
    const totalOut = agg ? agg.outQty : 0;
    const rawBalance = roundQty(totalIn - totalOut);
    const currentBalance = rawBalance;
    const unitRate = rateByCode[sku] ?? 0;
    const stockValue = roundCurrency(Math.max(0, currentBalance) * unitRate);
    const reorderLevel = DEFAULT_INVENTORY_REORDER_LEVEL;
    const ledgerStatus: StockLedgerHealth =
      currentBalance <= 0
        ? 'Low stock'
        : currentBalance <= reorderLevel
        ? 'Low stock'
        : 'In stock';

    const storeBreakdown: StoreBalanceBreakdown[] = [];
    if (agg && agg.stores.size > 0) {
      for (const [store, balance] of agg.stores.entries()) {
        storeBreakdown.push({ store, uom: item.uom || 'PCS', balance });
      }
      storeBreakdown.sort((a, b) => a.store.localeCompare(b.store));
    } else {
      storeBreakdown.push({
        store: DEFAULT_INVENTORY_STORE,
        uom: item.uom || 'PCS',
        balance: 0,
      });
    }

    const location =
      storeBreakdown.length === 1
        ? storeBreakdown[0].store
        : agg?.primaryStore || DEFAULT_INVENTORY_STORE;

    // Store both normalized uppercase key and exact item.code key for complete backwards compatibility
    warehouseStock[sku] = currentBalance;
    if (item.code !== sku) {
      warehouseStock[item.code] = currentBalance;
    }

    totalStockUnits = roundQty(totalStockUnits + Math.max(0, currentBalance));
    totalInventoryValue = roundCurrency(totalInventoryValue + stockValue);

    stockLedgerRows.push({
      itemId: item.id,
      code: item.code,
      itemName: item.name,
      size: item.size || '',
      category: item.category || 'Uncategorized',
      uom: item.uom || 'PCS',
      location,
      reorderLevel,
      currentBalance,
      totalIn,
      totalOut,
      unitRate,
      stockValue,
      ledgerStatus,
      storeBreakdown,
    });
  }

  // Recent movements sorted newest first
  const recentMovements = [...entries].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    entries,
    recentMovements,
    stockLedgerRows,
    warehouseStock,
    rateByCode,
    totalStockUnits,
    trackedItemsCount: stockLedgerRows.length,
    totalMovementsCount: entries.length,
    totalInventoryValue,
  };
}

/**
 * Builds the detailed Item Ledger & TALLY reconciliation report for a single item and date window.
 */
export function buildItemLedgerReport(
  snapshot: InventoryLedgerSnapshot,
  itemCode: string,
  fromDateRaw: string,
  toDateRaw: string,
  grnRecords: GRNRecord[] = []
): ItemLedgerReport | null {
  const sku = normalizeInventorySku(itemCode);
  const item = snapshot.stockLedgerRows.find((r) => normalizeInventorySku(r.code) === sku);
  if (!item) return null;

  const fromDate = normalizeInventoryIsoDate(fromDateRaw);
  const toDate = normalizeInventoryIsoDate(toDateRaw);

  const itemEntries = snapshot.entries.filter(
    (e) => normalizeInventorySku(e.itemCode) === sku
  );

  let openingQty = 0;
  let totalInQty = 0;
  let totalInValue = 0;
  let receiptCount = 0;
  let totalOutQty = 0;
  let totalOutValue = 0;
  let issueCount = 0;

  // Track store-wise item ledger and independent stock ledger as of toDate
  const storeItemLedgerMap = new Map<string, number>();
  const storeStockLedgerMap = new Map<string, number>();

  const transactionsInRange: InventoryLedgerEntry[] = [];

  for (const entry of itemEntries) {
    const store = entry.store || DEFAULT_INVENTORY_STORE;
    const net = roundQty(entry.inQty - entry.outQty);

    if (entry.date <= toDate) {
      storeStockLedgerMap.set(store, roundQty((storeStockLedgerMap.get(store) || 0) + net));
    }

    if (entry.date < fromDate) {
      openingQty = roundQty(openingQty + net);
      storeItemLedgerMap.set(store, roundQty((storeItemLedgerMap.get(store) || 0) + net));
    } else if (entry.date <= toDate) {
      transactionsInRange.push(entry);
      if (entry.inQty > 0) {
        totalInQty = roundQty(totalInQty + entry.inQty);
        totalInValue = roundCurrency(totalInValue + entry.value);
        receiptCount += 1;
      }
      if (entry.outQty > 0) {
        totalOutQty = roundQty(totalOutQty + entry.outQty);
        totalOutValue = roundCurrency(totalOutValue + entry.value);
        issueCount += 1;
      }
      storeItemLedgerMap.set(store, roundQty((storeItemLedgerMap.get(store) || 0) + net));
    }
  }

  let closingQty = roundQty(openingQty + totalInQty - totalOutQty);
  let unitRate = item.unitRate;

  const tallyInfo = snapshot.tallyItemInfoMap?.[sku];
  if (tallyInfo && typeof tallyInfo.closingQty === 'number') {
    closingQty = roundQty(tallyInfo.closingQty);
    if (typeof tallyInfo.rate === 'number' && tallyInfo.rate > 0) {
      unitRate = tallyInfo.rate;
    } else if (typeof tallyInfo.closingValue === 'number' && closingQty > 0) {
      unitRate = roundCurrency(tallyInfo.closingValue / closingQty);
    }
    const netInRange = roundQty(totalInQty - totalOutQty);
    openingQty = roundQty(closingQty - netInRange);
  }

  const computedClosing = roundQty(openingQty + totalInQty - totalOutQty);
  const closingDiff = roundQty(closingQty - computedClosing);

  let running = openingQty;
  const transactions = transactionsInRange.map((entry) => {
    running = roundQty(running + entry.inQty - entry.outQty);
    return {
      ...entry,
      runningBalance: running,
    };
  });

  const openingValue = roundCurrency(Math.max(0, openingQty) * unitRate);
  const closingValue = roundCurrency(Math.max(0, closingQty) * unitRate);

  // Build Store Tally Rows
  const allStores = new Set<string>([
    ...storeItemLedgerMap.keys(),
    ...storeStockLedgerMap.keys(),
  ]);
  if (allStores.size === 0) {
    allStores.add(item.location || DEFAULT_INVENTORY_STORE);
  }

  const storeTallyRows: ItemLedgerStoreTallyRow[] = Array.from(allStores)
    .sort((a, b) => a.localeCompare(b))
    .map((store) => {
      const itemLedgerQty = roundQty(storeItemLedgerMap.get(store) || 0);
      const stockLedgerQty = roundQty(storeStockLedgerMap.get(store) || 0);
      return {
        store,
        uom: item.uom,
        itemLedgerQty,
        stockLedgerQty,
        diff: roundQty(itemLedgerQty - stockLedgerQty),
      };
    });

  const stockLedgerAsOfQty = roundQty(
    storeTallyRows.reduce((sum, row) => sum + row.stockLedgerQty, 0)
  );
  const tallyDiff = roundQty(closingQty - stockLedgerAsOfQty + closingDiff);
  const isTallied = Math.abs(tallyDiff) < 0.001 && Math.abs(closingDiff) < 0.001;

  // Incoming Vendor Receipts & Purchase History in date range (from GRN records)
  const incomingReceipts: ItemLedgerIncomingReceiptRow[] = [];
  for (const grn of grnRecords || []) {
    if (grn.status === 'Pending Approval') continue;
    const grnDate = normalizeInventoryIsoDate(grn.receivingDate || grn.createdAt);
    if (grnDate < fromDate || grnDate > toDate) continue;
    for (const line of grn.items || []) {
      if (normalizeInventorySku(line.itemCode) !== sku) continue;
      const qty = roundQty(line.receivedQuantity || 0);
      if (qty <= 0) continue;
      const rate = roundCurrency(line.receivedRate || line.orderedRate || 0);
      incomingReceipts.push({
        id: `inc-${grn.id}-${line.id}`,
        entryId: `grn-${grn.id}-${line.id}`,
        date: grnDate,
        grnRef: grn.rcvNumber,
        supplierName: grn.vendorName,
        poRef: line.poNumber || (grn.linkedPoNumbers || []).join(', ') || '—',
        receivedQty: qty,
        uom: line.uom || item.uom,
        rate,
        amount: roundCurrency(qty * rate),
        status: grn.status,
        mode: grn.mode,
      });
    }
  }
  incomingReceipts.sort((a, b) => b.date.localeCompare(a.date));

  // Outgoing Movements & Sale Orders in date range
  const outgoingMovements: ItemLedgerOutgoingRow[] = transactions
    .filter((t) => t.outQty > 0)
    .map((t) => ({
      id: `out-${t.id}`,
      entryId: t.id,
      date: t.date,
      reference: t.docRef,
      partyOrDestination: t.partyOrUser,
      directionLabel: t.transactionLabel,
      quantity: t.outQty,
      uom: t.uom,
      rate: t.rate,
      value: t.value,
      source: t.source,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    item,
    fromDate,
    toDate,
    openingQty,
    openingValue,
    totalInQty,
    totalInValue,
    receiptCount,
    totalOutQty,
    totalOutValue,
    issueCount,
    closingQty,
    closingValue,
    stockLedgerAsOfQty,
    tallyDiff,
    isTallied,
    storeTallyRows,
    transactions,
    incomingReceipts,
    outgoingMovements,
  };
}
