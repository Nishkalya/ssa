import { supabase, isSupabaseConfigured } from './supabase';
import privateMigrationSqlRaw from '../../supabase_private_migration.sql?raw';
import {
  PrivateCashBookEntry,
  PrivateCustomer,
  PrivateExpense,
  PrivateInvoice,
  PrivateItem,
  PrivateLineItem,
  PrivatePayment,
  PrivatePurchase,
  PrivateSale,
  PrivateSettings,
  PrivateStockMovement,
  PrivateSupplier,
  PrivateWorkspaceState,
} from '../types/privateCashInventory';
import {
  PRIVATE_LOCAL_STORAGE_KEY,
  createInitialPrivateState,
} from '../utils/privateCashInventory';
import {
  PRIVATE_SUPABASE_TABLES,
  PrivateSupabaseTableName,
  buildPrivateRelationalPayloads,
} from '../utils/privateSupabaseMapper';

export const PRIVATE_MIGRATION_SQL = privateMigrationSqlRaw;
export { PRIVATE_SUPABASE_TABLES, buildPrivateRelationalPayloads };
export type { PrivateSupabaseTableName };

export interface PrivateDbStatus {
  state: 'checking' | 'connected' | 'migration_required' | 'unconfigured' | 'error';
  message: string;
  missingTables: PrivateSupabaseTableName[];
  tableCounts: Partial<Record<PrivateSupabaseTableName, number | null>>;
  checkedAt: string;
}

export interface PrivateSyncResult {
  success: boolean;
  totalRowsSynced: number;
  tablesSynced: number;
  message: string;
  tableResults: Array<{
    table: PrivateSupabaseTableName;
    rows: number;
    ok: boolean;
    error?: string;
  }>;
}

function isMissingTableError(error: { message?: string; code?: string } | null, status?: number): boolean {
  if (status === 404) return true;
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /schema cache|does not exist|not found/i.test(error.message || '')
  );
}

/**
 * Loads Private Cash & Inventory state from its own isolated localStorage key.
 * NEVER reads any Main ERP localStorage keys.
 */
export function loadPrivateWorkspaceLocal(): PrivateWorkspaceState {
  try {
    const raw = localStorage.getItem(PRIVATE_LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PrivateWorkspaceState>;
      const base = createInitialPrivateState();
      return {
        settings: { ...base.settings, ...(parsed.settings || {}) },
        items: Array.isArray(parsed.items) ? parsed.items : [],
        customers: Array.isArray(parsed.customers) ? parsed.customers : [],
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
        sales: Array.isArray(parsed.sales) ? parsed.sales : [],
        invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
        cashBook: Array.isArray(parsed.cashBook) ? parsed.cashBook : [],
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
        expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      };
    }
  } catch {
    // fallback to clean isolated initial state
  }
  return createInitialPrivateState();
}

export function savePrivateWorkspaceLocal(state: PrivateWorkspaceState): void {
  try {
    localStorage.setItem(PRIVATE_LOCAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota issues
  }
}

/**
 * Checks connectivity & presence of all 15 dedicated `private_*` tables in the
 * existing connected Supabase project without touching any Main ERP tables.
 */
export async function checkPrivateSupabaseTables(fullScan: boolean = false): Promise<PrivateDbStatus> {
  const checkedAt = new Date().toISOString();
  if (!supabase || !isSupabaseConfigured) {
    return {
      state: 'unconfigured',
      message: 'Supabase environment variables are not configured. Operating in isolated local mode.',
      missingTables: [],
      tableCounts: {},
      checkedAt,
    };
  }

  const client = supabase;
  const missingTables: PrivateSupabaseTableName[] = [];
  const tableCounts: Partial<Record<PrivateSupabaseTableName, number | null>> = {};

  // Fast single-table preflight when not doing an explicit full scan
  if (!fullScan) {
    try {
      const probe = await client.from('private_settings').select('id', { count: 'exact' }).limit(1);
      if (probe.error || (typeof probe.status === 'number' && probe.status >= 400)) {
        if (isMissingTableError(probe.error, probe.status)) {
          for (const t of PRIVATE_SUPABASE_TABLES) {
            tableCounts[t] = null;
          }
          return {
            state: 'migration_required',
            message: `${PRIVATE_SUPABASE_TABLES.length} of ${PRIVATE_SUPABASE_TABLES.length} private_* tables are not created yet. Run supabase_private_migration.sql in your Supabase SQL Editor.`,
            missingTables: [...PRIVATE_SUPABASE_TABLES],
            tableCounts,
            checkedAt,
          };
        }
      }
    } catch {
      // fall through to full check
    }
  }

  await Promise.all(
    PRIVATE_SUPABASE_TABLES.map(async (tableName) => {
      try {
        const res = await client.from(tableName).select('id', { count: 'exact' }).limit(1);
        if (res.error || (typeof res.status === 'number' && res.status >= 400)) {
          tableCounts[tableName] = null;
          if (isMissingTableError(res.error, res.status)) {
            missingTables.push(tableName);
          }
        } else {
          tableCounts[tableName] = res.count ?? 0;
        }
      } catch {
        tableCounts[tableName] = null;
      }
    })
  );

  if (missingTables.length > 0) {
    return {
      state: 'migration_required',
      message: `${missingTables.length} of ${PRIVATE_SUPABASE_TABLES.length} private_* tables are not created yet. Run supabase_private_migration.sql in your Supabase SQL Editor.`,
      missingTables,
      tableCounts,
      checkedAt,
    };
  }

  return {
    state: 'connected',
    message: `All ${PRIVATE_SUPABASE_TABLES.length} isolated private_* tables verified in Supabase.`,
    missingTables: [],
    tableCounts,
    checkedAt,
  };
}

/**
 * Hydrates Private Cash & Inventory records exclusively from the 15 `private_*` tables
 * in Supabase (only called when user has Private Module authorization and tables exist).
 */
export async function fetchPrivateWorkspaceFromSupabase(): Promise<PrivateWorkspaceState | null> {
  if (!supabase || !isSupabaseConfigured) return null;

  try {
    const [
      settingsRes,
      itemsRes,
      customersRes,
      suppliersRes,
      purchasesRes,
      purchaseItemsRes,
      salesRes,
      saleItemsRes,
      invoicesRes,
      invoiceItemsRes,
      cashBookRes,
      paymentsRes,
      movementsRes,
      expensesRes,
    ] = await Promise.all([
      supabase.from('private_settings').select('*').limit(1),
      supabase.from('private_items').select('*').order('created_at', { ascending: false }),
      supabase.from('private_customers').select('*').order('created_at', { ascending: false }),
      supabase.from('private_suppliers').select('*').order('created_at', { ascending: false }),
      supabase.from('private_purchases').select('*').order('purchase_date', { ascending: false }),
      supabase.from('private_purchase_items').select('*'),
      supabase.from('private_sales').select('*').order('sale_date', { ascending: false }),
      supabase.from('private_sale_items').select('*'),
      supabase.from('private_invoices').select('*').order('invoice_date', { ascending: false }),
      supabase.from('private_invoice_items').select('*'),
      supabase.from('private_cash_book').select('*').order('entry_date', { ascending: false }),
      supabase.from('private_payments').select('*').order('payment_date', { ascending: false }),
      supabase.from('private_stock_movements').select('*').order('created_at', { ascending: false }),
      supabase.from('private_expenses').select('*').order('expense_date', { ascending: false }),
    ]);

    if (itemsRes.error || purchasesRes.error || salesRes.error || cashBookRes.error) {
      return null;
    }

    const base = createInitialPrivateState();
    const sRow = settingsRes.data?.[0];
    const settings: PrivateSettings = sRow
      ? {
          id: String(sRow.id),
          businessTitle: String(sRow.business_title || base.settings.businessTitle),
          openingCashBalance: Number(sRow.opening_cash_balance || 0),
          challanPrefix: String(sRow.challan_prefix || 'CH'),
          invoicePrefix: String(sRow.invoice_prefix || 'PINV'),
          purchasePrefix: String(sRow.purchase_prefix || 'PPUR'),
          nextChallanSeq: Number(sRow.next_challan_seq || 1),
          nextInvoiceSeq: Number(sRow.next_invoice_seq || 1),
          nextPurchaseSeq: Number(sRow.next_purchase_seq || 1),
          currencySymbol: String(sRow.currency_symbol || '₹'),
          createdAt: String(sRow.created_at || base.settings.createdAt),
          updatedAt: String(sRow.updated_at || base.settings.updatedAt),
        }
      : base.settings;

    const mapLine = (row: Record<string, unknown>): PrivateLineItem => ({
      id: String(row.id),
      itemId: String(row.item_id),
      itemCode: String(row.item_code),
      itemName: String(row.item_name),
      unit: String(row.unit || 'PCS'),
      quantity: Number(row.quantity || 0),
      rate: Number(row.rate || 0),
      discount: Number(row.discount || 0),
      lineTotal: Number(row.line_total || 0),
    });

    const pItemsMap = new Map<string, PrivateLineItem[]>();
    for (const row of (purchaseItemsRes.data || []) as Array<Record<string, unknown>>) {
      const pid = String(row.purchase_id);
      const list = pItemsMap.get(pid) || [];
      list.push(mapLine(row));
      pItemsMap.set(pid, list);
    }

    const sItemsMap = new Map<string, PrivateLineItem[]>();
    for (const row of (saleItemsRes.data || []) as Array<Record<string, unknown>>) {
      const sid = String(row.sale_id);
      const list = sItemsMap.get(sid) || [];
      list.push(mapLine(row));
      sItemsMap.set(sid, list);
    }

    const iItemsMap = new Map<string, PrivateLineItem[]>();
    for (const row of (invoiceItemsRes.data || []) as Array<Record<string, unknown>>) {
      const iid = String(row.invoice_id);
      const list = iItemsMap.get(iid) || [];
      list.push(mapLine(row));
      iItemsMap.set(iid, list);
    }

    const items: PrivateItem[] = (itemsRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      itemName: String(r.item_name),
      itemCode: String(r.item_code),
      category: String(r.category || 'General'),
      unit: String(r.unit || 'PCS'),
      purchaseRate: Number(r.purchase_rate || 0),
      saleRate: Number(r.sale_rate || 0),
      openingStock: Number(r.opening_stock || 0),
      description: String(r.description || ''),
      isActive: Boolean(r.is_active ?? true),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const customers: PrivateCustomer[] = (customersRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      customerName: String(r.customer_name),
      mobileNumber: String(r.mobile_number || ''),
      address: String(r.address || ''),
      openingBalance: Number(r.opening_balance || 0),
      isActive: Boolean(r.is_active ?? true),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const suppliers: PrivateSupplier[] = (suppliersRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      supplierName: String(r.supplier_name),
      mobileNumber: String(r.mobile_number || ''),
      address: String(r.address || ''),
      openingBalance: Number(r.opening_balance || 0),
      isActive: Boolean(r.is_active ?? true),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const purchases: PrivatePurchase[] = (purchasesRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      purchaseNumber: String(r.purchase_number),
      supplierId: String(r.supplier_id),
      supplierName: String(r.supplier_name),
      purchaseDate: String(r.purchase_date),
      invoiceNumber: String(r.invoice_number),
      items: pItemsMap.get(String(r.id)) || [],
      subtotal: Number(r.subtotal || 0),
      discount: Number(r.discount || 0),
      totalAmount: Number(r.total_amount || 0),
      paidAmount: Number(r.paid_amount || 0),
      pendingAmount: Number(r.pending_amount || 0),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivatePurchase['paymentMode']),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const sales: PrivateSale[] = (salesRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      challanNumber: String(r.challan_number),
      invoiceNumber: String(r.invoice_number),
      customerId: String(r.customer_id),
      customerName: String(r.customer_name),
      customerMobile: String(r.customer_mobile || ''),
      customerAddress: String(r.customer_address || ''),
      saleDate: String(r.sale_date),
      items: sItemsMap.get(String(r.id)) || [],
      subtotal: Number(r.subtotal || 0),
      discount: Number(r.discount || 0),
      totalAmount: Number(r.total_amount || 0),
      receivedAmount: Number(r.received_amount || 0),
      pendingAmount: Number(r.pending_amount || 0),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivateSale['paymentMode']),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const invoices: PrivateInvoice[] = (invoicesRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      saleId: String(r.sale_id),
      invoiceNumber: String(r.invoice_number),
      challanNumber: String(r.challan_number),
      documentType: (String(r.document_type || 'Non-GST Invoice') as PrivateInvoice['documentType']),
      customerId: String(r.customer_id),
      customerName: String(r.customer_name),
      customerMobile: String(r.customer_mobile || ''),
      customerAddress: String(r.customer_address || ''),
      invoiceDate: String(r.invoice_date),
      items: iItemsMap.get(String(r.id)) || [],
      subtotal: Number(r.subtotal || 0),
      discount: Number(r.discount || 0),
      totalAmount: Number(r.total_amount || 0),
      paidAmount: Number(r.paid_amount || 0),
      pendingAmount: Number(r.pending_amount || 0),
      status: (String(r.status || 'Pending') as PrivateInvoice['status']),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivateInvoice['paymentMode']),
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || ''),
      updatedAt: String(r.updated_at || ''),
    }));

    const cashBook: PrivateCashBookEntry[] = (cashBookRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      entryDate: String(r.entry_date),
      entryType: (String(r.entry_type) as PrivateCashBookEntry['entryType']),
      partyName: String(r.party_name),
      amount: Number(r.amount || 0),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivateCashBookEntry['paymentMode']),
      category: String(r.category || ''),
      referenceNumber: String(r.reference_number || ''),
      description: String(r.description || ''),
      sourceType: (String(r.source_type || 'MANUAL') as PrivateCashBookEntry['sourceType']),
      sourceId: r.source_id ? String(r.source_id) : undefined,
      createdAt: String(r.created_at || ''),
    }));

    const payments: PrivatePayment[] = (paymentsRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      paymentDate: String(r.payment_date),
      partyType: (String(r.party_type) as PrivatePayment['partyType']),
      partyId: String(r.party_id),
      partyName: String(r.party_name),
      linkedDocType: (String(r.linked_doc_type) as PrivatePayment['linkedDocType']),
      linkedDocId: String(r.linked_doc_id),
      linkedDocNumber: String(r.linked_doc_number),
      amount: Number(r.amount || 0),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivatePayment['paymentMode']),
      referenceNumber: String(r.reference_number || ''),
      description: String(r.description || ''),
      createdAt: String(r.created_at || ''),
    }));

    const stockMovements: PrivateStockMovement[] = (movementsRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      itemId: String(r.item_id),
      itemCode: String(r.item_code),
      itemName: String(r.item_name),
      movementDate: String(r.movement_date),
      movementType: (String(r.movement_type) as PrivateStockMovement['movementType']),
      quantityIn: Number(r.quantity_in || 0),
      quantityOut: Number(r.quantity_out || 0),
      unitRate: Number(r.unit_rate || 0),
      referenceNumber: String(r.reference_number || ''),
      sourceId: r.source_id ? String(r.source_id) : undefined,
      notes: String(r.notes || ''),
      createdAt: String(r.created_at || ''),
    }));

    const expenses: PrivateExpense[] = (expensesRes.data || []).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      expenseDate: String(r.expense_date),
      paidTo: String(r.paid_to),
      category: String(r.category || 'General Expense'),
      amount: Number(r.amount || 0),
      paymentMode: (String(r.payment_mode || 'Cash') as PrivateExpense['paymentMode']),
      referenceNumber: String(r.reference_number || ''),
      description: String(r.description || ''),
      cashBookEntryId: r.cash_book_entry_id ? String(r.cash_book_entry_id) : undefined,
      createdAt: String(r.created_at || ''),
    }));

    // Only replace local state if remote has data (prevents wiping local before initial push)
    const hasRemoteRecords =
      items.length > 0 ||
      customers.length > 0 ||
      suppliers.length > 0 ||
      purchases.length > 0 ||
      sales.length > 0 ||
      cashBook.length > 0;
    if (!hasRemoteRecords && !sRow) return null;

    return {
      settings,
      items,
      customers,
      suppliers,
      purchases,
      sales,
      invoices,
      cashBook,
      payments,
      stockMovements,
      expenses,
    };
  } catch {
    return null;
  }
}

/**
 * Syncs all 15 Private Cash & Inventory tables in strict foreign-key dependency order.
 * Only ever invoked explicitly inside the Private Cash & Inventory module.
 */
export async function syncPrivateWorkspaceToSupabase(
  state: PrivateWorkspaceState
): Promise<PrivateSyncResult> {
  if (!supabase || !isSupabaseConfigured) {
    return {
      success: false,
      totalRowsSynced: 0,
      tablesSynced: 0,
      message: 'Supabase is not configured. Records remain saved securely in local private storage.',
      tableResults: [],
    };
  }

  const payloads = buildPrivateRelationalPayloads(state);
  const orderedTables: PrivateSupabaseTableName[] = [
    'private_settings',
    'private_items',
    'private_customers',
    'private_suppliers',
    'private_purchases',
    'private_purchase_items',
    'private_sales',
    'private_sale_items',
    'private_invoices',
    'private_invoice_items',
    'private_cash_book',
    'private_payments',
    'private_inventory',
    'private_stock_movements',
    'private_expenses',
  ];

  const tableResults: PrivateSyncResult['tableResults'] = [];
  let totalRowsSynced = 0;
  let tablesSynced = 0;

  for (const table of orderedTables) {
    const rows = payloads[table];
    if (rows.length === 0) {
      tableResults.push({ table, rows: 0, ok: true });
      tablesSynced += 1;
      continue;
    }

    try {
      const { error, status } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
      if (error || (typeof status === 'number' && status >= 400)) {
        tableResults.push({
          table,
          rows: 0,
          ok: false,
          error: error?.message || `HTTP ${status}`,
        });
      } else {
        tableResults.push({ table, rows: rows.length, ok: true });
        totalRowsSynced += rows.length;
        tablesSynced += 1;
      }
    } catch (err) {
      tableResults.push({
        table,
        rows: 0,
        ok: false,
        error: err instanceof Error ? err.message : 'Network error',
      });
    }
  }

  const failed = tableResults.filter((r) => !r.ok);
  if (failed.length > 0) {
    const errMsg = `${failed.length} private table(s) failed to sync (${failed[0].table}: ${failed[0].error}). Run supabase_private_migration.sql first.`;
    console.error(`[Supabase Private] ${errMsg}`);
    return {
      success: false,
      totalRowsSynced,
      tablesSynced,
      message: errMsg,
      tableResults,
    };
  }

  console.info(
    `[Supabase Private] UPSERT synced ${totalRowsSynced} record(s) across ${tablesSynced} private_* tables.`
  );

  return {
    success: true,
    totalRowsSynced,
    tablesSynced,
    message: `Synced ${totalRowsSynced} private records across all ${tablesSynced} private_* Supabase tables.`,
    tableResults,
  };
}

/**
 * Explicitly deletes a single user-confirmed record from a Private Cash & Inventory table.
 * Never called on mount, load, or refresh.
 */
export async function deletePrivateRecordFromSupabase(
  tableName: 'private_items' | 'private_customers' | 'private_suppliers',
  recordId: string
): Promise<{ ok: boolean; error: string | null }> {
  if (!supabase || !isSupabaseConfigured || !recordId.trim()) {
    return { ok: true, error: null };
  }
  try {
    const { error, status } = await supabase.from(tableName).delete().eq('id', recordId);
    if (error || (typeof status === 'number' && status >= 400)) {
      const msg = error?.message || `HTTP ${status}`;
      console.error(`[Supabase Private] DELETE ${tableName}(${recordId}) failed: ${msg}`);
      return { ok: false, error: msg };
    }
    console.info(`[Supabase Private] DELETE ${tableName} -> removed row ${recordId}`);
    return { ok: true, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    console.error(`[Supabase Private] DELETE ${tableName}(${recordId}) error: ${msg}`);
    return { ok: false, error: msg };
  }
}

