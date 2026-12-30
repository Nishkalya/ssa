-- ============================================================================
-- Shobhit Sales Agencies ERP — 4-Part Supabase Schema Migration
-- Tables: sales_orders, sales_order_items, sync_log, voucher_history,
--         voucher_history_archive, settings, audit_log, email_queue
-- Idempotent & safe to re-run.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. sales_orders (two-way ERP <-> Tally with shared unique order_number & tally_guid)
CREATE TABLE IF NOT EXISTS public.sales_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  origin TEXT NOT NULL CHECK (origin IN ('erp', 'tally')),
  tally_guid TEXT UNIQUE,
  party_id TEXT NOT NULL,
  party_tally_guid TEXT NOT NULL,
  party_name TEXT NOT NULL DEFAULT '',
  order_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pushed', 'synced', 'failed')),
  narration TEXT NOT NULL DEFAULT '',
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_orders_origin_status ON public.sales_orders (origin, status);
CREATE INDEX IF NOT EXISTS idx_sales_orders_date ON public.sales_orders (order_date DESC);

-- 2. sales_order_items
CREATE TABLE IF NOT EXISTS public.sales_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sales_order_id UUID NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  stock_item_id TEXT NOT NULL,
  stock_item_tally_guid TEXT NOT NULL DEFAULT '',
  stock_item_name TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'PCS',
  rate NUMERIC(14, 2) NOT NULL CHECK (rate > 0),
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0)
);

CREATE INDEX IF NOT EXISTS idx_sales_order_items_order_id ON public.sales_order_items (sales_order_id);

-- 3. sync_log (every ERP -> Tally and Tally -> ERP action)
CREATE TABLE IF NOT EXISTS public.sync_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  direction TEXT NOT NULL CHECK (direction IN ('erp_to_tally', 'tally_to_erp')),
  order_number TEXT NOT NULL,
  tally_guid TEXT,
  status TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sync_log_created_at ON public.sync_log (created_at DESC);

-- 4. voucher_history (changed records only, old & new JSON snapshots)
CREATE TABLE IF NOT EXISTS public.voucher_history (
  id TEXT PRIMARY KEY,
  guid TEXT,
  change_type TEXT NOT NULL CHECK (change_type IN ('NEW', 'EDIT', 'DELETE')),
  voucher_type TEXT NOT NULL,
  voucher_number TEXT NOT NULL,
  party_name TEXT NOT NULL,
  alter_id BIGINT NOT NULL DEFAULT 0,
  changed_by TEXT,
  old_snapshot JSONB,
  new_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_voucher_history_created_at ON public.voucher_history (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_voucher_history_alter_id ON public.voucher_history (alter_id DESC);

-- 5. voucher_history_archive (same columns as voucher_history)
CREATE TABLE IF NOT EXISTS public.voucher_history_archive (
  id TEXT PRIMARY KEY,
  guid TEXT,
  change_type TEXT NOT NULL CHECK (change_type IN ('NEW', 'EDIT', 'DELETE')),
  voucher_type TEXT NOT NULL,
  voucher_number TEXT NOT NULL,
  party_name TEXT NOT NULL,
  alter_id BIGINT NOT NULL DEFAULT 0,
  changed_by TEXT,
  old_snapshot JSONB,
  new_snapshot JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_voucher_history_archive_created_at
  ON public.voucher_history_archive (created_at DESC);

-- 6. settings (runtime key/value config, secrets stored encrypted by server)
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  is_secret BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. audit_log (every settings change, login, sync run, user role change, and email sent)
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON public.audit_log (created_at DESC);

-- 8. email_queue (immediate & digest email alerts with retry count & last_error)
CREATE TABLE IF NOT EXISTS public.email_queue (
  id TEXT PRIMARY KEY,
  recipients TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_queue_status ON public.email_queue (status, created_at DESC);

-- Retention archival helper (moves rows older than p_retention_years to voucher_history_archive)
CREATE OR REPLACE FUNCTION public.archive_voucher_history(p_retention_years INTEGER DEFAULT 2)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  moved_count INTEGER := 0;
BEGIN
  WITH moved AS (
    DELETE FROM public.voucher_history
    WHERE created_at < NOW() - make_interval(years => GREATEST(1, p_retention_years))
    RETURNING id, guid, change_type, voucher_type, voucher_number, party_name, alter_id, changed_by, old_snapshot, new_snapshot, created_at
  )
  INSERT INTO public.voucher_history_archive
    (id, guid, change_type, voucher_type, voucher_number, party_name, alter_id, changed_by, old_snapshot, new_snapshot, created_at)
  SELECT * FROM moved
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS moved_count = ROW_COUNT;
  RETURN moved_count;
END;
$$;
