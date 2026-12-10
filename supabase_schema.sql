-- Supabase SQL Schema for Shobhit Sales Agencies ERP
-- Run this script in your Supabase SQL Editor to create the persistence tables.

CREATE TABLE IF NOT EXISTS public.ssa_erp_store (
  store_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ssa_purchase_orders (
  id TEXT PRIMARY KEY,
  po_number TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  purchase_date TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_gst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Pending Approval',
  reconciled_grn_number TEXT,
  generated_bill_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_updated TEXT NOT NULL DEFAULT 'Today'
);

CREATE TABLE IF NOT EXISTS public.ssa_grn_records (
  id TEXT PRIMARY KEY,
  rcv_number TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'Warehouse',
  vendor_name TEXT NOT NULL,
  receiving_date TEXT NOT NULL,
  challan_no TEXT,
  remarks TEXT,
  linked_po_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_po_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_units_ordered NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_units_received NUMERIC(12, 2) NOT NULL DEFAULT 0,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_gst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  has_discrepancy BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'Pending Approval',
  generated_bill_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ssa_vendor_bills (
  id TEXT PRIMARY KEY,
  bill_number TEXT NOT NULL,
  grn_id TEXT NOT NULL,
  rcv_number TEXT NOT NULL,
  vendor_name TEXT NOT NULL,
  bill_date TEXT NOT NULL,
  linked_po_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_gst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Generated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ssa_erp_store ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public read/write on ssa_erp_store"
  ON public.ssa_erp_store
  FOR ALL
  USING (true)
  WITH CHECK (true);
