import { supabase, isSupabaseConfigured } from './supabase';
import { ERPUser } from '../types/erp';
import { mapSupabaseAuthErrorMessage, normalizeAuthEmail } from '../utils/supabaseAuth';

export interface SupabaseAuthSignInResult {
  ok: boolean;
  authUserId?: string;
  email?: string;
  error?: string;
}

export interface SupabaseAuthSignUpResult {
  ok: boolean;
  authUserId?: string;
  email?: string;
  needsEmailConfirmation?: boolean;
  error?: string;
}

export interface SupabaseActiveUser {
  authUserId: string;
  email: string;
}

export async function signInWithSupabasePassword(
  email: string,
  password: string
): Promise<SupabaseAuthSignInResult> {
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, error: 'Supabase is not configured in this environment.' };
  }
  const cleanEmail = normalizeAuthEmail(email);
  if (!cleanEmail || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data?.user) {
      return {
        ok: false,
        error: mapSupabaseAuthErrorMessage(error?.message),
      };
    }
    return {
      ok: true,
      authUserId: data.user.id,
      email: data.user.email || cleanEmail,
    };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseAuthErrorMessage(err instanceof Error ? err.message : undefined),
    };
  }
}

export async function signUpSupabaseAuthUser(
  email: string,
  password: string,
  erpUser: Pick<ERPUser, 'id' | 'userId' | 'name' | 'role'>
): Promise<SupabaseAuthSignUpResult> {
  if (!supabase || !isSupabaseConfigured) {
    return { ok: false, error: 'Supabase is not configured in this environment.' };
  }
  const cleanEmail = normalizeAuthEmail(email);
  if (!cleanEmail || !password) {
    return { ok: false, error: 'Email and password are required.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Supabase Auth passwords must be at least 6 characters.' };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          erp_user_id: erpUser.id,
          username: erpUser.userId,
          full_name: erpUser.name,
          role: erpUser.role,
        },
      },
    });
    if (error) {
      return { ok: false, error: mapSupabaseAuthErrorMessage(error.message) };
    }
    const authUser = data?.user;
    if (!authUser) {
      return { ok: false, error: 'Supabase Auth did not return a user record.' };
    }
    return {
      ok: true,
      authUserId: authUser.id,
      email: authUser.email || cleanEmail,
      needsEmailConfirmation: !data.session,
    };
  } catch (err) {
    return {
      ok: false,
      error: mapSupabaseAuthErrorMessage(err instanceof Error ? err.message : undefined),
    };
  }
}

export async function getActiveSupabaseAuthUser(): Promise<SupabaseActiveUser | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.user) return null;
    return {
      authUserId: data.session.user.id,
      email: data.session.user.email || '',
    };
  } catch {
    return null;
  }
}

export async function signOutSupabaseAuth(): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    await supabase.auth.signOut();
  } catch {
    // Non-blocking sign-out fallback
  }
}

/**
 * Best-effort write into public.erp_user_profiles (created by supabase_auth_stage2_migration.sql).
 * Silently skips if the migration has not been run yet so existing ERP flows never break.
 */
export async function upsertErpUserProfileBestEffort(params: {
  authUserId: string;
  erpUserId: string;
  userId: string;
  role: string;
  email: string;
}): Promise<{ synced: boolean; warning?: string }> {
  if (!supabase || !isSupabaseConfigured) {
    return { synced: false };
  }
  try {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('erp_user_profiles').upsert(
      {
        auth_user_id: params.authUserId,
        erp_user_id: params.erpUserId,
        user_id: params.userId,
        role: params.role,
        email: normalizeAuthEmail(params.email),
        linked_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'auth_user_id' }
    );
    if (error) {
      if (error.code === '42P01' || /erp_user_profiles|schema cache|relation/i.test(error.message)) {
        return {
          synced: false,
          warning: 'Saved link in ERP store. Run supabase_auth_stage2_migration.sql to also populate erp_user_profiles.',
        };
      }
      return { synced: false, warning: error.message };
    }
    return { synced: true };
  } catch {
    return { synced: false };
  }
}

export async function deleteErpUserProfileBestEffort(erpUserId: string): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  try {
    await supabase.from('erp_user_profiles').delete().eq('erp_user_id', erpUserId);
  } catch {
    // Non-blocking rollback helper
  }
}
