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

export const SUPABASE_SCHEMA_SQL = schemaSqlRaw;

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith('http') &&
    !supabaseUrl.includes('your-project-id')
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const MIGRATION_LOGS_KEY = 'ssa_supabase_migration_logs';
const MAX_MIGRATION_LOGS = 25;
export const ERP_PERMANENT_WIPE_VERSION_KEY = 'ssa_erp_permanent_wipe_v1';
export const ERP_PERMANENT_WIPE_VERSION_VALUE = 'completed_2026_12_10';
export const ERP_SUPABASE_WIPE_PENDING_KEY = 'ssa_erp_supabase_wipe_pending_v1';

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

// Tracks whether the remote Supabase schema tables have been confirmed available
let isRemoteSchemaReady = false;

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
 * Uses GET with limit(1) instead of HEAD so HTTP 404 / schema cache errors always return full PostgREST details.
 */
export async function checkSupabaseConnection(): Promise<SupabaseConnectionStatus> {
  const checkedAt = new Date().toISOString();
  const projectHost = getSupabaseProjectHost();

  if (!supabase || !isSupabaseConfigured) {
    isRemoteSchemaReady = false;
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
      isRemoteSchemaReady = false;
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

    isRemoteSchemaReady = true;
    const remoteTableCounts: Partial<Record<SupabaseTableName | 'ssa_erp_store', number | null>> = {
      ssa_erp_store: count ?? 0,
    };
    const missingTables: string[] = [];

    // Query row counts across relational tables in parallel
    await Promise.all(
      SUPABASE_SCHEMA_MAPPINGS.map(async (mapping) => {
        try {
          const res = await supabase
            .from(mapping.tableName)
            .select('id', { count: 'exact' })
            .limit(1);
          if (res.error || (typeof res.status === 'number' && res.status >= 400)) {
            remoteTableCounts[mapping.tableName] = null;
            if (isMissingTableResponse(res.error, res.status)) {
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
    isRemoteSchemaReady = false;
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
 * Fetches a collection payload directly from Supabase — reading both the mapped relational
 * table(s) AND `ssa_erp_store`, merging results so existing cloud records are always visible
 * on page load without waiting for a separate schema check or manual button click.
 */
export async function fetchErpStoreFromSupabase<T>(storeKey: string): Promise<T | null> {
  if (!supabase || !isSupabaseConfigured) return null;

  const client = supabase;
  const descriptors = getSchemaMappingsByStoreKey(storeKey);
  const primaryDescriptor = descriptors.find((d) => !d.isChildTable);
  const childDescriptor = descriptors.find((d) => d.isChildTable);

  const fetchSnapshot = async (): Promise<{ ok: boolean; payload: unknown }> => {
    try {
      const { data, error, status } = await client
        .from('ssa_erp_store')
        .select('payload')
        .eq('store_key', storeKey)
        .maybeSingle();

      if (error || (typeof status === 'number' && status >= 400)) {
        return { ok: false, payload: null };
      }
      return { ok: true, payload: data ? data.payload : null };
    } catch {
      return { ok: false, payload: null };
    }
  };

  const fetchRelational = async (): Promise<{ ok: boolean; rows: unknown[] }> => {
    if (!primaryDescriptor) return { ok: false, rows: [] };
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
        return { ok: false, rows: [] };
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
      return { ok: true, rows: mapped };
    } catch {
      return { ok: false, rows: [] };
    }
  };

  const [snapshotRes, relationalRes] = await Promise.all([
    fetchSnapshot(),
    fetchRelational(),
  ]);

  if (!snapshotRes.ok && !relationalRes.ok) {
    return null;
  }

  // Non-relational store keys (e.g. ssa_base_units, ssa_unit_converters, ssa_warehouse_stock)
  if (!primaryDescriptor) {
    if (snapshotRes.payload === null || snapshotRes.payload === undefined) {
      return null;
    }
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

  const merged = mergeHydratedRecords(relationalArray, storeArray);

  if (merged.length > 0 || snapshotRes.ok || relationalRes.ok) {
    try {
      localStorage.setItem(storeKey, JSON.stringify(merged));
    } catch {
      // ignore localStorage quota errors
    }
  }

  return merged as unknown as T;
}

/**
 * Persists a collection payload to localStorage immediately, and automatically syncs in the
 * background to both `ssa_erp_store` and its mapped relational Supabase table(s), including
 * reconciling removed rows so deletions persist across refreshes.
 */
export async function syncErpStoreToSupabase<T>(storeKey: string, payload: T): Promise<void> {
  try {
    localStorage.setItem(storeKey, JSON.stringify(payload));
  } catch {
    // ignore localStorage quota errors
  }

  if (!supabase || !isSupabaseConfigured) return;

  const client = supabase;
  const nowIso = new Date().toISOString();

  // 1. Upsert JSON snapshot in ssa_erp_store
  try {
    await client.from('ssa_erp_store').upsert(
      {
        store_key: storeKey,
        payload,
        updated_at: nowIso,
      },
      { onConflict: 'store_key' }
    );
  } catch {
    // continue attempting relational sync even if ssa_erp_store fails
  }

  // 2. Sync mapped relational tables (parent upserts first, then children; deletions children-first)
  const mappedTables = mapPayloadsForStoreKey(storeKey, payload, nowIso);
  if (mappedTables.length === 0) return;

  try {
    const chunkSize = 100;

    // Upsert all current rows (parent tables first, then child tables)
    for (const mapped of mappedTables) {
      for (let i = 0; i < mapped.rows.length; i += chunkSize) {
        const chunk = mapped.rows.slice(i, i + chunkSize);
        await client.from(mapped.tableName).upsert(chunk, { onConflict: 'id' });
      }
    }

    // Reconcile deletions in reverse order (child tables before parent tables for FK safety)
    for (let idx = mappedTables.length - 1; idx >= 0; idx--) {
      const mapped = mappedTables[idx];
      // Guard against accidentally wiping all user accounts
      if (mapped.tableName === 'ssa_erp_users' && mapped.rows.length === 0) continue;

      const { data: existingRows, error: selectErr, status } = await client
        .from(mapped.tableName)
        .select('id');

      if (selectErr || (typeof status === 'number' && status >= 400) || !Array.isArray(existingRows)) {
        continue;
      }

      const activeIds = new Set(mapped.rows.map((r) => String(r.id)));
      const staleIds = existingRows
        .map((r: { id: unknown }) => String(r.id))
        .filter((id) => id && !activeIds.has(id));

      for (let i = 0; i < staleIds.length; i += chunkSize) {
        const batch = staleIds.slice(i, i + chunkSize);
        await client.from(mapped.tableName).delete().in('id', batch);
      }
    }
  } catch {
    // ignore transient network errors on background auto-sync
  }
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
          const { error, status } = await liveClient
            .from(tableName)
            .upsert(chunk, { onConflict: 'id' });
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
  if (summary.success) {
    isRemoteSchemaReady = true;
  }
  appendMigrationLog(summary.logEntry);
  return summary;
}
