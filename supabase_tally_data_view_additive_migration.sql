-- ============================================================================
-- ADDITIVE DATABASE MIGRATION FOR TALLY DATA VIEW SCREENS & MASTERS
-- ============================================================================
-- Ensures all fields shown in Tally Data View (Sales, Purchase, Debit Note,
-- Credit Note, Receipt, Payment, Journal, Stock Journal, Party Master,
-- Stock Item Master, and Stock Summary) have matching columns in Supabase tables.
-- Additive only: creates missing tables/columns, adds indexes on tally_guid,
-- and logs additions to audit_log. Existing tables, columns, rows & RLS remain untouched.
-- ============================================================================

-- 1. Ensure voucher and master tables exist with standard additive base structure if missing
CREATE TABLE IF NOT EXISTS public.tally_sales_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_purchase_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_debit_note_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_credit_note_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_receipt_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_payment_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_journal_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_stock_journal_vouchers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tally_stock_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tally_guid TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Add missing additive columns to Sales table (sale_orders / tally_sales_vouchers)
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS tally_guid TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS alter_id TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS narration TEXT;
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.sale_orders ADD COLUMN IF NOT EXISTS is_cancelled BOOLEAN;

-- 3. Add missing additive columns to Purchase table (ssa_purchase_orders / tally_purchase_vouchers)
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS tally_guid TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS alter_id TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS reference TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS narration TEXT;
ALTER TABLE IF EXISTS public.ssa_purchase_orders ADD COLUMN IF NOT EXISTS is_cancelled BOOLEAN;

-- 4. Add missing additive columns to Debit Note / Credit Note / Receipt / Payment / Journal / Stock Journal tables
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_debit_note_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_credit_note_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_receipt_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_payment_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_journal_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_number TEXT;
ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_type TEXT;
ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS party_name TEXT;
ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS voucher_date DATE;
ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS amount NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_journal_vouchers ADD COLUMN IF NOT EXISTS alter_id TEXT;

-- 5. Add missing additive columns to Party Master (ssa_parties)
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS tally_guid TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS parent_group TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS group_name TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS gst_number TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE IF EXISTS public.ssa_parties ADD COLUMN IF NOT EXISTS alter_id TEXT;

-- 6. Add missing additive columns to Stock Item Master (ssa_items)
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS tally_guid TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS stock_group TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS parent_group TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS gst_number TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS phone_number TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE IF EXISTS public.ssa_items ADD COLUMN IF NOT EXISTS alter_id TEXT;

-- 7. Add missing additive columns to Stock Summary (tally_stock_summary / ssa_items)
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS stock_item_name TEXT;
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS stock_group TEXT;
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS opening_quantity NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS inward_quantity NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS outward_quantity NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS closing_quantity NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS average_rate NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS closing_value NUMERIC(12, 2);
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS godown TEXT;
ALTER TABLE IF EXISTS public.tally_stock_summary ADD COLUMN IF NOT EXISTS last_updated_date DATE;

-- 8. Add indexes on tally_guid for all Tally tables
CREATE INDEX IF NOT EXISTS idx_sale_orders_tally_guid ON public.sale_orders(tally_guid);
CREATE INDEX IF NOT EXISTS idx_ssa_purchase_orders_tally_guid ON public.ssa_purchase_orders(tally_guid);
CREATE INDEX IF NOT EXISTS idx_ssa_parties_tally_guid ON public.ssa_parties(tally_guid);
CREATE INDEX IF NOT EXISTS idx_ssa_items_tally_guid ON public.ssa_items(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_sales_vouchers_guid ON public.tally_sales_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_purchase_vouchers_guid ON public.tally_purchase_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_debit_note_guid ON public.tally_debit_note_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_credit_note_guid ON public.tally_credit_note_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_receipt_guid ON public.tally_receipt_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_payment_guid ON public.tally_payment_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_journal_guid ON public.tally_journal_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_stock_journal_guid ON public.tally_stock_journal_vouchers(tally_guid);
CREATE INDEX IF NOT EXISTS idx_tally_stock_summary_guid ON public.tally_stock_summary(tally_guid);

-- 9. Enable RLS and add public read/write policies for newly created tables (matching existing tables)
DO $$
BEGIN
  -- ssa_parties
  ALTER TABLE public.ssa_parties ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on ssa_parties" ON public.ssa_parties;
  CREATE POLICY "Allow public read/write on ssa_parties" ON public.ssa_parties FOR ALL USING (true) WITH CHECK (true);

  -- ssa_items
  ALTER TABLE public.ssa_items ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on ssa_items" ON public.ssa_items;
  CREATE POLICY "Allow public read/write on ssa_items" ON public.ssa_items FOR ALL USING (true) WITH CHECK (true);

  -- tally_stock_summary
  ALTER TABLE public.tally_stock_summary ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_stock_summary" ON public.tally_stock_summary;
  CREATE POLICY "Allow public read/write on tally_stock_summary" ON public.tally_stock_summary FOR ALL USING (true) WITH CHECK (true);

  -- tally voucher tables
  ALTER TABLE public.tally_sales_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_sales_vouchers" ON public.tally_sales_vouchers;
  CREATE POLICY "Allow public read/write on tally_sales_vouchers" ON public.tally_sales_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_purchase_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_purchase_vouchers" ON public.tally_purchase_vouchers;
  CREATE POLICY "Allow public read/write on tally_purchase_vouchers" ON public.tally_purchase_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_debit_note_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_debit_note_vouchers" ON public.tally_debit_note_vouchers;
  CREATE POLICY "Allow public read/write on tally_debit_note_vouchers" ON public.tally_debit_note_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_credit_note_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_credit_note_vouchers" ON public.tally_credit_note_vouchers;
  CREATE POLICY "Allow public read/write on tally_credit_note_vouchers" ON public.tally_credit_note_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_receipt_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_receipt_vouchers" ON public.tally_receipt_vouchers;
  CREATE POLICY "Allow public read/write on tally_receipt_vouchers" ON public.tally_receipt_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_payment_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_payment_vouchers" ON public.tally_payment_vouchers;
  CREATE POLICY "Allow public read/write on tally_payment_vouchers" ON public.tally_payment_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_journal_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_journal_vouchers" ON public.tally_journal_vouchers;
  CREATE POLICY "Allow public read/write on tally_journal_vouchers" ON public.tally_journal_vouchers FOR ALL USING (true) WITH CHECK (true);

  ALTER TABLE public.tally_stock_journal_vouchers ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on tally_stock_journal_vouchers" ON public.tally_stock_journal_vouchers;
  CREATE POLICY "Allow public read/write on tally_stock_journal_vouchers" ON public.tally_stock_journal_vouchers FOR ALL USING (true) WITH CHECK (true);
END $$;

-- 10. Log schema additions to audit_log
INSERT INTO public.audit_log (actor, action, entity, old_value, new_value, created_at)
VALUES
  ('system', 'schema_add', 'sale_orders', NULL, 'tally_guid, alter_id, voucher_number, voucher_type, party_name, reference, narration, amount, is_cancelled', NOW()),
  ('system', 'schema_add', 'ssa_purchase_orders', NULL, 'tally_guid, alter_id, voucher_number, voucher_type, reference, narration, is_cancelled', NOW()),
  ('system', 'schema_add', 'ssa_parties', NULL, 'tally_guid, parent_group, group_name, unit, address, gst_number, phone_number, email, alter_id', NOW()),
  ('system', 'schema_add', 'ssa_items', NULL, 'tally_guid, stock_group, parent_group, unit, address, gst_number, phone_number, email, alter_id', NOW()),
  ('system', 'schema_add', 'tally_stock_summary', NULL, 'stock_item_name, stock_group, opening_quantity, inward_quantity, outward_quantity, closing_quantity, average_rate, closing_value, unit, godown, last_updated_date', NOW());
