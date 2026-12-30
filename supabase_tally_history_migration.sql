-- Tally History & Changes Schema Migration (Main + 2-Year Archive + Logs + Settings)
-- Safe idempotent migration for Supabase / PostgreSQL

CREATE TABLE IF NOT EXISTS public.tally_change_history (
  id TEXT PRIMARY KEY,
  guid TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  change_type TEXT NOT NULL CHECK (change_type IN ('NEW', 'EDIT', 'DELETE')),
  voucher_type TEXT NOT NULL,
  voucher_number TEXT NOT NULL,
  voucher_date DATE NOT NULL,
  party_name TEXT NOT NULL,
  alter_id BIGINT NOT NULL DEFAULT 0,
  changed_by TEXT,
  amount_before NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_after NUMERIC(14, 2) NOT NULL DEFAULT 0,
  amount_changed NUMERIC(14, 2) NOT NULL DEFAULT 0,
  short_summary TEXT NOT NULL DEFAULT '',
  is_high_risk BOOLEAN NOT NULL DEFAULT FALSE,
  high_risk_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  diffs JSONB NOT NULL DEFAULT '[]'::jsonb,
  stock_impact JSONB NOT NULL DEFAULT '[]'::jsonb,
  party_impact JSONB,
  old_snapshot JSONB,
  new_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tally_change_history_changed_at
  ON public.tally_change_history (changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_tally_change_history_guid
  ON public.tally_change_history (guid);
CREATE INDEX IF NOT EXISTS idx_tally_change_history_voucher_type
  ON public.tally_change_history (voucher_type);

-- Separate Archive Table for history older than 2 years
CREATE TABLE IF NOT EXISTS public.tally_change_history_archive (
  LIKE public.tally_change_history INCLUDING ALL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Latest known snapshot per GUID (only changed records stored)
CREATE TABLE IF NOT EXISTS public.tally_tracked_records (
  guid TEXT PRIMARY KEY,
  record_kind TEXT NOT NULL CHECK (record_kind IN ('voucher', 'party_master', 'stock_item_master')),
  alter_id BIGINT NOT NULL DEFAULT 0,
  snapshot JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Every Alter ID poll, GUID reconciliation, and archival run log
CREATE TABLE IF NOT EXISTS public.tally_sync_logs (
  id TEXT PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL,
  run_type TEXT NOT NULL CHECK (run_type IN ('alter-id-poll', 'guid-reconcile', 'archive')),
  status TEXT NOT NULL CHECK (status IN ('success', 'offline', 'error')),
  last_alter_id_before BIGINT NOT NULL DEFAULT 0,
  last_alter_id_after BIGINT NOT NULL DEFAULT 0,
  changes_detected INTEGER NOT NULL DEFAULT 0,
  new_count INTEGER NOT NULL DEFAULT 0,
  edit_count INTEGER NOT NULL DEFAULT 0,
  delete_count INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  error TEXT
);

-- Every email alert sent, queued, or failed
CREATE TABLE IF NOT EXISTS public.tally_email_queue_logs (
  id TEXT PRIMARY KEY,
  change_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  mode TEXT NOT NULL,
  recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  subject TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent', 'queued', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  last_error TEXT
);

-- Settings table (SMTP password stored AES-256-GCM encrypted by server)
CREATE TABLE IF NOT EXISTS public.tally_history_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  sync_interval_minutes INTEGER NOT NULL DEFAULT 3,
  reconcile_interval_minutes INTEGER NOT NULL DEFAULT 60,
  high_risk_amount_threshold NUMERIC(14, 2) NOT NULL DEFAULT 100000,
  high_risk_older_than_days INTEGER NOT NULL DEFAULT 30,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  email_mode TEXT NOT NULL DEFAULT 'per-change',
  digest_interval_minutes INTEGER NOT NULL DEFAULT 15,
  recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  erp_base_url TEXT NOT NULL DEFAULT '',
  smtp_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper function to move records older than 2 years to archive table
CREATE OR REPLACE FUNCTION public.archive_old_tally_history()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  moved_count INTEGER := 0;
BEGIN
  WITH moved AS (
    DELETE FROM public.tally_change_history
    WHERE changed_at < NOW() - INTERVAL '2 years'
    RETURNING *
  )
  INSERT INTO public.tally_change_history_archive
  SELECT m.*, NOW() FROM moved m
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS moved_count = ROW_COUNT;
  RETURN moved_count;
END;
$$;
