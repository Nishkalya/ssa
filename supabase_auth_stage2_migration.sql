-- ============================================================================
-- Shobhit Sales Agencies ERP — Stage 2: Supabase Auth User Linking (Additive)
--
-- IMPORTANT (Stage 2 scope):
--   * Strictly additive and idempotent. Safe to re-run.
--   * Does NOT enable or tighten RLS policies yet (reserved for Stage 3).
--   * Does NOT revoke anon access yet (reserved for Stage 4).
--   * Does NOT modify, delete, or overwrite any existing ERP data or permissions.
--   * Does NOT touch Tally, Cloudflare, SMTP, or app settings.
-- ============================================================================

-- 1. Add optional nullable Auth-link columns to public.ssa_erp_users
ALTER TABLE public.ssa_erp_users
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS auth_email TEXT,
  ADD COLUMN IF NOT EXISTS auth_linked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_ssa_erp_users_auth_user_id
  ON public.ssa_erp_users (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

-- 2. Create protected profile mapping table (RLS intentionally NOT enabled yet in Stage 2)
CREATE TABLE IF NOT EXISTS public.erp_user_profiles (
  auth_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  erp_user_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT,
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_erp_user_profiles_erp_user_id
  ON public.erp_user_profiles (erp_user_id);

-- Keep grants aligned with Stage 2 ("do not enable RLS or remove anon access yet")
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.erp_user_profiles TO anon, authenticated;

-- ============================================================================
-- ROLLBACK (Run ONLY if you need to undo this Stage 2 SQL migration)
-- ============================================================================
-- DROP TABLE IF EXISTS public.erp_user_profiles;
-- DROP INDEX IF EXISTS idx_ssa_erp_users_auth_user_id;
-- ALTER TABLE public.ssa_erp_users
--   DROP COLUMN IF EXISTS auth_linked_at,
--   DROP COLUMN IF EXISTS auth_email,
--   DROP COLUMN IF EXISTS auth_user_id;
