import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CreateSyncedSalesOrderInput,
  DryRunPreviewResult,
  SalesOrderConflict,
  SalesOrderSyncLogRow,
  SalesOrderSyncStateResponse,
  SyncedSalesOrder,
  TallyPartyMasterRef,
  TallyStockItemMasterRef,
} from '../types/adminAndSalesSync';
import {
  buildTallyCreateSalesOrderXml,
  buildTallySalesOrdersAlterIdRequestXml,
  canPushOrderToTally,
  evaluateTallyToErpSalesOrdersBatch,
  formatOrderNumber,
  parseTallyCreateSalesOrderResponseXml,
  parseTallySalesOrdersXml,
  validateErpSalesOrderDraft,
} from '../utils/salesOrderSyncEngine';
import { adminConfigService } from './adminConfigService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../.tally-history-data');
const STORE_FILE = path.join(DATA_DIR, 'sales-orders.json');
const MAX_SYNC_LOGS = 250;
const MAX_CONFLICTS = 150;

/**
 * Parties and Stock Items already imported from Tally with their Tally GUIDs.
 * Used as join keys for both ERP -> Tally pushes and Tally -> ERP polling.
 */
const IMPORTED_TALLY_PARTIES: TallyPartyMasterRef[] = [
  {
    id: 'party-sharma-dist',
    name: 'Sharma Distributors Pvt Ltd',
    tallyGuid: 'tally-party-guid-sharma-001',
    gstin: '09AAACS1234F1Z5',
  },
  {
    id: 'party-agarwal-mart',
    name: 'Agarwal Super Mart',
    tallyGuid: 'tally-party-guid-agarwal-002',
    gstin: '09BBBCA5678K1Z2',
  },
  {
    id: 'party-gupta-traders',
    name: 'Gupta Wholesale Traders',
    tallyGuid: 'tally-party-guid-gupta-003',
    gstin: '09CCCGP9012M1Z8',
  },
  {
    id: 'party-verma-stores',
    name: 'Verma General Stores',
    tallyGuid: 'tally-party-guid-verma-004',
    gstin: '09DDDVG3456P1Z1',
  },
  {
    id: 'party-mahajan-enterprises',
    name: 'Mahajan Enterprises',
    tallyGuid: 'tally-party-guid-mahajan-005',
    gstin: '09EEEME7890R1Z4',
  },
];

const IMPORTED_TALLY_STOCK_ITEMS: TallyStockItemMasterRef[] = [
  {
    id: 'item-fortune-oil-1l',
    name: 'Fortune Sunlite Refined Oil 1L',
    tallyGuid: 'tally-item-guid-fortune-1l-001',
    unit: 'BOX',
    defaultRate: 1840,
  },
  {
    id: 'item-tata-salt-1kg',
    name: 'Tata Salt Vacuum Evaporated 1Kg',
    tallyGuid: 'tally-item-guid-tata-salt-002',
    unit: 'BAG',
    defaultRate: 620,
  },
  {
    id: 'item-aashirvaad-atta-10kg',
    name: 'Aashirvaad Whole Wheat Atta 10Kg',
    tallyGuid: 'tally-item-guid-atta-10kg-003',
    unit: 'BAG',
    defaultRate: 445,
  },
  {
    id: 'item-surf-excel-1kg',
    name: 'Surf Excel Quick Wash 1Kg',
    tallyGuid: 'tally-item-guid-surf-1kg-004',
    unit: 'CTN',
    defaultRate: 2150,
  },
  {
    id: 'item-parle-g-800g',
    name: 'Parle-G Gold Biscuits 800g',
    tallyGuid: 'tally-item-guid-parleg-800g-005',
    unit: 'CTN',
    defaultRate: 980,
  },
];

interface PersistedSalesOrderStore {
  version: number;
  orders: SyncedSalesOrder[];
  syncLogs: SalesOrderSyncLogRow[];
  conflicts: SalesOrderConflict[];
  parties: TallyPartyMasterRef[];
  stockItems: TallyStockItemMasterRef[];
  lastSalesOrderAlterId: number;
  connection: {
    online: boolean;
    statusLabel: 'Online' | 'Offline';
    lastSyncAt: string | null;
    lastError: string | null;
  };
}

function createInitialStore(): PersistedSalesOrderStore {
  return {
    version: 1,
    // New and empty ERP — orders start empty until created in ERP or synced from Tally
    orders: [],
    syncLogs: [],
    conflicts: [],
    parties: IMPORTED_TALLY_PARTIES,
    stockItems: IMPORTED_TALLY_STOCK_ITEMS,
    lastSalesOrderAlterId: 0,
    connection: {
      online: false,
      statusLabel: 'Offline',
      lastSyncAt: null,
      lastError: null,
    },
  };
}

class SalesOrderSyncService {
  private store: PersistedSalesOrderStore;
  private isPolling = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private schedulersStarted = false;

  constructor() {
    this.store = this.loadStore();
    adminConfigService.onSettingsChanged(() => {
      if (this.schedulersStarted) {
        this.restartPollScheduler();
      }
    });
  }

  private loadStore(): PersistedSalesOrderStore {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedSalesOrderStore>;
        if (parsed && Array.isArray(parsed.orders)) {
          const base = createInitialStore();
          return {
            ...base,
            ...parsed,
            orders: parsed.orders,
            syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs.slice(0, MAX_SYNC_LOGS) : [],
            conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts.slice(0, MAX_CONFLICTS) : [],
            parties:
              Array.isArray(parsed.parties) && parsed.parties.length > 0
                ? parsed.parties
                : base.parties,
            stockItems:
              Array.isArray(parsed.stockItems) && parsed.stockItems.length > 0
                ? parsed.stockItems
                : base.stockItems,
            connection: { ...base.connection, ...(parsed.connection || {}) },
          };
        }
      }
    } catch {
      // fall back cleanly
    }
    const fresh = createInitialStore();
    this.persistStore(fresh);
    return fresh;
  }

  private persistStore(data: PersistedSalesOrderStore = this.store): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = path.join(DATA_DIR, `sales-orders.${process.pid}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, STORE_FILE);
    } catch {
      // non-fatal
    }
  }

  private mirrorOrderToSupabase(order: SyncedSalesOrder): void {
    void adminConfigService.mirrorToSupabaseTable('sales_orders', [
      {
        id: order.id,
        order_number: order.orderNumber,
        origin: order.origin,
        tally_guid: order.tallyGuid,
        party_id: order.partyId,
        party_name: order.partyName,
        party_tally_guid: order.partyTallyGuid,
        order_date: order.orderDate,
        status: order.status,
        narration: order.narration,
        total_amount: order.totalAmount,
        last_error: order.lastError || null,
        created_at: order.createdAt,
        updated_at: order.updatedAt,
      },
    ]);
    if (order.items.length > 0) {
      void adminConfigService.mirrorToSupabaseTable(
        'sales_order_items',
        order.items.map((it) => ({
          id: it.id,
          sales_order_id: order.id,
          stock_item_id: it.stockItemId,
          stock_item_name: it.stockItemName,
          stock_item_tally_guid: it.stockItemTallyGuid,
          quantity: it.quantity,
          unit: it.unit,
          rate: it.rate,
          amount: it.amount,
        }))
      );
    }
  }

  private pushSyncLogs(rows: SalesOrderSyncLogRow[]): void {
    if (!rows.length) return;
    this.store.syncLogs = [...rows, ...this.store.syncLogs].slice(0, MAX_SYNC_LOGS);
    void adminConfigService.mirrorToSupabaseTable(
      'sync_log',
      rows.map((r) => ({
        id: r.id,
        direction: r.direction,
        order_number: r.orderNumber,
        tally_guid: r.tallyGuid,
        status: r.status,
        error_message: r.errorMessage,
        created_at: r.createdAt,
      }))
    );
  }

  public getState(): SalesOrderSyncStateResponse {
    const cfg = adminConfigService.getPublicSettings();
    const nextOrderNumberPreview = formatOrderNumber(
      cfg.numbering.prefix,
      cfg.numbering.nextNumber,
      cfg.numbering.padLength
    );
    return {
      ok: true,
      orders: [...this.store.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      syncLogs: [...this.store.syncLogs],
      conflicts: [...this.store.conflicts],
      parties: [...this.store.parties],
      stockItems: [...this.store.stockItems],
      nextOrderNumberPreview,
      numberingMode: cfg.numbering.mode,
      salesOrderSyncEnabled: cfg.sync.salesOrderSyncEnabled,
      lastSalesOrderAlterId: this.store.lastSalesOrderAlterId,
      connection: { ...this.store.connection },
    };
  }

  public getFailedSyncCount(): number {
    const failedOrders = this.store.orders.filter((o) => o.status === 'failed').length;
    const unresolvedConflicts = this.store.conflicts.filter((c) => !c.resolved).length;
    return failedOrders + unresolvedConflicts;
  }

  public getLastSyncAt(): string | null {
    return this.store.connection.lastSyncAt;
  }

  public isTallyOnline(): boolean {
    return this.store.connection.online;
  }

  /**
   * Creates a new ERP Sales Order (origin: 'erp', status: 'draft').
   * Uses the single-source ERP order number generator.
   * Optionally attempts an immediate push to Tally without ever blocking ERP save.
   */
  public async createOrder(
    input: CreateSyncedSalesOrderInput,
    actor: string
  ): Promise<{
    ok: boolean;
    error?: string;
    validationErrors?: string[];
    order?: SyncedSalesOrder;
    pushMessage?: string;
    state: SalesOrderSyncStateResponse;
  }> {
    const validation = validateErpSalesOrderDraft(
      input,
      this.store.parties,
      this.store.stockItems
    );
    if (!validation.valid) {
      return {
        ok: false,
        error: validation.errors[0] || 'Invalid Sales Order data.',
        validationErrors: validation.errors,
        state: this.getState(),
      };
    }

    // Allocate single-source ERP order number, advancing past any already-taken order number
    let allocated = adminConfigService.allocateNextOrderNumber(actor);
    const existingNumbers = new Set(
      this.store.orders.map((o) => o.orderNumber.trim().toLowerCase())
    );
    let safety = 0;
    while (existingNumbers.has(allocated.orderNumber.trim().toLowerCase()) && safety < 50) {
      allocated = adminConfigService.allocateNextOrderNumber(actor);
      safety += 1;
    }

    const nowIso = new Date().toISOString();
    const orderId = crypto.randomUUID();
    const order: SyncedSalesOrder = {
      id: orderId,
      orderNumber: allocated.orderNumber,
      origin: 'erp',
      tallyGuid: null,
      partyId: validation.party.id,
      partyName: validation.party.name,
      partyTallyGuid: validation.party.tallyGuid,
      orderDate: input.orderDate,
      status: 'draft',
      narration: String(input.narration || '').trim(),
      totalAmount: validation.totalAmount,
      items: validation.resolvedItems.map((line) => ({
        id: crypto.randomUUID(),
        salesOrderId: orderId,
        stockItemId: line.stockItem.id,
        stockItemName: line.stockItem.name,
        stockItemTallyGuid: line.stockItem.tallyGuid,
        quantity: line.quantity,
        unit: line.unit,
        rate: line.rate,
        amount: line.amount,
      })),
      lastError: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.store.orders = [order, ...this.store.orders];
    this.persistStore();
    this.mirrorOrderToSupabase(order);

    adminConfigService.recordAuditLog({
      actor,
      action: 'sales_order.created',
      entity: `sales_order:${order.orderNumber}`,
      oldValue: null,
      newValue: `${order.partyName} · ₹${order.totalAmount.toLocaleString('en-IN')} (${order.items.length} items)`,
    });

    if (input.pushImmediately) {
      const pushRes = await this.pushOrderToTally(order.id, actor);
      return {
        ok: true,
        order: pushRes.order || order,
        pushMessage: pushRes.message,
        state: this.getState(),
      };
    }

    return {
      ok: true,
      order,
      pushMessage: `Saved Sales Order ${order.orderNumber} as draft in ERP.`,
      state: this.getState(),
    };
  }

  /**
   * Pushes an ERP-originated Sales Order to Tally using strict ACTION="Create".
   * Never pushes twice if same order_number + origin 'erp' is already 'synced'.
   * Never edits or deletes Tally vouchers. Never blocks ERP save on failure.
   */
  public async pushOrderToTally(
    orderId: string,
    actor: string
  ): Promise<{
    ok: boolean;
    message: string;
    order?: SyncedSalesOrder;
    state: SalesOrderSyncStateResponse;
  }> {
    const idx = this.store.orders.findIndex((o) => o.id === orderId);
    if (idx < 0) {
      return { ok: false, message: 'Sales Order not found.', state: this.getState() };
    }

    const order = this.store.orders[idx];
    const pushCheck = canPushOrderToTally(order, this.store.orders);
    if (!pushCheck.allowed) {
      const logRow: SalesOrderSyncLogRow = {
        id: crypto.randomUUID(),
        direction: 'erp_to_tally',
        orderNumber: order.orderNumber,
        tallyGuid: order.tallyGuid,
        status: 'skipped',
        errorMessage: pushCheck.reason || 'Push blocked.',
        createdAt: new Date().toISOString(),
      };
      this.pushSyncLogs([logRow]);
      this.persistStore();
      return {
        ok: false,
        message: pushCheck.reason || 'Order cannot be pushed to Tally.',
        order,
        state: this.getState(),
      };
    }

    // Validate master GUIDs, quantities, and rates before sending XML
    if (!order.partyTallyGuid || !order.partyTallyGuid.trim()) {
      const err = `Party "${order.partyName}" is missing a Tally GUID.`;
      return this.markOrderPushFailed(idx, err, actor);
    }
    for (const item of order.items) {
      if (!item.stockItemTallyGuid || !item.stockItemTallyGuid.trim()) {
        return this.markOrderPushFailed(
          idx,
          `Stock item "${item.stockItemName}" is missing a Tally GUID.`,
          actor
        );
      }
      if (item.quantity <= 0 || item.rate <= 0) {
        return this.markOrderPushFailed(
          idx,
          `Item "${item.stockItemName}" must have quantity > 0 and rate > 0.`,
          actor
        );
      }
    }

    // Mark as pushed while XML request is in flight
    order.status = 'pushed';
    order.updatedAt = new Date().toISOString();
    this.store.orders[idx] = order;
    this.persistStore();

    const cfg = adminConfigService.getPublicSettings();
    const xml = buildTallyCreateSalesOrderXml(order, cfg.tally.companyName);
    const res = await adminConfigService.postXmlToConfiguredTally(xml);

    if (!res.ok) {
      this.store.connection.online = false;
      this.store.connection.statusLabel = 'Offline';
      this.store.connection.lastError = res.error;
      return this.markOrderPushFailed(
        idx,
        `Tally unreachable (${res.error}). Order saved in ERP — click Retry when Tally is online.`,
        actor
      );
    }

    const parsed = parseTallyCreateSalesOrderResponseXml(res.text);
    this.store.connection.online = true;
    this.store.connection.statusLabel = 'Online';
    this.store.connection.lastError = null;

    if (!parsed.ok) {
      const errMsg =
        parsed.lineError ||
        `Tally rejected Sales Order creation (CREATED=${parsed.created}, ERRORS=${parsed.errors}).`;
      return this.markOrderPushFailed(idx, errMsg, actor);
    }

    const returnedGuid = parsed.tallyGuid || `tally-so-${order.orderNumber}-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const syncedOrder: SyncedSalesOrder = {
      ...order,
      status: 'synced',
      tallyGuid: returnedGuid,
      lastError: null,
      updatedAt: nowIso,
    };
    this.store.orders[idx] = syncedOrder;
    this.store.connection.lastSyncAt = nowIso;

    this.pushSyncLogs([
      {
        id: crypto.randomUUID(),
        direction: 'erp_to_tally',
        orderNumber: syncedOrder.orderNumber,
        tallyGuid: returnedGuid,
        status: 'synced',
        errorMessage: null,
        createdAt: nowIso,
      },
    ]);
    this.persistStore();
    this.mirrorOrderToSupabase(syncedOrder);

    adminConfigService.recordAuditLog({
      actor,
      action: 'sales_order.pushed_to_tally',
      entity: `sales_order:${syncedOrder.orderNumber}`,
      oldValue: 'draft',
      newValue: `synced (GUID: ${returnedGuid})`,
    });

    return {
      ok: true,
      message: `Sales Order ${syncedOrder.orderNumber} created in Tally (GUID: ${returnedGuid}).`,
      order: syncedOrder,
      state: this.getState(),
    };
  }

  private markOrderPushFailed(
    idx: number,
    errorMessage: string,
    actor: string
  ): {
    ok: false;
    message: string;
    order: SyncedSalesOrder;
    state: SalesOrderSyncStateResponse;
  } {
    const nowIso = new Date().toISOString();
    const updated: SyncedSalesOrder = {
      ...this.store.orders[idx],
      status: 'failed',
      lastError: errorMessage,
      updatedAt: nowIso,
    };
    this.store.orders[idx] = updated;
    this.pushSyncLogs([
      {
        id: crypto.randomUUID(),
        direction: 'erp_to_tally',
        orderNumber: updated.orderNumber,
        tallyGuid: updated.tallyGuid,
        status: 'failed',
        errorMessage,
        createdAt: nowIso,
      },
    ]);
    this.persistStore();
    this.mirrorOrderToSupabase(updated);

    adminConfigService.recordAuditLog({
      actor,
      action: 'sales_order.push_failed',
      entity: `sales_order:${updated.orderNumber}`,
      oldValue: 'pushed',
      newValue: errorMessage,
    });

    return {
      ok: false,
      message: errorMessage,
      order: updated,
      state: this.getState(),
    };
  }

  /**
   * Polls Tally for Sales Orders with Alter ID > lastSalesOrderAlterId.
   * Supports Dry Run mode (previews without saving or advancing lastAlterId).
   */
  public async syncTallyToErp(options: {
    dryRun?: boolean;
    actor?: string;
    scheduled?: boolean;
  } = {}): Promise<{
    ok: boolean;
    dryRun: boolean;
    message: string;
    createdCount: number;
    conflictCount: number;
    dryRunPreview: DryRunPreviewResult;
    state: SalesOrderSyncStateResponse;
  }> {
    const dryRun = Boolean(options.dryRun);
    const actor = options.actor || 'scheduler';
    const cfg = adminConfigService.getPublicSettings();
    const nowIso = new Date().toISOString();

    if (options.scheduled && !cfg.sync.salesOrderSyncEnabled) {
      return {
        ok: true,
        dryRun,
        message: 'Scheduled Sales Order sync skipped because Sales Order sync is disabled in Admin Configuration.',
        createdCount: 0,
        conflictCount: 0,
        dryRunPreview: {
          ranAt: nowIso,
          tallyOnline: this.store.connection.online,
          message: 'Sales Order sync is turned off in Admin Configuration.',
          items: [],
        },
        state: this.getState(),
      };
    }

    if (this.isPolling && !dryRun) {
      return {
        ok: true,
        dryRun,
        message: 'A Sales Order sync is already in progress.',
        createdCount: 0,
        conflictCount: 0,
        dryRunPreview: {
          ranAt: nowIso,
          tallyOnline: this.store.connection.online,
          message: 'Sync already in progress.',
          items: [],
        },
        state: this.getState(),
      };
    }

    if (!dryRun) this.isPolling = true;
    try {
      const xmlReq = buildTallySalesOrdersAlterIdRequestXml(
        cfg.tally.companyName,
        this.store.lastSalesOrderAlterId
      );
      const res = await adminConfigService.postXmlToConfiguredTally(xmlReq);

      if (!res.ok) {
        this.store.connection.online = false;
        this.store.connection.statusLabel = 'Offline';
        this.store.connection.lastError = res.error;
        if (!dryRun) {
          this.pushSyncLogs([
            {
              id: crypto.randomUUID(),
              direction: 'tally_to_erp',
              orderNumber: '—',
              tallyGuid: null,
              status: 'failed',
              errorMessage: `Tally offline: ${res.error}`,
              createdAt: nowIso,
            },
          ]);
          this.persistStore();
        }
        return {
          ok: false,
          dryRun,
          message: `Tally is offline (${res.error}). No changes were saved.`,
          createdCount: 0,
          conflictCount: 0,
          dryRunPreview: {
            ranAt: nowIso,
            tallyOnline: false,
            message: `Tally offline (${res.error}). Connect Tally XML server at ${adminConfigService.getTallyBaseUrl()} and retry.`,
            items: [],
          },
          state: this.getState(),
        };
      }

      const incoming = parseTallySalesOrdersXml(res.text);
      const batch = evaluateTallyToErpSalesOrdersBatch({
        incoming,
        existingOrders: this.store.orders,
        parties: this.store.parties,
        stockItems: this.store.stockItems,
        numberingMode: cfg.numbering.mode,
        lastAlterId: this.store.lastSalesOrderAlterId,
        dryRun,
        nowIso,
        idFactory: () => crypto.randomUUID(),
      });

      this.store.connection.online = true;
      this.store.connection.statusLabel = 'Online';
      this.store.connection.lastError = null;

      if (!dryRun) {
        this.store.connection.lastSyncAt = nowIso;
        this.store.lastSalesOrderAlterId = batch.nextLastAlterId;
        if (batch.createdOrders.length > 0) {
          this.store.orders = [...batch.createdOrders, ...this.store.orders];
          for (const created of batch.createdOrders) {
            this.mirrorOrderToSupabase(created);
          }
        }
        if (batch.newConflicts.length > 0) {
          this.store.conflicts = [...batch.newConflicts, ...this.store.conflicts].slice(
            0,
            MAX_CONFLICTS
          );
        }
        this.pushSyncLogs(batch.newLogs);
        this.persistStore();

        adminConfigService.recordAuditLog({
          actor,
          action: 'sales_order.sync_tally_to_erp',
          entity: 'sales_orders',
          oldValue: `AlterID ${this.store.lastSalesOrderAlterId}`,
          newValue: `Imported ${batch.createdOrders.length}, Conflicts ${batch.newConflicts.length}`,
        });
      }

      return {
        ok: true,
        dryRun,
        message: batch.dryRunPreview.message,
        createdCount: batch.createdOrders.length,
        conflictCount: batch.newConflicts.length,
        dryRunPreview: batch.dryRunPreview,
        state: this.getState(),
      };
    } finally {
      if (!dryRun) this.isPolling = false;
    }
  }

  private restartPollScheduler(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const cfg = adminConfigService.getPublicSettings();
    const intervalMs = Math.max(2, Math.min(5, cfg.sync.intervalMinutes)) * 60_000;
    this.pollTimer = setInterval(() => {
      void this.syncTallyToErp({ dryRun: false, actor: 'scheduler', scheduled: true });
    }, intervalMs);
    this.pollTimer.unref?.();
  }

  public startSchedulers(): void {
    if (this.schedulersStarted) return;
    this.schedulersStarted = true;
    this.restartPollScheduler();
  }
}

export const salesOrderSyncService = new SalesOrderSyncService();

export function startSalesOrderSyncScheduler(): void {
  salesOrderSyncService.startSchedulers();
}
