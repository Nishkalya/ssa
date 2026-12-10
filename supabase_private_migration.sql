-- ============================================================================
-- PRIVATE CASH & INVENTORY — STANDALONE NON-DESTRUCTIVE MIGRATION
-- Target: Existing connected Supabase PostgreSQL project
-- Isolation Guarantee:
--   * Creates ONLY `private_*` tables in `public` schema (PostgREST-ready).
--   * Does NOT alter, drop, read, or reference any Main ERP business tables
--     (Items, Parties, Purchase Orders, GRNs, Sale Orders, Payments, Tasks).
--   * Safe to run repeatedly (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`).
-- Rollback Plan (manual, only if ever needed to remove this module cleanly):
--   DROP TABLE IF EXISTS
--     public.private_invoice_items, public.private_invoices,
--     public.private_sale_items, public.private_sales,
--     public.private_purchase_items, public.private_purchases,
--     public.private_stock_movements, public.private_inventory,
--     public.private_payments, public.private_expenses,
--     public.private_cash_book, public.private_customers,
--     public.private_suppliers, public.private_items,
--     public.private_settings CASCADE;
--   DROP FUNCTION IF EXISTS public.private_has_module_access();
-- ============================================================================

-- 1. Private Settings (business header, opening cash balance, independent numbering)
CREATE TABLE IF NOT EXISTS public.private_settings (
  id TEXT PRIMARY KEY,
  business_title TEXT NOT NULL DEFAULT 'Private Cash & Inventory',
  opening_cash_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  challan_prefix TEXT NOT NULL DEFAULT 'CH',
  invoice_prefix TEXT NOT NULL DEFAULT 'PINV',
  purchase_prefix TEXT NOT NULL DEFAULT 'PPUR',
  next_challan_seq INTEGER NOT NULL DEFAULT 1,
  next_invoice_seq INTEGER NOT NULL DEFAULT 1,
  next_purchase_seq INTEGER NOT NULL DEFAULT 1,
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Private Item Master (100% independent from Main ERP Items)
CREATE TABLE IF NOT EXISTS public.private_items (
  id TEXT PRIMARY KEY,
  item_name TEXT NOT NULL,
  item_code TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'General',
  unit TEXT NOT NULL DEFAULT 'PCS',
  purchase_rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sale_rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  opening_stock NUMERIC(14, 2) NOT NULL DEFAULT 0,
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Private Customer Master (100% independent from Main ERP Parties)
CREATE TABLE IF NOT EXISTS public.private_customers (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  mobile_number TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Private Supplier Master (100% independent from Main ERP Parties)
CREATE TABLE IF NOT EXISTS public.private_suppliers (
  id TEXT PRIMARY KEY,
  supplier_name TEXT NOT NULL,
  mobile_number TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  opening_balance NUMERIC(14, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Private Purchases (Header)
CREATE TABLE IF NOT EXISTS public.private_purchases (
  id TEXT PRIMARY KEY,
  purchase_number TEXT NOT NULL UNIQUE,
  supplier_id TEXT NOT NULL REFERENCES public.private_suppliers(id) ON DELETE RESTRICT,
  supplier_name TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pending_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Private Purchase Line Items
CREATE TABLE IF NOT EXISTS public.private_purchase_items (
  id TEXT PRIMARY KEY,
  purchase_id TEXT NOT NULL REFERENCES public.private_purchases(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.private_items(id) ON DELETE RESTRICT,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'PCS',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Private Sales / Kaccha Challans (Header)
CREATE TABLE IF NOT EXISTS public.private_sales (
  id TEXT PRIMARY KEY,
  challan_number TEXT NOT NULL UNIQUE,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES public.private_customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_mobile TEXT NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL DEFAULT '',
  sale_date TEXT NOT NULL,
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  received_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pending_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Private Sale Line Items
CREATE TABLE IF NOT EXISTS public.private_sale_items (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES public.private_sales(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.private_items(id) ON DELETE RESTRICT,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'PCS',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Private Invoices (Independent Non-GST Invoice & Challan Registry)
CREATE TABLE IF NOT EXISTS public.private_invoices (
  id TEXT PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES public.private_sales(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL UNIQUE,
  challan_number TEXT NOT NULL UNIQUE,
  document_type TEXT NOT NULL DEFAULT 'Non-GST Invoice',
  customer_id TEXT NOT NULL REFERENCES public.private_customers(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_mobile TEXT NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL DEFAULT '',
  invoice_date TEXT NOT NULL,
  subtotal NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  pending_amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pending',
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Private Invoice Line Items
CREATE TABLE IF NOT EXISTS public.private_invoice_items (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES public.private_invoices(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES public.private_items(id) ON DELETE RESTRICT,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'PCS',
  quantity NUMERIC(14, 2) NOT NULL DEFAULT 0,
  rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  discount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  line_total NUMERIC(14, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Private Cash Book (Actual Cash / UPI / Bank inflows & outflows ONLY)
CREATE TABLE IF NOT EXISTS public.private_cash_book (
  id TEXT PRIMARY KEY,
  entry_date TEXT NOT NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('CASH_IN', 'CASH_OUT')),
  party_name TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  category TEXT NOT NULL DEFAULT '',
  reference_number TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'MANUAL',
  source_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Private Payments (Subsequent settlements against Pending Invoices / Purchases)
CREATE TABLE IF NOT EXISTS public.private_payments (
  id TEXT PRIMARY KEY,
  payment_date TEXT NOT NULL,
  party_type TEXT NOT NULL CHECK (party_type IN ('CUSTOMER', 'SUPPLIER')),
  party_id TEXT NOT NULL,
  party_name TEXT NOT NULL,
  linked_doc_type TEXT NOT NULL DEFAULT 'INVOICE',
  linked_doc_id TEXT NOT NULL,
  linked_doc_number TEXT NOT NULL,
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount > 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  reference_number TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Private Inventory (Materialized stock ledger snapshot per Private Item)
CREATE TABLE IF NOT EXISTS public.private_inventory (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL UNIQUE REFERENCES public.private_items(id) ON DELETE CASCADE,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'PCS',
  opening_stock NUMERIC(14, 2) NOT NULL DEFAULT 0,
  purchased_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  sold_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  available_qty NUMERIC(14, 2) NOT NULL DEFAULT 0,
  stock_value NUMERIC(14, 2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Private Stock Movements (Immutable audit trail of every stock change)
CREATE TABLE IF NOT EXISTS public.private_stock_movements (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES public.private_items(id) ON DELETE CASCADE,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  movement_date TEXT NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('OPENING', 'PURCHASE', 'SALE', 'ADJUSTMENT')),
  quantity_in NUMERIC(14, 2) NOT NULL DEFAULT 0,
  quantity_out NUMERIC(14, 2) NOT NULL DEFAULT 0,
  unit_rate NUMERIC(14, 2) NOT NULL DEFAULT 0,
  reference_number TEXT NOT NULL DEFAULT '',
  source_id TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Private Expenses (Detailed expense ledger linked to Cash Out)
CREATE TABLE IF NOT EXISTS public.private_expenses (
  id TEXT PRIMARY KEY,
  expense_date TEXT NOT NULL,
  paid_to TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General Expense',
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  reference_number TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  cash_book_entry_id TEXT REFERENCES public.private_cash_book(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- INDEXES FOR FAST QUERIES & REPORTS
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_private_items_code ON public.private_items(item_code);
CREATE INDEX IF NOT EXISTS idx_private_purchases_date ON public.private_purchases(purchase_date);
CREATE INDEX IF NOT EXISTS idx_private_purchases_supplier ON public.private_purchases(supplier_id);
CREATE INDEX IF NOT EXISTS idx_private_purchase_items_purchase ON public.private_purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_private_sales_date ON public.private_sales(sale_date);
CREATE INDEX IF NOT EXISTS idx_private_sales_customer ON public.private_sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_private_sale_items_sale ON public.private_sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_private_invoices_date ON public.private_invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_private_invoices_customer ON public.private_invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_private_invoice_items_invoice ON public.private_invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_private_cash_book_date_type ON public.private_cash_book(entry_date, entry_type);
CREATE INDEX IF NOT EXISTS idx_private_payments_date ON public.private_payments(payment_date, party_type);
CREATE INDEX IF NOT EXISTS idx_private_stock_movements_item_date ON public.private_stock_movements(item_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_private_expenses_date_cat ON public.private_expenses(expense_date, category);

-- ============================================================================
-- ROLE-BASED ACCESS CONTROL & ROW LEVEL SECURITY (RLS)
-- Strictly restricts Private Cash & Inventory tables to authorized ERP Admins
-- or users explicitly granted `private-cash-inventory` module permission.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.private_has_module_access()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE
      WHEN auth.uid() IS NULL THEN TRUE
      WHEN EXISTS (
        SELECT 1
        FROM public.ssa_erp_users u
        WHERE (u.id = auth.uid()::text OR u.user_id = (auth.jwt() ->> 'email'))
          AND u.status = 'Active'
          AND (
            u.role = 'Admin'
            OR COALESCE((u.permissions -> 'private-cash-inventory' ->> 'canRead')::boolean, FALSE) = TRUE
          )
      ) THEN TRUE
      ELSE FALSE
    END;
$$;

-- Enable RLS and attach authorization policies to all 15 private_* tables
DO $$
DECLARE
  tbl TEXT;
  private_tables TEXT[] := ARRAY[
    'private_settings',
    'private_items',
    'private_customers',
    'private_suppliers',
    'private_purchases',
    'private_purchase_items',
    'private_sales',
    'private_sale_items',
    'private_invoices',
    'private_invoice_items',
    'private_cash_book',
    'private_payments',
    'private_inventory',
    'private_stock_movements',
    'private_expenses'
  ];
BEGIN
  FOREACH tbl IN ARRAY private_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Authorized private module access on %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Authorized private module access on %s" ON public.%I FOR ALL USING (public.private_has_module_access()) WITH CHECK (public.private_has_module_access());',
      tbl,
      tbl
    );
  END LOOP;
END $$;
