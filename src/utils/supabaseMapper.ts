import { MasterRecord } from '../types/masterCreation';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder, SaleOrderLineItem } from '../types/saleOrders';
import { PaymentTransaction } from '../types/payment';
import {
  TaskActivityLog,
  TaskAttachment,
  TaskComment,
  TaskNotification,
  TaskRecord,
} from '../types/taskManagement';
import { ERPUser } from '../types/erp';
import { ReceivingPhotoRecord } from './receivingPhotos';

export type SupabaseTableName =
  | 'ssa_master_records'
  | 'ssa_items'
  | 'ssa_parties'
  | 'ssa_purchase_orders'
  | 'ssa_grn_records'
  | 'ssa_receiving_photos'
  | 'ssa_vendor_bills'
  | 'ssa_erp_users'
  | 'sale_orders'
  | 'sale_order_items'
  | 'ssa_payment_transactions'
  | 'tasks'
  | 'task_comments'
  | 'task_attachments'
  | 'task_activity_logs'
  | 'task_notifications';

export type ErpStoreKey =
  | 'ssa_master_records'
  | 'ssa_items_list'
  | 'ssa_parties_list'
  | 'ssa_purchase_orders'
  | 'ssa_grn_records'
  | 'ssa_receiving_photos'
  | 'ssa_vendor_bills'
  | 'ssa_erp_users'
  | 'ssa_sale_orders'
  | 'ssa_payment_transactions'
  | 'ssa_tasks'
  | 'ssa_task_comments'
  | 'ssa_task_attachments'
  | 'ssa_task_activity_logs'
  | 'ssa_task_notifications';

export interface SupabaseMasterRow {
  id: string;
  code: string;
  name: string;
  sub_text: string | null;
  type: string;
  type_label: string;
  last_updated: string;
  status: string;
  updated_at: string;
}

export interface SupabaseItemRow {
  id: string;
  code: string;
  name: string;
  size: string;
  category: string;
  uom: string;
  last_updated: string;
  status: string;
  tally_guid?: string | null;
  source?: string | null;
  updated_at: string;
}

export interface SupabasePartyRow {
  id: string;
  code: string;
  name: string;
  party_type: string;
  gst_number: string | null;
  phone_number: string | null;
  address: string | null;
  email?: string | null;
  parent_group?: string | null;
  tally_guid?: string | null;
  source?: string | null;
  last_updated: string;
  status: string;
  updated_at: string;
}

export interface SupabasePurchaseOrderRow {
  id: string;
  po_number: string;
  vendor_name: string;
  purchase_date: string;
  items: unknown[];
  subtotal: number;
  total_gst: number;
  grand_total: number;
  status: string;
  reconciled_grn_number: string | null;
  generated_bill_number: string | null;
  created_at: string;
  last_updated: string;
}

export interface SupabaseGrnRow {
  id: string;
  rcv_number: string;
  mode: string;
  vendor_name: string;
  receiving_date: string;
  challan_no: string | null;
  delivery_person_name: string | null;
  delivery_person_details: string | null;
  remarks: string | null;
  linked_po_ids: string[];
  linked_po_numbers: string[];
  items: unknown[];
  total_units_ordered: number;
  total_units_received: number;
  subtotal: number;
  total_gst: number;
  total_amount: number;
  has_discrepancy: boolean;
  status: string;
  generated_bill_number: string | null;
  receiving_photo_url: string | null;
  receiving_photo_uploaded_at: string | null;
  receiving_photo_uploaded_by: string | null;
  created_at: string;
}

export interface SupabaseReceivingPhotoRow {
  id: string;
  receiving_id: string;
  rcv_number: string;
  photo_url: string;
  storage_path: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  uploaded_at: string;
  uploaded_by: string;
  uploaded_by_role: string | null;
}

export interface SupabaseVendorBillRow {
  id: string;
  bill_number: string;
  grn_id: string;
  rcv_number: string;
  vendor_name: string;
  bill_date: string;
  linked_po_numbers: string[];
  subtotal: number;
  total_gst: number;
  grand_total: number;
  items: unknown[];
  status: string;
  created_at: string;
}

export interface SupabaseErpUserRow {
  id: string;
  name: string;
  user_id: string;
  password_hash: string | null;
  role: string;
  status: string;
  is_current_user: boolean;
  permissions: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SupabaseSaleOrderRow {
  id: string;
  so_number: string;
  order_date: string;
  customer_id: string | null;
  customer_name: string;
  delivery_address: string;
  order_type: string;
  status: string;
  subtotal: number;
  total_gst: number;
  grand_total: number;
  affects_warehouse_stock: boolean;
  linked_grn_id: string | null;
  linked_grn_number: string | null;
  linked_po_numbers: string[];
  remarks: string | null;
  created_at: string;
  last_updated: string;
}

export interface SupabaseSaleOrderItemRow {
  id: string;
  sale_order_id: string;
  item_id: string | null;
  item_code: string;
  item_name: string;
  item_size: string;
  uom: string;
  qty: number;
  rate: number;
  gst_percent: number;
  amount: number;
  created_at: string;
}

export interface SupabasePaymentTransactionRow {
  id: string;
  doc_id: string;
  doc_number: string;
  entry_type: string;
  party_name: string;
  payment_date: string;
  amount: number;
  is_advance: boolean;
  payment_mode: string;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
}

export interface SupabaseTaskRow {
  id: string;
  title: string;
  description: string;
  start_date: string;
  due_date: string;
  priority: string;
  status: string;
  assigned_employee_id: string;
  assigned_employee_name: string;
  department: string;
  created_by_id: string;
  created_by_name: string;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseTaskCommentRow {
  id: string;
  task_id: string;
  author_id: string;
  author_name: string;
  author_role: string;
  body: string;
  created_at: string;
}

export interface SupabaseTaskAttachmentRow {
  id: string;
  task_id: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  data_url: string;
  uploaded_by_id: string;
  uploaded_by_name: string;
  created_at: string;
}

export interface SupabaseTaskActivityLogRow {
  id: string;
  task_id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  details: string;
  created_at: string;
}

export interface SupabaseTaskNotificationRow {
  id: string;
  task_id: string;
  recipient_user_id: string;
  type: string;
  title: string;
  message: string;
  dedupe_key: string;
  is_read: boolean;
  created_at: string;
}

export type MappedSupabaseRow =
  | SupabaseMasterRow
  | SupabaseItemRow
  | SupabasePartyRow
  | SupabasePurchaseOrderRow
  | SupabaseGrnRow
  | SupabaseReceivingPhotoRow
  | SupabaseVendorBillRow
  | SupabaseErpUserRow
  | SupabaseSaleOrderRow
  | SupabaseSaleOrderItemRow
  | SupabasePaymentTransactionRow
  | SupabaseTaskRow
  | SupabaseTaskCommentRow
  | SupabaseTaskAttachmentRow
  | SupabaseTaskActivityLogRow
  | SupabaseTaskNotificationRow;

export interface SchemaMappingDescriptor {
  storeKey: ErpStoreKey;
  label: string;
  category:
    | 'Masters'
    | 'Inventory'
    | 'Purchase Orders'
    | 'GRNs'
    | 'Sale Orders'
    | 'Payments'
    | 'Tasks'
    | 'Billing'
    | 'Users';
  tableName: SupabaseTableName;
  columns: readonly string[];
  mapRecord?: (record: any, nowIso: string) => MappedSupabaseRow;
  mapCollection?: (records: Record<string, any>[], nowIso: string) => MappedSupabaseRow[];
  isChildTable?: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  key?(index: number): string | null;
  readonly length?: number;
}

export interface DatasetMigrationPlan {
  storeKey: ErpStoreKey;
  label: string;
  category: SchemaMappingDescriptor['category'];
  tableName: SupabaseTableName;
  columns: readonly string[];
  rawRecords: unknown[];
  mappedRows: MappedSupabaseRow[];
  hasLocalKey: boolean;
  isChildTable?: boolean;
}

export interface MigrationTableResult {
  storeKey: ErpStoreKey;
  label: string;
  tableName: SupabaseTableName;
  recordsFound: number;
  recordsSynced: number;
  storeSynced: boolean;
  relationalSynced: boolean;
  status: 'synced' | 'skipped' | 'partial' | 'error';
  message: string;
  durationMs: number;
}

export interface MigrationLogEntry {
  id: string;
  timestamp: string;
  level: 'success' | 'info' | 'warning' | 'error';
  title: string;
  details: string;
  recordsSynced: number;
  tableResults?: MigrationTableResult[];
}

export interface MigrationRunSummary {
  success: boolean;
  totalRecordsFound: number;
  totalRecordsSynced: number;
  tablesSynced: number;
  totalTables: number;
  tableResults: MigrationTableResult[];
  logEntry: MigrationLogEntry;
  errorMessage?: string;
}

export interface SupabaseUpsertExecutor {
  upsertStore: (storeKey: string, payload: unknown, updatedAt: string) => Promise<{ error: string | null }>;
  upsertTable: (tableName: SupabaseTableName, rows: MappedSupabaseRow[]) => Promise<{ error: string | null }>;
}

/**
 * Coerces a numeric value safely for PostgreSQL NUMERIC(12, 2) columns.
 */
export function toNumeric(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Number(num.toFixed(2));
}

/**
 * Coerces date strings into valid ISO-8601 TIMESTAMPTZ strings for PostgreSQL.
 */
export function toIsoTimestamp(value: unknown, fallbackIso?: string): string {
  const fallback = fallbackIso || new Date().toISOString();
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return fallback;
  return new Date(parsed).toISOString();
}

export function mapMasterRecordToRow(
  record: Partial<MasterRecord> & Record<string, any>,
  nowIso: string
): SupabaseMasterRow {
  return {
    id: String(record.id || `master-${record.code || Math.random().toString(36).slice(2, 9)}`),
    code: String(record.code || ''),
    name: String(record.name || ''),
    sub_text: record.subText != null && String(record.subText).trim() !== '' ? String(record.subText) : null,
    type: String(record.type || 'Items'),
    type_label: String(record.typeLabel || record.type || 'Item'),
    last_updated: String(record.lastUpdated || 'Today'),
    status: String(record.status || 'Active'),
    updated_at: nowIso,
  };
}

export function mapItemRecordToRow(
  record: Partial<ItemRecord> & Record<string, any>,
  nowIso: string
): SupabaseItemRow {
  const row: SupabaseItemRow = {
    id: String(record.id || `item-${record.code || Math.random().toString(36).slice(2, 9)}`),
    code: String(record.code || ''),
    name: String(record.name || ''),
    size: String(record.size || ''),
    category: String(record.category || ''),
    uom: String(record.uom || 'ROLL'),
    last_updated: String(record.lastUpdated || 'Today'),
    status: String(record.status || 'Active'),
    updated_at: nowIso,
  };
  if (record.tallyGuid) row.tally_guid = String(record.tallyGuid);
  if (record.source) row.source = String(record.source);
  return row;
}

export function mapPartyRecordToRow(
  record: Partial<PartyRecord> & Record<string, any>,
  nowIso: string
): SupabasePartyRow {
  const row: SupabasePartyRow = {
    id: String(record.id || `party-${record.code || Math.random().toString(36).slice(2, 9)}`),
    code: String(record.code || ''),
    name: String(record.name || ''),
    party_type: String(record.partyType || 'Vendor'),
    gst_number: record.gstNumber ? String(record.gstNumber) : null,
    phone_number: record.phoneNumber ? String(record.phoneNumber) : null,
    address: record.address ? String(record.address) : null,
    last_updated: String(record.lastUpdated || 'Today'),
    status: String(record.status || 'Active'),
    updated_at: nowIso,
  };
  if (record.email) row.email = String(record.email);
  if (record.parentGroup) row.parent_group = String(record.parentGroup);
  if (record.tallyGuid) row.tally_guid = String(record.tallyGuid);
  if (record.source) row.source = String(record.source);
  return row;
}

export function mapPurchaseOrderToRow(
  record: Partial<PurchaseOrder> & Record<string, any>,
  nowIso: string
): SupabasePurchaseOrderRow {
  return {
    id: String(record.id || `po-${record.poNumber || Math.random().toString(36).slice(2, 9)}`),
    po_number: String(record.poNumber || record.po_number || ''),
    vendor_name: String(record.vendorName || record.vendor_name || ''),
    purchase_date: String(record.purchaseDate || record.purchase_date || ''),
    items: Array.isArray(record.items) ? record.items : [],
    subtotal: toNumeric(record.subtotal, 0),
    total_gst: toNumeric(record.totalGst ?? record.total_gst, 0),
    grand_total: toNumeric(record.grandTotal ?? record.grand_total, 0),
    status: String(record.status || 'Pending Approval'),
    reconciled_grn_number: record.reconciledGrnNumber ?? record.reconciled_grn_number ?? null,
    generated_bill_number: record.generatedBillNumber ?? record.generated_bill_number ?? null,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
    last_updated: String(record.lastUpdated || record.last_updated || 'Today'),
  };
}

export function mapGrnRecordToRow(
  record: Record<string, any>,
  nowIso: string
): SupabaseGrnRow {
  const items = Array.isArray(record.items) ? record.items : [];
  const rawPhotoUrl =
    record.receivingPhoto?.photoUrl ??
    record.receivingPhotoUrl ??
    record.receiving_photo_url ??
    null;
  const rawPhotoUploadedAt =
    record.receivingPhoto?.uploadedAt ??
    record.receivingPhotoUploadedAt ??
    record.receiving_photo_uploaded_at ??
    null;
  const rawPhotoUploadedBy =
    record.receivingPhoto?.uploadedBy ??
    record.receivingPhotoUploadedBy ??
    record.receiving_photo_uploaded_by ??
    null;
  const deliveryName = record.deliveryPersonName ?? record.delivery_person_name;
  const deliveryDetails = record.deliveryPersonDetails ?? record.delivery_person_details;

  return {
    id: String(record.id || `grn-${record.rcvNumber || Math.random().toString(36).slice(2, 9)}`),
    rcv_number: String(record.rcvNumber || record.rcv_number || ''),
    mode: String(record.mode || 'Warehouse'),
    vendor_name: String(record.vendorName || record.vendor_name || ''),
    receiving_date: String(record.receivingDate || record.receiving_date || ''),
    challan_no: record.challanNo ?? record.challan_no ?? null,
    delivery_person_name:
      deliveryName != null && String(deliveryName).trim() !== ''
        ? String(deliveryName).trim()
        : null,
    delivery_person_details:
      deliveryDetails != null && String(deliveryDetails).trim() !== ''
        ? String(deliveryDetails).trim()
        : null,
    remarks: record.remarks ?? null,
    linked_po_ids: Array.isArray(record.linkedPoIds ?? record.linked_po_ids)
      ? (record.linkedPoIds ?? record.linked_po_ids).map(String)
      : [],
    linked_po_numbers: Array.isArray(record.linkedPoNumbers ?? record.linked_po_numbers)
      ? (record.linkedPoNumbers ?? record.linked_po_numbers).map(String)
      : [],
    items,
    total_units_ordered: toNumeric(record.totalUnitsOrdered ?? record.total_units_ordered, 0),
    total_units_received: toNumeric(record.totalUnitsReceived ?? record.total_units_received, 0),
    subtotal: toNumeric(record.subtotal, 0),
    total_gst: toNumeric(record.totalGst ?? record.total_gst, 0),
    total_amount: toNumeric(record.totalAmount ?? record.total_amount, 0),
    has_discrepancy: Boolean(record.hasDiscrepancy ?? record.has_discrepancy ?? false),
    status: String(record.status || 'Pending Approval'),
    generated_bill_number: record.generatedBillNumber ?? record.generated_bill_number ?? null,
    receiving_photo_url:
      rawPhotoUrl != null && String(rawPhotoUrl).trim() !== '' ? String(rawPhotoUrl).trim() : null,
    receiving_photo_uploaded_at:
      rawPhotoUploadedAt != null && String(rawPhotoUploadedAt).trim() !== ''
        ? toIsoTimestamp(rawPhotoUploadedAt, nowIso)
        : null,
    receiving_photo_uploaded_by:
      rawPhotoUploadedBy != null && String(rawPhotoUploadedBy).trim() !== ''
        ? String(rawPhotoUploadedBy).trim()
        : null,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapReceivingPhotoToRow(
  record: Partial<ReceivingPhotoRecord> & Record<string, any>,
  nowIso: string
): SupabaseReceivingPhotoRow {
  return {
    id: String(record.id || `grn-photo-${Math.random().toString(36).slice(2, 9)}`),
    receiving_id: String(record.receivingId || record.receiving_id || ''),
    rcv_number: String(record.rcvNumber || record.rcv_number || ''),
    photo_url: String(record.photoUrl || record.photo_url || ''),
    storage_path:
      record.storagePath != null && String(record.storagePath).trim() !== ''
        ? String(record.storagePath).trim()
        : record.storage_path ?? null,
    file_name: String(record.fileName || record.file_name || 'receiving-photo.jpg'),
    mime_type: String(record.mimeType || record.mime_type || 'image/jpeg'),
    file_size: Math.max(0, Math.round(toNumeric(record.fileSize ?? record.file_size, 0))),
    uploaded_at: toIsoTimestamp(record.uploadedAt ?? record.uploaded_at, nowIso),
    uploaded_by: String(record.uploadedBy || record.uploaded_by || 'Operator'),
    uploaded_by_role:
      record.uploadedByRole != null && String(record.uploadedByRole).trim() !== ''
        ? String(record.uploadedByRole).trim()
        : record.uploaded_by_role ?? null,
  };
}

export function mapVendorBillToRow(
  record: Record<string, any>,
  nowIso: string
): SupabaseVendorBillRow {
  return {
    id: String(record.id || `bill-${record.billNumber || Math.random().toString(36).slice(2, 9)}`),
    bill_number: String(record.billNumber || record.bill_number || ''),
    grn_id: String(record.grnId || record.grn_id || ''),
    rcv_number: String(record.rcvNumber || record.rcv_number || ''),
    vendor_name: String(record.vendorName || record.vendor_name || ''),
    bill_date: String(record.billDate || record.bill_date || ''),
    linked_po_numbers: Array.isArray(record.linkedPoNumbers ?? record.linked_po_numbers)
      ? (record.linkedPoNumbers ?? record.linked_po_numbers).map(String)
      : [],
    subtotal: toNumeric(record.subtotal, 0),
    total_gst: toNumeric(record.totalGst ?? record.total_gst, 0),
    grand_total: toNumeric(record.grandTotal ?? record.grand_total, 0),
    items: Array.isArray(record.items) ? record.items : [],
    status: String(record.status || 'Generated'),
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapErpUserToRow(
  record: Partial<ERPUser> & Record<string, any>,
  nowIso: string
): SupabaseErpUserRow {
  const cleanPerms: Record<string, unknown> =
    record.permissions && typeof record.permissions === 'object'
      ? { ...(record.permissions as Record<string, unknown>) }
      : {};
  delete cleanPerms.__passwordHash;
  delete cleanPerms.__actionPermissions;
  if (
    record.actionPermissions &&
    typeof record.actionPermissions === 'object' &&
    Object.keys(record.actionPermissions).length > 0
  ) {
    cleanPerms.__actionPermissions = { ...record.actionPermissions };
  }
  const passwordHash =
    typeof record.passwordHash === 'string' && record.passwordHash.trim()
      ? record.passwordHash.trim()
      : typeof record.password_hash === 'string' && record.password_hash.trim()
      ? record.password_hash.trim()
      : null;

  return {
    id: String(record.id || `user-${record.userId || Math.random().toString(36).slice(2, 9)}`),
    name: String(record.name || ''),
    user_id: String(record.userId || record.user_id || ''),
    password_hash: passwordHash,
    role: String(record.role || 'Staff'),
    status: String(record.status || 'Active'),
    is_current_user: Boolean(record.isCurrentUser ?? record.is_current_user ?? false),
    permissions: cleanPerms,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
    updated_at: nowIso,
  };
}

export function mapSaleOrderToRow(
  record: Partial<SaleOrder> & Record<string, any>,
  nowIso: string
): SupabaseSaleOrderRow {
  const orderType = String(record.orderType || record.order_type || 'Direct');
  return {
    id: String(record.id || `so-${record.soNumber || Math.random().toString(36).slice(2, 9)}`),
    so_number: String(record.soNumber || record.so_number || ''),
    order_date: String(record.orderDate || record.order_date || ''),
    customer_id: record.customerId ?? record.customer_id ?? null,
    customer_name: String(record.customerName || record.customer_name || ''),
    delivery_address: String(record.deliveryAddress ?? record.delivery_address ?? ''),
    order_type: orderType,
    status: String(record.status || 'Pending Dispatch'),
    subtotal: toNumeric(record.subtotal, 0),
    total_gst: toNumeric(record.totalGst ?? record.total_gst, 0),
    grand_total: toNumeric(record.grandTotal ?? record.grand_total, 0),
    affects_warehouse_stock: Boolean(
      record.affectsWarehouseStock ??
        record.affects_warehouse_stock ??
        orderType === 'Direct'
    ),
    linked_grn_id: record.linkedGrnId ?? record.linked_grn_id ?? null,
    linked_grn_number: record.linkedGrnNumber ?? record.linked_grn_number ?? null,
    linked_po_numbers: Array.isArray(record.linkedPoNumbers ?? record.linked_po_numbers)
      ? (record.linkedPoNumbers ?? record.linked_po_numbers).map(String)
      : [],
    remarks: record.remarks != null && String(record.remarks).trim() !== '' ? String(record.remarks) : null,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
    last_updated: String(record.lastUpdated || record.last_updated || 'Today'),
  };
}

export function mapSaleOrderItemsToRows(
  orders: Array<Partial<SaleOrder> & Record<string, any>>,
  nowIso: string
): SupabaseSaleOrderItemRow[] {
  const rows: SupabaseSaleOrderItemRow[] = [];
  for (const order of orders) {
    const saleOrderId = String(order.id || '');
    if (!saleOrderId) continue;
    const createdAt = toIsoTimestamp(order.createdAt ?? order.created_at, nowIso);
    const items: Array<Partial<SaleOrderLineItem> & Record<string, any>> = Array.isArray(order.items)
      ? order.items
      : [];
    items.forEach((item, idx) => {
      rows.push({
        id: String(item.id || `${saleOrderId}-item-${idx + 1}`),
        sale_order_id: saleOrderId,
        item_id: item.itemId ?? item.item_id ?? null,
        item_code: String(item.itemCode || item.item_code || ''),
        item_name: String(item.itemName || item.item_name || ''),
        item_size: String(item.itemSize ?? item.item_size ?? ''),
        uom: String(item.uom || 'ROLL'),
        qty: toNumeric(item.qty, 0),
        rate: toNumeric(item.rate, 0),
        gst_percent: toNumeric(item.gstPercent ?? item.gst_percent, 0),
        amount: toNumeric(item.amount, 0),
        created_at: createdAt,
      });
    });
  }
  return rows;
}

export function mapPaymentTransactionToRow(
  record: Partial<PaymentTransaction> & Record<string, any>,
  nowIso: string
): SupabasePaymentTransactionRow {
  return {
    id: String(record.id || `pay-tx-${Math.random().toString(36).slice(2, 9)}`),
    doc_id: String(record.docId || record.doc_id || ''),
    doc_number: String(record.docNumber || record.doc_number || ''),
    entry_type: String(record.entryType || record.entry_type || 'Vendor'),
    party_name: String(record.partyName || record.party_name || ''),
    payment_date: String(record.paymentDate || record.payment_date || ''),
    amount: toNumeric(record.amount, 0),
    is_advance: Boolean(record.isAdvance ?? record.is_advance ?? false),
    payment_mode: String(record.paymentMode || record.payment_mode || 'UPI'),
    reference_no:
      record.referenceNo != null && String(record.referenceNo).trim() !== ''
        ? String(record.referenceNo)
        : record.reference_no ?? null,
    remarks:
      record.remarks != null && String(record.remarks).trim() !== ''
        ? String(record.remarks)
        : null,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapTaskToRow(
  record: Partial<TaskRecord> & Record<string, any>,
  nowIso: string
): SupabaseTaskRow {
  return {
    id: String(record.id || `task-${Math.random().toString(36).slice(2, 9)}`),
    title: String(record.title || ''),
    description: String(record.description || ''),
    start_date: String(record.startDate || record.start_date || ''),
    due_date: String(record.dueDate || record.due_date || ''),
    priority: String(record.priority || 'Medium'),
    status: String(record.status || 'Pending'),
    assigned_employee_id: String(record.assignedEmployeeId || record.assigned_employee_id || ''),
    assigned_employee_name: String(record.assignedEmployeeName || record.assigned_employee_name || ''),
    department: String(record.department || 'Operations'),
    created_by_id: String(record.createdById || record.created_by_id || ''),
    created_by_name: String(record.createdByName || record.created_by_name || ''),
    sort_order: Math.round(toNumeric(record.sortOrder ?? record.sort_order, 0)),
    completed_at:
      record.completedAt || record.completed_at
        ? toIsoTimestamp(record.completedAt ?? record.completed_at, nowIso)
        : null,
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
    updated_at: toIsoTimestamp(record.updatedAt ?? record.updated_at, nowIso),
  };
}

export function mapTaskCommentToRow(
  record: Partial<TaskComment> & Record<string, any>,
  nowIso: string
): SupabaseTaskCommentRow {
  return {
    id: String(record.id || `tcmt-${Math.random().toString(36).slice(2, 9)}`),
    task_id: String(record.taskId || record.task_id || ''),
    author_id: String(record.authorId || record.author_id || ''),
    author_name: String(record.authorName || record.author_name || ''),
    author_role: String(record.authorRole || record.author_role || 'Staff'),
    body: String(record.body || ''),
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapTaskAttachmentToRow(
  record: Partial<TaskAttachment> & Record<string, any>,
  nowIso: string
): SupabaseTaskAttachmentRow {
  return {
    id: String(record.id || `tatt-${Math.random().toString(36).slice(2, 9)}`),
    task_id: String(record.taskId || record.task_id || ''),
    file_name: String(record.fileName || record.file_name || ''),
    file_size: Math.max(0, Math.round(toNumeric(record.fileSize ?? record.file_size, 0))),
    mime_type: String(record.mimeType || record.mime_type || 'application/octet-stream'),
    data_url: String(record.dataUrl || record.data_url || ''),
    uploaded_by_id: String(record.uploadedById || record.uploaded_by_id || ''),
    uploaded_by_name: String(record.uploadedByName || record.uploaded_by_name || ''),
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapTaskActivityLogToRow(
  record: Partial<TaskActivityLog> & Record<string, any>,
  nowIso: string
): SupabaseTaskActivityLogRow {
  return {
    id: String(record.id || `tlog-${Math.random().toString(36).slice(2, 9)}`),
    task_id: String(record.taskId || record.task_id || ''),
    actor_id: String(record.actorId || record.actor_id || ''),
    actor_name: String(record.actorName || record.actor_name || ''),
    action: String(record.action || ''),
    details: String(record.details || ''),
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapTaskNotificationToRow(
  record: Partial<TaskNotification> & Record<string, any>,
  nowIso: string
): SupabaseTaskNotificationRow {
  return {
    id: String(record.id || `tnotif-${Math.random().toString(36).slice(2, 9)}`),
    task_id: String(record.taskId || record.task_id || ''),
    recipient_user_id: String(record.recipientUserId || record.recipient_user_id || ''),
    type: String(record.type || 'task_assigned'),
    title: String(record.title || ''),
    message: String(record.message || ''),
    dedupe_key: String(record.dedupeKey || record.dedupe_key || record.id || ''),
    is_read: Boolean(record.isRead ?? record.is_read ?? false),
    created_at: toIsoTimestamp(record.createdAt ?? record.created_at, nowIso),
  };
}

export function mapRowToMasterRecord(row: Record<string, any>): MasterRecord {
  const rawType = String(row.type || 'Items');
  const type: MasterRecord['type'] =
    rawType === 'Items' || rawType === 'Party' || rawType === 'UoM' || rawType === 'Category'
      ? rawType
      : 'Items';
  return {
    id: String(row.id || ''),
    code: String(row.code || ''),
    name: String(row.name || ''),
    subText: row.sub_text != null && String(row.sub_text).trim() !== '' ? String(row.sub_text) : undefined,
    type,
    typeLabel: String(row.type_label || type),
    lastUpdated: String(row.last_updated || 'Today'),
    status: String(row.status || 'Active') === 'Inactive' ? 'Inactive' : 'Active',
  };
}

export function mapRowToItemRecord(row: Record<string, any>): ItemRecord {
  const rawSource = row.source ? String(row.source) : undefined;
  const source: ItemRecord['source'] =
    rawSource === 'tally_import' || rawSource === 'manual' ? rawSource : undefined;
  return {
    id: String(row.id || ''),
    code: String(row.code || ''),
    name: String(row.name || ''),
    size: String(row.size || ''),
    category: String(row.category || row.stock_group || ''),
    uom: String(row.uom || row.unit || 'ROLL'),
    lastUpdated: String(row.last_updated || 'Today'),
    status: String(row.status || 'Active') === 'Inactive' ? 'Inactive' : 'Active',
    tallyGuid: row.tally_guid ? String(row.tally_guid) : undefined,
    source,
  };
}

export function mapRowToPartyRecord(row: Record<string, any>): PartyRecord {
  const rawPartyType = String(row.party_type || 'Vendor');
  const partyType: PartyRecord['partyType'] =
    rawPartyType === 'Customer' || rawPartyType === 'Both' ? rawPartyType : 'Vendor';
  const rawSource = row.source ? String(row.source) : undefined;
  const source: PartyRecord['source'] =
    rawSource === 'tally_import' || rawSource === 'manual' ? rawSource : undefined;
  return {
    id: String(row.id || ''),
    code: String(row.code || ''),
    name: String(row.name || ''),
    partyType,
    gstNumber: row.gst_number ? String(row.gst_number) : undefined,
    phoneNumber: row.phone_number ? String(row.phone_number) : undefined,
    address: row.address ? String(row.address) : undefined,
    email: row.email ? String(row.email) : undefined,
    parentGroup: row.parent_group ? String(row.parent_group) : undefined,
    lastUpdated: String(row.last_updated || 'Today'),
    status: String(row.status || 'Active') === 'Inactive' ? 'Inactive' : 'Active',
    tallyGuid: row.tally_guid ? String(row.tally_guid) : undefined,
    source,
  };
}

export function mapRowToPurchaseOrder(row: Record<string, any>): PurchaseOrder {
  const rawStatus = String(row.status || 'Pending Approval');
  const status: PurchaseOrder['status'] =
    rawStatus === 'Pending Approval' ||
    rawStatus === 'Pending Sending Vendor' ||
    rawStatus === 'Pending Receiving' ||
    rawStatus === 'Complete Receiving' ||
    rawStatus === 'Closed' ||
    rawStatus === 'All Purchase Report' ||
    rawStatus === 'Draft'
      ? rawStatus
      : 'Pending Approval';
  return {
    id: String(row.id || ''),
    poNumber: String(row.po_number || ''),
    vendorName: String(row.vendor_name || ''),
    purchaseDate: String(row.purchase_date || ''),
    items: Array.isArray(row.items) ? row.items : [],
    subtotal: toNumeric(row.subtotal, 0),
    totalGst: toNumeric(row.total_gst, 0),
    grandTotal: toNumeric(row.grand_total, 0),
    status,
    reconciledGrnNumber: row.reconciled_grn_number ? String(row.reconciled_grn_number) : undefined,
    generatedBillNumber: row.generated_bill_number ? String(row.generated_bill_number) : undefined,
    createdAt: String(row.created_at || ''),
    lastUpdated: String(row.last_updated || 'Today'),
  };
}

export function mapRowToGrnRecord(row: Record<string, any>): Record<string, any> {
  const photoUrl = row.receiving_photo_url ? String(row.receiving_photo_url) : undefined;
  return {
    id: String(row.id || ''),
    rcvNumber: String(row.rcv_number || ''),
    mode: String(row.mode || 'Warehouse'),
    vendorName: String(row.vendor_name || ''),
    receivingDate: String(row.receiving_date || ''),
    challanNo: row.challan_no ? String(row.challan_no) : '',
    deliveryPersonName: row.delivery_person_name ? String(row.delivery_person_name) : '',
    deliveryPersonDetails: row.delivery_person_details ? String(row.delivery_person_details) : '',
    remarks: row.remarks ? String(row.remarks) : '',
    linkedPoIds: Array.isArray(row.linked_po_ids) ? row.linked_po_ids.map(String) : [],
    linkedPoNumbers: Array.isArray(row.linked_po_numbers) ? row.linked_po_numbers.map(String) : [],
    items: Array.isArray(row.items) ? row.items : [],
    totalUnitsOrdered: toNumeric(row.total_units_ordered, 0),
    totalUnitsReceived: toNumeric(row.total_units_received, 0),
    subtotal: toNumeric(row.subtotal, 0),
    totalGst: toNumeric(row.total_gst, 0),
    totalAmount: toNumeric(row.total_amount, 0),
    hasDiscrepancy: Boolean(row.has_discrepancy),
    status: String(row.status || 'Pending Approval'),
    generatedBillNumber: row.generated_bill_number ? String(row.generated_bill_number) : undefined,
    ...(photoUrl
      ? {
          receivingPhotoUrl: photoUrl,
          receivingPhoto: {
            id: `grn-photo-${String(row.id || '')}`,
            receivingId: String(row.id || ''),
            rcvNumber: String(row.rcv_number || ''),
            photoUrl,
            fileName: 'receiving-photo.jpg',
            mimeType: 'image/jpeg',
            fileSize: 0,
            uploadedAt: String(row.receiving_photo_uploaded_at || row.created_at || ''),
            uploadedBy: String(row.receiving_photo_uploaded_by || 'Operator'),
          } as ReceivingPhotoRecord,
        }
      : {}),
    createdAt: String(row.created_at || ''),
  };
}

export function mapRowToReceivingPhoto(row: Record<string, any>): ReceivingPhotoRecord {
  return {
    id: String(row.id || ''),
    receivingId: String(row.receiving_id || ''),
    rcvNumber: String(row.rcv_number || ''),
    photoUrl: String(row.photo_url || ''),
    storagePath: row.storage_path ? String(row.storage_path) : undefined,
    fileName: String(row.file_name || 'receiving-photo.jpg'),
    mimeType: String(row.mime_type || 'image/jpeg'),
    fileSize: Math.max(0, Math.round(toNumeric(row.file_size, 0))),
    uploadedAt: String(row.uploaded_at || ''),
    uploadedBy: String(row.uploaded_by || 'Operator'),
    uploadedByRole: row.uploaded_by_role ? String(row.uploaded_by_role) : undefined,
  };
}

export function mapRowToVendorBill(row: Record<string, any>): Record<string, any> {
  return {
    id: String(row.id || ''),
    billNumber: String(row.bill_number || ''),
    grnId: String(row.grn_id || ''),
    rcvNumber: String(row.rcv_number || ''),
    vendorName: String(row.vendor_name || ''),
    billDate: String(row.bill_date || ''),
    linkedPoNumbers: Array.isArray(row.linked_po_numbers) ? row.linked_po_numbers.map(String) : [],
    subtotal: toNumeric(row.subtotal, 0),
    totalGst: toNumeric(row.total_gst, 0),
    grandTotal: toNumeric(row.grand_total, 0),
    items: Array.isArray(row.items) ? row.items : [],
    status: String(row.status || 'Generated'),
    createdAt: String(row.created_at || ''),
  };
}

const VALID_ERP_ROLES: readonly ERPUser['role'][] = [
  'Admin',
  'Operator',
  'Viewer',
  'Staff',
  'Manager',
  'Accountant',
  'Sales Executive',
  'Inventory Head',
];

export function mapRowToErpUser(row: Record<string, any>): ERPUser {
  const rawRole = String(row.role || 'Staff') as ERPUser['role'];
  const role: ERPUser['role'] = VALID_ERP_ROLES.includes(rawRole) ? rawRole : 'Staff';
  const rawStatus = String(row.status || 'Active');
  const status: ERPUser['status'] =
    rawStatus === 'Locked' ? 'Locked' : rawStatus === 'Inactive' ? 'Inactive' : 'Active';

  let passwordHash: string | undefined =
    typeof row.password_hash === 'string' && row.password_hash.trim()
      ? row.password_hash.trim()
      : undefined;

  let permissions: ERPUser['permissions'] | undefined;
  let actionPermissions: ERPUser['actionPermissions'] | undefined;
  if (row.permissions && typeof row.permissions === 'object') {
    const {
      __passwordHash,
      __actionPermissions,
      ...restPerms
    } = row.permissions as Record<string, unknown>;
    if (!passwordHash && typeof __passwordHash === 'string' && __passwordHash.trim()) {
      passwordHash = __passwordHash.trim();
    }
    if (
      __actionPermissions &&
      typeof __actionPermissions === 'object' &&
      !Array.isArray(__actionPermissions)
    ) {
      const normalized: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(__actionPermissions as Record<string, unknown>)) {
        if (typeof v === 'boolean') normalized[k] = v;
      }
      if (Object.keys(normalized).length > 0) {
        actionPermissions = normalized;
      }
    }
    if (Object.keys(restPerms).length > 0) {
      permissions = restPerms as ERPUser['permissions'];
    }
  }

  const authUserId =
    typeof row.auth_user_id === 'string' && row.auth_user_id.trim()
      ? row.auth_user_id.trim()
      : undefined;
  const authEmail =
    typeof row.auth_email === 'string' && row.auth_email.trim()
      ? row.auth_email.trim().toLowerCase()
      : undefined;
  const authLinkedAt =
    typeof row.auth_linked_at === 'string' && row.auth_linked_at.trim()
      ? row.auth_linked_at.trim()
      : undefined;

  return {
    id: String(row.id || ''),
    name: String(row.name || ''),
    userId: String(row.user_id || ''),
    ...(passwordHash ? { passwordHash } : {}),
    ...(authUserId ? { authUserId } : {}),
    ...(authEmail ? { authEmail } : {}),
    ...(authLinkedAt ? { authLinkedAt } : {}),
    role,
    status,
    isCurrentUser: Boolean(row.is_current_user),
    permissions,
    ...(actionPermissions ? { actionPermissions } : {}),
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

export function mapRowsToSaleOrders(
  orderRows: Record<string, any>[],
  itemRows: Record<string, any>[] = []
): SaleOrder[] {
  const itemsByOrderId = new Map<string, SaleOrderLineItem[]>();
  for (const itemRow of itemRows) {
    const orderId = String(itemRow.sale_order_id || '');
    if (!orderId) continue;
    const mappedItem: SaleOrderLineItem = {
      id: String(itemRow.id || ''),
      itemId: itemRow.item_id ? String(itemRow.item_id) : undefined,
      itemCode: String(itemRow.item_code || ''),
      itemName: String(itemRow.item_name || ''),
      itemSize: String(itemRow.item_size || ''),
      uom: String(itemRow.uom || 'ROLL'),
      qty: toNumeric(itemRow.qty, 0),
      rate: toNumeric(itemRow.rate, 0),
      gstPercent: toNumeric(itemRow.gst_percent, 0),
      amount: toNumeric(itemRow.amount, 0),
    };
    const existing = itemsByOrderId.get(orderId) || [];
    existing.push(mappedItem);
    itemsByOrderId.set(orderId, existing);
  }

  return orderRows.map((row) => {
    const id = String(row.id || '');
    const orderType: SaleOrder['orderType'] =
      String(row.order_type || 'Direct') === 'Party-to-Party' ? 'Party-to-Party' : 'Direct';
    const rawStatus = String(row.status || 'Pending Dispatch');
    const status: SaleOrder['status'] =
      rawStatus === 'Completed' ? 'Completed' : 'Pending Dispatch';
    return {
      id,
      soNumber: String(row.so_number || ''),
      orderDate: String(row.order_date || ''),
      customerId: row.customer_id ? String(row.customer_id) : undefined,
      customerName: String(row.customer_name || ''),
      deliveryAddress: String(row.delivery_address || ''),
      orderType,
      status,
      items: itemsByOrderId.get(id) || [],
      subtotal: toNumeric(row.subtotal, 0),
      totalGst: toNumeric(row.total_gst, 0),
      grandTotal: toNumeric(row.grand_total, 0),
      affectsWarehouseStock: Boolean(row.affects_warehouse_stock),
      linkedGrnId: row.linked_grn_id ? String(row.linked_grn_id) : undefined,
      linkedGrnNumber: row.linked_grn_number ? String(row.linked_grn_number) : undefined,
      linkedPoNumbers: Array.isArray(row.linked_po_numbers)
        ? row.linked_po_numbers.map(String)
        : undefined,
      remarks: row.remarks ? String(row.remarks) : undefined,
      createdAt: String(row.created_at || ''),
      lastUpdated: String(row.last_updated || 'Today'),
    };
  });
}

export function mapRowToPaymentTransaction(row: Record<string, any>): PaymentTransaction {
  const entryType: PaymentTransaction['entryType'] =
    String(row.entry_type || 'Vendor') === 'Sale Order' ? 'Sale Order' : 'Vendor';
  const rawMode = String(row.payment_mode || 'UPI');
  const paymentMode: PaymentTransaction['paymentMode'] =
    rawMode === 'UPI' ||
    rawMode === 'NEFT/RTGS' ||
    rawMode === 'Bank Transfer' ||
    rawMode === 'Cash' ||
    rawMode === 'Cheque'
      ? rawMode
      : 'UPI';
  return {
    id: String(row.id || ''),
    docId: String(row.doc_id || ''),
    docNumber: String(row.doc_number || ''),
    entryType,
    partyName: String(row.party_name || ''),
    paymentDate: String(row.payment_date || ''),
    amount: toNumeric(row.amount, 0),
    isAdvance: Boolean(row.is_advance),
    paymentMode,
    referenceNo: row.reference_no ? String(row.reference_no) : '',
    remarks: row.remarks ? String(row.remarks) : '',
    createdAt: String(row.created_at || ''),
  };
}

export function mapRowToTask(row: Record<string, any>): TaskRecord {
  const rawPriority = String(row.priority || 'Medium');
  const priority: TaskRecord['priority'] =
    rawPriority === 'Low' ||
    rawPriority === 'Medium' ||
    rawPriority === 'High' ||
    rawPriority === 'Urgent'
      ? rawPriority
      : 'Medium';
  const rawStatus = String(row.status || 'Pending');
  const status: TaskRecord['status'] =
    rawStatus === 'Pending' ||
    rawStatus === 'In Progress' ||
    rawStatus === 'Completed' ||
    rawStatus === 'On Hold'
      ? rawStatus
      : 'Pending';
  const rawDepartment = String(row.department || 'Operations');
  const department: TaskRecord['department'] =
    rawDepartment === 'Administration' ||
    rawDepartment === 'Operations' ||
    rawDepartment === 'Sales & Marketing' ||
    rawDepartment === 'Accounts & Finance' ||
    rawDepartment === 'Inventory & Warehouse' ||
    rawDepartment === 'Procurement'
      ? rawDepartment
      : 'Operations';
  return {
    id: String(row.id || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    startDate: String(row.start_date || ''),
    dueDate: String(row.due_date || ''),
    priority,
    status,
    assignedEmployeeId: String(row.assigned_employee_id || ''),
    assignedEmployeeName: String(row.assigned_employee_name || ''),
    department,
    createdById: String(row.created_by_id || ''),
    createdByName: String(row.created_by_name || ''),
    sortOrder: Math.round(toNumeric(row.sort_order, 0)),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export function mapRowToTaskComment(row: Record<string, any>): TaskComment {
  const rawRole = String(row.author_role || 'Staff');
  const authorRole: TaskComment['authorRole'] =
    rawRole === 'Admin' || rawRole === 'Manager' || rawRole === 'Staff' ? rawRole : 'Staff';
  return {
    id: String(row.id || ''),
    taskId: String(row.task_id || ''),
    authorId: String(row.author_id || ''),
    authorName: String(row.author_name || ''),
    authorRole,
    body: String(row.body || ''),
    createdAt: String(row.created_at || ''),
  };
}

export function mapRowToTaskAttachment(row: Record<string, any>): TaskAttachment {
  return {
    id: String(row.id || ''),
    taskId: String(row.task_id || ''),
    fileName: String(row.file_name || ''),
    fileSize: Math.max(0, Math.round(toNumeric(row.file_size, 0))),
    mimeType: String(row.mime_type || 'application/octet-stream'),
    dataUrl: String(row.data_url || ''),
    uploadedById: String(row.uploaded_by_id || ''),
    uploadedByName: String(row.uploaded_by_name || ''),
    createdAt: String(row.created_at || ''),
  };
}

export function mapRowToTaskActivityLog(row: Record<string, any>): TaskActivityLog {
  return {
    id: String(row.id || ''),
    taskId: String(row.task_id || ''),
    actorId: String(row.actor_id || ''),
    actorName: String(row.actor_name || ''),
    action: String(row.action || ''),
    details: String(row.details || ''),
    createdAt: String(row.created_at || ''),
  };
}

export function mapRowToTaskNotification(row: Record<string, any>): TaskNotification {
  const rawType = String(row.type || 'task_assigned');
  const type: TaskNotification['type'] =
    rawType === 'task_assigned' ||
    rawType === 'due_today' ||
    rawType === 'overdue' ||
    rawType === 'task_completed' ||
    rawType === 'new_comment'
      ? rawType
      : 'task_assigned';
  return {
    id: String(row.id || ''),
    taskId: String(row.task_id || ''),
    recipientUserId: String(row.recipient_user_id || ''),
    type,
    title: String(row.title || ''),
    message: String(row.message || ''),
    dedupeKey: String(row.dedupe_key || row.id || ''),
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at || ''),
  };
}

/**
 * Maps relational rows returned from Supabase back into frontend domain models for a given storeKey.
 */
export function mapRelationalRowsForStoreKey(
  storeKey: string,
  primaryRows: Record<string, any>[],
  childRows: Record<string, any>[] = []
): unknown[] {
  switch (storeKey) {
    case 'ssa_master_records':
      return primaryRows.map(mapRowToMasterRecord);
    case 'ssa_items_list':
      return primaryRows.map(mapRowToItemRecord);
    case 'ssa_parties_list':
      return primaryRows.map(mapRowToPartyRecord);
    case 'ssa_purchase_orders':
      return primaryRows.map(mapRowToPurchaseOrder);
    case 'ssa_grn_records':
      return primaryRows.map(mapRowToGrnRecord);
    case 'ssa_receiving_photos':
      return primaryRows.map(mapRowToReceivingPhoto);
    case 'ssa_vendor_bills':
      return primaryRows.map(mapRowToVendorBill);
    case 'ssa_erp_users':
      return primaryRows.map(mapRowToErpUser);
    case 'ssa_sale_orders':
      return mapRowsToSaleOrders(primaryRows, childRows);
    case 'ssa_payment_transactions':
      return primaryRows.map(mapRowToPaymentTransaction);
    case 'ssa_tasks':
      return primaryRows.map(mapRowToTask);
    case 'ssa_task_comments':
      return primaryRows.map(mapRowToTaskComment);
    case 'ssa_task_attachments':
      return primaryRows.map(mapRowToTaskAttachment);
    case 'ssa_task_activity_logs':
      return primaryRows.map(mapRowToTaskActivityLog);
    case 'ssa_task_notifications':
      return primaryRows.map(mapRowToTaskNotification);
    default:
      return primaryRows;
  }
}

/**
 * Merges relational table rows (primary source of truth) with snapshot rows from `ssa_erp_store`.
 * Ensures records stored in either place are always visible without duplicates.
 */
export function mergeHydratedRecords<T extends Record<string, any>>(
  relationalRecords: T[],
  storeRecords: T[]
): T[] {
  if (relationalRecords.length === 0) return [...storeRecords];
  if (storeRecords.length === 0) return [...relationalRecords];

  const storeById = new Map<string, T>();
  for (const item of storeRecords) {
    if (item && typeof item.id === 'string' && item.id) {
      storeById.set(item.id, item);
    }
  }

  const seenIds = new Set<string>();
  const seenTallyGuids = new Set<string>();
  const merged: T[] = [];

  for (const rel of relationalRecords) {
    const id = rel && typeof rel.id === 'string' ? rel.id : '';
    if (id) seenIds.add(id);
    const snapshot = id ? storeById.get(id) : undefined;
    let nextRecord: T = rel;
    // Preserve nested `items` from snapshot if relational child table was empty/unpopulated
    if (
      snapshot &&
      Array.isArray(rel.items) &&
      rel.items.length === 0 &&
      Array.isArray(snapshot.items) &&
      snapshot.items.length > 0
    ) {
      nextRecord = { ...nextRecord, items: snapshot.items };
    }
    // Preserve passwordHash from snapshot if relational row did not carry it
    if (
      snapshot &&
      !nextRecord.passwordHash &&
      typeof snapshot.passwordHash === 'string' &&
      snapshot.passwordHash
    ) {
      nextRecord = { ...nextRecord, passwordHash: snapshot.passwordHash };
    }
    // Preserve Stage 2 Supabase Auth link metadata from snapshot if relational columns are not yet present
    if (snapshot) {
      if (!nextRecord.authUserId && typeof snapshot.authUserId === 'string' && snapshot.authUserId) {
        nextRecord = { ...nextRecord, authUserId: snapshot.authUserId };
      }
      if (!nextRecord.authEmail && typeof snapshot.authEmail === 'string' && snapshot.authEmail) {
        nextRecord = { ...nextRecord, authEmail: snapshot.authEmail };
      }
      if (!nextRecord.authLinkedAt && typeof snapshot.authLinkedAt === 'string' && snapshot.authLinkedAt) {
        nextRecord = { ...nextRecord, authLinkedAt: snapshot.authLinkedAt };
      }
    }
    // Preserve GRN delivery details, receiving photo, and Tally master metadata from snapshot if relational DB lacks newer columns
    if (snapshot) {
      if (!nextRecord.deliveryPersonName && typeof snapshot.deliveryPersonName === 'string' && snapshot.deliveryPersonName) {
        nextRecord = { ...nextRecord, deliveryPersonName: snapshot.deliveryPersonName };
      }
      if (!nextRecord.deliveryPersonDetails && typeof snapshot.deliveryPersonDetails === 'string' && snapshot.deliveryPersonDetails) {
        nextRecord = { ...nextRecord, deliveryPersonDetails: snapshot.deliveryPersonDetails };
      }
      if (!nextRecord.receivingPhotoUrl && typeof snapshot.receivingPhotoUrl === 'string' && snapshot.receivingPhotoUrl) {
        nextRecord = { ...nextRecord, receivingPhotoUrl: snapshot.receivingPhotoUrl };
      }
      if (!nextRecord.receivingPhoto && snapshot.receivingPhoto && typeof snapshot.receivingPhoto === 'object') {
        nextRecord = { ...nextRecord, receivingPhoto: snapshot.receivingPhoto };
      }
      if (!nextRecord.tallyGuid && typeof snapshot.tallyGuid === 'string' && snapshot.tallyGuid) {
        nextRecord = { ...nextRecord, tallyGuid: snapshot.tallyGuid };
      }
      if (!nextRecord.source && typeof snapshot.source === 'string' && snapshot.source) {
        nextRecord = { ...nextRecord, source: snapshot.source };
      }
      if (!nextRecord.parentGroup && typeof snapshot.parentGroup === 'string' && snapshot.parentGroup) {
        nextRecord = { ...nextRecord, parentGroup: snapshot.parentGroup };
      }
      if (!nextRecord.email && typeof snapshot.email === 'string' && snapshot.email) {
        nextRecord = { ...nextRecord, email: snapshot.email };
      }
    }
    if (typeof nextRecord.tallyGuid === 'string' && nextRecord.tallyGuid.trim()) {
      seenTallyGuids.add(nextRecord.tallyGuid.trim().toLowerCase());
    }
    merged.push(nextRecord);
  }

  for (const snap of storeRecords) {
    const id = snap && typeof snap.id === 'string' ? snap.id : '';
    const snapGuid =
      snap && typeof snap.tallyGuid === 'string' && snap.tallyGuid.trim()
        ? snap.tallyGuid.trim().toLowerCase()
        : '';
    if (id && seenIds.has(id)) continue;
    if (snapGuid && seenTallyGuids.has(snapGuid)) continue;
    if (id) seenIds.add(id);
    if (snapGuid) seenTallyGuids.add(snapGuid);
    merged.push(snap);
  }

  return merged;
}

/**
 * Authoritative schema mapping matching `supabase_schema.sql` exact column names.
 */
export const SUPABASE_SCHEMA_MAPPINGS: readonly SchemaMappingDescriptor[] = [
  {
    storeKey: 'ssa_master_records',
    label: 'Master Directory',
    category: 'Masters',
    tableName: 'ssa_master_records',
    columns: ['id', 'code', 'name', 'sub_text', 'type', 'type_label', 'last_updated', 'status', 'updated_at'],
    mapRecord: mapMasterRecordToRow,
  },
  {
    storeKey: 'ssa_items_list',
    label: 'Inventory / Items',
    category: 'Inventory',
    tableName: 'ssa_items',
    columns: ['id', 'code', 'name', 'size', 'category', 'uom', 'last_updated', 'status', 'updated_at'],
    mapRecord: mapItemRecordToRow,
  },
  {
    storeKey: 'ssa_parties_list',
    label: 'Parties & Vendors',
    category: 'Masters',
    tableName: 'ssa_parties',
    columns: ['id', 'code', 'name', 'party_type', 'gst_number', 'phone_number', 'address', 'last_updated', 'status', 'updated_at'],
    mapRecord: mapPartyRecordToRow,
  },
  {
    storeKey: 'ssa_purchase_orders',
    label: 'Purchase Orders',
    category: 'Purchase Orders',
    tableName: 'ssa_purchase_orders',
    columns: [
      'id',
      'po_number',
      'vendor_name',
      'purchase_date',
      'items',
      'subtotal',
      'total_gst',
      'grand_total',
      'status',
      'reconciled_grn_number',
      'generated_bill_number',
      'created_at',
      'last_updated',
    ],
    mapRecord: mapPurchaseOrderToRow,
  },
  {
    storeKey: 'ssa_grn_records',
    label: 'Purchase Receiving (GRNs)',
    category: 'GRNs',
    tableName: 'ssa_grn_records',
    columns: [
      'id',
      'rcv_number',
      'mode',
      'vendor_name',
      'receiving_date',
      'challan_no',
      'delivery_person_name',
      'delivery_person_details',
      'remarks',
      'linked_po_ids',
      'linked_po_numbers',
      'items',
      'total_units_ordered',
      'total_units_received',
      'subtotal',
      'total_gst',
      'total_amount',
      'has_discrepancy',
      'status',
      'generated_bill_number',
      'receiving_photo_url',
      'receiving_photo_uploaded_at',
      'receiving_photo_uploaded_by',
      'created_at',
    ],
    mapRecord: mapGrnRecordToRow,
  },
  {
    storeKey: 'ssa_receiving_photos',
    label: 'Receiving Photos',
    category: 'GRNs',
    tableName: 'ssa_receiving_photos',
    columns: [
      'id',
      'receiving_id',
      'rcv_number',
      'photo_url',
      'storage_path',
      'file_name',
      'mime_type',
      'file_size',
      'uploaded_at',
      'uploaded_by',
      'uploaded_by_role',
    ],
    mapRecord: mapReceivingPhotoToRow,
  },
  {
    storeKey: 'ssa_vendor_bills',
    label: 'Vendor Bills',
    category: 'Billing',
    tableName: 'ssa_vendor_bills',
    columns: [
      'id',
      'bill_number',
      'grn_id',
      'rcv_number',
      'vendor_name',
      'bill_date',
      'linked_po_numbers',
      'subtotal',
      'total_gst',
      'grand_total',
      'items',
      'status',
      'created_at',
    ],
    mapRecord: mapVendorBillToRow,
  },
  {
    storeKey: 'ssa_erp_users',
    label: 'ERP Users',
    category: 'Users',
    tableName: 'ssa_erp_users',
    columns: [
      'id',
      'name',
      'user_id',
      'password_hash',
      'role',
      'status',
      'is_current_user',
      'permissions',
      'created_at',
      'updated_at',
    ],
    mapRecord: mapErpUserToRow,
  },
  {
    storeKey: 'ssa_sale_orders',
    label: 'Sale Orders',
    category: 'Sale Orders',
    tableName: 'sale_orders',
    columns: [
      'id',
      'so_number',
      'order_date',
      'customer_id',
      'customer_name',
      'delivery_address',
      'order_type',
      'status',
      'subtotal',
      'total_gst',
      'grand_total',
      'affects_warehouse_stock',
      'linked_grn_id',
      'linked_grn_number',
      'linked_po_numbers',
      'remarks',
      'created_at',
      'last_updated',
    ],
    mapRecord: mapSaleOrderToRow,
  },
  {
    storeKey: 'ssa_sale_orders',
    label: 'Sale Order Line Items',
    category: 'Sale Orders',
    tableName: 'sale_order_items',
    columns: [
      'id',
      'sale_order_id',
      'item_id',
      'item_code',
      'item_name',
      'item_size',
      'uom',
      'qty',
      'rate',
      'gst_percent',
      'amount',
      'created_at',
    ],
    mapCollection: mapSaleOrderItemsToRows,
    isChildTable: true,
  },
  {
    storeKey: 'ssa_payment_transactions',
    label: 'Payment Transactions',
    category: 'Payments',
    tableName: 'ssa_payment_transactions',
    columns: [
      'id',
      'doc_id',
      'doc_number',
      'entry_type',
      'party_name',
      'payment_date',
      'amount',
      'is_advance',
      'payment_mode',
      'reference_no',
      'remarks',
      'created_at',
    ],
    mapRecord: mapPaymentTransactionToRow,
  },
  {
    storeKey: 'ssa_tasks',
    label: 'Tasks',
    category: 'Tasks',
    tableName: 'tasks',
    columns: [
      'id',
      'title',
      'description',
      'start_date',
      'due_date',
      'priority',
      'status',
      'assigned_employee_id',
      'assigned_employee_name',
      'department',
      'created_by_id',
      'created_by_name',
      'sort_order',
      'completed_at',
      'created_at',
      'updated_at',
    ],
    mapRecord: mapTaskToRow,
  },
  {
    storeKey: 'ssa_task_comments',
    label: 'Task Comments',
    category: 'Tasks',
    tableName: 'task_comments',
    columns: ['id', 'task_id', 'author_id', 'author_name', 'author_role', 'body', 'created_at'],
    mapRecord: mapTaskCommentToRow,
  },
  {
    storeKey: 'ssa_task_attachments',
    label: 'Task Attachments',
    category: 'Tasks',
    tableName: 'task_attachments',
    columns: [
      'id',
      'task_id',
      'file_name',
      'file_size',
      'mime_type',
      'data_url',
      'uploaded_by_id',
      'uploaded_by_name',
      'created_at',
    ],
    mapRecord: mapTaskAttachmentToRow,
  },
  {
    storeKey: 'ssa_task_activity_logs',
    label: 'Task Activity Logs',
    category: 'Tasks',
    tableName: 'task_activity_logs',
    columns: ['id', 'task_id', 'actor_id', 'actor_name', 'action', 'details', 'created_at'],
    mapRecord: mapTaskActivityLogToRow,
  },
  {
    storeKey: 'ssa_task_notifications',
    label: 'Task Notifications',
    category: 'Tasks',
    tableName: 'task_notifications',
    columns: [
      'id',
      'task_id',
      'recipient_user_id',
      'type',
      'title',
      'message',
      'dedupe_key',
      'is_read',
      'created_at',
    ],
    mapRecord: mapTaskNotificationToRow,
  },
] as const;

export function getSchemaMappingByStoreKey(storeKey: string): SchemaMappingDescriptor | undefined {
  return SUPABASE_SCHEMA_MAPPINGS.find((m) => m.storeKey === storeKey && !m.isChildTable);
}

export function getSchemaMappingsByStoreKey(storeKey: string): SchemaMappingDescriptor[] {
  return SUPABASE_SCHEMA_MAPPINGS.filter((m) => m.storeKey === storeKey);
}

function mapDescriptorRows(
  descriptor: SchemaMappingDescriptor,
  records: Record<string, any>[],
  nowIso: string
): MappedSupabaseRow[] {
  if (descriptor.mapCollection) {
    return descriptor.mapCollection(records, nowIso);
  }
  if (descriptor.mapRecord) {
    return records.map((item) => descriptor.mapRecord!(item, nowIso));
  }
  return [];
}

/**
 * Maps a raw array payload for a given store key into exact snake_case relational rows
 * (primary table only; use `mapPayloadsForStoreKey` for parent + child tables like `sale_orders` + `sale_order_items`).
 */
export function mapPayloadForStoreKey(
  storeKey: string,
  payload: unknown,
  nowIso = new Date().toISOString()
): { tableName: SupabaseTableName; rows: MappedSupabaseRow[] } | null {
  const descriptor = getSchemaMappingByStoreKey(storeKey);
  if (!descriptor || !Array.isArray(payload)) return null;
  const objects = payload.filter(
    (item): item is Record<string, any> => item !== null && typeof item === 'object'
  );
  return {
    tableName: descriptor.tableName,
    rows: mapDescriptorRows(descriptor, objects, nowIso),
  };
}

/**
 * Maps a raw array payload for a given store key into all relational tables (parent first, then child tables).
 */
export function mapPayloadsForStoreKey(
  storeKey: string,
  payload: unknown,
  nowIso = new Date().toISOString()
): Array<{ tableName: SupabaseTableName; rows: MappedSupabaseRow[] }> {
  const descriptors = getSchemaMappingsByStoreKey(storeKey);
  if (descriptors.length === 0 || !Array.isArray(payload)) return [];
  const objects = payload.filter(
    (item): item is Record<string, any> => item !== null && typeof item === 'object'
  );
  return descriptors.map((descriptor) => ({
    tableName: descriptor.tableName,
    rows: mapDescriptorRows(descriptor, objects, nowIso),
  }));
}

/**
 * Iterates through all ERP localStorage keys and prepares the complete relational migration plan.
 */
export function collectLocalStorageMigrationPlan(
  storage: StorageLike | null | undefined,
  nowIso = new Date().toISOString()
): DatasetMigrationPlan[] {
  return SUPABASE_SCHEMA_MAPPINGS.map((descriptor) => {
    let rawValue: string | null = null;
    try {
      rawValue = storage ? storage.getItem(descriptor.storeKey) : null;
    } catch {
      rawValue = null;
    }

    let rawRecords: unknown[] = [];
    if (rawValue) {
      try {
        const parsed = JSON.parse(rawValue);
        if (Array.isArray(parsed)) {
          rawRecords = parsed;
        }
      } catch {
        rawRecords = [];
      }
    }

    const objects = rawRecords.filter(
      (item): item is Record<string, any> => item !== null && typeof item === 'object'
    );
    const mappedRows = mapDescriptorRows(descriptor, objects, nowIso);

    return {
      storeKey: descriptor.storeKey,
      label: descriptor.label,
      category: descriptor.category,
      tableName: descriptor.tableName,
      columns: descriptor.columns,
      rawRecords,
      mappedRows,
      hasLocalKey: rawValue !== null,
      isChildTable: descriptor.isChildTable,
    };
  });
}

/**
 * Executes a migration plan against an upsert executor, upserting both `ssa_erp_store`
 * and each relational table in `supabase_schema.sql`, returning detailed per-table results & log entry.
 */
export async function executeMigrationPlan(
  plan: DatasetMigrationPlan[],
  executor: SupabaseUpsertExecutor,
  nowIso = new Date().toISOString()
): Promise<MigrationRunSummary> {
  const tableResults: MigrationTableResult[] = [];
  let totalRecordsFound = 0;
  let totalRecordsSynced = 0;
  let tablesSynced = 0;

  for (const dataset of plan) {
    const start = Date.now();
    const count = dataset.mappedRows.length;
    totalRecordsFound += count;

    // 1. Upsert into ssa_erp_store snapshot table (once per storeKey; child tables share parent's storeKey)
    let storeRes: { error: string | null } = { error: null };
    if (!dataset.isChildTable) {
      storeRes = await executor.upsertStore(dataset.storeKey, dataset.rawRecords, nowIso);
    }
    const storeSynced = !storeRes.error;

    // 2. Upsert mapped rows into the exact relational table
    let relationalSynced = true;
    let relationalError: string | null = null;
    if (count > 0) {
      const relRes = await executor.upsertTable(dataset.tableName, dataset.mappedRows);
      relationalSynced = !relRes.error;
      relationalError = relRes.error;
    }

    const durationMs = Math.max(1, Date.now() - start);

    if (storeSynced && relationalSynced) {
      totalRecordsSynced += count;
      tablesSynced += 1;
      tableResults.push({
        storeKey: dataset.storeKey,
        label: dataset.label,
        tableName: dataset.tableName,
        recordsFound: count,
        recordsSynced: count,
        storeSynced: true,
        relationalSynced: true,
        status: count === 0 ? 'skipped' : 'synced',
        message:
          count === 0
            ? `Store key verified (0 local records to upsert into ${dataset.tableName}).`
            : `Upserted ${count} ${count === 1 ? 'record' : 'records'} into ${dataset.tableName} & ssa_erp_store.`,
        durationMs,
      });
    } else if (storeSynced && !relationalSynced) {
      // Store succeeded, relational table missing or errored
      totalRecordsSynced += count;
      tableResults.push({
        storeKey: dataset.storeKey,
        label: dataset.label,
        tableName: dataset.tableName,
        recordsFound: count,
        recordsSynced: count,
        storeSynced: true,
        relationalSynced: false,
        status: 'partial',
        message: `Synced ${count} records to ssa_erp_store, but ${dataset.tableName} upsert failed: ${relationalError}`,
        durationMs,
      });
    } else {
      const combinedError = [storeRes.error, relationalError].filter(Boolean).join(' | ');
      tableResults.push({
        storeKey: dataset.storeKey,
        label: dataset.label,
        tableName: dataset.tableName,
        recordsFound: count,
        recordsSynced: 0,
        storeSynced: false,
        relationalSynced: false,
        status: 'error',
        message: `Failed to sync ${dataset.tableName}: ${combinedError || 'Unknown error'}`,
        durationMs,
      });
    }
  }

  const hasErrors = tableResults.some((r) => r.status === 'error');
  const hasPartial = tableResults.some((r) => r.status === 'partial');
  const success = !hasErrors;

  const missingSchemaErrors = tableResults.filter(
    (r) =>
      (r.status === 'error' || r.status === 'partial') &&
      /schema cache|does not exist|42P01|404/i.test(r.message)
  );

  const level: MigrationLogEntry['level'] = hasErrors
    ? 'error'
    : hasPartial
    ? 'warning'
    : 'success';

  const title =
    hasErrors && missingSchemaErrors.length > 0
      ? 'Supabase schema tables not found — run supabase_schema.sql first'
      : hasErrors
      ? 'Migration completed with errors'
      : hasPartial
      ? `Synced ${totalRecordsSynced} records (some relational tables need SQL setup)`
      : `Synced ${totalRecordsSynced} ${totalRecordsSynced === 1 ? 'record' : 'records'} to Supabase`;

  const details = tableResults
    .map((r) => `${r.tableName}: ${r.recordsSynced}/${r.recordsFound} (${r.status})`)
    .join(' · ');

  const logEntry: MigrationLogEntry = {
    id: `mig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowIso,
    level,
    title,
    details,
    recordsSynced: totalRecordsSynced,
    tableResults,
  };

  let errorMessage: string | undefined;
  if (hasErrors) {
    if (missingSchemaErrors.length > 0) {
      errorMessage =
        'Supabase tables are not created yet. Copy and run supabase_schema.sql in your Supabase SQL Editor, then click Sync Local Data to Supabase.';
    } else {
      const firstError = tableResults.find((r) => r.status === 'error');
      errorMessage = firstError?.message || 'One or more tables failed to sync.';
    }
  }

  return {
    success,
    totalRecordsFound,
    totalRecordsSynced,
    tablesSynced,
    totalTables: plan.length,
    tableResults,
    logEntry,
    errorMessage,
  };
}
