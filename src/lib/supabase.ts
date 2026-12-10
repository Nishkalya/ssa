import { createClient, SupabaseClient } from '@supabase/supabase-js';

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

/**
 * Fetches a collection payload from Supabase `ssa_erp_store` by key if configured.
 */
export async function fetchErpStoreFromSupabase<T>(storeKey: string): Promise<T | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('ssa_erp_store')
      .select('payload')
      .eq('store_key', storeKey)
      .maybeSingle();

    if (error || !data) return null;
    return data.payload as T;
  } catch {
    return null;
  }
}

/**
 * Upserts a collection payload to Supabase `ssa_erp_store` and localStorage.
 */
export async function syncErpStoreToSupabase<T>(storeKey: string, payload: T): Promise<void> {
  try {
    localStorage.setItem(storeKey, JSON.stringify(payload));
  } catch {
    // ignore localStorage quota errors
  }

  if (!supabase) return;
  try {
    await supabase.from('ssa_erp_store').upsert(
      {
        store_key: storeKey,
        payload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'store_key' }
    );
  } catch {
    // ignore transient network errors
  }
}
