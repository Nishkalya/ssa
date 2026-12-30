import { createClient, SupabaseClient } from '@supabase/supabase-js';
import schemaSqlRaw from '../../supabase_schema.sql?raw';
import {
  DatasetMigrationPlan,
  MappedSupabaseRow,
  MigrationLogEntry,
  MigrationRunSummary,
  SUPABASE_SCHEMA_MAPPINGS,
  SupabaseTableName,
  SupabaseUpsertExecutor,
  collectLocalStorageMigrationPlan,
  executeMigrationPlan,
  getSchemaMappingsByStoreKey,
  mapPayloadsForStoreKey,
  mapRelationalRowsForStoreKey,
  mergeHydratedRecords,
} from '../utils/supabaseMapper';
import {
  formatRlsSyncHint,
  isRlsPolicyError,
  isSafeSupabaseUpsertPayload,
  isTaskChildStoreKey,
} from '../utils/supabaseSyncSafety';
import {
  MAX_RECEIVING_PHOTO_BYTES,
  PendingReceivingPhoto,
  RECEIVING_PHOTOS_BUCKET,
  RECEIVING_PHOTOS_STORE_KEY,
  RECEIVING_PHOTOS_TABLE,
  ReceivingPhotoRecord,
  buildReceivingPhotoRecord,
  buildReceivingPhotoStoragePath,
} from '../utils/receivingPhotos';

export const SUPABASE_SCHEMA_SQL = schemaSqlRaw;

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project-id')
);

// Strict singleton client cached on globalThis with persistent auth session enabled
const GLOBAL_CLIENT_KEY = '__ssa_erp_supabase_client__';

function getOrCreateSupabaseSingleton(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  const g = globalThis as Record<string, unknown>;
  if (g[GLOBAL_CLIENT_KEY]) {
    return g[GLOBAL_CLIENT_KEY] as SupabaseClient;
  }
  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'ssa-erp-supabase-auth',
    },
  });
  g[GLOBAL_CLIENT_KEY] = client;
  return client;
}

export const supabase: SupabaseClient | null = getOrCreateSupabaseSingleton();

export interface SupabaseOperationResult<T = void> {
  ok: boolean;
  data?: T | null;
  error: string | null;
}

type SupabaseErrorListener = (message: string) => void;
const errorListeners = new Set<SupabaseErrorListener>();

export function subscribeSupabaseErrors(listener: SupabaseErrorListener): () => void {
  errorListeners.add(listener);
  return () => {
    errorListeners.delete(listener);
  };
}

function reportSupabaseError(context: string, detail: string): string {
  const message = `${context}: ${detail}`;
  console.error(`[Supabase] ${message}`);
  for (const listener of errorListeners) {
    try {
      listener(message);
    } catch {
      // isolate listener errors
    }
  }
  return message;
}

const MIGRATION_LOGS_KEY = 'ssa_supabase_migration_logs';
const MAX_MIGRATION_LOGS = 25;
export const ERP_PERMANENT_WIPE_VERSION_KEY = 'ssa_erp_permanent_wipe_v1';
export const ERP_PERMANENT_WIPE_VERSION_VALUE = 'completed_2026_12_10';
export const ERP_SUPABASE_WIPE_PENDING_KEY = 'ssa_erp_supabase_wipe_pending_v1';
let legacyUsersSchemaMissingPasswordColumn = false;
let legacyGrnSchemaMissingDeliveryPhotoColumns = false;
let receivingPhotosTableMissing = false;
let receivingPhotosInfraPromise: Promise<{ tableReady: boolean; bucketReady: boolean }> | null = null;
let pendingParentTaskSync: Promise<void> = Promise.resolve();

function toLegacyErpUserRows(rows: unknown[]): Record<string, any>[] {
  return rows.map((row) => {
    const r = row as Record<string, any>;
    const { password_hash, ...rest } = r;
    const perms =
      rest.permissions && typeof rest.permissions === 'object'
        ? { ...(rest.permissions as Record<string, unknown>) }
        : {};
    if (typeof password_hash === 'string' && password_hash.trim()) {
      perms.__passwordHash = password_hash.trim();
    }
    return { ...rest, permissions: perms };
  });
}

function toLegacyGrnRows(rows: unknown[]): Record<string, any>[] {
  return rows.map((row) => {
    const r = row as Record<string, any>;
    const {
      delivery_person_name: _dpn,
      delivery_person_details: _dpd,
      receiving_photo_url: _rpu,
      receiving_photo_uploaded_at: _rpa,
      receiving_photo_uploaded_by: _rpb,
      ...rest
    } = r;
    return rest;
  });
}

function isMissingColumnError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    /schema cache|column/i.test(error.message || '')
  );
}

const omittedColumnsByTable = new Map<string, Set<string>>();

function extractMissingColumnName(errorMessage?: string): string | null {
  if (!errorMessage) return null;
  const pgrstMatch = errorMessage.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch) return pgrstMatch[1];
  const pgMatch = errorMessage.match(/column ["']?([a-zA-Z0-9_]+)["']? of relation/i);
  if (pgMatch) return pgMatch[1];
  return null;
}

function stripColumnsFromRows(rows: unknown[], columnsToStrip: Set<string>): Record<string, any>[] {
  if (columnsToStrip.size === 0) return rows as Record<string, any>[];
  return rows.map((row) => {
    const next: Record<string, any> = { ...(row as Record<string, any>) };
    for (const col of columnsToStrip) {
      delete next[col];
    }
    return next;
  });
}

function getOptionalMasterColumns(tableName: string): string[] {
  if (tableName === 'ssa_items') return ['tally_guid', 'source'];
  if (tableName === 'ssa_parties') return ['tally_guid', 'source', 'email', 'parent_group'];
  return [];
}

/**
 * Disabled no-op: startup data wipes are permanently disabled so cloud and local business data
 * remain intact across fresh browser sessions and reloads.
 */
export function enforcePermanentLocalDataWipe<TUser>(_adminUsers: TUser[]): boolean {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(ERP_SUPABASE_WIPE_PENDING_KEY);
    } catch {
      // ignore
    }
  }
  return false;
}

/**
 * Disabled no-op: automatic remote database wiping is permanently disabled.
 */
export async function wipeRemoteSupabaseBusinessData<TUser extends { id: string }>(
  _adminUsers: TUser[]
): Promise<void> {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(ERP_SUPABASE_WIPE_PENDING_KEY);
    } catch {
      // ignore
    }
  }
}

export interface SupabaseConnectionStatus {
  state: 'checking' | 'connected' | 'schema_missing' | 'unconfigured' | 'error';
  latencyMs: number | null;
  checkedAt: string;
  projectHost: string | null;
  message: string;
  missingTables: string[];
  remoteTableCounts: Partial<Record<SupabaseTableName | 'ssa_erp_store', number | null>>;
}

export function getSupabaseProjectHost(): string | null {
  if (!isSupabaseConfigured) return null;
  try {
    return new URL(supabaseUrl).host;
  } catch {
    return null;
  }
}

export function loadMigrationLogs(): MigrationLogEntry[] {
  try {
    const raw = localStorage.getItem(MIGRATION_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendMigrationLog(entry: MigrationLogEntry): MigrationLogEntry[] {
  const existing = loadMigrationLogs();
  const updated = [entry, ...existing].slice(0, MAX_MIGRATION_LOGS);
  try {
    localStorage.setItem(MIGRATION_LOGS_KEY, JSON.stringify(updated));
  } catch {
    // ignore localStorage quota errors
  }
  return updated;
}

export function clearMigrationLogs(): void {
  try {
    localStorage.removeItem(MIGRATION_LOGS_KEY);
  } catch {
    // ignore
  }
}

function isMissingTableResponse(error: { message?: string; code?: string } | null, status?: number): boolean {
  if (status === 404) return true;
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /schema cache|does not exist|not found/i.test(error.message || '')
  );
}

/**
 * Verifies live Supabase database connectivity and queries exact row counts for each table.
 */
export async function checkSupabaseConnection(): Promise<SupabaseConnectionStatus> {
  const checkedAt = new Date().toISOString();
  const projectHost = getSupabaseProjectHost();

  if (!supabase || !isSupabaseConfigured) {
    return {
      state: 'unconfigured',
      latencyMs: null,
      checkedAt,
      projectHost: null,
      message:
        'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured. Data is currently stored in local browser storage.',
      missingTables: [],
      remoteTableCounts: {},
    };
  }

  const start = performance.now();
  try {
    const { count, error, status } = await supabase
      .from('ssa_erp_store')
      .select('store_key', { count: 'exact' })
      .limit(1);

    const latencyMs = Math.max(1, Math.round(performance.now() - start));

    if (error || (typeof status === 'number' && status >= 400)) {
      if (isMissingTableResponse(error, status)) {
        return {
          state: 'schema_missing',
          latencyMs,
          checkedAt,
          projectHost,
          message: `Connected to ${projectHost} (${latencyMs}ms), but ERP tables are not created yet. Copy and run supabase_schema.sql in your Supabase SQL Editor.`,
          missingTables: ['ssa_erp_store', ...SUPABASE_SCHEMA_MAPPINGS.map((m) => m.tableName)],
          remoteTableCounts: {},
        };
      }

      return {
        state: 'error',
        latencyMs,
        checkedAt,
        projectHost,
        message: `Supabase check failed (${status || 'network'}): ${error?.message || 'Unable to query ssa_erp_store'}.`,
        missingTables: [],
        remoteTableCounts: {},
      };
    }

    const remoteTableCounts: Partial<Record<SupabaseTableName | 'ssa_erp_store', number | null>> = {
      ssa_erp_store: count ?? 0,
    };
    const missingTables: string[] = [];

    await Promise.all(
      SUPABASE_SCHEMA_MAPPINGS.map(async (mapping) => {
        try {
          const selectCols = mapping.tableName === 'ssa_erp_users' ? 'id, password_hash' : 'id';
          const res = await supabase
            .from(mapping.tableName)
            .select(selectCols, { count: 'exact' })
            .limit(1);
          if (res.error || (typeof res.status === 'number' && res.status >= 400)) {
            remoteTableCounts[mapping.tableName] = null;
            if (
              isMissingTableResponse(res.error, res.status) ||
              (mapping.tableName === 'ssa_erp_users' &&
                /password_hash|column/i.test(res.error?.message || ''))
            ) {
              missingTables.push(mapping.tableName);
            }
          } else {
            remoteTableCounts[mapping.tableName] = res.count ?? 0;
          }
        } catch {
          remoteTableCounts[mapping.tableName] = null;
        }
      })
    );

    if (missingTables.length > 0) {
      return {
        state: 'schema_missing',
        latencyMs,
        checkedAt,
        projectHost,
        message: `Connected to ${projectHost} (${latencyMs}ms), but ${missingTables.length} relational ${
          missingTables.length === 1 ? 'table is' : 'tables are'
        } missing (${missingTables.join(', ')}). Run supabase_schema.sql in your Supabase SQL Editor.`,
        missingTables,
        remoteTableCounts,
      };
    }

    return {
      state: 'connected',
      latencyMs,
      checkedAt,
      projectHost,
      message: `Active connection to ${projectHost} (${latencyMs}ms). All ${
        SUPABASE_SCHEMA_MAPPINGS.length + 1
      } ERP tables verified.`,
      missingTables: [],
      remoteTableCounts,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      state: 'error',
      latencyMs,
      checkedAt,
      projectHost,
      message:
        err instanceof Error
          ? `Connection check failed: ${err.message}`
          : 'Unable to reach Supabase endpoint.',
      missingTables: [],
      remoteTableCounts: {},
    };
  }
}

/**
 * STRICT READ-ONLY fetch from Supabase — reads both the mapped relational table(s) AND
 * `ssa_erp_store`, merging results so existing cloud records are permanently visible on load.
 * Never executes any INSERT, UPDATE, UPSERT, or DELETE.
 */
export async function fetchErpStoreFromSupabase<T>(storeKey: string): Promise<T | null> {
  if (!supabase || !isSupabaseConfigured) return null;

  const client = supabase;
  const descriptors = getSchemaMappingsByStoreKey(storeKey);
  const primaryDescriptor = descriptors.find((d) => !d.isChildTable);
  const childDescriptor = descriptors.find((d) => d.isChildTable);

  const fetchSnapshot = async (): Promise<{ ok: boolean; payload: unknown; error: string | null }> => {
    try {
      const { data, error, status } = await client
        .from('ssa_erp_store')
        .select('payload')
        .eq('store_key', storeKey)
        .maybeSingle();

      if (error || (typeof status === 'number' && status >= 400)) {
        const msg = error?.message || `HTTP ${status}`;
        return { ok: false, payload: null, error: msg };
      }
      return { ok: true, payload: data ? data.payload : null, error: null };
    } catch (err) {
      return {
        ok: false,
        payload: null,
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  };

  const fetchRelational = async (): Promise<{ ok: boolean; rows: unknown[]; error: string | null }> => {
    if (!primaryDescriptor) return { ok: false, rows: [], error: null };
    try {
      const primaryPromise = client.from(primaryDescriptor.tableName).select('*');
      const childPromise = childDescriptor
        ? client.from(childDescriptor.tableName).select('*')
        : Promise.resolve({ data: [], error: null, status: 200 });

      const [primaryRes, childRes] = await Promise.all([primaryPromise, childPromise]);

      if (
        primaryRes.error ||
        (typeof primaryRes.status === 'number' && primaryRes.status >= 400) ||
        !Array.isArray(primaryRes.data)
      ) {
        const msg = primaryRes.error?.message || `HTTP ${primaryRes.status}`;
        return { ok: false, rows: [], error: msg };
      }

      const childRows =
        !childRes.error &&
        !(typeof childRes.status === 'number' && childRes.status >= 400) &&
        Array.isArray(childRes.data)
          ? (childRes.data as Record<string, any>[])
          : [];

      const mapped = mapRelationalRowsForStoreKey(
        storeKey,
        primaryRes.data as Record<string, any>[],
        childRows
      );
      return { ok: true, rows: mapped, error: null };
    } catch (err) {
      return {
        ok: false,
        rows: [],
        error: err instanceof Error ? err.message : 'Network error',
      };
    }
  };

  const [snapshotRes, relationalRes] = await Promise.all([
    fetchSnapshot(),
    fetchRelational(),
  ]);

  if (!snapshotRes.ok && !relationalRes.ok) {
    reportSupabaseError(
      `Failed to fetch ${primaryDescriptor?.tableName || storeKey}`,
      relationalRes.error || snapshotRes.error || 'Unknown database error'
    );
    return null;
  }

  // Non-relational store keys (e.g. ssa_base_units, ssa_unit_converters, ssa_warehouse_stock)
  if (!primaryDescriptor) {
    if (snapshotRes.payload === null || snapshotRes.payload === undefined) {
      return null;
    }
    console.info(
      `[Supabase] SELECT ${storeKey} -> loaded ${
        Array.isArray(snapshotRes.payload) ? snapshotRes.payload.length : 1
      } record(s)`
    );
    try {
      localStorage.setItem(storeKey, JSON.stringify(snapshotRes.payload));
    } catch {
      // ignore localStorage quota errors
    }
    return snapshotRes.payload as T;
  }

  const relationalArray = relationalRes.ok
    ? (relationalRes.rows as Record<string, any>[])
    : [];
  const storeArray =
    snapshotRes.ok && Array.isArray(snapshotRes.payload)
      ? (snapshotRes.payload as Record<string, any>[])
      : [];

  // If the relational table query failed and the snapshot is empty, treat as a transient fetch error
  // so we NEVER overwrite existing local state with an empty array.
  // Exception: ssa_receiving_photos falls back cleanly to ssa_erp_store without triggering manual table errors.
  if (!relationalRes.ok && storeArray.length === 0) {
    if (primaryDescriptor.tableName === RECEIVING_PHOTOS_TABLE) {
      receivingPhotosTableMissing = true;
      return [] as unknown as T;
    }
    reportSupabaseError(
      `Failed to fetch ${primaryDescriptor.tableName}`,
      relationalRes.error || 'Table query failed'
    );
    return null;
  }

  const merged = mergeHydratedRecords(relationalArray, storeArray);
  console.info(
    `[Supabase] SELECT ${primaryDescriptor.tableName} -> ${relationalArray.length} relational row(s), ${merged.length} merged`
  );

  if (merged.length > 0 || (snapshotRes.ok && relationalRes.ok)) {
    try {
      localStorage.setItem(storeKey, JSON.stringify(merged));
    } catch {
      // ignore localStorage quota errors
    }
  }

  return merged as unknown as T;
}

/**
 * Persists a collection payload to localStorage and performs a ROW-LEVEL, ADDITIVE / UPSERT-ONLY
 * sync to Supabase.
 *
 * SAFETY GUARANTEES:
 * - NEVER executes DELETE or TRUNCATE on any Supabase table.
 * - NEVER overwrites Supabase with an empty array `[]` unless `allowEmptySnapshot: true`
 *   is explicitly passed by a user-initiated delete action.
 * - When `changedRecords` is provided, relational tables upsert ONLY those added/edited row(s)
 *   rather than rewriting untouched rows in the database.
 */
export async function syncErpStoreToSupabase<T>(
  storeKey: string,
  payload: T,
  options?: { allowEmptySnapshot?: boolean; changedRecords?: unknown[] }
): Promise<SupabaseOperationResult> {
  try {
    localStorage.setItem(storeKey, JSON.stringify(payload));
  } catch {
    // ignore localStorage quota errors
  }

  if (!supabase || !isSupabaseConfigured) {
    return { ok: true, error: null };
  }

  // Hard guard: never push an empty array `[]` to Supabase during normal sync
  if (!isSafeSupabaseUpsertPayload(payload, Boolean(options?.allowEmptySnapshot))) {
    console.info(`[Supabase] Skipped empty-payload write guard for ${storeKey}`);
    return { ok: true, error: null };
  }

  const runSync = async (): Promise<SupabaseOperationResult> => {
    const client = supabase;
    const nowIso = new Date().toISOString();
    const errors: string[] = [];

    // Wait for any same-turn or in-flight parent `ssa_tasks` upsert before saving child rows
    // (prevents RLS `EXISTS (SELECT 1 FROM public.tasks ...)` and FK race conditions on task_notifications, etc.)
    if (isTaskChildStoreKey(storeKey)) {
      await Promise.resolve();
      await pendingParentTaskSync;
    }

    // 1. Row-level additive upsert into mapped relational tables (parent first, then child)
    const relationalSource =
      Array.isArray(options?.changedRecords) && options.changedRecords.length > 0
        ? options.changedRecords
        : payload;

    const mappedTables = mapPayloadsForStoreKey(storeKey, relationalSource, nowIso);
    if (mappedTables.length > 0) {
      const chunkSize = 100;
      for (const mapped of mappedTables) {
        if (mapped.rows.length === 0) continue;
        if (mapped.tableName === RECEIVING_PHOTOS_TABLE && receivingPhotosTableMissing) {
          continue;
        }
        try {
          for (let i = 0; i < mapped.rows.length; i += chunkSize) {
            const chunk = mapped.rows.slice(i, i + chunkSize);
            let payloadChunk: unknown[] = chunk;
            if (mapped.tableName === 'ssa_erp_users' && legacyUsersSchemaMissingPasswordColumn) {
              payloadChunk = toLegacyErpUserRows(chunk);
            } else if (
              mapped.tableName === 'ssa_grn_records' &&
              legacyGrnSchemaMissingDeliveryPhotoColumns
            ) {
              payloadChunk = toLegacyGrnRows(chunk);
            } else if (omittedColumnsByTable.has(mapped.tableName)) {
              payloadChunk = stripColumnsFromRows(chunk, omittedColumnsByTable.get(mapped.tableName)!);
            }
            let { error, status } = await client
              .from(mapped.tableName)
              .upsert(payloadChunk, { onConflict: 'id' });

            // Backward compatibility: if ssa_items or ssa_parties lacks optional extended columns (e.g. source, parent_group, email, tally_guid),
            // omit only the missing column(s) and retry so existing columns (such as tally_guid) are still written relationally,
            // while preserving every field inside ssa_erp_store snapshot.
            if (
              (mapped.tableName === 'ssa_items' || mapped.tableName === 'ssa_parties') &&
              error &&
              isMissingColumnError(error)
            ) {
              const optionalCols = getOptionalMasterColumns(mapped.tableName);
              const omitSet = omittedColumnsByTable.get(mapped.tableName) || new Set<string>();
              omittedColumnsByTable.set(mapped.tableName, omitSet);

              for (let attempt = 0; attempt < optionalCols.length + 1 && error && isMissingColumnError(error); attempt++) {
                const missingCol = extractMissingColumnName(error.message);
                if (missingCol && optionalCols.includes(missingCol) && !omitSet.has(missingCol)) {
                  omitSet.add(missingCol);
                } else {
                  for (const col of optionalCols) omitSet.add(col);
                }
                payloadChunk = stripColumnsFromRows(chunk, omitSet);
                const retryRes = await client
                  .from(mapped.tableName)
                  .upsert(payloadChunk, { onConflict: 'id' });
                error = retryRes.error;
                status = retryRes.status;
              }
            }

            // Backward compatibility: if connected DB has not yet run ALTER TABLE for ssa_erp_users.password_hash,
            // retry without password_hash column while keeping credential hash inside permissions JSONB.
            if (
              mapped.tableName === 'ssa_erp_users' &&
              !legacyUsersSchemaMissingPasswordColumn &&
              error &&
              isMissingColumnError(error)
            ) {
              legacyUsersSchemaMissingPasswordColumn = true;
              const retryRes = await client
                .from(mapped.tableName)
                .upsert(toLegacyErpUserRows(chunk), { onConflict: 'id' });
              error = retryRes.error;
              status = retryRes.status;
            }

            // Backward compatibility: if connected DB has not yet added delivery/photo columns to ssa_grn_records,
            // retry with legacy columns while preserving full fields inside ssa_erp_store snapshot.
            if (
              mapped.tableName === 'ssa_grn_records' &&
              !legacyGrnSchemaMissingDeliveryPhotoColumns &&
              error &&
              isMissingColumnError(error)
            ) {
              legacyGrnSchemaMissingDeliveryPhotoColumns = true;
              const retryRes = await client
                .from(mapped.tableName)
                .upsert(toLegacyGrnRows(chunk), { onConflict: 'id' });
              error = retryRes.error;
              status = retryRes.status;
            }

            // Graceful fallback for ssa_receiving_photos if relational table hasn't been created yet
            if (
              mapped.tableName === RECEIVING_PHOTOS_TABLE &&
              (error || (typeof status === 'number' && status >= 400)) &&
              isMissingTableResponse(error, status)
            ) {
              receivingPhotosTableMissing = true;
              error = null;
              status = 200;
              break;
            }

            // If a task child table hits an RLS policy error right after a task write,
            // wait briefly and retry once in case the parent row commit was still propagating.
            if (isTaskChildStoreKey(storeKey) && error && isRlsPolicyError(error)) {
              await new Promise((resolve) => setTimeout(resolve, 180));
              await pendingParentTaskSync;
              const retryRes = await client
                .from(mapped.tableName)
                .upsert(payloadChunk, { onConflict: 'id' });
              error = retryRes.error;
              status = retryRes.status;
            }

            if (error || (typeof status === 'number' && status >= 400)) {
              const msg = isRlsPolicyError(error)
                ? formatRlsSyncHint(mapped.tableName)
                : error?.message || `HTTP ${status}`;
              errors.push(`${mapped.tableName}: ${msg}`);
            } else {
              console.info(
                `[Supabase] UPSERT ${mapped.tableName} -> saved ${chunk.length} row(s)`
              );
            }
          }
        } catch (err) {
          errors.push(
            `${mapped.tableName}: ${err instanceof Error ? err.message : 'Network error'}`
          );
        }
      }
    }

    // 2. Upsert JSON snapshot in ssa_erp_store (keyed by store_key)
    try {
      const { error, status } = await client.from('ssa_erp_store').upsert(
        {
          store_key: storeKey,
          payload,
          updated_at: nowIso,
        },
        { onConflict: 'store_key' }
      );
      if (error || (typeof status === 'number' && status >= 400)) {
        const msg = error?.message || `HTTP ${status}`;
        errors.push(`ssa_erp_store(${storeKey}): ${msg}`);
      } else {
        console.info(`[Supabase] UPSERT ssa_erp_store(${storeKey}) -> synced`);
      }
    } catch (err) {
      errors.push(
        `ssa_erp_store(${storeKey}): ${err instanceof Error ? err.message : 'Network error'}`
      );
    }

    if (errors.length > 0) {
      const errMsg = reportSupabaseError(`Failed to save ${storeKey}`, errors.join('; '));
      return { ok: false, error: errMsg };
    }

    return { ok: true, error: null };
  };

  const syncPromise = runSync();
  if (storeKey === 'ssa_tasks') {
    pendingParentTaskSync = pendingParentTaskSync
      .then(() => syncPromise)
      .then(
        () => undefined,
        () => undefined
      );
  }
  return syncPromise;
}

/**
 * Explicitly deletes ONLY the user-specified record ID(s) from Supabase and updates the
 * `ssa_erp_store` snapshot with the remaining records.
 * Never called on mount, refresh, or hydration — strictly invoked on confirmed user Delete actions.
 */
export async function deleteRecordsFromSupabase<T>(
  storeKey: string,
  deletedIds: string[],
  remainingPayload: T
): Promise<SupabaseOperationResult> {
  try {
    localStorage.setItem(storeKey, JSON.stringify(remainingPayload));
  } catch {
    // ignore localStorage quota errors
  }

  const validIds = deletedIds.filter((id) => typeof id === 'string' && id.trim().length > 0);
  if (!supabase || !isSupabaseConfigured || validIds.length === 0) {
    return { ok: true, error: null };
  }

  const client = supabase;
  const nowIso = new Date().toISOString();
  const errors: string[] = [];

  // 1. Delete ONLY those exact IDs from mapped relational tables (children first, then parents)
  if (storeKey === 'ssa_grn_records') {
    // Also clean up linked receiving photo records when deleting a GRN
    try {
      if (!receivingPhotosTableMissing) {
        await client.from(RECEIVING_PHOTOS_TABLE).delete().in('receiving_id', validIds);
      }
      const rawPhotos = localStorage.getItem(RECEIVING_PHOTOS_STORE_KEY);
      if (rawPhotos) {
        const parsedPhotos = JSON.parse(rawPhotos);
        if (Array.isArray(parsedPhotos)) {
          const delSet = new Set(validIds);
          const remainingPhotos = parsedPhotos.filter(
            (p: any) => !delSet.has(String(p?.receivingId || p?.receiving_id || ''))
          );
          localStorage.setItem(RECEIVING_PHOTOS_STORE_KEY, JSON.stringify(remainingPhotos));
          await client.from('ssa_erp_store').upsert(
            {
              store_key: RECEIVING_PHOTOS_STORE_KEY,
              payload: remainingPhotos,
              updated_at: nowIso,
            },
            { onConflict: 'store_key' }
          );
        }
      }
    } catch {
      // non-fatal photo cleanup
    }
  }

  const descriptors = getSchemaMappingsByStoreKey(storeKey);
  if (descriptors.length > 0) {
    const chunkSize = 100;
    for (let idx = descriptors.length - 1; idx >= 0; idx--) {
      const descriptor = descriptors[idx];
      try {
        for (let i = 0; i < validIds.length; i += chunkSize) {
          const batch = validIds.slice(i, i + chunkSize);
          const res =
            descriptor.isChildTable && descriptor.tableName === 'sale_order_items'
              ? await client.from('sale_order_items').delete().in('sale_order_id', batch)
              : await client.from(descriptor.tableName).delete().in('id', batch);
          if (res.error || (typeof res.status === 'number' && res.status >= 400)) {
            const msg = res.error?.message || `HTTP ${res.status}`;
            errors.push(`${descriptor.tableName}: ${msg}`);
          } else {
            console.info(
              `[Supabase] DELETE ${descriptor.tableName} -> removed ${batch.length} row(s): ${batch.join(', ')}`
            );
          }
        }
      } catch (err) {
        errors.push(
          `${descriptor.tableName}: ${err instanceof Error ? err.message : 'Network error'}`
        );
      }
    }
  }

  // 2. Update JSON snapshot in ssa_erp_store (explicitly allowed to become [] if last item was deleted)
  try {
    const { error, status } = await client.from('ssa_erp_store').upsert(
      {
        store_key: storeKey,
        payload: remainingPayload,
        updated_at: nowIso,
      },
      { onConflict: 'store_key' }
    );
    if (error || (typeof status === 'number' && status >= 400)) {
      const msg = error?.message || `HTTP ${status}`;
      errors.push(`ssa_erp_store(${storeKey}): ${msg}`);
    }
  } catch (err) {
    errors.push(
      `ssa_erp_store(${storeKey}): ${err instanceof Error ? err.message : 'Network error'}`
    );
  }

  if (errors.length > 0) {
    const errMsg = reportSupabaseError(`Failed to delete from ${storeKey}`, errors.join('; '));
    return { ok: false, error: errMsg };
  }

  return { ok: true, error: null };
}

/**
 * Reads all current ERP localStorage keys and prepares the schema-verified relational migration plan.
 */
export function inspectLocalStorageForMigration(): DatasetMigrationPlan[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  return collectLocalStorageMigrationPlan(window.localStorage);
}

/**
 * Iterates through all existing ERP localStorage keys, transforms them into exact
 * snake_case relational rows matching `supabase_schema.sql`, and upserts them into Supabase.
 */
export async function syncAllLocalDataToSupabase(): Promise<MigrationRunSummary> {
  const nowIso = new Date().toISOString();
  const plan = inspectLocalStorageForMigration();
  const totalRecordsFound = plan.reduce((sum, d) => sum + d.mappedRows.length, 0);

  if (!supabase || !isSupabaseConfigured) {
    const tableResults = plan.map((dataset) => ({
      storeKey: dataset.storeKey,
      label: dataset.label,
      tableName: dataset.tableName,
      recordsFound: dataset.mappedRows.length,
      recordsSynced: 0,
      storeSynced: false,
      relationalSynced: false,
      status: 'error' as const,
      message: `Schema verified (${dataset.mappedRows.length} records ready for ${dataset.tableName}), but Supabase credentials are not configured.`,
      durationMs: 1,
    }));

    const logEntry: MigrationLogEntry = {
      id: `mig-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: nowIso,
      level: 'warning',
      title: `Sync paused — ${totalRecordsFound} local records ready, Supabase not configured`,
      details:
        'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment and run supabase_schema.sql in your Supabase SQL Editor, then click Sync Local Data to Supabase.',
      recordsSynced: 0,
      tableResults,
    };

    appendMigrationLog(logEntry);

    return {
      success: false,
      totalRecordsFound,
      totalRecordsSynced: 0,
      tablesSynced: 0,
      totalTables: plan.length,
      tableResults,
      logEntry,
      errorMessage:
        'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable cloud sync.',
    };
  }

  const liveClient = supabase;
  const executor: SupabaseUpsertExecutor = {
    upsertStore: async (storeKey: string, payload: unknown, updatedAt: string) => {
      try {
        const { error, status } = await liveClient.from('ssa_erp_store').upsert(
          {
            store_key: storeKey,
            payload,
            updated_at: updatedAt,
          },
          { onConflict: 'store_key' }
        );
        if (error) return { error: error.message };
        if (typeof status === 'number' && status >= 400) {
          return { error: `HTTP ${status} upserting ssa_erp_store` };
        }
        return { error: null };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Network error' };
      }
    },
    upsertTable: async (tableName: SupabaseTableName, rows: MappedSupabaseRow[]) => {
      try {
        const chunkSize = 100;
        for (let i = 0; i < rows.length; i += chunkSize) {
          const chunk = rows.slice(i, i + chunkSize);
          let payloadChunk: unknown[] = chunk;
          if (tableName === 'ssa_erp_users' && legacyUsersSchemaMissingPasswordColumn) {
            payloadChunk = toLegacyErpUserRows(chunk);
          } else if (
            tableName === 'ssa_grn_records' &&
            legacyGrnSchemaMissingDeliveryPhotoColumns
          ) {
            payloadChunk = toLegacyGrnRows(chunk);
          } else if (omittedColumnsByTable.has(tableName)) {
            payloadChunk = stripColumnsFromRows(chunk, omittedColumnsByTable.get(tableName)!);
          }
          let { error, status } = await liveClient
            .from(tableName)
            .upsert(payloadChunk, { onConflict: 'id' });

          if (
            (tableName === 'ssa_items' || tableName === 'ssa_parties') &&
            error &&
            isMissingColumnError(error)
          ) {
            const optionalCols = getOptionalMasterColumns(tableName);
            const omitSet = omittedColumnsByTable.get(tableName) || new Set<string>();
            omittedColumnsByTable.set(tableName, omitSet);

            for (let attempt = 0; attempt < optionalCols.length + 1 && error && isMissingColumnError(error); attempt++) {
              const missingCol = extractMissingColumnName(error.message);
              if (missingCol && optionalCols.includes(missingCol) && !omitSet.has(missingCol)) {
                omitSet.add(missingCol);
              } else {
                for (const col of optionalCols) omitSet.add(col);
              }
              payloadChunk = stripColumnsFromRows(chunk, omitSet);
              const retryRes = await liveClient
                .from(tableName)
                .upsert(payloadChunk, { onConflict: 'id' });
              error = retryRes.error;
              status = retryRes.status;
            }
          }

          if (
            tableName === 'ssa_erp_users' &&
            !legacyUsersSchemaMissingPasswordColumn &&
            error &&
            isMissingColumnError(error)
          ) {
            legacyUsersSchemaMissingPasswordColumn = true;
            const retryRes = await liveClient
              .from(tableName)
              .upsert(toLegacyErpUserRows(chunk), { onConflict: 'id' });
            error = retryRes.error;
            status = retryRes.status;
          }

          if (
            tableName === 'ssa_grn_records' &&
            !legacyGrnSchemaMissingDeliveryPhotoColumns &&
            error &&
            isMissingColumnError(error)
          ) {
            legacyGrnSchemaMissingDeliveryPhotoColumns = true;
            const retryRes = await liveClient
              .from(tableName)
              .upsert(toLegacyGrnRows(chunk), { onConflict: 'id' });
            error = retryRes.error;
            status = retryRes.status;
          }

          if (error) {
            return { error: error.message };
          }
          if (typeof status === 'number' && status >= 400) {
            return { error: `HTTP ${status} upserting ${tableName}` };
          }
        }
        return { error: null };
      } catch (err) {
        return { error: err instanceof Error ? err.message : 'Network error' };
      }
    },
  };

  const summary = await executeMigrationPlan(plan, executor, nowIso);
  appendMigrationLog(summary.logEntry);
  return summary;
}

/**
 * Automatically ensures the Supabase `ssa_receiving_photos` relational table and
 * `receiving-photos` Storage bucket are ready before uploading/saving GRN photos.
 * Never throws or surfaces manual table creation errors in the UI.
 */
export async function ensureReceivingPhotosInfrastructure(): Promise<{
  tableReady: boolean;
  bucketReady: boolean;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { tableReady: false, bucketReady: false };
  }

  if (receivingPhotosInfraPromise) {
    return receivingPhotosInfraPromise;
  }

  const client = supabase;
  receivingPhotosInfraPromise = (async () => {
    let tableReady = false;
    let bucketReady = false;

    try {
      const probe = await client.from(RECEIVING_PHOTOS_TABLE).select('id').limit(1);
      if (!probe.error && !(typeof probe.status === 'number' && probe.status >= 400)) {
        tableReady = true;
        receivingPhotosTableMissing = false;
      }
    } catch {
      tableReady = false;
    }

    // Attempt automatic server-side bootstrap (uses SUPABASE_SERVICE_ROLE_KEY if configured)
    if (!tableReady || !bucketReady) {
      try {
        const res = await fetch('/api/supabase/ensure-receiving-schema', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        if (res.ok) {
          const data = (await res.json()) as {
            bucketReady?: boolean;
            schemaReady?: boolean;
          };
          if (data.bucketReady) bucketReady = true;
          if (data.schemaReady) {
            tableReady = true;
            receivingPhotosTableMissing = false;
          }
        }
      } catch {
        // non-fatal
      }
    }

    // Attempt idempotent RPC bootstrap when the function is installed in Supabase
    if (!tableReady) {
      try {
        const rpcRes = await client.rpc('ensure_receiving_photos_schema');
        if (!rpcRes.error) {
          tableReady = true;
          bucketReady = true;
          receivingPhotosTableMissing = false;
        }
      } catch {
        // non-fatal
      }
    }

    // Attempt Storage bucket creation directly if anon/auth role permits it
    if (!bucketReady) {
      try {
        const bucketRes = await client.storage.createBucket(RECEIVING_PHOTOS_BUCKET, {
          public: true,
          fileSizeLimit: MAX_RECEIVING_PHOTO_BYTES,
          allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        });
        if (
          !bucketRes.error ||
          /already exists|duplicate/i.test(bucketRes.error.message || '')
        ) {
          bucketReady = true;
        }
      } catch {
        // non-fatal
      }
    }

    // Re-probe relational table once after automatic bootstrap attempts
    if (!tableReady) {
      try {
        const reProbe = await client.from(RECEIVING_PHOTOS_TABLE).select('id').limit(1);
        if (!reProbe.error && !(typeof reProbe.status === 'number' && reProbe.status >= 400)) {
          tableReady = true;
          receivingPhotosTableMissing = false;
        } else {
          receivingPhotosTableMissing = true;
        }
      } catch {
        receivingPhotosTableMissing = true;
      }
    }

    return { tableReady, bucketReady };
  })();

  return receivingPhotosInfraPromise;
}

/**
 * Uploads a validated receiving photo to Supabase Storage (`receiving-photos` bucket) when available,
 * falling back cleanly to the validated compressed JPEG data URL so GRN saves never fail on storage setup.
 * Persists the linked `ReceivingPhotoRecord` into `ssa_receiving_photos` (when provisioned) and `ssa_erp_store`.
 */
export async function uploadAndPersistReceivingPhoto(params: {
  receivingId: string;
  rcvNumber: string;
  pendingPhoto: PendingReceivingPhoto;
  uploadedBy: string;
  uploadedByRole?: string;
}): Promise<{
  record: ReceivingPhotoRecord;
  storedInBucket: boolean;
  storedInRelationalTable: boolean;
}> {
  const { receivingId, rcvNumber, pendingPhoto, uploadedBy, uploadedByRole } = params;
  let photoUrl = pendingPhoto.previewDataUrl;
  let storagePath: string | undefined;
  let storedInBucket = false;
  let storedInRelationalTable = false;

  if (supabase && isSupabaseConfigured) {
    const infra = await ensureReceivingPhotosInfrastructure();
    const candidatePath = buildReceivingPhotoStoragePath(receivingId, pendingPhoto.fileName);

    if (pendingPhoto.blob) {
      try {
        const uploadRes = await supabase.storage
          .from(RECEIVING_PHOTOS_BUCKET)
          .upload(candidatePath, pendingPhoto.blob, {
            contentType: pendingPhoto.mimeType || 'image/jpeg',
            upsert: true,
          });
        if (!uploadRes.error) {
          const { data } = supabase.storage
            .from(RECEIVING_PHOTOS_BUCKET)
            .getPublicUrl(candidatePath);
          if (data?.publicUrl) {
            photoUrl = data.publicUrl;
            storagePath = candidatePath;
            storedInBucket = true;
          }
        }
      } catch {
        // Fallback to validated compressed previewDataUrl
      }
    }

    storedInRelationalTable = infra.tableReady;
  }

  const record = buildReceivingPhotoRecord({
    receivingId,
    rcvNumber,
    photoUrl,
    storagePath,
    fileName: pendingPhoto.fileName,
    mimeType: pendingPhoto.mimeType,
    fileSize: pendingPhoto.fileSize,
    uploadedAt: pendingPhoto.capturedAt,
    uploadedBy,
    uploadedByRole,
  });

  // Persist into localStorage + ssa_erp_store + ssa_receiving_photos (when available)
  let existingPhotos: ReceivingPhotoRecord[] = [];
  try {
    const raw = localStorage.getItem(RECEIVING_PHOTOS_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) existingPhotos = parsed;
    }
  } catch {
    existingPhotos = [];
  }

  const nextPhotos = [
    record,
    ...existingPhotos.filter((p) => p.receivingId !== receivingId && p.id !== record.id),
  ];

  await syncErpStoreToSupabase(RECEIVING_PHOTOS_STORE_KEY, nextPhotos, {
    changedRecords: [record],
  });

  return {
    record,
    storedInBucket,
    storedInRelationalTable: storedInRelationalTable && !receivingPhotosTableMissing,
  };
}

/**
 * Quietly loads saved receiving photo records from Supabase (`ssa_receiving_photos` + `ssa_erp_store`)
 * and localStorage so GRN list/modals can always render linked thumbnails.
 */
export async function fetchReceivingPhotosFromSupabase(): Promise<ReceivingPhotoRecord[]> {
  let localPhotos: ReceivingPhotoRecord[] = [];
  try {
    const raw = localStorage.getItem(RECEIVING_PHOTOS_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) localPhotos = parsed;
    }
  } catch {
    localPhotos = [];
  }

  if (!supabase || !isSupabaseConfigured) {
    return localPhotos;
  }

  const remote = await fetchErpStoreFromSupabase<ReceivingPhotoRecord[]>(
    RECEIVING_PHOTOS_STORE_KEY
  );
  if (!Array.isArray(remote) || remote.length === 0) {
    return localPhotos;
  }
  const byReceivingId = new Map<string, ReceivingPhotoRecord>();
  for (const photo of [...localPhotos, ...remote]) {
    if (photo?.receivingId) {
      byReceivingId.set(photo.receivingId, photo);
    }
  }
  return Array.from(byReceivingId.values());
}
