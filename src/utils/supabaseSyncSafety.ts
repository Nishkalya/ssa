/**
 * Pure safety helpers that prevent empty initial states, hydration updates,
 * or stale tabs from overwriting or deleting records in Supabase.
 */

export interface CollectionDiff<T> {
  removedIds: string[];
  changedRecords: T[];
  shouldUpsert: boolean;
  shouldDelete: boolean;
  nextRecords: T[];
}

/**
 * Computes the safe, explicit row-level database action when a user mutates a collection.
 * - Never triggers a write when nothing changed or when both prev and next are empty.
 * - `removedIds` contains ONLY IDs explicitly present in `prevRecords` and removed in `nextRecords`
 *   (never bulk-deletes unknown remote rows).
 * - `changedRecords` contains ONLY newly added or modified records so relational upserts
 *   touch ONLY the affected row(s) rather than rewriting the entire table.
 */
export function computeExplicitCollectionDiff<T extends Record<string, any>>(
  prevRecords: T[],
  nextRecords: T[]
): CollectionDiff<T> {
  const prevById = new Map<string, string>();
  for (const prev of prevRecords) {
    if (prev && typeof prev.id === 'string' && prev.id.trim()) {
      prevById.set(prev.id, JSON.stringify(prev));
    }
  }

  const nextIds = new Set<string>();
  const changedRecords: T[] = [];

  for (const item of nextRecords) {
    if (item && typeof item.id === 'string' && item.id.trim()) {
      nextIds.add(item.id);
      const prevSerialized = prevById.get(item.id);
      const nextSerialized = JSON.stringify(item);
      if (prevSerialized === undefined || prevSerialized !== nextSerialized) {
        changedRecords.push(item);
      }
    } else if (item !== undefined && item !== null) {
      changedRecords.push(item);
    }
  }

  const removedIds: string[] = [];
  for (const prev of prevRecords) {
    if (prev && typeof prev.id === 'string' && prev.id.trim() && !nextIds.has(prev.id)) {
      removedIds.push(prev.id);
    }
  }

  return {
    removedIds,
    changedRecords,
    shouldDelete: removedIds.length > 0,
    shouldUpsert: changedRecords.length > 0,
    nextRecords,
  };
}

/**
 * Guard that prevents accidental empty-array overwrites of Supabase snapshots or tables.
 * Only allows syncing an empty array when explicitly authorized by a user-initiated deletion.
 */
export function isSafeSupabaseUpsertPayload(
  payload: unknown,
  allowEmptySnapshot = false
): boolean {
  if (payload === null || payload === undefined) return false;
  if (Array.isArray(payload)) {
    return payload.length > 0 || allowEmptySnapshot;
  }
  return true;
}

/**
 * Merges freshly fetched remote Supabase records with current local records during hydration.
 * - Remote records are the primary source of truth.
 * - If the user created a brand-new record locally before hydration finished,
 *   `localPendingIds` ensures it is preserved alongside all remote records instead of lost or wiping remote.
 */
export function mergeRemoteWithLocalHydration<T extends Record<string, any>>(
  remoteRecords: T[],
  localRecords: T[],
  localPendingIds: ReadonlySet<string> = new Set()
): T[] {
  if (remoteRecords.length === 0) {
    return localRecords.length > 0 ? [...localRecords] : [];
  }

  const remoteIds = new Set<string>();
  for (const rec of remoteRecords) {
    if (rec && typeof rec.id === 'string' && rec.id) {
      remoteIds.add(rec.id);
    }
  }

  const extras: T[] = [];
  if (localPendingIds.size > 0) {
    for (const local of localRecords) {
      const id = local && typeof local.id === 'string' ? local.id : '';
      if (id && localPendingIds.has(id) && !remoteIds.has(id)) {
        extras.push(local);
      }
    }
  }

  return [...extras, ...remoteRecords];
}

export const TASK_CHILD_STORE_KEYS = new Set<string>([
  'ssa_task_comments',
  'ssa_task_attachments',
  'ssa_task_activity_logs',
  'ssa_task_notifications',
]);

/**
 * Returns true when `storeKey` belongs to a child table referencing `public.tasks(id)`.
 * Parent `ssa_tasks` writes must complete before these child upserts execute.
 */
export function isTaskChildStoreKey(storeKey: string): boolean {
  return TASK_CHILD_STORE_KEYS.has(storeKey);
}

/**
 * Detects Postgres / PostgREST Row-Level Security (RLS) policy violations (code 42501).
 */
export function isRlsPolicyError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42501') return true;
  return /row-level security policy/i.test(error.message || '');
}

/**
 * Returns a clear, actionable troubleshooting hint when a remote table rejects an upsert via RLS.
 */
export function formatRlsSyncHint(tableName: string): string {
  return `${tableName} blocked by Supabase RLS policy (data saved locally & in JSON snapshot). Run the updated supabase_schema.sql policy fix in your Supabase SQL Editor to clear this error.`;
}
