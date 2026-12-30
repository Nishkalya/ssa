import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import {
  EmailAlertMode,
  TallyChangeRecord,
  TallyEmailLog,
  TallyHistoryConnectionStatus,
  TallyHistorySettings,
  TallyHistorySettingsUpdateInput,
  TallyHistoryStateResponse,
  TallyRecordSnapshot,
  TallySyncRunLog,
} from '../types/tallyHistory';
import {
  buildDigestEmailPayload,
  buildInitialSeedHistoryState,
  buildSingleChangeEmailPayload,
  resolveErpOriginUrl,
  buildTallyAlterIdLedgersRequestXml,
  buildTallyAlterIdStockItemsRequestXml,
  buildTallyAlterIdVouchersRequestXml,
  buildTallyGuidListRequestXml,
  parseTallyChangedLedgersXml,
  parseTallyChangedStockItemsXml,
  parseTallyChangedVouchersXml,
  parseTallyGuidsXml,
  partitionRecordsForTwoYearArchive,
  processAlterIdSyncBatch,
  reconcileDeletedGuids,
} from '../utils/tallyHistoryEngine';
import { buildTallyPingRequestXml } from '../utils/tallyConnector';
import {
  isValidEmailAddress,
  sanitizeEmailList,
  validateSmtpHost,
} from './tallyHistoryCrypto';
import { adminConfigService } from './adminConfigService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../.tally-history-data');
const STORE_FILE = path.join(DATA_DIR, 'state.json');

const MAX_SYNC_LOGS = 120;
const MAX_EMAIL_LOGS = 200;

interface PersistedHistoryStore {
  version: number;
  changes: TallyChangeRecord[];
  archivedChanges: TallyChangeRecord[];
  trackedByGuid: Record<string, TallyRecordSnapshot>;
  connection: TallyHistoryConnectionStatus;
  syncLogs: TallySyncRunLog[];
  emailLogs: TallyEmailLog[];
  queuedChangeEmails: Array<{
    logId: string;
    changeIds: string[];
    mode: EmailAlertMode;
    recipients: string[];
    subject: string;
    html: string;
    text: string;
    attempts: number;
    createdAt: string;
    lastError?: string;
  }>;
  pendingDigestChangeIds: string[];
}

function createInitialStore(): PersistedHistoryStore {
  const seed = buildInitialSeedHistoryState(new Date());
  const initialSyncLog: TallySyncRunLog = {
    id: `sync-init-${Date.now()}`,
    startedAt: new Date(Date.now() - 120_000).toISOString(),
    finishedAt: new Date(Date.now() - 119_200).toISOString(),
    runType: 'alter-id-poll',
    status: 'success',
    lastAlterIdBefore: 4000,
    lastAlterIdAfter: seed.lastAlterId,
    changesDetected: seed.changes.length,
    newCount: seed.changes.filter((c) => c.changeType === 'NEW').length,
    editCount: seed.changes.filter((c) => c.changeType === 'EDIT').length,
    deleteCount: seed.changes.filter((c) => c.changeType === 'DELETE').length,
    message: `Initial history baseline loaded (${seed.changes.length} tracked changes up to Alter ID ${seed.lastAlterId}).`,
  };

  return {
    version: 2,
    changes: seed.changes,
    archivedChanges: [],
    trackedByGuid: seed.trackedByGuid,
    connection: {
      online: false,
      statusLabel: 'Offline',
      lastSyncAt: initialSyncLog.finishedAt,
      lastReconcileAt: null,
      lastAlterId: seed.lastAlterId,
      lastError: null,
      consecutiveFailures: 0,
      editLogDetected: true,
    },
    syncLogs: [initialSyncLog],
    emailLogs: [],
    queuedChangeEmails: [],
    pendingDigestChangeIds: [],
  };
}

class TallyHistoryService {
  private store: PersistedHistoryStore;
  private isSyncRunning = false;
  private isReconcileRunning = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private reconcileTimer: ReturnType<typeof setInterval> | null = null;
  private digestTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private archiveTimer: ReturnType<typeof setInterval> | null = null;
  private schedulersStarted = false;

  constructor() {
    this.store = this.loadStoreFromDisk();
    adminConfigService.onSettingsChanged(() => {
      if (this.schedulersStarted) {
        this.restartPollScheduler();
      }
    });
  }

  private getEffectiveHistorySettings(): TallyHistorySettings {
    const admin = adminConfigService.getPublicSettings();
    return {
      syncIntervalMinutes: admin.sync.intervalMinutes,
      reconcileIntervalMinutes: admin.sync.reconcileIntervalMinutes,
      highRiskAmountThreshold: admin.highRisk.amountThreshold,
      highRiskOlderThanDays: admin.highRisk.editAgeThresholdDays,
      emailEnabled: admin.email.enabled,
      emailMode: admin.email.mode,
      digestIntervalMinutes: admin.email.digestIntervalMinutes,
      recipients: [...admin.email.recipients],
      erpBaseUrl: admin.email.erpBaseUrl,
      smtp: { ...admin.email.smtp },
    };
  }

  private loadStoreFromDisk(): PersistedHistoryStore {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedHistoryStore>;
        if (parsed && Array.isArray(parsed.changes)) {
          const base = createInitialStore();
          return {
            ...base,
            ...parsed,
            changes: parsed.changes,
            archivedChanges: Array.isArray(parsed.archivedChanges) ? parsed.archivedChanges : [],
            trackedByGuid:
              parsed.trackedByGuid && typeof parsed.trackedByGuid === 'object'
                ? parsed.trackedByGuid
                : base.trackedByGuid,
            connection: { ...base.connection, ...(parsed.connection || {}) },
            syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs.slice(0, MAX_SYNC_LOGS) : [],
            emailLogs: Array.isArray(parsed.emailLogs) ? parsed.emailLogs.slice(0, MAX_EMAIL_LOGS) : [],
            queuedChangeEmails: Array.isArray(parsed.queuedChangeEmails)
              ? parsed.queuedChangeEmails
              : [],
            pendingDigestChangeIds: Array.isArray(parsed.pendingDigestChangeIds)
              ? parsed.pendingDigestChangeIds
              : [],
          };
        }
      }
    } catch {
      // Fallback cleanly to initial baseline if file is unreadable
    }
    const fresh = createInitialStore();
    this.persistStoreToDisk(fresh);
    return fresh;
  }

  private persistStoreToDisk(data: PersistedHistoryStore = this.store): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpFile = path.join(DATA_DIR, `state.${process.pid}.tmp`);
      fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmpFile, STORE_FILE);
    } catch {
      // Non-fatal in read-only filesystems; in-memory state stays authoritative
    }
  }

  public getState(): TallyHistoryStateResponse {
    return {
      ok: true,
      changes: [...this.store.changes].sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
      archivedCount: this.store.archivedChanges.length,
      connection: { ...this.store.connection },
      settings: this.getEffectiveHistorySettings(),
      syncLogs: [...this.store.syncLogs].slice(0, MAX_SYNC_LOGS),
      emailLogs: [...this.store.emailLogs].slice(0, MAX_EMAIL_LOGS),
      queuedEmailCount: this.store.queuedChangeEmails.length,
      pendingDigestCount: this.store.pendingDigestChangeIds.length,
    };
  }

  public getHealthMetrics(): {
    tallyOnline: boolean;
    lastSyncAt: string | null;
    pendingEmailQueueCount: number;
    failedSyncCount: number;
    lastSyncRunSummary: { lastRunAt: string | null; status: string; message: string };
  } {
    const latest = this.store.syncLogs[0] || null;
    const failedSyncCount = this.store.syncLogs.filter(
      (l) => l.status === 'error' || l.status === 'offline'
    ).length;
    return {
      tallyOnline: this.store.connection.online,
      lastSyncAt: this.store.connection.lastSyncAt,
      pendingEmailQueueCount:
        this.store.queuedChangeEmails.length + this.store.pendingDigestChangeIds.length,
      failedSyncCount,
      lastSyncRunSummary: latest
        ? {
            lastRunAt: latest.finishedAt,
            status: latest.status,
            message: latest.message,
          }
        : {
            lastRunAt: null,
            status: 'idle',
            message: 'No sync runs recorded yet.',
          },
    };
  }

  private pushSyncLog(log: TallySyncRunLog): void {
    this.store.syncLogs = [log, ...this.store.syncLogs].slice(0, MAX_SYNC_LOGS);
  }

  private upsertEmailLog(log: TallyEmailLog): void {
    const idx = this.store.emailLogs.findIndex((e) => e.id === log.id);
    if (idx >= 0) {
      this.store.emailLogs[idx] = log;
    } else {
      this.store.emailLogs = [log, ...this.store.emailLogs].slice(0, MAX_EMAIL_LOGS);
    }

    // Mirror into Supabase email_queue table
    void adminConfigService.mirrorToSupabaseTable('email_queue', [
      {
        id: log.id,
        change_ids: log.changeIds,
        mode: log.mode,
        recipients: log.recipients,
        subject: log.subject,
        status: log.status,
        attempts: log.attempts,
        last_error: log.lastError || null,
        created_at: log.createdAt,
        sent_at: log.sentAt || null,
      },
    ]);
  }

  private mirrorChangeRecords(
    records: TallyChangeRecord[],
    table: 'voucher_history' | 'voucher_history_archive'
  ): void {
    if (!records.length) return;
    void adminConfigService.mirrorToSupabaseTable(
      table,
      records.map((r) => ({
        id: r.id,
        guid: r.guid,
        changed_at: r.timestamp,
        change_type: r.changeType,
        voucher_type: r.voucherType,
        voucher_number: r.voucherNumber,
        voucher_date: r.voucherDate,
        party_name: r.partyName,
        alter_id: r.alterId,
        changed_by: r.changedBy || null,
        amount_before: r.amountBefore,
        amount_after: r.amountAfter,
        amount_changed: r.amountChanged,
        short_summary: r.shortSummary,
        is_high_risk: r.isHighRisk,
        high_risk_reasons: r.highRiskReasons,
        tags: r.tags,
        diffs: r.diffs,
        stock_impact: r.stockImpact,
        party_impact: r.partyImpact,
        old_snapshot: r.oldSnapshot,
        new_snapshot: r.newSnapshot,
      }))
    );
  }

  /**
   * Polls Tally for vouchers, party ledgers, and stock items whose Alter ID > lastAlterId.
   * Respects central Admin Configuration runtime settings (host/port/company/retries, toggles, risk rules).
   */
  public async runAlterIdSync(actor: string = 'scheduler'): Promise<{
    ok: boolean;
    log: TallySyncRunLog;
    state: TallyHistoryStateResponse;
  }> {
    if (this.isSyncRunning) {
      const latest = this.store.syncLogs[0] || {
        id: `sync-busy-${Date.now()}`,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        runType: 'alter-id-poll' as const,
        status: 'success' as const,
        lastAlterIdBefore: this.store.connection.lastAlterId,
        lastAlterIdAfter: this.store.connection.lastAlterId,
        changesDetected: 0,
        newCount: 0,
        editCount: 0,
        deleteCount: 0,
        message: 'A sync cycle is already in progress.',
      };
      return { ok: true, log: latest, state: this.getState() };
    }

    this.isSyncRunning = true;
    const startedAt = new Date().toISOString();
    const lastAlterIdBefore = this.store.connection.lastAlterId;
    const adminCfg = adminConfigService.getPublicSettings();
    const companyName = adminCfg.tally.companyName;
    const tallyTarget = adminConfigService.getTallyBaseUrl();

    try {
      // Pre-flight check: verify Tally XML server is reachable via configured host/port/timeout/retries
      const ping = await adminConfigService.postXmlToConfiguredTally(buildTallyPingRequestXml());
      if (!ping.ok) {
        this.store.connection.online = false;
        this.store.connection.statusLabel = 'Offline';
        this.store.connection.lastError = ping.error;
        this.store.connection.consecutiveFailures += 1;

        const log: TallySyncRunLog = {
          id: `sync-${Date.now()}`,
          startedAt,
          finishedAt: new Date().toISOString(),
          runType: 'alter-id-poll',
          status: 'offline',
          lastAlterIdBefore,
          lastAlterIdAfter: lastAlterIdBefore,
          changesDetected: 0,
          newCount: 0,
          editCount: 0,
          deleteCount: 0,
          message: `Tally offline (${tallyTarget}). Will retry automatically on next interval.`,
          error: ping.error,
        };
        this.pushSyncLog(log);
        this.persistStoreToDisk();
        adminConfigService.recordAuditLog({
          actor,
          action: 'sync.alter_id_offline',
          entity: tallyTarget,
          oldValue: `AlterID ${lastAlterIdBefore}`,
          newValue: ping.error,
        });
        return { ok: false, log, state: this.getState() };
      }

      // Honor Admin toggles for Vouchers sync and Masters sync
      const pollVouchers = adminCfg.sync.vouchersSyncEnabled;
      const pollMasters = adminCfg.sync.mastersSyncEnabled;

      const [vouchersRes, ledgersRes, stockRes] = await Promise.all([
        pollVouchers
          ? adminConfigService.postXmlToConfiguredTally(
              buildTallyAlterIdVouchersRequestXml(companyName, lastAlterIdBefore)
            )
          : Promise.resolve({ ok: true as const, text: '', elapsedMs: 0 }),
        pollMasters
          ? adminConfigService.postXmlToConfiguredTally(
              buildTallyAlterIdLedgersRequestXml(companyName, lastAlterIdBefore)
            )
          : Promise.resolve({ ok: true as const, text: '', elapsedMs: 0 }),
        pollMasters
          ? adminConfigService.postXmlToConfiguredTally(
              buildTallyAlterIdStockItemsRequestXml(companyName, lastAlterIdBefore)
            )
          : Promise.resolve({ ok: true as const, text: '', elapsedMs: 0 }),
      ]);

      const incoming: TallyRecordSnapshot[] = [];
      let editLogDetected = this.store.connection.editLogDetected;
      const warnings: string[] = [];

      if (pollVouchers) {
        if (vouchersRes.ok) {
          const parsed = parseTallyChangedVouchersXml(vouchersRes.text);
          incoming.push(...parsed.records);
          if (parsed.editLogDetected) editLogDetected = true;
          else if (parsed.records.length > 0 && editLogDetected === null) editLogDetected = false;
        } else {
          warnings.push(`Vouchers: ${vouchersRes.error}`);
        }
      }

      if (pollMasters) {
        if (ledgersRes.ok) {
          const parsed = parseTallyChangedLedgersXml(ledgersRes.text);
          incoming.push(...parsed.records);
          if (parsed.editLogDetected) editLogDetected = true;
        } else {
          warnings.push(`Ledgers: ${ledgersRes.error}`);
        }

        if (stockRes.ok) {
          const parsed = parseTallyChangedStockItemsXml(stockRes.text);
          incoming.push(...parsed.records);
          if (parsed.editLogDetected) editLogDetected = true;
        } else {
          warnings.push(`Stock Items: ${stockRes.error}`);
        }
      }

      // Honor Admin setting: capture Changed-by from Tally Edit Log on/off
      const sanitizedIncoming = adminCfg.history.captureEditLogEnabled
        ? incoming
        : incoming.map((snap) => ({ ...snap, changedBy: undefined }));

      const batch = processAlterIdSyncBatch({
        incomingSnapshots: sanitizedIncoming,
        trackedByGuid: this.store.trackedByGuid,
        lastAlterId: lastAlterIdBefore,
        settings: {
          highRiskAmountThreshold: adminCfg.highRisk.amountThreshold,
          highRiskOlderThanDays: adminCfg.highRisk.editAgeThresholdDays,
          alwaysFlagDeletions: adminCfg.highRisk.alwaysFlagDeletions,
        },
      });

      this.store.trackedByGuid = batch.nextTrackedByGuid;
      if (batch.newChanges.length > 0) {
        this.store.changes = [...batch.newChanges, ...this.store.changes];
        this.mirrorChangeRecords(batch.newChanges, 'voucher_history');
      }

      // Archive any records older than configured retentionYears (default 2)
      this.archiveOldRecordsInternal();

      const finishedAt = new Date().toISOString();
      this.store.connection = {
        online: true,
        statusLabel: 'Online',
        lastSyncAt: finishedAt,
        lastReconcileAt: this.store.connection.lastReconcileAt,
        lastAlterId: batch.nextLastAlterId,
        lastError: warnings.length > 0 ? warnings.join(' | ') : null,
        consecutiveFailures: 0,
        editLogDetected: adminCfg.history.captureEditLogEnabled ? editLogDetected : false,
      };

      const newCount = batch.newChanges.filter((c) => c.changeType === 'NEW').length;
      const editCount = batch.newChanges.filter((c) => c.changeType === 'EDIT').length;

      const log: TallySyncRunLog = {
        id: `sync-${Date.now()}`,
        startedAt,
        finishedAt,
        runType: 'alter-id-poll',
        status: 'success',
        lastAlterIdBefore,
        lastAlterIdAfter: batch.nextLastAlterId,
        changesDetected: batch.newChanges.length,
        newCount,
        editCount,
        deleteCount: 0,
        message:
          batch.newChanges.length > 0
            ? `Synced ${batch.newChanges.length} change(s) (${newCount} New, ${editCount} Edited) up to Alter ID ${batch.nextLastAlterId}.`
            : `Tally online. No changes since Alter ID ${batch.nextLastAlterId}.`,
        error: warnings.length > 0 ? warnings.join(' | ') : undefined,
      };

      this.pushSyncLog(log);
      this.persistStoreToDisk();

      adminConfigService.recordAuditLog({
        actor,
        action: 'sync.alter_id_completed',
        entity: companyName,
        oldValue: `AlterID ${lastAlterIdBefore}`,
        newValue: `${batch.newChanges.length} changes (AlterID ${batch.nextLastAlterId})`,
      });

      // Dispatch email alerts asynchronously so sync is never blocked by SMTP
      if (batch.newChanges.length > 0) {
        void this.dispatchEmailsForChanges(batch.newChanges);
      }

      return { ok: true, log, state: this.getState() };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || 'Unexpected sync error');
      this.store.connection.online = false;
      this.store.connection.statusLabel = 'Offline';
      this.store.connection.lastError = msg;
      this.store.connection.consecutiveFailures += 1;

      const log: TallySyncRunLog = {
        id: `sync-${Date.now()}`,
        startedAt,
        finishedAt: new Date().toISOString(),
        runType: 'alter-id-poll',
        status: 'error',
        lastAlterIdBefore,
        lastAlterIdAfter: this.store.connection.lastAlterId,
        changesDetected: 0,
        newCount: 0,
        editCount: 0,
        deleteCount: 0,
        message: 'Alter ID sync failed unexpectedly.',
        error: msg,
      };
      this.pushSyncLog(log);
      this.persistStoreToDisk();
      return { ok: false, log, state: this.getState() };
    } finally {
      this.isSyncRunning = false;
    }
  }

  /**
   * Periodic hourly GUID reconciliation to detect DELETE events in Tally.
   */
  public async runGuidReconciliation(
    actor: string = 'scheduler',
    isScheduled: boolean = false
  ): Promise<{
    ok: boolean;
    log: TallySyncRunLog;
    state: TallyHistoryStateResponse;
  }> {
    const adminCfg = adminConfigService.getPublicSettings();
    if (isScheduled && !adminCfg.sync.hourlyDeletionReconcileEnabled) {
      const skippedLog: TallySyncRunLog = {
        id: `rec-skip-${Date.now()}`,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        runType: 'guid-reconcile',
        status: 'success',
        lastAlterIdBefore: this.store.connection.lastAlterId,
        lastAlterIdAfter: this.store.connection.lastAlterId,
        changesDetected: 0,
        newCount: 0,
        editCount: 0,
        deleteCount: 0,
        message: 'Hourly deletion reconciliation is turned off in Admin Configuration.',
      };
      return { ok: true, log: skippedLog, state: this.getState() };
    }

    if (this.isReconcileRunning) {
      const latest = this.store.syncLogs[0];
      return {
        ok: true,
        log:
          latest ||
          ({
            id: `rec-busy-${Date.now()}`,
            startedAt: new Date().toISOString(),
            finishedAt: new Date().toISOString(),
            runType: 'guid-reconcile',
            status: 'success',
            lastAlterIdBefore: this.store.connection.lastAlterId,
            lastAlterIdAfter: this.store.connection.lastAlterId,
            changesDetected: 0,
            newCount: 0,
            editCount: 0,
            deleteCount: 0,
            message: 'GUID reconciliation is already running.',
          } as TallySyncRunLog),
        state: this.getState(),
      };
    }

    this.isReconcileRunning = true;
    const startedAt = new Date().toISOString();
    const companyName = adminCfg.tally.companyName;
    const alterId = this.store.connection.lastAlterId;

    try {
      const [vRes, lRes, sRes] = await Promise.all([
        adminConfigService.postXmlToConfiguredTally(
          buildTallyGuidListRequestXml(companyName, 'Voucher')
        ),
        adminConfigService.postXmlToConfiguredTally(
          buildTallyGuidListRequestXml(companyName, 'Ledger')
        ),
        adminConfigService.postXmlToConfiguredTally(
          buildTallyGuidListRequestXml(companyName, 'StockItem')
        ),
      ]);

      if (!vRes.ok && !lRes.ok && !sRes.ok) {
        this.store.connection.online = false;
        this.store.connection.statusLabel = 'Offline';
        this.store.connection.lastError = vRes.error;
        const log: TallySyncRunLog = {
          id: `rec-${Date.now()}`,
          startedAt,
          finishedAt: new Date().toISOString(),
          runType: 'guid-reconcile',
          status: 'offline',
          lastAlterIdBefore: alterId,
          lastAlterIdAfter: alterId,
          changesDetected: 0,
          newCount: 0,
          editCount: 0,
          deleteCount: 0,
          message: 'Skipped GUID deletion check because Tally is offline.',
          error: vRes.error,
        };
        this.pushSyncLog(log);
        this.persistStoreToDisk();
        return { ok: false, log, state: this.getState() };
      }

      const liveGuids = new Set<string>();
      const reconciledKinds: Array<'voucher' | 'party_master' | 'stock_item_master'> = [];

      if (vRes.ok) {
        reconciledKinds.push('voucher');
        for (const g of parseTallyGuidsXml(vRes.text)) liveGuids.add(g);
      }
      if (lRes.ok) {
        reconciledKinds.push('party_master');
        for (const g of parseTallyGuidsXml(lRes.text)) liveGuids.add(g);
      }
      if (sRes.ok) {
        reconciledKinds.push('stock_item_master');
        for (const g of parseTallyGuidsXml(sRes.text)) liveGuids.add(g);
      }

      if (liveGuids.size === 0) {
        const log: TallySyncRunLog = {
          id: `rec-${Date.now()}`,
          startedAt,
          finishedAt: new Date().toISOString(),
          runType: 'guid-reconcile',
          status: 'success',
          lastAlterIdBefore: alterId,
          lastAlterIdAfter: alterId,
          changesDetected: 0,
          newCount: 0,
          editCount: 0,
          deleteCount: 0,
          message: 'GUID reconciliation received 0 live GUIDs; skipped deletion classification to prevent false positives.',
        };
        this.pushSyncLog(log);
        this.persistStoreToDisk();
        return { ok: true, log, state: this.getState() };
      }

      const liveTrackedOnly: Record<string, TallyRecordSnapshot> = {};
      for (const [guid, snap] of Object.entries(this.store.trackedByGuid)) {
        if (!guid.startsWith('tally-guid-')) {
          liveTrackedOnly[guid] = snap;
        }
      }

      const reconciled = reconcileDeletedGuids({
        liveGuids,
        trackedByGuid: liveTrackedOnly,
        recordKinds: reconciledKinds,
        settings: {
          highRiskAmountThreshold: adminCfg.highRisk.amountThreshold,
          highRiskOlderThanDays: adminCfg.highRisk.editAgeThresholdDays,
          alwaysFlagDeletions: adminCfg.highRisk.alwaysFlagDeletions,
        },
      });

      for (const deleted of reconciled.deleteChanges) {
        delete this.store.trackedByGuid[deleted.guid];
      }
      if (reconciled.deleteChanges.length > 0) {
        this.store.changes = [...reconciled.deleteChanges, ...this.store.changes];
        this.mirrorChangeRecords(reconciled.deleteChanges, 'voucher_history');
      }

      const finishedAt = new Date().toISOString();
      this.store.connection.online = true;
      this.store.connection.statusLabel = 'Online';
      this.store.connection.lastReconcileAt = finishedAt;
      this.store.connection.lastError = null;

      const log: TallySyncRunLog = {
        id: `rec-${Date.now()}`,
        startedAt,
        finishedAt,
        runType: 'guid-reconcile',
        status: 'success',
        lastAlterIdBefore: alterId,
        lastAlterIdAfter: alterId,
        changesDetected: reconciled.deleteChanges.length,
        newCount: 0,
        editCount: 0,
        deleteCount: reconciled.deleteChanges.length,
        message:
          reconciled.deleteChanges.length > 0
            ? `Detected ${reconciled.deleteChanges.length} deleted record(s) via GUID reconciliation.`
            : `GUID reconciliation completed across ${liveGuids.size} live Tally GUID(s). No deletions found.`,
      };
      this.pushSyncLog(log);
      this.persistStoreToDisk();

      adminConfigService.recordAuditLog({
        actor,
        action: 'sync.guid_reconcile_completed',
        entity: companyName,
        oldValue: null,
        newValue: `${reconciled.deleteChanges.length} deletions detected across ${liveGuids.size} GUIDs`,
      });

      if (reconciled.deleteChanges.length > 0) {
        void this.dispatchEmailsForChanges(reconciled.deleteChanges);
      }

      return { ok: true, log, state: this.getState() };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || 'Reconciliation error');
      const log: TallySyncRunLog = {
        id: `rec-${Date.now()}`,
        startedAt,
        finishedAt: new Date().toISOString(),
        runType: 'guid-reconcile',
        status: 'error',
        lastAlterIdBefore: alterId,
        lastAlterIdAfter: alterId,
        changesDetected: 0,
        newCount: 0,
        editCount: 0,
        deleteCount: 0,
        message: 'GUID deletion reconciliation encountered an error.',
        error: msg,
      };
      this.pushSyncLog(log);
      this.persistStoreToDisk();
      return { ok: false, log, state: this.getState() };
    } finally {
      this.isReconcileRunning = false;
    }
  }

  private archiveOldRecordsInternal(): number {
    const retentionYears = adminConfigService.getPublicSettings().history.retentionYears;
    const { recent, toArchive } = partitionRecordsForTwoYearArchive(
      this.store.changes,
      Date.now(),
      retentionYears
    );
    if (toArchive.length === 0) return 0;
    this.store.changes = recent;
    this.store.archivedChanges = [...toArchive, ...this.store.archivedChanges];
    this.mirrorChangeRecords(toArchive, 'voucher_history_archive');
    return toArchive.length;
  }

  public runArchiveSweep(actor: string = 'system'): {
    archivedMoved: number;
    state: TallyHistoryStateResponse;
  } {
    const retentionYears = adminConfigService.getPublicSettings().history.retentionYears;
    const startedAt = new Date().toISOString();
    const moved = this.archiveOldRecordsInternal();
    const log: TallySyncRunLog = {
      id: `arch-${Date.now()}`,
      startedAt,
      finishedAt: new Date().toISOString(),
      runType: 'archive',
      status: 'success',
      lastAlterIdBefore: this.store.connection.lastAlterId,
      lastAlterIdAfter: this.store.connection.lastAlterId,
      changesDetected: moved,
      newCount: 0,
      editCount: 0,
      deleteCount: 0,
      message:
        moved > 0
          ? `Archived ${moved} history record(s) older than ${retentionYears} year(s) to archive storage.`
          : `No history records older than ${retentionYears} year(s) needed archiving.`,
    };
    this.pushSyncLog(log);
    this.persistStoreToDisk();
    adminConfigService.recordAuditLog({
      actor,
      action: 'history.archive_sweep',
      entity: 'voucher_history_archive',
      oldValue: null,
      newValue: `${moved} record(s) archived (retention ${retentionYears}y)`,
    });
    return { archivedMoved: moved, state: this.getState() };
  }

  /**
   * Delegates settings updates to central AdminConfigService so History tab and Admin Configuration share one source of truth.
   */
  public updateSettings(
    input: TallyHistorySettingsUpdateInput,
    actor: string = 'Admin'
  ): {
    ok: boolean;
    error?: string;
    state: TallyHistoryStateResponse;
  } {
    const res = adminConfigService.updateSettings(
      {
        sync: {
          ...(input.syncIntervalMinutes !== undefined
            ? { intervalMinutes: input.syncIntervalMinutes }
            : {}),
          ...(input.reconcileIntervalMinutes !== undefined
            ? { reconcileIntervalMinutes: input.reconcileIntervalMinutes }
            : {}),
        },
        highRisk: {
          ...(input.highRiskAmountThreshold !== undefined
            ? { amountThreshold: input.highRiskAmountThreshold }
            : {}),
          ...(input.highRiskOlderThanDays !== undefined
            ? { editAgeThresholdDays: input.highRiskOlderThanDays }
            : {}),
        },
        email: {
          ...(input.emailEnabled !== undefined ? { enabled: input.emailEnabled } : {}),
          ...(input.emailMode !== undefined ? { mode: input.emailMode } : {}),
          ...(input.digestIntervalMinutes !== undefined
            ? { digestIntervalMinutes: input.digestIntervalMinutes }
            : {}),
          ...(input.recipients !== undefined ? { recipients: input.recipients } : {}),
          ...(input.erpBaseUrl !== undefined ? { erpBaseUrl: input.erpBaseUrl } : {}),
          ...(input.smtp ? { smtp: input.smtp } : {}),
        },
      },
      actor
    );

    if (!res.ok) {
      return { ok: false, error: res.error, state: this.getState() };
    }
    return { ok: true, state: this.getState() };
  }

  private async sendEmailViaSmtp(params: {
    recipients: string[];
    subject: string;
    html: string;
    text: string;
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    const smtp = adminConfigService.getPublicSettings().email.smtp;
    if (!smtp.host) {
      return { ok: false, error: 'SMTP host is not configured.' };
    }
    const hostCheck = validateSmtpHost(smtp.host);
    if (!hostCheck.valid) {
      return { ok: false, error: hostCheck.error || 'Invalid SMTP host.' };
    }
    if (!params.recipients.length) {
      return { ok: false, error: 'No valid email recipients configured.' };
    }

    let password = '';
    if (smtp.hasPassword) {
      try {
        password = adminConfigService.getDecryptedSmtpPassword();
      } catch {
        return {
          ok: false,
          error: 'Stored SMTP password could not be decrypted. Please re-enter SMTP password.',
        };
      }
    }

    const fromAddress = smtp.senderAddress || smtp.username;
    if (!fromAddress || !isValidEmailAddress(fromAddress)) {
      return { ok: false, error: 'Valid sender email address or SMTP username is required.' };
    }

    const safeSenderName = (smtp.senderName || 'Shobhit Sales Agencies ERP').replace(/[\r\n"<>]/g, '');
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.tls && smtp.port === 465,
      requireTLS: smtp.tls && smtp.port !== 465,
      auth: smtp.username ? { user: smtp.username, pass: password } : undefined,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    try {
      await transport.sendMail({
        from: `"${safeSenderName}" <${fromAddress}>`,
        to: params.recipients.join(', '),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return { ok: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err || 'SMTP send failed');
      return { ok: false, error: msg };
    }
  }

  private async dispatchEmailsForChanges(changes: TallyChangeRecord[]): Promise<void> {
    const emailCfg = adminConfigService.getPublicSettings().email;
    if (!emailCfg.enabled || changes.length === 0) return;
    const recipients = sanitizeEmailList(emailCfg.recipients);
    if (recipients.length === 0) return;

    if (emailCfg.mode === 'digest-15m') {
      for (const ch of changes) {
        if (!this.store.pendingDigestChangeIds.includes(ch.id)) {
          this.store.pendingDigestChangeIds.push(ch.id);
        }
      }
      this.persistStoreToDisk();
      return;
    }

    const baseUrl = resolveErpOriginUrl(emailCfg.erpBaseUrl, process.env.ORIGIN_URL);
    for (const ch of changes) {
      const payload = buildSingleChangeEmailPayload(ch, baseUrl);
      await this.deliverOrQueueEmail({
        changeIds: [ch.id],
        mode: 'per-change',
        recipients,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });
    }
  }

  private async deliverOrQueueEmail(params: {
    changeIds: string[];
    mode: EmailAlertMode;
    recipients: string[];
    subject: string;
    html: string;
    text: string;
  }): Promise<void> {
    const logId = `mail-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const createdAt = new Date().toISOString();
    const res = await this.sendEmailViaSmtp({
      recipients: params.recipients,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });

    if (res.ok) {
      this.upsertEmailLog({
        id: logId,
        changeIds: params.changeIds,
        mode: params.mode,
        recipients: params.recipients,
        subject: params.subject,
        status: 'sent',
        attempts: 1,
        createdAt,
        sentAt: new Date().toISOString(),
      });
      adminConfigService.recordAuditLog({
        actor: 'system',
        action: 'email.sent',
        entity: params.recipients.join(', '),
        oldValue: null,
        newValue: params.subject,
      });
    } else {
      this.store.queuedChangeEmails.push({
        logId,
        changeIds: params.changeIds,
        mode: params.mode,
        recipients: params.recipients,
        subject: params.subject,
        html: params.html,
        text: params.text,
        attempts: 1,
        createdAt,
        lastError: res.error,
      });
      this.upsertEmailLog({
        id: logId,
        changeIds: params.changeIds,
        mode: params.mode,
        recipients: params.recipients,
        subject: params.subject,
        status: 'queued',
        attempts: 1,
        createdAt,
        lastError: res.error,
      });
    }
    this.persistStoreToDisk();
  }

  public async flushDigestQueue(): Promise<{
    ok: boolean;
    sentCount: number;
    message: string;
    state: TallyHistoryStateResponse;
  }> {
    const pendingIds = [...this.store.pendingDigestChangeIds];
    if (pendingIds.length === 0) {
      return {
        ok: true,
        sentCount: 0,
        message: 'No pending changes queued for digest.',
        state: this.getState(),
      };
    }

    const emailCfg = adminConfigService.getPublicSettings().email;
    const recipients = sanitizeEmailList(emailCfg.recipients);
    if (!emailCfg.enabled || recipients.length === 0) {
      return {
        ok: false,
        sentCount: 0,
        message: 'Email alerts are disabled or no recipients are configured.',
        state: this.getState(),
      };
    }

    const byId = new Map(this.store.changes.map((c) => [c.id, c]));
    const records = pendingIds
      .map((id) => byId.get(id))
      .filter((r): r is TallyChangeRecord => Boolean(r));
    this.store.pendingDigestChangeIds = [];

    if (records.length === 0) {
      this.persistStoreToDisk();
      return {
        ok: true,
        sentCount: 0,
        message: 'Cleared stale digest queue entries.',
        state: this.getState(),
      };
    }

    const baseUrl = resolveErpOriginUrl(emailCfg.erpBaseUrl, process.env.ORIGIN_URL);
    const payload = buildDigestEmailPayload(records, baseUrl);
    await this.deliverOrQueueEmail({
      changeIds: records.map((r) => r.id),
      mode: 'digest-15m',
      recipients,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
    });

    return {
      ok: true,
      sentCount: records.length,
      message: `Processed 15-minute digest covering ${records.length} change(s).`,
      state: this.getState(),
    };
  }

  public async retryFailedEmails(): Promise<{
    ok: boolean;
    retried: number;
    sent: number;
    remaining: number;
    state: TallyHistoryStateResponse;
  }> {
    if (this.store.queuedChangeEmails.length === 0) {
      return { ok: true, retried: 0, sent: 0, remaining: 0, state: this.getState() };
    }

    const maxRetries = Math.max(1, adminConfigService.getPublicSettings().email.maxRetries || 5);
    const remaining: typeof this.store.queuedChangeEmails = [];
    let retried = 0;
    let sent = 0;

    for (const item of this.store.queuedChangeEmails) {
      retried += 1;
      const res = await this.sendEmailViaSmtp({
        recipients: item.recipients,
        subject: item.subject,
        html: item.html,
        text: item.text,
      });

      const nextAttempts = item.attempts + 1;
      if (res.ok) {
        sent += 1;
        this.upsertEmailLog({
          id: item.logId,
          changeIds: item.changeIds,
          mode: item.mode,
          recipients: item.recipients,
          subject: item.subject,
          status: 'sent',
          attempts: nextAttempts,
          createdAt: item.createdAt,
          sentAt: new Date().toISOString(),
        });
        adminConfigService.recordAuditLog({
          actor: 'system',
          action: 'email.sent',
          entity: item.recipients.join(', '),
          oldValue: `Retry attempt ${nextAttempts}`,
          newValue: item.subject,
        });
      } else if (nextAttempts >= maxRetries) {
        this.upsertEmailLog({
          id: item.logId,
          changeIds: item.changeIds,
          mode: item.mode,
          recipients: item.recipients,
          subject: item.subject,
          status: 'failed',
          attempts: nextAttempts,
          createdAt: item.createdAt,
          lastError: res.error,
        });
      } else {
        remaining.push({ ...item, attempts: nextAttempts, lastError: res.error });
        this.upsertEmailLog({
          id: item.logId,
          changeIds: item.changeIds,
          mode: item.mode,
          recipients: item.recipients,
          subject: item.subject,
          status: 'queued',
          attempts: nextAttempts,
          createdAt: item.createdAt,
          lastError: res.error,
        });
      }
    }

    this.store.queuedChangeEmails = remaining;
    this.persistStoreToDisk();
    return { ok: true, retried, sent, remaining: remaining.length, state: this.getState() };
  }

  public async sendTestEmail(
    targetRecipient?: string,
    actor: string = 'Admin'
  ): Promise<{
    ok: boolean;
    message: string;
    state: TallyHistoryStateResponse;
  }> {
    const emailCfg = adminConfigService.getPublicSettings().email;
    const recipients =
      targetRecipient && isValidEmailAddress(targetRecipient)
        ? [targetRecipient.trim().toLowerCase()]
        : sanitizeEmailList(emailCfg.recipients);

    if (recipients.length === 0) {
      return {
        ok: false,
        message: 'Add at least one valid recipient email address before sending a test email.',
        state: this.getState(),
      };
    }

    const sampleRecord =
      this.store.changes.find((c) => c.changeType === 'EDIT') || this.store.changes[0];
    const baseUrl = resolveErpOriginUrl(emailCfg.erpBaseUrl, process.env.ORIGIN_URL);
    const payload = sampleRecord
      ? buildSingleChangeEmailPayload(sampleRecord, baseUrl)
      : {
          subject: 'Test Alert — Shobhit Sales Agencies ERP Tally History',
          html: '<p>Your SMTP configuration for Tally History &amp; Changes alerts is working.</p>',
          text: 'Your SMTP configuration for Tally History & Changes alerts is working.',
        };

    const subject = `[TEST] ${payload.subject}`;
    const logId = `mail-test-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const res = await this.sendEmailViaSmtp({
      recipients,
      subject,
      html: payload.html,
      text: payload.text,
    });

    this.upsertEmailLog({
      id: logId,
      changeIds: sampleRecord ? [sampleRecord.id] : [],
      mode: 'test',
      recipients,
      subject,
      status: res.ok ? 'sent' : 'failed',
      attempts: 1,
      createdAt,
      sentAt: res.ok ? new Date().toISOString() : undefined,
      lastError: res.ok ? undefined : res.error,
    });
    this.persistStoreToDisk();

    adminConfigService.recordAuditLog({
      actor,
      action: res.ok ? 'email.test_sent' : 'email.test_failed',
      entity: recipients.join(', '),
      oldValue: null,
      newValue: res.ok ? subject : res.error,
    });

    return {
      ok: res.ok,
      message: res.ok
        ? `Test email sent successfully to ${recipients.join(', ')}.`
        : `Test email failed: ${res.error}`,
      state: this.getState(),
    };
  }

  private restartPollScheduler(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const mins = adminConfigService.getPublicSettings().sync.intervalMinutes;
    const intervalMs = Math.max(2, Math.min(5, mins)) * 60_000;
    this.pollTimer = setInterval(() => {
      void this.runAlterIdSync('scheduler');
    }, intervalMs);
    this.pollTimer.unref?.();
  }

  public startSchedulers(): void {
    if (this.schedulersStarted) return;
    this.schedulersStarted = true;

    this.restartPollScheduler();

    // Hourly GUID deletion reconciliation (honors Admin toggle at runtime)
    this.reconcileTimer = setInterval(() => {
      void this.runGuidReconciliation('scheduler', true);
    }, 60 * 60_000);
    this.reconcileTimer.unref?.();

    // 15-minute digest flush
    this.digestTimer = setInterval(() => {
      if (adminConfigService.getPublicSettings().email.mode === 'digest-15m') {
        void this.flushDigestQueue();
      }
    }, 15 * 60_000);
    this.digestTimer.unref?.();

    // 5-minute retry queue for failed emails
    this.retryTimer = setInterval(() => {
      if (this.store.queuedChangeEmails.length > 0) {
        void this.retryFailedEmails();
      }
    }, 5 * 60_000);
    this.retryTimer.unref?.();

    // Daily retention archival sweep
    this.archiveTimer = setInterval(() => {
      this.runArchiveSweep('scheduler');
    }, 24 * 60 * 60_000);
    this.archiveTimer.unref?.();
  }
}

export const tallyHistoryService = new TallyHistoryService();

export function startTallyHistorySchedulers(): void {
  tallyHistoryService.startSchedulers();
}
