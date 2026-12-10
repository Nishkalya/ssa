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
  mapPayloadsForStoreKey,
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
 * Fetches a collection payload from Supabase `ssa_erp_store` by key if configured & schema ready.
 */
export async function fetchErpStoreFromSupabase<T>(storeKey: string): Promise<T | null> {
  if (!supabase || !isRemoteSchemaReady) return null;
  try {
    const { data, error, status } = await supabase
      .from('ssa_erp_store')
      .select('payload')
      .eq('store_key', storeKey)
      .maybeSingle();

    if (error || (typeof status === 'number' && status >= 400) || !data) return null;
    return data.payload as T;
  } catch {
    return null;
  }
}

/**
 * Persists a collection payload to localStorage immediately, and if Supabase is connected
 * and schema tables exist, upserts to both `ssa_erp_store` and its mapped relational table.
 */
export async function syncErpStoreToSupabase<T>(storeKey: string, payload: T): Promise<void> {
  try {
    localStorage.setItem(storeKey, JSON.stringify(payload));
  } catch {
    // ignore localStorage quota errors
  }

  if (!supabase || !isRemoteSchemaReady) return;

  const nowIso = new Date().toISOString();
  try {
    const { error } = await supabase.from('ssa_erp_store').upsert(
      {
        store_key: storeKey,
        payload,
        updated_at: nowIso,
      },
      { onConflict: 'store_key' }
    );
    if (error) return;

    const mappedTables = mapPayloadsForStoreKey(storeKey, payload, nowIso);
    for (const mapped of mappedTables) {
      if (mapped.rows.length > 0) {
        await supabase
          .from(mapped.tableName)
          .upsert(mapped.rows, { onConflict: 'id' });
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
