import { ERPUser } from '../types/erp';
import { WarehouseStockMap } from '../types/saleOrders';
import {
  AdminMarketingMetrics,
  CreateMarketingInvoiceInput,
  EmployeeMarketingMetrics,
  EmployeeStockBalanceItem,
  EnrichedMarketingInvoice,
  IssueStockInput,
  MarketingInvoice,
  MarketingInvoiceLineItem,
  MarketingInvoiceStatus,
  MarketingPaymentRecord,
  MarketingStockIssue,
  RecordMarketingPaymentInput,
} from '../types/marketingSales';

export const MARKETING_GST_OPTIONS = [0, 5, 12, 18, 28];

export function formatMarketingINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₹${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function roundMoney(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

export function calculateMarketingLineItem(input: {
  id?: string;
  itemId?: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  uom: string;
  qty: number;
  rate: number;
  gstPercent: number;
}): MarketingInvoiceLineItem {
  const safeQty = Number.isFinite(input.qty) ? Math.max(0, input.qty) : 0;
  const safeRate = Number.isFinite(input.rate) ? Math.max(0, input.rate) : 0;
  const safeGst = Number.isFinite(input.gstPercent) ? Math.max(0, input.gstPercent) : 0;
  const taxableAmount = roundMoney(safeQty * safeRate);
  const gstAmount = roundMoney(taxableAmount * (safeGst / 100));
  const amount = roundMoney(taxableAmount + gstAmount);

  return {
    id: input.id || `mli-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: input.itemId,
    itemCode: input.itemCode.trim().toUpperCase(),
    itemName: input.itemName.trim(),
    itemSize: input.itemSize.trim(),
    uom: input.uom.trim() || 'PCS',
    qty: safeQty,
    rate: safeRate,
    gstPercent: safeGst,
    taxableAmount,
    gstAmount,
    amount,
  };
}

export function calculateMarketingInvoiceTotals(items: MarketingInvoiceLineItem[]): {
  subtotal: number;
  totalGst: number;
  grandTotal: number;
} {
  let subtotal = 0;
  let totalGst = 0;

  for (const item of items) {
    subtotal += Number.isFinite(item.taxableAmount) ? item.taxableAmount : item.qty * item.rate;
    totalGst += Number.isFinite(item.gstAmount)
      ? item.gstAmount
      : item.qty * item.rate * (item.gstPercent / 100);
  }

  return {
    subtotal: roundMoney(subtotal),
    totalGst: roundMoney(totalGst),
    grandTotal: roundMoney(subtotal + totalGst),
  };
}

export function computeEmployeeStockBalances(
  employeeId: string,
  stockIssues: MarketingStockIssue[],
  invoices: MarketingInvoice[]
): EmployeeStockBalanceItem[] {
  const map = new Map<string, EmployeeStockBalanceItem>();

  for (const issue of stockIssues) {
    if (issue.employeeId !== employeeId) continue;
    const key = issue.itemCode.trim().toUpperCase();
    const existing = map.get(key) || {
      itemCode: key,
      itemId: issue.itemId,
      itemName: issue.itemName,
      itemSize: issue.itemSize || '',
      uom: issue.uom || 'PCS',
      issuedQty: 0,
      returnedQty: 0,
      soldQty: 0,
      availableQty: 0,
      lastIssueDate: issue.issueDate,
    };

    if (issue.quantity >= 0) {
      existing.issuedQty = roundMoney(existing.issuedQty + issue.quantity);
    } else {
      existing.returnedQty = roundMoney(existing.returnedQty + Math.abs(issue.quantity));
    }

    if (issue.issueDate && (!existing.lastIssueDate || issue.issueDate > existing.lastIssueDate)) {
      existing.lastIssueDate = issue.issueDate;
    }

    map.set(key, existing);
  }

  for (const inv of invoices) {
    if (inv.employeeId !== employeeId) continue;
    for (const line of inv.items) {
      const key = line.itemCode.trim().toUpperCase();
      const existing = map.get(key) || {
        itemCode: key,
        itemId: line.itemId,
        itemName: line.itemName,
        itemSize: line.itemSize || '',
        uom: line.uom || 'PCS',
        issuedQty: 0,
        returnedQty: 0,
        soldQty: 0,
        availableQty: 0,
        lastIssueDate: inv.invoiceDate,
      };
      existing.soldQty = roundMoney(existing.soldQty + line.qty);
      map.set(key, existing);
    }
  }

  const result: EmployeeStockBalanceItem[] = [];
  for (const item of map.values()) {
    const netAvailable = roundMoney(item.issuedQty - item.returnedQty - item.soldQty);
    result.push({
      ...item,
      availableQty: Math.max(0, netAvailable),
    });
  }

  return result.sort((a, b) => b.availableQty - a.availableQty || a.itemName.localeCompare(b.itemName));
}

export function enrichMarketingInvoices(
  invoices: MarketingInvoice[],
  payments: MarketingPaymentRecord[]
): EnrichedMarketingInvoice[] {
  const paymentMap = new Map<string, MarketingPaymentRecord[]>();
  for (const p of payments) {
    const arr = paymentMap.get(p.invoiceId) || [];
    arr.push(p);
    paymentMap.set(p.invoiceId, arr);
  }

  return invoices
    .map((inv) => {
      const invPayments = (paymentMap.get(inv.id) || []).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      const rawCollected = invPayments.reduce((sum, p) => sum + (Number.isFinite(p.amount) ? p.amount : 0), 0);
      const collectedAmount = roundMoney(Math.min(inv.grandTotal, rawCollected));
      const pendingDue = roundMoney(Math.max(0, inv.grandTotal - collectedAmount));

      let paymentStatus: MarketingInvoiceStatus = 'Unpaid';
      if (pendingDue <= 0.009 && inv.grandTotal > 0) {
        paymentStatus = 'Paid';
      } else if (collectedAmount > 0) {
        paymentStatus = 'Partial';
      }

      return {
        ...inv,
        collectedAmount,
        pendingDue,
        paymentStatus,
        payments: invPayments,
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function computeEmployeeMarketingMetrics(
  user: Pick<ERPUser, 'id' | 'name' | 'userId' | 'role'>,
  stockIssues: MarketingStockIssue[],
  invoices: MarketingInvoice[],
  payments: MarketingPaymentRecord[]
): EmployeeMarketingMetrics {
  const stockBalances = computeEmployeeStockBalances(user.id, stockIssues, invoices);
  const empInvoices = enrichMarketingInvoices(
    invoices.filter((inv) => inv.employeeId === user.id),
    payments
  );

  const stockIssued = roundMoney(
    stockBalances.reduce((sum, s) => sum + Math.max(0, s.issuedQty - s.returnedQty), 0)
  );
  const stockReturned = roundMoney(stockBalances.reduce((sum, s) => sum + s.returnedQty, 0));
  const stockSold = roundMoney(stockBalances.reduce((sum, s) => sum + s.soldQty, 0));
  const availableStock = roundMoney(stockBalances.reduce((sum, s) => sum + s.availableQty, 0));
  const totalSales = roundMoney(empInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0));
  const collected = roundMoney(empInvoices.reduce((sum, inv) => sum + inv.collectedAmount, 0));
  const pendingDues = roundMoney(empInvoices.reduce((sum, inv) => sum + inv.pendingDue, 0));

  return {
    employeeId: user.id,
    employeeName: user.name,
    employeeUserId: user.userId,
    role: user.role,
    stockIssued,
    stockReturned,
    stockSold,
    availableStock,
    invoiceCount: empInvoices.length,
    totalSales,
    collected,
    pendingDues,
    stockBalances,
    invoices: empInvoices,
  };
}

export function computeAdminMarketingMetrics(
  users: ERPUser[],
  stockIssues: MarketingStockIssue[],
  invoices: MarketingInvoice[],
  payments: MarketingPaymentRecord[]
): AdminMarketingMetrics {
  // Include all ERP users + any historical employee IDs referenced in issues/invoices
  const userMap = new Map<string, Pick<ERPUser, 'id' | 'name' | 'userId' | 'role'>>();
  for (const u of users) {
    userMap.set(u.id, u);
  }
  for (const issue of stockIssues) {
    if (!userMap.has(issue.employeeId)) {
      userMap.set(issue.employeeId, {
        id: issue.employeeId,
        name: issue.employeeName,
        userId: issue.employeeUserId,
        role: 'Sales Executive',
      });
    }
  }
  for (const inv of invoices) {
    if (!userMap.has(inv.employeeId)) {
      userMap.set(inv.employeeId, {
        id: inv.employeeId,
        name: inv.employeeName,
        userId: inv.employeeUserId,
        role: 'Sales Executive',
      });
    }
  }

  const employeeRows = Array.from(userMap.values()).map((u) =>
    computeEmployeeMarketingMetrics(u, stockIssues, invoices, payments)
  );

  const totalIssued = roundMoney(employeeRows.reduce((sum, r) => sum + r.stockIssued, 0));
  const remainingStock = roundMoney(employeeRows.reduce((sum, r) => sum + r.availableStock, 0));
  const totalSold = roundMoney(employeeRows.reduce((sum, r) => sum + r.stockSold, 0));
  const totalSales = roundMoney(employeeRows.reduce((sum, r) => sum + r.totalSales, 0));
  const totalCollected = roundMoney(employeeRows.reduce((sum, r) => sum + r.collected, 0));
  const totalPendingDues = roundMoney(employeeRows.reduce((sum, r) => sum + r.pendingDues, 0));
  const invoiceCount = employeeRows.reduce((sum, r) => sum + r.invoiceCount, 0);

  return {
    totalIssued,
    remainingStock,
    totalSold,
    totalSales,
    totalCollected,
    totalPendingDues,
    invoiceCount,
    employeeRows,
  };
}

export function validateStockIssue(
  input: IssueStockInput,
  warehouseStock: WarehouseStockMap
): { valid: boolean; error?: string; mainStockAvailable: number } {
  const code = (input.itemCode || '').trim().toUpperCase();
  const mainStockAvailable = Number.isFinite(warehouseStock[code]) ? Math.max(0, warehouseStock[code]) : 0;

  if (!input.employeeId || !input.employeeId.trim()) {
    return { valid: false, error: 'Please select a field sales employee.', mainStockAvailable };
  }
  if (!code || !input.itemName || !input.itemName.trim()) {
    return { valid: false, error: 'Please select an item to issue.', mainStockAvailable };
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    return { valid: false, error: 'Issue quantity must be greater than 0.', mainStockAvailable };
  }
  if (!input.allowMainStockOverride && input.quantity > mainStockAvailable) {
    return {
      valid: false,
      error: `Insufficient Main Inventory stock for ${code} (Available: ${mainStockAvailable}, Requested: ${input.quantity}). Receive stock via Purchase Receiving or enable Direct Opening Allocation.`,
      mainStockAvailable,
    };
  }

  return { valid: true, mainStockAvailable };
}

export function buildStockIssueRecord(
  input: IssueStockInput,
  employee: Pick<ERPUser, 'id' | 'name' | 'userId'>,
  existingIssues: MarketingStockIssue[],
  issuedByName: string
): MarketingStockIssue {
  const nextSeq = existingIssues.filter((i) => i.quantity > 0).length + 1;
  return {
    id: `mki-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    issueNumber: `ISS-${String(nextSeq).padStart(3, '0')}`,
    employeeId: employee.id,
    employeeName: employee.name,
    employeeUserId: employee.userId,
    itemId: input.itemId,
    itemCode: input.itemCode.trim().toUpperCase(),
    itemName: input.itemName.trim(),
    itemSize: input.itemSize.trim(),
    uom: input.uom.trim() || 'PCS',
    quantity: roundMoney(input.quantity),
    issueDate: input.issueDate || getTodayIsoDate(),
    issuedByName,
    notes: input.notes?.trim() || undefined,
    deductedFromMainInventory: !input.allowMainStockOverride,
    createdAt: new Date().toISOString(),
  };
}

export function validateStockIssueBatch(
  inputs: IssueStockInput[],
  warehouseStock: WarehouseStockMap
): { valid: boolean; error?: string } {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    return { valid: false, error: 'Select at least one item to allocate.' };
  }

  const requestedByCode = new Map<string, { total: number; override: boolean; label: string }>();

  for (const input of inputs) {
    const check = validateStockIssue(input, warehouseStock);
    if (!check.valid) {
      return { valid: false, error: check.error };
    }
    const code = (input.itemCode || '').trim().toUpperCase();
    const prev = requestedByCode.get(code) || {
      total: 0,
      override: false,
      label: input.itemName?.trim() || code,
    };
    const nextTotal = roundMoney(prev.total + input.quantity);
    const allOverride = prev.override && Boolean(input.allowMainStockOverride);
    const overrideFlag = requestedByCode.has(code)
      ? allOverride
      : Boolean(input.allowMainStockOverride);
    requestedByCode.set(code, { total: nextTotal, override: overrideFlag, label: prev.label });

    const avail = Number.isFinite(warehouseStock[code]) ? Math.max(0, warehouseStock[code]) : 0;
    if (!overrideFlag && nextTotal > avail) {
      return {
        valid: false,
        error: `Insufficient Main Inventory stock for ${code} (${prev.label}) — Available: ${avail}, Total Requested: ${nextTotal}.`,
      };
    }
  }

  return { valid: true };
}

export function buildStockIssueBatch(
  inputs: IssueStockInput[],
  employee: Pick<ERPUser, 'id' | 'name' | 'userId'>,
  existingIssues: MarketingStockIssue[],
  issuedByName: string
): MarketingStockIssue[] {
  const baseSeq = existingIssues.filter((i) => i.quantity > 0).length;
  const nowIso = new Date().toISOString();
  const stamp = Date.now();

  return inputs.map((input, idx) => ({
    id: `mki-${stamp}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    issueNumber: `ISS-${String(baseSeq + idx + 1).padStart(3, '0')}`,
    employeeId: employee.id,
    employeeName: employee.name,
    employeeUserId: employee.userId,
    itemId: input.itemId,
    itemCode: input.itemCode.trim().toUpperCase(),
    itemName: input.itemName.trim(),
    itemSize: input.itemSize.trim(),
    uom: input.uom.trim() || 'PCS',
    quantity: roundMoney(input.quantity),
    issueDate: input.issueDate || getTodayIsoDate(),
    issuedByName,
    notes: input.notes?.trim() || undefined,
    deductedFromMainInventory: !input.allowMainStockOverride,
    createdAt: nowIso,
  }));
}

export function applyMainInventoryDeduction(
  warehouseStock: WarehouseStockMap,
  itemCode: string,
  deltaQty: number
): WarehouseStockMap {
  const code = itemCode.trim().toUpperCase();
  const current = Number.isFinite(warehouseStock[code]) ? warehouseStock[code] : 0;
  return {
    ...warehouseStock,
    [code]: Math.max(0, roundMoney(current + deltaQty)),
  };
}

export function validateMarketingInvoiceInput(
  input: CreateMarketingInvoiceInput,
  employeeBalances: EmployeeStockBalanceItem[]
): { valid: boolean; error?: string; lineItems: MarketingInvoiceLineItem[]; grandTotal: number } {
  if (!input.customerName || !input.customerName.trim()) {
    return { valid: false, error: 'Customer / Party name is required.', lineItems: [], grandTotal: 0 };
  }
  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { valid: false, error: 'Add at least one item from your assigned stock.', lineItems: [], grandTotal: 0 };
  }

  const availMap = new Map<string, number>();
  for (const b of employeeBalances) {
    availMap.set(b.itemCode.trim().toUpperCase(), b.availableQty);
  }

  const requestedPerCode = new Map<string, number>();
  const lineItems: MarketingInvoiceLineItem[] = [];

  for (const raw of input.items) {
    const code = (raw.itemCode || '').trim().toUpperCase();
    if (!code) {
      return { valid: false, error: 'Every invoice line must have a valid item.', lineItems: [], grandTotal: 0 };
    }
    if (!Number.isFinite(raw.qty) || raw.qty <= 0) {
      return {
        valid: false,
        error: `Quantity for ${raw.itemName || code} must be greater than 0.`,
        lineItems: [],
        grandTotal: 0,
      };
    }
    if (!Number.isFinite(raw.rate) || raw.rate <= 0) {
      return {
        valid: false,
        error: `Unit rate for ${raw.itemName || code} must be greater than ₹0.`,
        lineItems: [],
        grandTotal: 0,
      };
    }

    const totalReq = roundMoney((requestedPerCode.get(code) || 0) + raw.qty);
    requestedPerCode.set(code, totalReq);

    const available = availMap.get(code) ?? 0;
    if (totalReq > available) {
      return {
        valid: false,
        error: `Cannot sell ${totalReq} units of ${raw.itemName || code}. Only ${available} units available in your assigned stock.`,
        lineItems: [],
        grandTotal: 0,
      };
    }

    lineItems.push(calculateMarketingLineItem(raw));
  }

  const totals = calculateMarketingInvoiceTotals(lineItems);

  const initialPay = Number.isFinite(input.initialPaymentAmount) ? input.initialPaymentAmount! : 0;
  if (initialPay < 0) {
    return {
      valid: false,
      error: 'Initial payment amount cannot be negative.',
      lineItems,
      grandTotal: totals.grandTotal,
    };
  }
  if (initialPay > totals.grandTotal + 0.009) {
    return {
      valid: false,
      error: `Initial payment (${formatMarketingINR(initialPay)}) cannot exceed invoice total (${formatMarketingINR(totals.grandTotal)}).`,
      lineItems,
      grandTotal: totals.grandTotal,
    };
  }

  return { valid: true, lineItems, grandTotal: totals.grandTotal };
}

export function buildMarketingInvoiceAndInitialPayment(
  input: CreateMarketingInvoiceInput,
  employee: Pick<ERPUser, 'id' | 'name' | 'userId'>,
  existingInvoices: MarketingInvoice[],
  lineItems: MarketingInvoiceLineItem[]
): { invoice: MarketingInvoice; initialPayment: MarketingPaymentRecord | null } {
  const totals = calculateMarketingInvoiceTotals(lineItems);
  const nextSeq = existingInvoices.length + 1;
  const nowIso = new Date().toISOString();
  const invoiceNumber = `MKT-INV-${String(nextSeq).padStart(3, '0')}`;

  const invoice: MarketingInvoice = {
    id: `mkinv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    invoiceNumber,
    employeeId: employee.id,
    employeeName: employee.name,
    employeeUserId: employee.userId,
    customerId: input.customerId,
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone?.trim() || undefined,
    invoiceDate: input.invoiceDate || getTodayIsoDate(),
    items: lineItems,
    subtotal: totals.subtotal,
    totalGst: totals.totalGst,
    grandTotal: totals.grandTotal,
    remarks: input.remarks?.trim() || undefined,
    createdAt: nowIso,
  };

  const initialAmount = roundMoney(input.initialPaymentAmount || 0);
  const initialPayment: MarketingPaymentRecord | null =
    initialAmount > 0
      ? {
          id: `mkpay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          employeeId: employee.id,
          employeeName: employee.name,
          customerName: invoice.customerName,
          amount: initialAmount,
          paymentDate: invoice.invoiceDate,
          paymentMode: input.initialPaymentMode || 'Cash',
          referenceNo: input.initialPaymentRef?.trim() || undefined,
          notes: 'Initial collection at invoice creation',
          recordedByName: employee.name,
          createdAt: nowIso,
        }
      : null;

  return { invoice, initialPayment };
}

export function validateMarketingPayment(
  input: RecordMarketingPaymentInput,
  invoice: EnrichedMarketingInvoice
): { valid: boolean; error?: string } {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { valid: false, error: 'Payment amount must be greater than ₹0.' };
  }
  if (invoice.pendingDue <= 0.009) {
    return { valid: false, error: `Invoice ${invoice.invoiceNumber} is already fully paid.` };
  }
  if (input.amount > invoice.pendingDue + 0.009) {
    return {
      valid: false,
      error: `Payment (${formatMarketingINR(input.amount)}) exceeds pending balance due (${formatMarketingINR(invoice.pendingDue)}).`,
    };
  }
  return { valid: true };
}

export function buildMarketingPaymentRecord(
  input: RecordMarketingPaymentInput,
  invoice: EnrichedMarketingInvoice,
  recordedByName: string
): MarketingPaymentRecord {
  return {
    id: `mkpay-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    employeeId: invoice.employeeId,
    employeeName: invoice.employeeName,
    customerName: invoice.customerName,
    amount: roundMoney(input.amount),
    paymentDate: input.paymentDate || getTodayIsoDate(),
    paymentMode: input.paymentMode,
    referenceNo: input.referenceNo?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    recordedByName,
    createdAt: new Date().toISOString(),
  };
}

export function filterMarketingInvoices(
  invoices: EnrichedMarketingInvoice[],
  query: string
): EnrichedMarketingInvoice[] {
  const q = query.trim().toLowerCase();
  if (!q) return invoices;
  return invoices.filter(
    (inv) =>
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.customerName.toLowerCase().includes(q) ||
      (inv.customerPhone || '').toLowerCase().includes(q) ||
      inv.paymentStatus.toLowerCase().includes(q) ||
      inv.items.some(
        (li) =>
          li.itemName.toLowerCase().includes(q) || li.itemCode.toLowerCase().includes(q)
      )
  );
}

export function filterEmployeePerformanceRows(
  rows: EmployeeMarketingMetrics[],
  query: string
): EmployeeMarketingMetrics[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (r) =>
      r.employeeName.toLowerCase().includes(q) ||
      r.employeeUserId.toLowerCase().includes(q) ||
      r.role.toLowerCase().includes(q)
  );
}
