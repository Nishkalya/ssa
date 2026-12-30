import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AdminManagedUser,
  AdminSettingRow,
  AdminSettingsUpdatePayload,
  AdminSystemSettings,
  AuditLogEntry,
  OrderNumberingMode,
  SystemHealthSnapshot,
  TallyTestConnectionResult,
} from '../types/adminAndSalesSync';
import { TallySmtpConfigStored } from '../types/tallyHistory';
import {
  buildTallyPingRequestXml,
  parseTallyCompanyListXml,
  validateTallyXmlResponse,
} from '../utils/tallyConnector';
import {
  resolveServerTallyConfig,
  validateProxyTargetUrl,
} from '../utils/tallyProxySecurity';
import {
  decryptSecret,
  encryptSecret,
  isValidEmailAddress,
  sanitizeEmailList,
  validateSmtpHost,
} from './tallyHistoryCrypto';
import {
  isAiStudioPreviewUrl,
  resolveErpOriginUrl,
} from '../utils/tallyHistoryEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../.tally-history-data');
const ADMIN_STORE_FILE = path.join(DATA_DIR, 'admin-config.json');
const MAX_AUDIT_LOGS = 400;

interface StoredAdminSettingsInternal extends Omit<AdminSystemSettings, 'email'> {
  email: Omit<AdminSystemSettings['email'], 'smtp'> & {
    smtp: TallySmtpConfigStored;
  };
}

interface PersistedAdminStore {
  version: number;
  settings: StoredAdminSettingsInternal;
  settingMeta: Record<string, { updated_by: string; updated_at: string; is_secret?: boolean }>;
  users: AdminManagedUser[];
  auditLogs: AuditLogEntry[];
  lastConnectionCheck: {
    online: boolean;
    openCompanyName: string | null;
    checkedAt: string | null;
  };
}

function parseDefaultHostPortFromEnv(): { host: string; port: number; companyName: string } {
  const cfg = resolveServerTallyConfig(process.env);
  try {
    const parsed = new URL(cfg.tallyXmlServerUrl);
    return {
      host: parsed.hostname || '103.49.124.156',
      port: parsed.port ? Number(parsed.port) : 9000,
      companyName: cfg.companyName || 'Shobhit Enterprises',
    };
  } catch {
    return {
      host: '103.49.124.156',
      port: 9000,
      companyName: 'Shobhit Enterprises',
    };
  }
}

function createInitialAdminStore(): PersistedAdminStore {
  const envDefaults = parseDefaultHostPortFromEnv();
  const nowIso = new Date().toISOString();
  const defaultErpUrl = resolveErpOriginUrl(undefined, process.env.ORIGIN_URL);

  return {
    version: 1,
    settings: {
      tally: {
        host: envDefaults.host,
        port: envDefaults.port || 9000,
        companyName: envDefaults.companyName,
        timeoutMs: Number(process.env.TALLY_PROXY_TIMEOUT_MS) || 8000,
        retryCount: 2,
        retryDelayMs: 1500,
      },
      sync: {
        intervalMinutes: 3,
        mastersSyncEnabled: true,
        vouchersSyncEnabled: true,
        salesOrderSyncEnabled: true,
        hourlyDeletionReconcileEnabled: true,
        reconcileIntervalMinutes: 60,
      },
      numbering: {
        mode: 'MANUAL',
        prefix: 'SO-',
        nextNumber: 1001,
        padLength: 4,
      },
      history: {
        retentionYears: 2,
        snapshotStorageMode: 'changed-only',
        captureEditLogEnabled: true,
      },
      highRisk: {
        amountThreshold: 100000,
        editAgeThresholdDays: 30,
        alwaysFlagDeletions: true,
      },
      email: {
        enabled: true,
        mode: 'per-change',
        digestIntervalMinutes: 15,
        maxRetries: 5,
        recipients: [],
        erpBaseUrl: defaultErpUrl,
        smtp: {
          host: '',
          port: 587,
          username: '',
          hasPassword: false,
          encryptedPassword: '',
          senderName: 'Shobhit Sales Agencies ERP',
          senderAddress: '',
          tls: true,
        },
      },
    },
    settingMeta: {
      'tally.host': { updated_by: 'system', updated_at: nowIso },
      'tally.port': { updated_by: 'system', updated_at: nowIso },
      'tally.company_name': { updated_by: 'system', updated_at: nowIso },
      'numbering.mode': { updated_by: 'system', updated_at: nowIso },
    },
    users: [
      {
        id: 'user-1',
        name: 'Vishal',
        userId: 'Vishal',
        role: 'Admin',
        status: 'Active',
        createdAt: '2024-01-15T00:00:00.000Z',
        updatedAt: nowIso,
      },
      {
        id: 'user-op-1',
        name: 'Ramu',
        userId: 'ramu.ops',
        role: 'Operator',
        status: 'Active',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'user-view-1',
        name: 'Priya Audit',
        userId: 'priya.view',
        role: 'Viewer',
        status: 'Active',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    auditLogs: [
      {
        id: `aud-init-${Date.now()}`,
        actor: 'system',
        action: 'settings.initialized',
        entity: 'settings',
        oldValue: null,
        newValue: `Tally ${envDefaults.host}:${envDefaults.port}, Numbering MANUAL, Retention 2y`,
        createdAt: nowIso,
      },
    ],
    lastConnectionCheck: {
      online: false,
      openCompanyName: null,
      checkedAt: null,
    },
  };
}

function toPublicSettings(internal: StoredAdminSettingsInternal): AdminSystemSettings {
  return {
    tally: { ...internal.tally },
    sync: { ...internal.sync },
    numbering: { ...internal.numbering },
    history: { ...internal.history },
    highRisk: { ...internal.highRisk },
    email: {
      enabled: internal.email.enabled,
      mode: internal.email.mode,
      digestIntervalMinutes: internal.email.digestIntervalMinutes,
      maxRetries: internal.email.maxRetries,
      recipients: [...internal.email.recipients],
      erpBaseUrl: resolveErpOriginUrl(internal.email.erpBaseUrl, process.env.ORIGIN_URL),
      smtp: {
        host: internal.email.smtp.host || '',
        port: Number(internal.email.smtp.port) || 587,
        username: internal.email.smtp.username || '',
        hasPassword: Boolean(internal.email.smtp.encryptedPassword),
        senderName: internal.email.smtp.senderName || 'Shobhit Sales Agencies ERP',
        senderAddress: internal.email.smtp.senderAddress || '',
        tls: internal.email.smtp.tls !== false,
      },
    },
  };
}

function validateTallyHostValue(host: string): { valid: boolean; error?: string } {
  const clean = String(host || '').trim().toLowerCase();
  if (!clean) return { valid: false, error: 'Tally host is required.' };
  if (/[\r\n\s/\\@]/.test(clean) || clean.length > 253) {
    return { valid: false, error: 'Invalid Tally host format.' };
  }
  if (
    clean === '169.254.169.254' ||
    clean.startsWith('169.254.') ||
    clean === 'metadata.google.internal' ||
    clean.endsWith('.internal')
  ) {
    return { valid: false, error: 'Cloud metadata and internal hosts are blocked.' };
  }
  return { valid: true };
}

class AdminConfigService {
  private store: PersistedAdminStore;
  private changeListeners: Array<(settings: AdminSystemSettings) => void> = [];

  constructor() {
    this.store = this.loadStore();
  }

  private loadStore(): PersistedAdminStore {
    try {
      if (fs.existsSync(ADMIN_STORE_FILE)) {
        const raw = fs.readFileSync(ADMIN_STORE_FILE, 'utf8');
        const parsed = JSON.parse(raw) as Partial<PersistedAdminStore>;
        if (parsed && parsed.settings) {
          const base = createInitialAdminStore();
          return {
            ...base,
            ...parsed,
            settings: {
              tally: { ...base.settings.tally, ...(parsed.settings.tally || {}) },
              sync: { ...base.settings.sync, ...(parsed.settings.sync || {}) },
              numbering: { ...base.settings.numbering, ...(parsed.settings.numbering || {}) },
              history: { ...base.settings.history, ...(parsed.settings.history || {}) },
              highRisk: { ...base.settings.highRisk, ...(parsed.settings.highRisk || {}) },
              email: {
                ...base.settings.email,
                ...(parsed.settings.email || {}),
                erpBaseUrl: resolveErpOriginUrl(
                  parsed.settings.email?.erpBaseUrl,
                  process.env.ORIGIN_URL
                ),
                smtp: {
                  ...base.settings.email.smtp,
                  ...(parsed.settings.email?.smtp || {}),
                },
              },
            },
            users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : base.users,
            auditLogs: Array.isArray(parsed.auditLogs)
              ? parsed.auditLogs.slice(0, MAX_AUDIT_LOGS)
              : base.auditLogs,
          };
        }
      }
    } catch {
      // fall back cleanly
    }
    const fresh = createInitialAdminStore();
    this.persistStore(fresh);
    return fresh;
  }

  private persistStore(data: PersistedAdminStore = this.store): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = path.join(DATA_DIR, `admin-config.${process.pid}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, ADMIN_STORE_FILE);
    } catch {
      // non-fatal
    }
  }

  public onSettingsChanged(listener: (settings: AdminSystemSettings) => void): void {
    this.changeListeners.push(listener);
  }

  private notifyListeners(): void {
    const pub = this.getPublicSettings();
    for (const fn of this.changeListeners) {
      try {
        fn(pub);
      } catch {
        // isolate listener errors
      }
    }
  }

  private getSupabaseCredentials(): { url: string; serviceKey: string } | null {
    const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
    const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    if (!url || !serviceKey || !url.startsWith('http')) return null;
    return { url, serviceKey };
  }

  public async mirrorToSupabaseTable(
    table: string,
    rows: Array<Record<string, unknown>>
  ): Promise<void> {
    if (!rows.length) return;
    const creds = this.getSupabaseCredentials();
    if (!creds) return;
    try {
      await fetch(`${creds.url}/rest/v1/${encodeURIComponent(table)}`, {
        method: 'POST',
        headers: {
          apikey: creds.serviceKey,
          Authorization: `Bearer ${creds.serviceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(rows),
      });
    } catch {
      // non-fatal background mirror
    }
  }

  public getPublicSettings(): AdminSystemSettings {
    return toPublicSettings(this.store.settings);
  }

  public getTallyBaseUrl(): string {
    const host = this.store.settings.tally.host.trim() || '103.49.124.156';
    const port = Number(this.store.settings.tally.port) || 9000;
    if (/^https?:\/\//i.test(host)) {
      return host.replace(/\/+$/, '');
    }
    return `http://${host}:${port}`;
  }

  public getDecryptedSmtpPassword(): string {
    const enc = this.store.settings.email.smtp.encryptedPassword;
    if (!enc) return '';
    return decryptSecret(enc, process.env);
  }

  public getSettingRowsPublic(): AdminSettingRow[] {
    const s = this.store.settings;
    const nowIso = new Date().toISOString();
    const row = (key: string, value: string, is_secret = false): AdminSettingRow => {
      const meta = this.store.settingMeta[key];
      return {
        key,
        value: is_secret ? (value ? '[ENCRYPTED]' : '') : value,
        is_secret,
        updated_by: meta?.updated_by || 'system',
        updated_at: meta?.updated_at || nowIso,
      };
    };

    return [
      row('tally.host', s.tally.host),
      row('tally.port', String(s.tally.port)),
      row('tally.company_name', s.tally.companyName),
      row('tally.timeout_ms', String(s.tally.timeoutMs)),
      row('tally.retry_count', String(s.tally.retryCount)),
      row('tally.retry_delay_ms', String(s.tally.retryDelayMs)),
      row('sync.interval_minutes', String(s.sync.intervalMinutes)),
      row('sync.masters_enabled', String(s.sync.mastersSyncEnabled)),
      row('sync.vouchers_enabled', String(s.sync.vouchersSyncEnabled)),
      row('sync.sales_order_enabled', String(s.sync.salesOrderSyncEnabled)),
      row('sync.hourly_deletion_reconcile', String(s.sync.hourlyDeletionReconcileEnabled)),
      row('numbering.mode', s.numbering.mode),
      row('numbering.prefix', s.numbering.prefix),
      row('numbering.next_number', String(s.numbering.nextNumber)),
      row('history.retention_years', String(s.history.retentionYears)),
      row('history.snapshot_storage', s.history.snapshotStorageMode),
      row('history.capture_edit_log', String(s.history.captureEditLogEnabled)),
      row('high_risk.amount_threshold', String(s.highRisk.amountThreshold)),
      row('high_risk.edit_age_days', String(s.highRisk.editAgeThresholdDays)),
      row('high_risk.always_flag_deletions', String(s.highRisk.alwaysFlagDeletions)),
      row('email.enabled', String(s.email.enabled)),
      row('email.mode', s.email.mode),
      row('email.max_retries', String(s.email.maxRetries)),
      row('email.recipients', s.email.recipients.join(', ')),
      row('email.smtp.host', s.email.smtp.host),
      row('email.smtp.port', String(s.email.smtp.port)),
      row('email.smtp.username', s.email.smtp.username),
      row('email.smtp.password', s.email.smtp.encryptedPassword || '', true),
      row('email.smtp.sender_name', s.email.smtp.senderName),
      row('email.smtp.sender_address', s.email.smtp.senderAddress),
      row('email.smtp.tls', String(s.email.smtp.tls)),
    ];
  }

  private persistSettingKeyToSupabase(
    key: string,
    rawValue: string,
    isSecret: boolean,
    actor: string
  ): void {
    const nowIso = new Date().toISOString();
    this.store.settingMeta[key] = {
      updated_by: actor,
      updated_at: nowIso,
      is_secret: isSecret,
    };
    void this.mirrorToSupabaseTable('settings', [
      {
        key,
        value: rawValue,
        is_secret: isSecret,
        updated_by: actor,
        updated_at: nowIso,
      },
    ]);
  }

  public recordAuditLog(params: {
    actor: string;
    action: string;
    entity: string;
    oldValue?: string | null;
    newValue?: string | null;
  }): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: crypto.randomUUID(),
      actor: (params.actor || 'system').trim(),
      action: params.action,
      entity: params.entity,
      oldValue: params.oldValue ?? null,
      newValue: params.newValue ?? null,
      createdAt: new Date().toISOString(),
    };
    this.store.auditLogs = [entry, ...this.store.auditLogs].slice(0, MAX_AUDIT_LOGS);
    this.persistStore();
    void this.mirrorToSupabaseTable('audit_log', [
      {
        id: entry.id,
        actor: entry.actor,
        action: entry.action,
        entity: entry.entity,
        old_value: entry.oldValue,
        new_value: entry.newValue,
        created_at: entry.createdAt,
      },
    ]);
    return entry;
  }

  public getAuditLogs(): AuditLogEntry[] {
    return [...this.store.auditLogs];
  }

  public getUsers(): AdminManagedUser[] {
    return [...this.store.users];
  }

  public addUser(
    input: { name: string; userId: string; role: 'Admin' | 'Operator' | 'Viewer' },
    actor: string
  ): { ok: true; user: AdminManagedUser } | { ok: false; error: string } {
    const name = String(input.name || '').trim();
    const userId = String(input.userId || '').trim();
    if (!name || !userId) {
      return { ok: false, error: 'Name and User ID are required.' };
    }
    if (!['Admin', 'Operator', 'Viewer'].includes(input.role)) {
      return { ok: false, error: 'Role must be Admin, Operator, or Viewer.' };
    }
    if (this.store.users.some((u) => u.userId.toLowerCase() === userId.toLowerCase())) {
      return { ok: false, error: `User ID "${userId}" already exists.` };
    }
    const nowIso = new Date().toISOString();
    const user: AdminManagedUser = {
      id: `user-${Date.now()}`,
      name,
      userId,
      role: input.role,
      status: 'Active',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.store.users.push(user);
    this.recordAuditLog({
      actor,
      action: 'user.created',
      entity: `user:${user.userId}`,
      oldValue: null,
      newValue: `${user.name} (${user.role}, ${user.status})`,
    });
    this.persistStore();
    return { ok: true, user };
  }

  public updateUser(
    id: string,
    patch: { role?: 'Admin' | 'Operator' | 'Viewer'; status?: 'Active' | 'Disabled' },
    actor: string
  ): { ok: true; user: AdminManagedUser } | { ok: false; error: string } {
    const idx = this.store.users.findIndex((u) => u.id === id);
    if (idx < 0) return { ok: false, error: 'User not found.' };
    const existing = this.store.users[idx];

    const nextRole = patch.role ?? existing.role;
    const nextStatus = patch.status ?? existing.status;

    if (!['Admin', 'Operator', 'Viewer'].includes(nextRole)) {
      return { ok: false, error: 'Role must be Admin, Operator, or Viewer.' };
    }
    if (!['Active', 'Disabled'].includes(nextStatus)) {
      return { ok: false, error: 'Status must be Active or Disabled.' };
    }

    // Never allow disabling or demoting the last Active Admin
    if (existing.role === 'Admin' && (nextRole !== 'Admin' || nextStatus !== 'Active')) {
      const otherActiveAdmins = this.store.users.filter(
        (u) => u.id !== id && u.role === 'Admin' && u.status === 'Active'
      );
      if (otherActiveAdmins.length === 0) {
        return {
          ok: false,
          error: 'At least one Active Admin account must remain enabled.',
        };
      }
    }

    const updated: AdminManagedUser = {
      ...existing,
      role: nextRole,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    this.store.users[idx] = updated;

    if (existing.role !== updated.role) {
      this.recordAuditLog({
        actor,
        action: 'user.role_changed',
        entity: `user:${updated.userId}`,
        oldValue: existing.role,
        newValue: updated.role,
      });
    }
    if (existing.status !== updated.status) {
      this.recordAuditLog({
        actor,
        action: updated.status === 'Disabled' ? 'user.disabled' : 'user.enabled',
        entity: `user:${updated.userId}`,
        oldValue: existing.status,
        newValue: updated.status,
      });
    }
    this.persistStore();
    return { ok: true, user: updated };
  }

  public updateSettings(
    payload: AdminSettingsUpdatePayload,
    actor: string
  ): { ok: true; settings: AdminSystemSettings } | { ok: false; error: string } {
    const cur = this.store.settings;
    const next: StoredAdminSettingsInternal = {
      tally: { ...cur.tally },
      sync: { ...cur.sync },
      numbering: { ...cur.numbering },
      history: { ...cur.history },
      highRisk: { ...cur.highRisk },
      email: {
        ...cur.email,
        recipients: [...cur.email.recipients],
        smtp: { ...cur.email.smtp },
      },
    };

    const changes: Array<{ key: string; oldVal: string; newVal: string; isSecret?: boolean; rawNew?: string }> = [];

    // A) Tally connection
    if (payload.tally) {
      if (payload.tally.host !== undefined) {
        const host = String(payload.tally.host || '').trim();
        const check = validateTallyHostValue(host);
        if (!check.valid) return { ok: false, error: check.error || 'Invalid Tally host.' };
        if (host !== cur.tally.host) {
          changes.push({ key: 'tally.host', oldVal: cur.tally.host, newVal: host });
          next.tally.host = host;
        }
      }
      if (payload.tally.port !== undefined) {
        const port = Math.round(Number(payload.tally.port));
        if (!Number.isFinite(port) || port < 1 || port > 65535) {
          return { ok: false, error: 'Tally port must be between 1 and 65535.' };
        }
        if (port !== cur.tally.port) {
          changes.push({ key: 'tally.port', oldVal: String(cur.tally.port), newVal: String(port) });
          next.tally.port = port;
        }
      }
      if (payload.tally.companyName !== undefined) {
        const comp = String(payload.tally.companyName || '').trim();
        if (!comp) return { ok: false, error: 'Tally company name is required.' };
        if (comp !== cur.tally.companyName) {
          changes.push({ key: 'tally.company_name', oldVal: cur.tally.companyName, newVal: comp });
          next.tally.companyName = comp;
        }
      }
      if (payload.tally.timeoutMs !== undefined) {
        const ms = Math.round(Number(payload.tally.timeoutMs));
        if (!Number.isFinite(ms) || ms < 1000 || ms > 60000) {
          return { ok: false, error: 'Timeout must be between 1000 ms and 60000 ms.' };
        }
        if (ms !== cur.tally.timeoutMs) {
          changes.push({ key: 'tally.timeout_ms', oldVal: String(cur.tally.timeoutMs), newVal: String(ms) });
          next.tally.timeoutMs = ms;
        }
      }
      if (payload.tally.retryCount !== undefined) {
        const r = Math.round(Number(payload.tally.retryCount));
        if (!Number.isFinite(r) || r < 0 || r > 10) {
          return { ok: false, error: 'Retry count must be between 0 and 10.' };
        }
        if (r !== cur.tally.retryCount) {
          changes.push({ key: 'tally.retry_count', oldVal: String(cur.tally.retryCount), newVal: String(r) });
          next.tally.retryCount = r;
        }
      }
      if (payload.tally.retryDelayMs !== undefined) {
        const d = Math.round(Number(payload.tally.retryDelayMs));
        if (!Number.isFinite(d) || d < 200 || d > 30000) {
          return { ok: false, error: 'Retry delay must be between 200 ms and 30000 ms.' };
        }
        if (d !== cur.tally.retryDelayMs) {
          changes.push({ key: 'tally.retry_delay_ms', oldVal: String(cur.tally.retryDelayMs), newVal: String(d) });
          next.tally.retryDelayMs = d;
        }
      }
    }

    // B) Sync
    if (payload.sync) {
      if (payload.sync.intervalMinutes !== undefined) {
        const mins = Math.round(Number(payload.sync.intervalMinutes));
        if (!Number.isFinite(mins) || mins < 2 || mins > 5) {
          return { ok: false, error: 'Sync interval must be between 2 and 5 minutes.' };
        }
        if (mins !== cur.sync.intervalMinutes) {
          changes.push({ key: 'sync.interval_minutes', oldVal: String(cur.sync.intervalMinutes), newVal: String(mins) });
          next.sync.intervalMinutes = mins;
        }
      }
      if (payload.sync.mastersSyncEnabled !== undefined) {
        const v = Boolean(payload.sync.mastersSyncEnabled);
        if (v !== cur.sync.mastersSyncEnabled) {
          changes.push({ key: 'sync.masters_enabled', oldVal: String(cur.sync.mastersSyncEnabled), newVal: String(v) });
          next.sync.mastersSyncEnabled = v;
        }
      }
      if (payload.sync.vouchersSyncEnabled !== undefined) {
        const v = Boolean(payload.sync.vouchersSyncEnabled);
        if (v !== cur.sync.vouchersSyncEnabled) {
          changes.push({ key: 'sync.vouchers_enabled', oldVal: String(cur.sync.vouchersSyncEnabled), newVal: String(v) });
          next.sync.vouchersSyncEnabled = v;
        }
      }
      if (payload.sync.salesOrderSyncEnabled !== undefined) {
        const v = Boolean(payload.sync.salesOrderSyncEnabled);
        if (v !== cur.sync.salesOrderSyncEnabled) {
          changes.push({ key: 'sync.sales_order_enabled', oldVal: String(cur.sync.salesOrderSyncEnabled), newVal: String(v) });
          next.sync.salesOrderSyncEnabled = v;
        }
      }
      if (payload.sync.hourlyDeletionReconcileEnabled !== undefined) {
        const v = Boolean(payload.sync.hourlyDeletionReconcileEnabled);
        if (v !== cur.sync.hourlyDeletionReconcileEnabled) {
          changes.push({
            key: 'sync.hourly_deletion_reconcile',
            oldVal: String(cur.sync.hourlyDeletionReconcileEnabled),
            newVal: String(v),
          });
          next.sync.hourlyDeletionReconcileEnabled = v;
        }
      }
    }

    // C) Order numbering
    if (payload.numbering) {
      if (payload.numbering.mode !== undefined) {
        const mode: OrderNumberingMode = payload.numbering.mode === 'AUTO' ? 'AUTO' : 'MANUAL';
        if (mode !== cur.numbering.mode) {
          if (!payload.numbering.confirmModeChange) {
            return {
              ok: false,
              error: 'Changing Tally order numbering mode requires explicit confirmation.',
            };
          }
          changes.push({ key: 'numbering.mode', oldVal: cur.numbering.mode, newVal: mode });
          next.numbering.mode = mode;
        }
      }
      if (payload.numbering.prefix !== undefined) {
        const prefix = String(payload.numbering.prefix || '').trim();
        if (!prefix || prefix.length > 20) {
          return { ok: false, error: 'Order number prefix must be 1 to 20 characters.' };
        }
        if (prefix !== cur.numbering.prefix) {
          changes.push({ key: 'numbering.prefix', oldVal: cur.numbering.prefix, newVal: prefix });
          next.numbering.prefix = prefix;
        }
      }
      if (payload.numbering.nextNumber !== undefined) {
        const n = Math.floor(Number(payload.numbering.nextNumber));
        if (!Number.isFinite(n) || n < 1) {
          return { ok: false, error: 'Next order number must be 1 or greater.' };
        }
        if (n !== cur.numbering.nextNumber) {
          changes.push({ key: 'numbering.next_number', oldVal: String(cur.numbering.nextNumber), newVal: String(n) });
          next.numbering.nextNumber = n;
        }
      }
      if (payload.numbering.padLength !== undefined) {
        const p = Math.floor(Number(payload.numbering.padLength));
        if (Number.isFinite(p) && p >= 2 && p <= 8) {
          next.numbering.padLength = p;
        }
      }
    }

    // D) History & Archive
    if (payload.history) {
      if (payload.history.retentionYears !== undefined) {
        const yrs = Math.floor(Number(payload.history.retentionYears));
        if (!Number.isFinite(yrs) || yrs < 1 || yrs > 15) {
          return { ok: false, error: 'History retention must be between 1 and 15 years.' };
        }
        if (yrs !== cur.history.retentionYears) {
          changes.push({ key: 'history.retention_years', oldVal: String(cur.history.retentionYears), newVal: String(yrs) });
          next.history.retentionYears = yrs;
        }
      }
      if (payload.history.captureEditLogEnabled !== undefined) {
        const v = Boolean(payload.history.captureEditLogEnabled);
        if (v !== cur.history.captureEditLogEnabled) {
          changes.push({ key: 'history.capture_edit_log', oldVal: String(cur.history.captureEditLogEnabled), newVal: String(v) });
          next.history.captureEditLogEnabled = v;
        }
      }
    }

    // E) High-risk rules
    if (payload.highRisk) {
      if (payload.highRisk.amountThreshold !== undefined) {
        const amt = Math.round(Number(payload.highRisk.amountThreshold));
        if (!Number.isFinite(amt) || amt < 0) {
          return { ok: false, error: 'High-risk amount threshold must be 0 or greater.' };
        }
        if (amt !== cur.highRisk.amountThreshold) {
          changes.push({ key: 'high_risk.amount_threshold', oldVal: String(cur.highRisk.amountThreshold), newVal: String(amt) });
          next.highRisk.amountThreshold = amt;
        }
      }
      if (payload.highRisk.editAgeThresholdDays !== undefined) {
        const days = Math.round(Number(payload.highRisk.editAgeThresholdDays));
        if (!Number.isFinite(days) || days < 1 || days > 3650) {
          return { ok: false, error: 'Edit age threshold must be between 1 and 3650 days.' };
        }
        if (days !== cur.highRisk.editAgeThresholdDays) {
          changes.push({ key: 'high_risk.edit_age_days', oldVal: String(cur.highRisk.editAgeThresholdDays), newVal: String(days) });
          next.highRisk.editAgeThresholdDays = days;
        }
      }
      if (payload.highRisk.alwaysFlagDeletions !== undefined) {
        const v = Boolean(payload.highRisk.alwaysFlagDeletions);
        if (v !== cur.highRisk.alwaysFlagDeletions) {
          changes.push({ key: 'high_risk.always_flag_deletions', oldVal: String(cur.highRisk.alwaysFlagDeletions), newVal: String(v) });
          next.highRisk.alwaysFlagDeletions = v;
        }
      }
    }

    // F) Email & SMTP
    if (payload.email) {
      if (payload.email.enabled !== undefined) {
        const v = Boolean(payload.email.enabled);
        if (v !== cur.email.enabled) {
          changes.push({ key: 'email.enabled', oldVal: String(cur.email.enabled), newVal: String(v) });
          next.email.enabled = v;
        }
      }
      if (payload.email.mode !== undefined) {
        const m = payload.email.mode === 'digest-15m' ? 'digest-15m' : 'per-change';
        if (m !== cur.email.mode) {
          changes.push({ key: 'email.mode', oldVal: cur.email.mode, newVal: m });
          next.email.mode = m;
        }
      }
      if (payload.email.maxRetries !== undefined) {
        const mr = Math.round(Number(payload.email.maxRetries));
        if (Number.isFinite(mr) && mr >= 1 && mr <= 10 && mr !== cur.email.maxRetries) {
          changes.push({ key: 'email.max_retries', oldVal: String(cur.email.maxRetries), newVal: String(mr) });
          next.email.maxRetries = mr;
        }
      }
      if (payload.email.recipients !== undefined) {
        const cleanList = sanitizeEmailList(payload.email.recipients);
        if (cleanList.join(',') !== cur.email.recipients.join(',')) {
          changes.push({
            key: 'email.recipients',
            oldVal: cur.email.recipients.join(', '),
            newVal: cleanList.join(', '),
          });
          next.email.recipients = cleanList;
        }
      }
      if (payload.email.erpBaseUrl !== undefined) {
        const rawUrl = String(payload.email.erpBaseUrl || '').trim();
        if (rawUrl) {
          try {
            const parsed = new URL(rawUrl);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
              return { ok: false, error: 'ERP Base URL must use http:// or https://.' };
            }
            next.email.erpBaseUrl = isAiStudioPreviewUrl(parsed.origin) ? '' : parsed.origin;
          } catch {
            return { ok: false, error: 'ERP Base URL is invalid.' };
          }
        } else {
          next.email.erpBaseUrl = '';
        }
      }
      if (payload.email.smtp) {
        const sm = payload.email.smtp;
        if (sm.host !== undefined) {
          const h = String(sm.host || '').trim();
          if (h) {
            const check = validateSmtpHost(h);
            if (!check.valid) return { ok: false, error: check.error || 'Invalid SMTP host.' };
          }
          if (h !== cur.email.smtp.host) {
            changes.push({ key: 'email.smtp.host', oldVal: cur.email.smtp.host, newVal: h });
            next.email.smtp.host = h;
          }
        }
        if (sm.port !== undefined) {
          const p = Math.round(Number(sm.port));
          if (!Number.isFinite(p) || p < 1 || p > 65535) {
            return { ok: false, error: 'SMTP port must be between 1 and 65535.' };
          }
          if (p !== cur.email.smtp.port) {
            changes.push({ key: 'email.smtp.port', oldVal: String(cur.email.smtp.port), newVal: String(p) });
            next.email.smtp.port = p;
          }
        }
        if (sm.username !== undefined) {
          const u = String(sm.username || '').trim();
          if (u !== cur.email.smtp.username) {
            changes.push({ key: 'email.smtp.username', oldVal: cur.email.smtp.username, newVal: u });
            next.email.smtp.username = u;
          }
        }
        if (sm.senderName !== undefined) {
          const sn = String(sm.senderName || '').trim() || 'Shobhit Sales Agencies ERP';
          if (sn !== cur.email.smtp.senderName) {
            changes.push({ key: 'email.smtp.sender_name', oldVal: cur.email.smtp.senderName, newVal: sn });
            next.email.smtp.senderName = sn;
          }
        }
        if (sm.senderAddress !== undefined) {
          const sa = String(sm.senderAddress || '').trim();
          if (sa && !isValidEmailAddress(sa)) {
            return { ok: false, error: 'SMTP sender address is invalid.' };
          }
          if (sa !== cur.email.smtp.senderAddress) {
            changes.push({ key: 'email.smtp.sender_address', oldVal: cur.email.smtp.senderAddress, newVal: sa });
            next.email.smtp.senderAddress = sa;
          }
        }
        if (sm.tls !== undefined) {
          const t = Boolean(sm.tls);
          if (t !== cur.email.smtp.tls) {
            changes.push({ key: 'email.smtp.tls', oldVal: String(cur.email.smtp.tls), newVal: String(t) });
            next.email.smtp.tls = t;
          }
        }
        if (sm.clearPassword) {
          next.email.smtp.encryptedPassword = '';
          next.email.smtp.hasPassword = false;
          changes.push({
            key: 'email.smtp.password',
            oldVal: '[ENCRYPTED]',
            newVal: '[CLEARED]',
            isSecret: true,
            rawNew: '',
          });
        } else if (typeof sm.password === 'string' && sm.password.length > 0) {
          const enc = encryptSecret(sm.password, process.env);
          next.email.smtp.encryptedPassword = enc;
          next.email.smtp.hasPassword = true;
          changes.push({
            key: 'email.smtp.password',
            oldVal: cur.email.smtp.encryptedPassword ? '[ENCRYPTED]' : '[EMPTY]',
            newVal: '[ENCRYPTED]',
            isSecret: true,
            rawNew: enc,
          });
        }
      }
    }

    this.store.settings = next;
    for (const ch of changes) {
      this.persistSettingKeyToSupabase(
        ch.key,
        ch.rawNew !== undefined ? ch.rawNew : ch.newVal,
        Boolean(ch.isSecret),
        actor
      );
      this.recordAuditLog({
        actor,
        action: ch.key === 'numbering.mode' ? 'numbering.mode_changed' : 'settings.updated',
        entity: `settings:${ch.key}`,
        oldValue: ch.oldVal,
        newValue: ch.newVal,
      });
    }

    this.persistStore();
    if (changes.length > 0) {
      this.notifyListeners();
    }

    return { ok: true, settings: this.getPublicSettings() };
  }

  public allocateNextOrderNumber(actor: string): {
    orderNumber: string;
    usedSequence: number;
    nextNumberAfter: number;
  } {
    const numCfg = this.store.settings.numbering;
    const seq = Math.max(1, Math.floor(numCfg.nextNumber));
    const orderNumber = `${numCfg.prefix}${String(seq).padStart(numCfg.padLength || 4, '0')}`;
    numCfg.nextNumber = seq + 1;
    this.persistSettingKeyToSupabase('numbering.next_number', String(numCfg.nextNumber), false, actor);
    this.persistStore();
    return {
      orderNumber,
      usedSequence: seq,
      nextNumberAfter: numCfg.nextNumber,
    };
  }

  public async postXmlToConfiguredTally(
    xmlBody: string,
    options?: { maxRetries?: number; timeoutMs?: number }
  ): Promise<{ ok: true; text: string; elapsedMs: number } | { ok: false; error: string; elapsedMs: number }> {
    const targetUrl = this.getTallyBaseUrl();
    const envCfg = resolveServerTallyConfig(process.env);
    const allowedHosts = Array.from(
      new Set([
        ...envCfg.allowedHosts,
        this.store.settings.tally.host,
        `${this.store.settings.tally.host}:${this.store.settings.tally.port}`,
      ])
    );

    const check = validateProxyTargetUrl(targetUrl, allowedHosts);
    if (!check.valid || !check.normalizedUrl) {
      return {
        ok: false,
        error: check.error || `Tally endpoint ${targetUrl} is not permitted.`,
        elapsedMs: 0,
      };
    }

    const retries =
      typeof options?.maxRetries === 'number'
        ? Math.max(0, Math.min(5, options.maxRetries))
        : Math.max(0, Math.min(5, this.store.settings.tally.retryCount));
    const retryDelayMs = Math.max(200, Math.min(5000, this.store.settings.tally.retryDelayMs));
    const timeoutMs =
      typeof options?.timeoutMs === 'number'
        ? Math.max(1500, Math.min(15000, options.timeoutMs))
        : Math.max(1500, Math.min(15000, this.store.settings.tally.timeoutMs));

    const started = Date.now();
    let lastError = 'Tally unreachable';

    for (let attempt = 0; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const resp = await fetch(check.normalizedUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            Accept: 'application/xml, text/xml, */*',
            Connection: 'close',
          },
          body: xmlBody,
          redirect: 'manual',
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (!resp.ok) {
          lastError = `Tally HTTP ${resp.status}`;
        } else {
          const text = await resp.text();
          const xmlCheck = validateTallyXmlResponse(text, resp.headers.get('content-type') || '');
          if (xmlCheck.valid) {
            return { ok: true, text, elapsedMs: Date.now() - started };
          }
          lastError = xmlCheck.reason || 'Tally returned non-XML payload.';
        }
      } catch (err: unknown) {
        clearTimeout(timer);
        const msg = err instanceof Error ? err.message : String(err || 'Network failure');
        lastError = msg.includes('abort') ? `Connection timed out (${timeoutMs} ms)` : msg;
      }

      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, Math.min(retryDelayMs, 1000)));
      }
    }

    return { ok: false, error: lastError, elapsedMs: Date.now() - started };
  }

  public async testTallyConnection(
    actor: string,
    options?: { maxRetries?: number; timeoutMs?: number }
  ): Promise<TallyTestConnectionResult> {
    const targetUrl = this.getTallyBaseUrl();
    const res = await this.postXmlToConfiguredTally(buildTallyPingRequestXml(), options);
    const nowIso = new Date().toISOString();

    if (!res.ok) {
      this.store.lastConnectionCheck = {
        online: false,
        openCompanyName: null,
        checkedAt: nowIso,
      };
      this.persistStore();
      this.recordAuditLog({
        actor,
        action: 'tally.test_connection',
        entity: targetUrl,
        oldValue: null,
        newValue: `Offline (${res.error})`,
      });
      return {
        ok: false,
        online: false,
        statusLabel: 'Offline',
        targetUrl,
        openCompanyName: null,
        loadedCompanies: [],
        elapsedMs: res.elapsedMs,
        message: `Offline — unable to reach ${targetUrl} (${res.error}).`,
      };
    }

    const companies = parseTallyCompanyListXml(res.text);
    const openCompanyName = companies[0] || this.store.settings.tally.companyName || null;
    this.store.lastConnectionCheck = {
      online: true,
      openCompanyName,
      checkedAt: nowIso,
    };
    this.persistStore();
    this.recordAuditLog({
      actor,
      action: 'tally.test_connection',
      entity: targetUrl,
      oldValue: null,
      newValue: `Online (Company: ${openCompanyName || 'Unknown'})`,
    });

    return {
      ok: true,
      online: true,
      statusLabel: 'Online',
      targetUrl,
      openCompanyName,
      loadedCompanies: companies,
      elapsedMs: res.elapsedMs,
      message: openCompanyName
        ? `Online — Tally company "${openCompanyName}" is open (${res.elapsedMs} ms).`
        : `Online — Tally XML listener responded (${res.elapsedMs} ms).`,
    };
  }

  public async buildSystemHealth(metrics: {
    tallyOnlineFromSync: boolean;
    lastSyncAt: string | null;
    lastSalesOrderSyncAt: string | null;
    pendingEmailQueueCount: number;
    failedSyncCount: number;
  }): Promise<SystemHealthSnapshot> {
    const creds = this.getSupabaseCredentials();
    let supabaseStatus: SystemHealthSnapshot['supabaseStatus'] = 'Local Fallback (No Service Key)';

    if (creds) {
      try {
        const controller = new AbortController();
        const t = setTimeout(() => controller.abort(), 3000);
        const r = await fetch(`${creds.url}/rest/v1/`, {
          method: 'GET',
          headers: {
            apikey: creds.serviceKey,
            Authorization: `Bearer ${creds.serviceKey}`,
          },
          signal: controller.signal,
        });
        clearTimeout(t);
        supabaseStatus = r.ok ? 'Connected' : 'Unreachable';
      } catch {
        supabaseStatus = 'Unreachable';
      }
    }

    const tallyOnline = metrics.tallyOnlineFromSync || this.store.lastConnectionCheck.online;
    return {
      tallyOnline,
      tallyStatusLabel: tallyOnline ? 'Online' : 'Offline',
      openCompanyName: this.store.lastConnectionCheck.openCompanyName,
      lastSyncAt: metrics.lastSyncAt,
      lastSalesOrderSyncAt: metrics.lastSalesOrderSyncAt,
      pendingEmailQueueCount: metrics.pendingEmailQueueCount,
      failedSyncCount: metrics.failedSyncCount,
      supabaseConfigured: Boolean(creds),
      supabaseStatus,
      checkedAt: new Date().toISOString(),
    };
  }
}

export const adminConfigService = new AdminConfigService();
