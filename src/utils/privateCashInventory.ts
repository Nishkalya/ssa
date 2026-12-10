import { ERPUser } from '../types/erp';
import {
  PrivateCashBookEntry,
  PrivateCustomer,
  PrivateDashboardMetrics,
  PrivateExpense,
  PrivateInventoryRow,
  PrivateInvoice,
  PrivateInvoiceStatus,
  PrivateItem,
  PrivateLineItem,
  PrivatePayment,
  PrivatePaymentMode,
  PrivatePurchase,
  PrivateSale,
  PrivateSettings,
  PrivateStockMovement,
  PrivateSupplier,
  PrivateWorkspaceState,
} from '../types/privateCashInventory';

export const PRIVATE_MODULE_ID = 'private-cash-inventory';
export const PRIVATE_LOCAL_STORAGE_KEY = 'private_cash_inv_workspace_v1';
export const PRIVATE_PAYMENT_MODES: PrivatePaymentMode[] = ['Cash', 'UPI', 'Bank'];
export const PRIVATE_ITEM_UNITS = ['PCS', 'KG', 'BOX', 'ROLL', 'SHEET', 'LTR', 'MTR', 'PKT', 'SET'];
export const PRIVATE_ITEM_CATEGORIES = [
  'General',
  'Packaging',
  'Raw Material',
  'Finished Goods',
  'Hardware',
  'Consumables',
  'Trading Goods',
];
export const PRIVATE_EXPENSE_CATEGORIES = [
  'General Expense',
  'Transport & Freight',
  'Staff & Wages',
  'Office Rent & Utilities',
  'Packaging & Loading',
  'Fuel & Conveyance',
  'Supplier Payout',
  'Miscellaneous',
];

export function getPrivateTodayIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return now.toISOString().slice(0, 10);
}

export function roundMoney(val: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatInr(amount: number, symbol: string = '₹'): string {
  const safe = roundMoney(amount);
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

// ============================================================================
// RBAC & AUTHORIZATION GUARDS (Application-level enforcement matching RLS)
// ============================================================================

export function canAccessPrivateModule(user: ERPUser | null | undefined): boolean {
  if (!user || user.status !== 'Active') return false;
  if (user.role === 'Admin') return true;
  return Boolean(user.permissions?.[PRIVATE_MODULE_ID]?.canRead);
}

export function canMutatePrivateModule(user: ERPUser | null | undefined): boolean {
  if (!canAccessPrivateModule(user)) return false;
  if (user!.role === 'Admin') return true;
  const perms = user!.permissions?.[PRIVATE_MODULE_ID];
  return Boolean(perms?.canCreate || perms?.canEdit);
}

export function canDeletePrivateModule(user: ERPUser | null | undefined): boolean {
  if (!canAccessPrivateModule(user)) return false;
  if (user!.role === 'Admin') return true;
  return Boolean(user!.permissions?.[PRIVATE_MODULE_ID]?.canDelete);
}

// ============================================================================
// INITIAL EMPTY STATE (100% Independent — ZERO Main ERP Data)
// ============================================================================

export function createInitialPrivateState(nowIso: string = new Date().toISOString()): PrivateWorkspaceState {
  const settings: PrivateSettings = {
    id: 'private-default-settings',
    businessTitle: 'Private Cash & Inventory',
    openingCashBalance: 0,
    challanPrefix: 'CH',
    invoicePrefix: 'PINV',
    purchasePrefix: 'PPUR',
    nextChallanSeq: 1,
    nextInvoiceSeq: 1,
    nextPurchaseSeq: 1,
    currencySymbol: '₹',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    settings,
    items: [],
    customers: [],
    suppliers: [],
    purchases: [],
    sales: [],
    invoices: [],
    cashBook: [],
    payments: [],
    stockMovements: [],
    expenses: [],
  };
}

export function formatPrivateDocNumber(prefix: string, seq: number): string {
  const safePrefix = (prefix || 'DOC').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return `${safePrefix}-${String(Math.max(1, Math.floor(seq))).padStart(4, '0')}`;
}

export function makePrivateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

// ============================================================================
// LINE ITEM & DOCUMENT CALCULATIONS
// ============================================================================

export function calculateLineTotal(quantity: number, rate: number, discount: number = 0): number {
  const qty = Math.max(0, Number(quantity) || 0);
  const unitRate = Math.max(0, Number(rate) || 0);
  const disc = Math.max(0, Number(discount) || 0);
  return roundMoney(Math.max(0, qty * unitRate - disc));
}

export function calculateDocumentTotals(
  items: Array<{ quantity: number; rate: number; discount?: number }>,
  overallDiscount: number = 0
): { subtotal: number; discount: number; totalAmount: number } {
  const subtotal = roundMoney(
    items.reduce((sum, line) => sum + calculateLineTotal(line.quantity, line.rate, line.discount || 0), 0)
  );
  const safeDiscount = roundMoney(Math.min(subtotal, Math.max(0, Number(overallDiscount) || 0)));
  const totalAmount = roundMoney(Math.max(0, subtotal - safeDiscount));
  return { subtotal, discount: safeDiscount, totalAmount };
}

export function deriveInvoiceStatus(totalAmount: number, paidAmount: number): PrivateInvoiceStatus {
  const total = roundMoney(totalAmount);
  const paid = roundMoney(paidAmount);
  if (total <= 0 || paid >= total) return 'Paid';
  if (paid > 0) return 'Partial';
  return 'Pending';
}

// ============================================================================
// PRIVATE MASTERS (ITEMS, CUSTOMERS, SUPPLIERS)
// ============================================================================

export interface PrivateItemInput {
  itemName: string;
  itemCode: string;
  category: string;
  unit: string;
  purchaseRate: number;
  saleRate: number;
  openingStock: number;
  description: string;
}

export function validatePrivateItemInput(
  input: PrivateItemInput,
  existingItems: PrivateItem[],
  editingId?: string
): { valid: boolean; error?: string } {
  if (!input.itemName.trim()) return { valid: false, error: 'Item Name is required.' };
  if (!input.itemCode.trim()) return { valid: false, error: 'Item Code is required.' };
  if (!input.unit.trim()) return { valid: false, error: 'Unit is required.' };
  if (Number(input.purchaseRate) < 0 || Number(input.saleRate) < 0) {
    return { valid: false, error: 'Purchase Rate and Sale Rate cannot be negative.' };
  }
  if (Number(input.openingStock) < 0) {
    return { valid: false, error: 'Opening Stock cannot be negative.' };
  }
  const normalizedCode = input.itemCode.trim().toUpperCase();
  const duplicate = existingItems.some(
    (item) => item.id !== editingId && item.itemCode.trim().toUpperCase() === normalizedCode
  );
  if (duplicate) {
    return { valid: false, error: `Item Code "${normalizedCode}" already exists in Private Items.` };
  }
  return { valid: true };
}

export function upsertPrivateItem(
  state: PrivateWorkspaceState,
  input: PrivateItemInput,
  editingId?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; item?: PrivateItem } {
  const check = validatePrivateItemInput(input, state.items, editingId);
  if (!check.valid) return { ok: false, error: check.error, state };

  const cleanCode = input.itemCode.trim().toUpperCase();
  const openingQty = roundMoney(Math.max(0, Number(input.openingStock) || 0));
  const purchaseRate = roundMoney(Math.max(0, Number(input.purchaseRate) || 0));
  const saleRate = roundMoney(Math.max(0, Number(input.saleRate) || 0));

  if (editingId) {
    const existing = state.items.find((i) => i.id === editingId);
    if (!existing) return { ok: false, error: 'Private item not found.', state };
    const updated: PrivateItem = {
      ...existing,
      itemName: input.itemName.trim(),
      itemCode: cleanCode,
      category: input.category.trim() || 'General',
      unit: input.unit.trim().toUpperCase(),
      purchaseRate,
      saleRate,
      openingStock: openingQty,
      description: input.description.trim(),
      updatedAt: nowIso,
    };

    let nextMovements = state.stockMovements;
    if (existing.openingStock !== openingQty) {
      const diff = roundMoney(openingQty - existing.openingStock);
      const adjustMove: PrivateStockMovement = {
        id: makePrivateId('pstm'),
        itemId: updated.id,
        itemCode: updated.itemCode,
        itemName: updated.itemName,
        movementDate: getPrivateTodayIso(),
        movementType: 'ADJUSTMENT',
        quantityIn: diff > 0 ? diff : 0,
        quantityOut: diff < 0 ? Math.abs(diff) : 0,
        unitRate: updated.purchaseRate,
        referenceNumber: 'OPENING-ADJ',
        sourceId: updated.id,
        notes: `Opening stock updated from ${existing.openingStock} to ${openingQty}`,
        createdAt: nowIso,
      };
      nextMovements = [adjustMove, ...state.stockMovements];
    }

    return {
      ok: true,
      item: updated,
      state: {
        ...state,
        items: state.items.map((i) => (i.id === editingId ? updated : i)),
        stockMovements: nextMovements,
      },
    };
  }

  const created: PrivateItem = {
    id: makePrivateId('pitm'),
    itemName: input.itemName.trim(),
    itemCode: cleanCode,
    category: input.category.trim() || 'General',
    unit: input.unit.trim().toUpperCase(),
    purchaseRate,
    saleRate,
    openingStock: openingQty,
    description: input.description.trim(),
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextMovements =
    openingQty > 0
      ? [
          {
            id: makePrivateId('pstm'),
            itemId: created.id,
            itemCode: created.itemCode,
            itemName: created.itemName,
            movementDate: getPrivateTodayIso(),
            movementType: 'OPENING' as const,
            quantityIn: openingQty,
            quantityOut: 0,
            unitRate: purchaseRate,
            referenceNumber: 'OPENING',
            sourceId: created.id,
            notes: `Opening stock balance for ${created.itemName}`,
            createdAt: nowIso,
          },
          ...state.stockMovements,
        ]
      : state.stockMovements;

  return {
    ok: true,
    item: created,
    state: {
      ...state,
      items: [created, ...state.items],
      stockMovements: nextMovements,
    },
  };
}

export function deletePrivateItem(
  state: PrivateWorkspaceState,
  itemId: string
): { ok: boolean; error?: string; state: PrivateWorkspaceState } {
  const usedInPurchase = state.purchases.some((p) => p.items.some((li) => li.itemId === itemId));
  const usedInSale = state.sales.some((s) => s.items.some((li) => li.itemId === itemId));
  if (usedInPurchase || usedInSale) {
    return {
      ok: false,
      error: 'Cannot delete this Private Item because it is used in existing purchases or sales.',
      state,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      items: state.items.filter((i) => i.id !== itemId),
      stockMovements: state.stockMovements.filter((m) => m.itemId !== itemId),
    },
  };
}

export interface PrivatePartyInput {
  name: string;
  mobileNumber: string;
  address: string;
  openingBalance: number;
}

export function upsertPrivateCustomer(
  state: PrivateWorkspaceState,
  input: PrivatePartyInput,
  editingId?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; customer?: PrivateCustomer } {
  if (!input.name.trim()) return { ok: false, error: 'Customer Name is required.', state };
  const cleanBalance = roundMoney(Number(input.openingBalance) || 0);

  if (editingId) {
    const existing = state.customers.find((c) => c.id === editingId);
    if (!existing) return { ok: false, error: 'Private customer not found.', state };
    const updated: PrivateCustomer = {
      ...existing,
      customerName: input.name.trim(),
      mobileNumber: input.mobileNumber.trim(),
      address: input.address.trim(),
      openingBalance: cleanBalance,
      updatedAt: nowIso,
    };
    return {
      ok: true,
      customer: updated,
      state: {
        ...state,
        customers: state.customers.map((c) => (c.id === editingId ? updated : c)),
      },
    };
  }

  const created: PrivateCustomer = {
    id: makePrivateId('pcust'),
    customerName: input.name.trim(),
    mobileNumber: input.mobileNumber.trim(),
    address: input.address.trim(),
    openingBalance: cleanBalance,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    customer: created,
    state: {
      ...state,
      customers: [created, ...state.customers],
    },
  };
}

export function deletePrivateCustomer(
  state: PrivateWorkspaceState,
  customerId: string
): { ok: boolean; error?: string; state: PrivateWorkspaceState } {
  if (state.sales.some((s) => s.customerId === customerId)) {
    return {
      ok: false,
      error: 'Cannot delete this Private Customer because they have linked sales or challans.',
      state,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      customers: state.customers.filter((c) => c.id !== customerId),
    },
  };
}

export function upsertPrivateSupplier(
  state: PrivateWorkspaceState,
  input: PrivatePartyInput,
  editingId?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; supplier?: PrivateSupplier } {
  if (!input.name.trim()) return { ok: false, error: 'Supplier Name is required.', state };
  const cleanBalance = roundMoney(Number(input.openingBalance) || 0);

  if (editingId) {
    const existing = state.suppliers.find((s) => s.id === editingId);
    if (!existing) return { ok: false, error: 'Private supplier not found.', state };
    const updated: PrivateSupplier = {
      ...existing,
      supplierName: input.name.trim(),
      mobileNumber: input.mobileNumber.trim(),
      address: input.address.trim(),
      openingBalance: cleanBalance,
      updatedAt: nowIso,
    };
    return {
      ok: true,
      supplier: updated,
      state: {
        ...state,
        suppliers: state.suppliers.map((s) => (s.id === editingId ? updated : s)),
      },
    };
  }

  const created: PrivateSupplier = {
    id: makePrivateId('psup'),
    supplierName: input.name.trim(),
    mobileNumber: input.mobileNumber.trim(),
    address: input.address.trim(),
    openingBalance: cleanBalance,
    isActive: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    supplier: created,
    state: {
      ...state,
      suppliers: [created, ...state.suppliers],
    },
  };
}

export function deletePrivateSupplier(
  state: PrivateWorkspaceState,
  supplierId: string
): { ok: boolean; error?: string; state: PrivateWorkspaceState } {
  if (state.purchases.some((p) => p.supplierId === supplierId)) {
    return {
      ok: false,
      error: 'Cannot delete this Private Supplier because they have linked purchase bills.',
      state,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      suppliers: state.suppliers.filter((s) => s.id !== supplierId),
    },
  };
}

// ============================================================================
// PRIVATE PURCHASE WORKFLOW
// ============================================================================

export interface RecordPrivatePurchaseInput {
  supplierId: string;
  purchaseDate: string;
  invoiceNumber: string;
  items: Array<{
    itemId: string;
    quantity: number;
    rate: number;
    discount: number;
  }>;
  overallDiscount: number;
  paidAmount: number;
  paymentMode: PrivatePaymentMode;
  notes?: string;
}

export function recordPrivatePurchase(
  state: PrivateWorkspaceState,
  input: RecordPrivatePurchaseInput,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; purchase?: PrivatePurchase } {
  const supplier = state.suppliers.find((s) => s.id === input.supplierId);
  if (!supplier) return { ok: false, error: 'Please select a Private Supplier.', state };
  if (!input.purchaseDate) return { ok: false, error: 'Purchase Date is required.', state };
  if (!input.invoiceNumber.trim()) {
    return { ok: false, error: 'Purchase Invoice Number is required.', state };
  }
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: 'Add at least one Private Item to the purchase.', state };
  }

  const mappedLines: PrivateLineItem[] = [];
  for (const row of input.items) {
    const item = state.items.find((i) => i.id === row.itemId);
    if (!item) return { ok: false, error: 'One or more selected Private Items are invalid.', state };
    const qty = roundMoney(Number(row.quantity) || 0);
    const rate = roundMoney(Number(row.rate) || 0);
    const disc = roundMoney(Math.max(0, Number(row.discount) || 0));
    if (qty <= 0) return { ok: false, error: `Quantity for ${item.itemName} must be greater than 0.`, state };
    if (rate < 0) return { ok: false, error: `Rate for ${item.itemName} cannot be negative.`, state };

    mappedLines.push({
      id: makePrivateId('ppit'),
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      unit: item.unit,
      quantity: qty,
      rate,
      discount: disc,
      lineTotal: calculateLineTotal(qty, rate, disc),
    });
  }

  const { subtotal, discount, totalAmount } = calculateDocumentTotals(mappedLines, input.overallDiscount);
  const paidAmount = roundMoney(Math.max(0, Number(input.paidAmount) || 0));
  if (paidAmount > totalAmount) {
    return {
      ok: false,
      error: `Paid Amount (${formatInr(paidAmount)}) cannot exceed Total Amount (${formatInr(totalAmount)}).`,
      state,
    };
  }
  const pendingAmount = roundMoney(Math.max(0, totalAmount - paidAmount));
  const purchaseNumber = formatPrivateDocNumber(state.settings.purchasePrefix, state.settings.nextPurchaseSeq);

  const purchase: PrivatePurchase = {
    id: makePrivateId('ppur'),
    purchaseNumber,
    supplierId: supplier.id,
    supplierName: supplier.supplierName,
    purchaseDate: input.purchaseDate,
    invoiceNumber: input.invoiceNumber.trim(),
    items: mappedLines,
    subtotal,
    discount,
    totalAmount,
    paidAmount,
    pendingAmount,
    paymentMode: input.paymentMode,
    notes: (input.notes || '').trim(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // Stock Movements for every purchased item
  const newMovements: PrivateStockMovement[] = mappedLines.map((line) => ({
    id: makePrivateId('pstm'),
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    movementDate: purchase.purchaseDate,
    movementType: 'PURCHASE',
    quantityIn: line.quantity,
    quantityOut: 0,
    unitRate: line.rate,
    referenceNumber: purchase.invoiceNumber,
    sourceId: purchase.id,
    notes: `Purchased from ${supplier.supplierName} (${purchase.purchaseNumber})`,
    createdAt: nowIso,
  }));

  // Record ONLY actual paid amount (> 0) into Private Cash Book as CASH_OUT
  const nextCashBook: PrivateCashBookEntry[] =
    paidAmount > 0
      ? [
          {
            id: makePrivateId('pcbk'),
            entryDate: purchase.purchaseDate,
            entryType: 'CASH_OUT',
            partyName: supplier.supplierName,
            amount: paidAmount,
            paymentMode: purchase.paymentMode,
            category: 'Stock Purchase',
            referenceNumber: purchase.invoiceNumber,
            description: `Purchase payment (${purchase.purchaseNumber} / Inv: ${purchase.invoiceNumber})`,
            sourceType: 'PURCHASE',
            sourceId: purchase.id,
            createdAt: nowIso,
          },
          ...state.cashBook,
        ]
      : state.cashBook;

  return {
    ok: true,
    purchase,
    state: {
      ...state,
      settings: {
        ...state.settings,
        nextPurchaseSeq: state.settings.nextPurchaseSeq + 1,
        updatedAt: nowIso,
      },
      purchases: [purchase, ...state.purchases],
      stockMovements: [...newMovements, ...state.stockMovements],
      cashBook: nextCashBook,
    },
  };
}

// ============================================================================
// PRIVATE SALE & KACCHA CHALLAN + NON-GST INVOICE WORKFLOW
// ============================================================================

export interface RecordPrivateSaleInput {
  customerId?: string;
  manualCustomer?: PrivatePartyInput;
  saleDate: string;
  items: Array<{
    itemId: string;
    quantity: number;
    rate: number;
    discount: number;
  }>;
  overallDiscount: number;
  receivedAmount: number;
  paymentMode: PrivatePaymentMode;
  notes?: string;
}

export function recordPrivateSaleAndChallan(
  state: PrivateWorkspaceState,
  input: RecordPrivateSaleInput,
  nowIso: string = new Date().toISOString()
): {
  ok: boolean;
  error?: string;
  state: PrivateWorkspaceState;
  sale?: PrivateSale;
  invoice?: PrivateInvoice;
} {
  let workingState = state;
  let customer: PrivateCustomer | undefined;

  if (input.customerId) {
    customer = workingState.customers.find((c) => c.id === input.customerId);
  } else if (input.manualCustomer && input.manualCustomer.name.trim()) {
    const custRes = upsertPrivateCustomer(workingState, input.manualCustomer, undefined, nowIso);
    if (!custRes.ok || !custRes.customer) {
      return { ok: false, error: custRes.error || 'Could not create customer.', state };
    }
    workingState = custRes.state;
    customer = custRes.customer;
  }

  if (!customer) {
    return { ok: false, error: 'Please select a Private Customer or enter a new customer manually.', state };
  }
  if (!input.saleDate) return { ok: false, error: 'Sale Date is required.', state };
  if (!input.items || input.items.length === 0) {
    return { ok: false, error: 'Add at least one Private Item to the challan.', state };
  }

  const mappedLines: PrivateLineItem[] = [];
  for (const row of input.items) {
    const item = workingState.items.find((i) => i.id === row.itemId);
    if (!item) return { ok: false, error: 'One or more selected Private Items are invalid.', state };
    const qty = roundMoney(Number(row.quantity) || 0);
    const rate = roundMoney(Number(row.rate) || 0);
    const disc = roundMoney(Math.max(0, Number(row.discount) || 0));
    if (qty <= 0) return { ok: false, error: `Quantity for ${item.itemName} must be greater than 0.`, state };
    if (rate < 0) return { ok: false, error: `Rate for ${item.itemName} cannot be negative.`, state };

    mappedLines.push({
      id: makePrivateId('psit'),
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      unit: item.unit,
      quantity: qty,
      rate,
      discount: disc,
      lineTotal: calculateLineTotal(qty, rate, disc),
    });
  }

  const { subtotal, discount, totalAmount } = calculateDocumentTotals(mappedLines, input.overallDiscount);
  const receivedAmount = roundMoney(Math.max(0, Number(input.receivedAmount) || 0));
  if (receivedAmount > totalAmount) {
    return {
      ok: false,
      error: `Received Amount (${formatInr(receivedAmount)}) cannot exceed Total Amount (${formatInr(totalAmount)}).`,
      state,
    };
  }
  const pendingAmount = roundMoney(Math.max(0, totalAmount - receivedAmount));

  const challanNumber = formatPrivateDocNumber(
    workingState.settings.challanPrefix,
    workingState.settings.nextChallanSeq
  );
  const invoiceNumber = formatPrivateDocNumber(
    workingState.settings.invoicePrefix,
    workingState.settings.nextInvoiceSeq
  );

  const sale: PrivateSale = {
    id: makePrivateId('psal'),
    challanNumber,
    invoiceNumber,
    customerId: customer.id,
    customerName: customer.customerName,
    customerMobile: customer.mobileNumber,
    customerAddress: customer.address,
    saleDate: input.saleDate,
    items: mappedLines,
    subtotal,
    discount,
    totalAmount,
    receivedAmount,
    pendingAmount,
    paymentMode: input.paymentMode,
    notes: (input.notes || '').trim(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const invoice: PrivateInvoice = {
    id: makePrivateId('pinv'),
    saleId: sale.id,
    invoiceNumber,
    challanNumber,
    documentType: 'Non-GST Invoice',
    customerId: customer.id,
    customerName: customer.customerName,
    customerMobile: customer.mobileNumber,
    customerAddress: customer.address,
    invoiceDate: sale.saleDate,
    items: mappedLines.map((line) => ({ ...line, id: makePrivateId('piit') })),
    subtotal,
    discount,
    totalAmount,
    paidAmount: receivedAmount,
    pendingAmount,
    status: deriveInvoiceStatus(totalAmount, receivedAmount),
    paymentMode: sale.paymentMode,
    notes: sale.notes,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const newMovements: PrivateStockMovement[] = mappedLines.map((line) => ({
    id: makePrivateId('pstm'),
    itemId: line.itemId,
    itemCode: line.itemCode,
    itemName: line.itemName,
    movementDate: sale.saleDate,
    movementType: 'SALE',
    quantityIn: 0,
    quantityOut: line.quantity,
    unitRate: line.rate,
    referenceNumber: challanNumber,
    sourceId: sale.id,
    notes: `Sold to ${customer!.customerName} (${challanNumber} / ${invoiceNumber})`,
    createdAt: nowIso,
  }));

  // CRITICAL BUSINESS RULE: Do NOT count credit/pending sales as actual cash received.
  // Only add CASH_IN when receivedAmount > 0!
  const nextCashBook: PrivateCashBookEntry[] =
    receivedAmount > 0
      ? [
          {
            id: makePrivateId('pcbk'),
            entryDate: sale.saleDate,
            entryType: 'CASH_IN',
            partyName: customer.customerName,
            amount: receivedAmount,
            paymentMode: sale.paymentMode,
            category: 'Sale Receipt',
            referenceNumber: invoiceNumber,
            description: `Sale receipt against ${challanNumber} / ${invoiceNumber}`,
            sourceType: 'SALE',
            sourceId: sale.id,
            createdAt: nowIso,
          },
          ...workingState.cashBook,
        ]
      : workingState.cashBook;

  return {
    ok: true,
    sale,
    invoice,
    state: {
      ...workingState,
      settings: {
        ...workingState.settings,
        nextChallanSeq: workingState.settings.nextChallanSeq + 1,
        nextInvoiceSeq: workingState.settings.nextInvoiceSeq + 1,
        updatedAt: nowIso,
      },
      sales: [sale, ...workingState.sales],
      invoices: [invoice, ...workingState.invoices],
      stockMovements: [...newMovements, ...workingState.stockMovements],
      cashBook: nextCashBook,
    },
  };
}

// ============================================================================
// PRIVATE CASH BOOK (CASH IN / CASH OUT / EXPENSE) & SETTLEMENTS
// ============================================================================

export interface RecordCashInInput {
  date: string;
  receivedFrom: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  referenceNumber: string;
  description: string;
}

export function recordPrivateCashIn(
  state: PrivateWorkspaceState,
  input: RecordCashInInput,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; entry?: PrivateCashBookEntry } {
  if (!input.date) return { ok: false, error: 'Date is required.', state };
  if (!input.receivedFrom.trim()) return { ok: false, error: 'Received From is required.', state };
  const amount = roundMoney(Number(input.amount) || 0);
  if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0.', state };

  const entry: PrivateCashBookEntry = {
    id: makePrivateId('pcbk'),
    entryDate: input.date,
    entryType: 'CASH_IN',
    partyName: input.receivedFrom.trim(),
    amount,
    paymentMode: input.paymentMode,
    category: 'Cash In Receipt',
    referenceNumber: input.referenceNumber.trim(),
    description: input.description.trim(),
    sourceType: 'MANUAL',
    createdAt: nowIso,
  };

  return {
    ok: true,
    entry,
    state: {
      ...state,
      cashBook: [entry, ...state.cashBook],
    },
  };
}

export interface RecordCashOutInput {
  date: string;
  paidTo: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  expenseCategory: string;
  referenceNumber: string;
  description: string;
}

export function recordPrivateCashOut(
  state: PrivateWorkspaceState,
  input: RecordCashOutInput,
  nowIso: string = new Date().toISOString()
): {
  ok: boolean;
  error?: string;
  state: PrivateWorkspaceState;
  entry?: PrivateCashBookEntry;
  expense?: PrivateExpense;
} {
  if (!input.date) return { ok: false, error: 'Date is required.', state };
  if (!input.paidTo.trim()) return { ok: false, error: 'Paid To is required.', state };
  const amount = roundMoney(Number(input.amount) || 0);
  if (amount <= 0) return { ok: false, error: 'Amount must be greater than 0.', state };
  const category = input.expenseCategory.trim() || 'General Expense';

  const entry: PrivateCashBookEntry = {
    id: makePrivateId('pcbk'),
    entryDate: input.date,
    entryType: 'CASH_OUT',
    partyName: input.paidTo.trim(),
    amount,
    paymentMode: input.paymentMode,
    category,
    referenceNumber: input.referenceNumber.trim(),
    description: input.description.trim(),
    sourceType: 'EXPENSE',
    createdAt: nowIso,
  };

  const expense: PrivateExpense = {
    id: makePrivateId('pexp'),
    expenseDate: input.date,
    paidTo: input.paidTo.trim(),
    category,
    amount,
    paymentMode: input.paymentMode,
    referenceNumber: input.referenceNumber.trim(),
    description: input.description.trim(),
    cashBookEntryId: entry.id,
    createdAt: nowIso,
  };

  return {
    ok: true,
    entry,
    expense,
    state: {
      ...state,
      cashBook: [entry, ...state.cashBook],
      expenses: [expense, ...state.expenses],
    },
  };
}

export interface RecordPrivateSettlementInput {
  partyType: 'CUSTOMER' | 'SUPPLIER';
  linkedDocId: string;
  paymentDate: string;
  amount: number;
  paymentMode: PrivatePaymentMode;
  referenceNumber: string;
  description: string;
}

export function recordPrivateSettlement(
  state: PrivateWorkspaceState,
  input: RecordPrivateSettlementInput,
  nowIso: string = new Date().toISOString()
): { ok: boolean; error?: string; state: PrivateWorkspaceState; payment?: PrivatePayment } {
  const amount = roundMoney(Number(input.amount) || 0);
  if (amount <= 0) return { ok: false, error: 'Settlement amount must be greater than 0.', state };
  if (!input.paymentDate) return { ok: false, error: 'Payment date is required.', state };

  if (input.partyType === 'CUSTOMER') {
    const inv = state.invoices.find((i) => i.id === input.linkedDocId);
    if (!inv) return { ok: false, error: 'Selected Private Invoice not found.', state };
    if (amount > inv.pendingAmount) {
      return {
        ok: false,
        error: `Amount exceeds pending invoice balance (${formatInr(inv.pendingAmount)}).`,
        state,
      };
    }

    const nextPaid = roundMoney(inv.paidAmount + amount);
    const nextPending = roundMoney(Math.max(0, inv.totalAmount - nextPaid));
    const payment: PrivatePayment = {
      id: makePrivateId('ppay'),
      paymentDate: input.paymentDate,
      partyType: 'CUSTOMER',
      partyId: inv.customerId,
      partyName: inv.customerName,
      linkedDocType: 'INVOICE',
      linkedDocId: inv.id,
      linkedDocNumber: inv.invoiceNumber,
      amount,
      paymentMode: input.paymentMode,
      referenceNumber: input.referenceNumber.trim(),
      description: input.description.trim() || `Due receipt for ${inv.invoiceNumber}`,
      createdAt: nowIso,
    };

    const cashEntry: PrivateCashBookEntry = {
      id: makePrivateId('pcbk'),
      entryDate: input.paymentDate,
      entryType: 'CASH_IN',
      partyName: inv.customerName,
      amount,
      paymentMode: input.paymentMode,
      category: 'Customer Due Collection',
      referenceNumber: input.referenceNumber.trim() || inv.invoiceNumber,
      description: payment.description,
      sourceType: 'SETTLEMENT',
      sourceId: payment.id,
      createdAt: nowIso,
    };

    return {
      ok: true,
      payment,
      state: {
        ...state,
        invoices: state.invoices.map((i) =>
          i.id === inv.id
            ? {
                ...i,
                paidAmount: nextPaid,
                pendingAmount: nextPending,
                status: deriveInvoiceStatus(i.totalAmount, nextPaid),
                updatedAt: nowIso,
              }
            : i
        ),
        sales: state.sales.map((s) =>
          s.id === inv.saleId
            ? {
                ...s,
                receivedAmount: nextPaid,
                pendingAmount: nextPending,
                updatedAt: nowIso,
              }
            : s
        ),
        payments: [payment, ...state.payments],
        cashBook: [cashEntry, ...state.cashBook],
      },
    };
  }

  // SUPPLIER payment settlement
  const pur = state.purchases.find((p) => p.id === input.linkedDocId);
  if (!pur) return { ok: false, error: 'Selected Private Purchase not found.', state };
  if (amount > pur.pendingAmount) {
    return {
      ok: false,
      error: `Amount exceeds pending supplier balance (${formatInr(pur.pendingAmount)}).`,
      state,
    };
  }

  const nextPaid = roundMoney(pur.paidAmount + amount);
  const nextPending = roundMoney(Math.max(0, pur.totalAmount - nextPaid));
  const payment: PrivatePayment = {
    id: makePrivateId('ppay'),
    paymentDate: input.paymentDate,
    partyType: 'SUPPLIER',
    partyId: pur.supplierId,
    partyName: pur.supplierName,
    linkedDocType: 'PURCHASE',
    linkedDocId: pur.id,
    linkedDocNumber: pur.purchaseNumber,
    amount,
    paymentMode: input.paymentMode,
    referenceNumber: input.referenceNumber.trim(),
    description: input.description.trim() || `Supplier payout for ${pur.purchaseNumber}`,
    createdAt: nowIso,
  };

  const cashEntry: PrivateCashBookEntry = {
    id: makePrivateId('pcbk'),
    entryDate: input.paymentDate,
    entryType: 'CASH_OUT',
    partyName: pur.supplierName,
    amount,
    paymentMode: input.paymentMode,
    category: 'Supplier Payout',
    referenceNumber: input.referenceNumber.trim() || pur.invoiceNumber,
    description: payment.description,
    sourceType: 'SETTLEMENT',
    sourceId: payment.id,
    createdAt: nowIso,
  };

  return {
    ok: true,
    payment,
    state: {
      ...state,
      purchases: state.purchases.map((p) =>
        p.id === pur.id
          ? {
              ...p,
              paidAmount: nextPaid,
              pendingAmount: nextPending,
              updatedAt: nowIso,
            }
          : p
      ),
      payments: [payment, ...state.payments],
      cashBook: [cashEntry, ...state.cashBook],
    },
  };
}

// ============================================================================
// PRIVATE INVENTORY CALCULATION (EXACT FORMULA: Opening + Purchased - Sold)
// ============================================================================

export function computePrivateInventoryRows(state: PrivateWorkspaceState): PrivateInventoryRow[] {
  const purchasedByItem = new Map<string, number>();
  const soldByItem = new Map<string, number>();

  for (const pur of state.purchases) {
    for (const line of pur.items) {
      purchasedByItem.set(line.itemId, roundMoney((purchasedByItem.get(line.itemId) || 0) + line.quantity));
    }
  }

  for (const sale of state.sales) {
    for (const line of sale.items) {
      soldByItem.set(line.itemId, roundMoney((soldByItem.get(line.itemId) || 0) + line.quantity));
    }
  }

  return state.items.map((item) => {
    const openingStock = roundMoney(item.openingStock);
    const purchasedQty = roundMoney(purchasedByItem.get(item.id) || 0);
    const soldQty = roundMoney(soldByItem.get(item.id) || 0);
    const availableQty = roundMoney(openingStock + purchasedQty - soldQty);
    const stockValue = roundMoney(Math.max(0, availableQty) * item.purchaseRate);

    return {
      id: `pinvstock-${item.id}`,
      itemId: item.id,
      itemCode: item.itemCode,
      itemName: item.itemName,
      category: item.category,
      unit: item.unit,
      purchaseRate: item.purchaseRate,
      saleRate: item.saleRate,
      openingStock,
      purchasedQty,
      soldQty,
      availableQty,
      stockValue,
      updatedAt: item.updatedAt,
    };
  });
}

// ============================================================================
// DASHBOARD & REPORTS CALCULATIONS (ALL 10 REPORTS)
// ============================================================================

export interface PrivatePartyOutstandingRow {
  partyId: string;
  partyName: string;
  mobileNumber: string;
  openingBalance: number;
  totalBilled: number;
  totalSettled: number;
  pendingAmount: number;
  docCount: number;
}

export function computeCustomerOutstandings(state: PrivateWorkspaceState): PrivatePartyOutstandingRow[] {
  return state.customers.map((cust) => {
    const custInvoices = state.invoices.filter((i) => i.customerId === cust.id);
    const totalBilled = roundMoney(custInvoices.reduce((s, i) => s + i.totalAmount, 0));
    const totalSettled = roundMoney(custInvoices.reduce((s, i) => s + i.paidAmount, 0));
    const invoicePending = roundMoney(custInvoices.reduce((s, i) => s + i.pendingAmount, 0));
    const pendingAmount = roundMoney(cust.openingBalance + invoicePending);

    return {
      partyId: cust.id,
      partyName: cust.customerName,
      mobileNumber: cust.mobileNumber,
      openingBalance: roundMoney(cust.openingBalance),
      totalBilled,
      totalSettled,
      pendingAmount,
      docCount: custInvoices.length,
    };
  });
}

export function computeSupplierOutstandings(state: PrivateWorkspaceState): PrivatePartyOutstandingRow[] {
  return state.suppliers.map((sup) => {
    const supPurchases = state.purchases.filter((p) => p.supplierId === sup.id);
    const totalBilled = roundMoney(supPurchases.reduce((s, p) => s + p.totalAmount, 0));
    const totalSettled = roundMoney(supPurchases.reduce((s, p) => s + p.paidAmount, 0));
    const purchasePending = roundMoney(supPurchases.reduce((s, p) => s + p.pendingAmount, 0));
    const pendingAmount = roundMoney(sup.openingBalance + purchasePending);

    return {
      partyId: sup.id,
      partyName: sup.supplierName,
      mobileNumber: sup.mobileNumber,
      openingBalance: roundMoney(sup.openingBalance),
      totalBilled,
      totalSettled,
      pendingAmount,
      docCount: supPurchases.length,
    };
  });
}

export function computePrivateDashboardMetrics(state: PrivateWorkspaceState): PrivateDashboardMetrics {
  const openingCashBalance = roundMoney(state.settings.openingCashBalance);
  const totalCashIn = roundMoney(
    state.cashBook.filter((e) => e.entryType === 'CASH_IN').reduce((s, e) => s + e.amount, 0)
  );
  const totalCashOut = roundMoney(
    state.cashBook.filter((e) => e.entryType === 'CASH_OUT').reduce((s, e) => s + e.amount, 0)
  );
  const currentCashBalance = roundMoney(openingCashBalance + totalCashIn - totalCashOut);

  const totalPurchase = roundMoney(state.purchases.reduce((s, p) => s + p.totalAmount, 0));
  const totalSale = roundMoney(state.sales.reduce((s, sa) => s + sa.totalAmount, 0));

  const inventoryRows = computePrivateInventoryRows(state);
  const availableStockUnits = roundMoney(inventoryRows.reduce((s, r) => s + r.availableQty, 0));
  const availableStockValue = roundMoney(inventoryRows.reduce((s, r) => s + r.stockValue, 0));

  const customerOutstandingTotal = roundMoney(
    computeCustomerOutstandings(state).reduce((s, r) => s + Math.max(0, r.pendingAmount), 0)
  );
  const supplierOutstandingTotal = roundMoney(
    computeSupplierOutstandings(state).reduce((s, r) => s + Math.max(0, r.pendingAmount), 0)
  );
  const totalExpenses = roundMoney(state.expenses.reduce((s, e) => s + e.amount, 0));

  return {
    openingCashBalance,
    totalCashIn,
    totalCashOut,
    currentCashBalance,
    totalPurchase,
    totalSale,
    availableStockUnits,
    availableStockValue,
    customerOutstandingTotal,
    supplierOutstandingTotal,
    totalExpenses,
  };
}

export function isDateInRange(dateStr: string, fromDate: string, toDate: string): boolean {
  if (!dateStr) return true;
  if (fromDate && dateStr < fromDate) return false;
  if (toDate && dateStr > toDate) return false;
  return true;
}

export interface ProfitSummaryMetrics {
  totalSalesRevenue: number;
  estimatedCostOfGoodsSold: number;
  grossTradingProfit: number;
  totalPurchasesValue: number;
  totalOperatingExpenses: number;
  netEstimatedProfit: number;
  actualCashIn: number;
  actualCashOut: number;
  netCashFlow: number;
}

export function computeProfitSummary(
  state: PrivateWorkspaceState,
  fromDate: string = '',
  toDate: string = ''
): ProfitSummaryMetrics {
  const itemCostMap = new Map<string, number>();
  for (const item of state.items) {
    itemCostMap.set(item.id, item.purchaseRate);
  }

  const filteredSales = state.sales.filter((s) => isDateInRange(s.saleDate, fromDate, toDate));
  const filteredPurchases = state.purchases.filter((p) => isDateInRange(p.purchaseDate, fromDate, toDate));
  const filteredExpenses = state.expenses.filter((e) => isDateInRange(e.expenseDate, fromDate, toDate));
  const filteredCash = state.cashBook.filter((c) => isDateInRange(c.entryDate, fromDate, toDate));

  const totalSalesRevenue = roundMoney(filteredSales.reduce((s, x) => s + x.totalAmount, 0));
  const estimatedCostOfGoodsSold = roundMoney(
    filteredSales.reduce(
      (sum, sale) =>
        sum +
        sale.items.reduce(
          (lineSum, line) => lineSum + line.quantity * (itemCostMap.get(line.itemId) || 0),
          0
        ),
      0
    )
  );
  const grossTradingProfit = roundMoney(totalSalesRevenue - estimatedCostOfGoodsSold);
  const totalPurchasesValue = roundMoney(filteredPurchases.reduce((s, x) => s + x.totalAmount, 0));
  const totalOperatingExpenses = roundMoney(filteredExpenses.reduce((s, x) => s + x.amount, 0));
  const netEstimatedProfit = roundMoney(grossTradingProfit - totalOperatingExpenses);
  const actualCashIn = roundMoney(
    filteredCash.filter((c) => c.entryType === 'CASH_IN').reduce((s, x) => s + x.amount, 0)
  );
  const actualCashOut = roundMoney(
    filteredCash.filter((c) => c.entryType === 'CASH_OUT').reduce((s, x) => s + x.amount, 0)
  );
  const netCashFlow = roundMoney(actualCashIn - actualCashOut);

  return {
    totalSalesRevenue,
    estimatedCostOfGoodsSold,
    grossTradingProfit,
    totalPurchasesValue,
    totalOperatingExpenses,
    netEstimatedProfit,
    actualCashIn,
    actualCashOut,
    netCashFlow,
  };
}

// ============================================================================
// SAFE EXCEL SPREADSHEET EXPORT (Neutralizes Formula Injection & XML-escapes)
// ============================================================================

export function sanitizeExcelCellValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Neutralize spreadsheet formula injection characters (=, +, -, @, \t, \r)
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildExcelSpreadsheetXml(
  sheetTitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): string {
  const safeSheetName = escapeXml(sheetTitle.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Report');

  const headerCells = headers
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(
          sanitizeExcelCellValue(h)
        )}</Data></Cell>`
    )
    .join('');

  const dataRows = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`;
          }
          return `<Cell><Data ss:Type="String">${escapeXml(
            sanitizeExcelCellValue(cell)
          )}</Data></Cell>`;
        })
        .join('');
      return `<Row>${cells}</Row>`;
    })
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
 <Worksheet ss:Name="${safeSheetName}">
  <Table>
   <Row>${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

export function downloadExcelXml(filename: string, xmlContent: string): void {
  const blob = new Blob([xmlContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
