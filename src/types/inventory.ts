export type ManualMovementType =
  | 'Stock IN'
  | 'Stock OUT'
  | 'Indent Clearance'
  | 'Stock Adjustment';

export type StockDirection = 'IN' | 'OUT';

export type InventoryEntrySource =
  | 'grn'
  | 'sale-order'
  | 'marketing-issue'
  | 'marketing-return'
  | 'manual'
  | 'tally_import';

export interface ManualStockMovement {
  id: string;
  docNumber: string;
  date: string; // YYYY-MM-DD
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  movementType: ManualMovementType;
  direction: StockDirection;
  quantity: number; // Always positive; direction determines IN vs OUT
  rate: number;
  store: string;
  orderNo?: string;
  partyOrUser: string;
  remarks?: string;
  createdBy: string;
  createdAt: string;
}

export interface CreateManualMovementInput {
  itemCode: string;
  movementType: ManualMovementType;
  direction: StockDirection;
  quantity: number;
  date: string;
  store: string;
  rate: number;
  docNumber?: string;
  orderNo?: string;
  partyOrUser: string;
  remarks?: string;
}

export interface InventoryLedgerEntry {
  id: string;
  source: InventoryEntrySource;
  sourceRecordId: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  transactionLabel: string;
  docRef: string;
  orderNo: string;
  partyOrUser: string;
  store: string;
  direction: StockDirection;
  inQty: number;
  outQty: number;
  rate: number;
  value: number;
  isIndentClearance: boolean;
  status?: string;
  remarks?: string;
  canDelete?: boolean;
}

export type StockLedgerHealth = 'Out of stock' | 'Low stock' | 'In stock';

export interface StoreBalanceBreakdown {
  store: string;
  uom: string;
  balance: number;
}

export interface StockLedgerAccountRow {
  itemId: string;
  code: string;
  itemName: string;
  size: string;
  category: string;
  uom: string;
  location: string;
  reorderLevel: number;
  currentBalance: number;
  totalIn: number;
  totalOut: number;
  unitRate: number;
  stockValue: number;
  ledgerStatus: StockLedgerHealth;
  storeBreakdown: StoreBalanceBreakdown[];
}

export interface InventoryLedgerSnapshot {
  entries: InventoryLedgerEntry[];
  recentMovements: InventoryLedgerEntry[];
  stockLedgerRows: StockLedgerAccountRow[];
  warehouseStock: Record<string, number>;
  rateByCode: Record<string, number>;
  totalStockUnits: number;
  trackedItemsCount: number;
  totalMovementsCount: number;
  totalInventoryValue: number;
  tallyItemInfoMap?: Record<string, { openingQty?: number; closingQty?: number; closingValue?: number; rate?: number }>;
}

export interface ItemLedgerStoreTallyRow {
  store: string;
  uom: string;
  itemLedgerQty: number;
  stockLedgerQty: number;
  diff: number;
}

export interface ItemLedgerIncomingReceiptRow {
  id: string;
  entryId: string;
  date: string;
  grnRef: string;
  supplierName: string;
  poRef: string;
  receivedQty: number;
  uom: string;
  rate: number;
  amount: number;
  status: string;
  mode: 'Warehouse' | 'Direct Shipment';
}

export interface ItemLedgerOutgoingRow {
  id: string;
  entryId: string;
  date: string;
  reference: string;
  partyOrDestination: string;
  directionLabel: string;
  quantity: number;
  uom: string;
  rate: number;
  value: number;
  source: InventoryEntrySource;
}

export interface ItemLedgerReport {
  item: StockLedgerAccountRow;
  fromDate: string;
  toDate: string;
  openingQty: number;
  openingValue: number;
  totalInQty: number;
  totalInValue: number;
  receiptCount: number;
  totalOutQty: number;
  totalOutValue: number;
  issueCount: number;
  closingQty: number;
  closingValue: number;
  stockLedgerAsOfQty: number;
  tallyDiff: number;
  isTallied: boolean;
  storeTallyRows: ItemLedgerStoreTallyRow[];
  transactions: Array<InventoryLedgerEntry & { runningBalance: number }>;
  incomingReceipts: ItemLedgerIncomingReceiptRow[];
  outgoingMovements: ItemLedgerOutgoingRow[];
}
