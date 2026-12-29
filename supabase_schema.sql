-- Supabase SQL Schema for Shobhit Sales Agencies ERP
-- Run this script in your Supabase SQL Editor to create all persistence & relational tables.

-- 1. Key-value JSONB snapshot store (for fast workspace hydration)
CREATE TABLE IF NOT EXISTS public.ssa_erp_store (
  store_key TEXT PRIMARY KEY,
  payload JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Master Creation Directory (Items, Party, UoM, Category)
CREATE TABLE IF NOT EXISTS public.ssa_master_records (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  sub_text TEXT,
  type TEXT NOT NULL,
  type_label TEXT NOT NULL,
  last_updated TEXT NOT NULL DEFAULT 'Today',
  status TEXT NOT NULL DEFAULT 'Active',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Inventory / Items Catalog
CREATE TABLE IF NOT EXISTS public.ssa_items (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  uom TEXT NOT NULL DEFAULT 'ROLL',
  last_updated TEXT NOT NULL DEFAULT 'Today',
  status TEXT NOT NULL DEFAULT 'Active',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Party Directory (Vendors & Customers)
CREATE TABLE IF NOT EXISTS public.ssa_parties (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  party_type TEXT NOT NULL DEFAULT 'Vendor',
  gst_number TEXT,
  phone_number TEXT,
  address TEXT,
  last_updated TEXT NOT NULL DEFAULT 'Today',
  status TEXT NOT NULL DEFAULT 'Active',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Purchase Orders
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

-- 6. Goods Receiving Notes (Purchase Receiving / GRNs)
CREATE TABLE IF NOT EXISTS public.ssa_grn_records (
  id TEXT PRIMARY KEY,
  rcv_number TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'Warehouse',
  vendor_name TEXT NOT NULL,
  receiving_date TEXT NOT NULL,
  challan_no TEXT,
  delivery_person_name TEXT,
  delivery_person_details TEXT,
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
  receiving_photo_url TEXT,
  receiving_photo_uploaded_at TIMESTAMPTZ,
  receiving_photo_uploaded_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure existing GRN deployments get delivery person and receiving photo columns without data loss
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_name TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_details TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_url TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_at TIMESTAMPTZ;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_by TEXT;

-- 6b. Goods Receiving Photos (Mandatory Warehouse Arrival Photos linked to GRN)
CREATE TABLE IF NOT EXISTS public.ssa_receiving_photos (
  id TEXT PRIMARY KEY,
  receiving_id TEXT NOT NULL REFERENCES public.ssa_grn_records(id) ON DELETE CASCADE,
  rcv_number TEXT NOT NULL,
  photo_url TEXT NOT NULL,
  storage_path TEXT,
  file_name TEXT NOT NULL DEFAULT 'receiving-photo.jpg',
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  file_size INTEGER NOT NULL DEFAULT 0,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_by TEXT NOT NULL DEFAULT 'Operator',
  uploaded_by_role TEXT
);

CREATE INDEX IF NOT EXISTS idx_ssa_receiving_photos_receiving_id
  ON public.ssa_receiving_photos(receiving_id);

-- 7. Vendor Purchase Bills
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

-- 8. ERP Users & Role Permissions
CREATE TABLE IF NOT EXISTS public.ssa_erp_users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'Staff',
  status TEXT NOT NULL DEFAULT 'Active',
  is_current_user BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure existing deployments get the dedicated password_hash column without losing rows
ALTER TABLE public.ssa_erp_users ADD COLUMN IF NOT EXISTS password_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_ssa_erp_users_user_id ON public.ssa_erp_users (LOWER(user_id));

-- 9. Sale Orders (Direct Warehouse & Auto-Linked Party-to-Party)
CREATE TABLE IF NOT EXISTS public.sale_orders (
  id TEXT PRIMARY KEY,
  so_number TEXT NOT NULL,
  order_date TEXT NOT NULL,
  customer_id TEXT,
  customer_name TEXT NOT NULL,
  delivery_address TEXT NOT NULL DEFAULT '',
  order_type TEXT NOT NULL DEFAULT 'Direct',
  status TEXT NOT NULL DEFAULT 'Pending Dispatch',
  subtotal NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_gst NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
  affects_warehouse_stock BOOLEAN NOT NULL DEFAULT TRUE,
  linked_grn_id TEXT,
  linked_grn_number TEXT,
  linked_po_numbers JSONB NOT NULL DEFAULT '[]'::jsonb,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_updated TEXT NOT NULL DEFAULT 'Today'
);

-- 10. Sale Order Line Items
CREATE TABLE IF NOT EXISTS public.sale_order_items (
  id TEXT PRIMARY KEY,
  sale_order_id TEXT NOT NULL REFERENCES public.sale_orders(id) ON DELETE CASCADE,
  item_id TEXT,
  item_code TEXT NOT NULL,
  item_name TEXT NOT NULL,
  item_size TEXT NOT NULL DEFAULT '',
  uom TEXT NOT NULL DEFAULT 'ROLL',
  qty NUMERIC(12, 2) NOT NULL DEFAULT 0,
  rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  gst_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Payment & Receipt Transactions (Accounts Payable & Accounts Receivable)
CREATE TABLE IF NOT EXISTS public.ssa_payment_transactions (
  id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  doc_number TEXT NOT NULL,
  entry_type TEXT NOT NULL DEFAULT 'Vendor',
  party_name TEXT NOT NULL,
  payment_date TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_advance BOOLEAN NOT NULL DEFAULT FALSE,
  payment_mode TEXT NOT NULL DEFAULT 'UPI',
  reference_no TEXT,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Row Level Security and idempotent read/write policies for all ERP tables
ALTER TABLE public.ssa_erp_store ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_erp_store" ON public.ssa_erp_store;
CREATE POLICY "Allow public read/write on ssa_erp_store"
  ON public.ssa_erp_store FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_master_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_master_records" ON public.ssa_master_records;
CREATE POLICY "Allow public read/write on ssa_master_records"
  ON public.ssa_master_records FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_items" ON public.ssa_items;
CREATE POLICY "Allow public read/write on ssa_items"
  ON public.ssa_items FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_parties ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_parties" ON public.ssa_parties;
CREATE POLICY "Allow public read/write on ssa_parties"
  ON public.ssa_parties FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_purchase_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_purchase_orders" ON public.ssa_purchase_orders;
CREATE POLICY "Allow public read/write on ssa_purchase_orders"
  ON public.ssa_purchase_orders FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_grn_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_grn_records" ON public.ssa_grn_records;
CREATE POLICY "Allow public read/write on ssa_grn_records"
  ON public.ssa_grn_records FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_receiving_photos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_receiving_photos" ON public.ssa_receiving_photos;
CREATE POLICY "Allow public read/write on ssa_receiving_photos"
  ON public.ssa_receiving_photos FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_vendor_bills ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_vendor_bills" ON public.ssa_vendor_bills;
CREATE POLICY "Allow public read/write on ssa_vendor_bills"
  ON public.ssa_vendor_bills FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_erp_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_erp_users" ON public.ssa_erp_users;
CREATE POLICY "Allow public read/write on ssa_erp_users"
  ON public.ssa_erp_users FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.sale_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on sale_orders" ON public.sale_orders;
CREATE POLICY "Allow public read/write on sale_orders"
  ON public.sale_orders FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.sale_order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on sale_order_items" ON public.sale_order_items;
CREATE POLICY "Allow public read/write on sale_order_items"
  ON public.sale_order_items FOR ALL USING (true) WITH CHECK (true);

ALTER TABLE public.ssa_payment_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_payment_transactions" ON public.ssa_payment_transactions;
CREATE POLICY "Allow public read/write on ssa_payment_transactions"
  ON public.ssa_payment_transactions FOR ALL USING (true) WITH CHECK (true);

-- 12. Task Management: Tasks
CREATE TABLE IF NOT EXISTS public.tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Pending',
  assigned_employee_id TEXT NOT NULL REFERENCES public.ssa_erp_users(id) ON DELETE RESTRICT,
  assigned_employee_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Operations',
  created_by_id TEXT NOT NULL REFERENCES public.ssa_erp_users(id) ON DELETE RESTRICT,
  created_by_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Task Management: Chronological Comments
CREATE TABLE IF NOT EXISTS public.task_comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES public.ssa_erp_users(id) ON DELETE RESTRICT,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'Staff',
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Task Management: Attachments
CREATE TABLE IF NOT EXISTS public.task_attachments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  data_url TEXT NOT NULL,
  uploaded_by_id TEXT NOT NULL REFERENCES public.ssa_erp_users(id) ON DELETE RESTRICT,
  uploaded_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Task Management: Immutable Activity Audit Logs
CREATE TABLE IF NOT EXISTS public.task_activity_logs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Task Management: Deduplicated Notifications
CREATE TABLE IF NOT EXISTS public.task_notifications (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  recipient_user_id TEXT NOT NULL REFERENCES public.ssa_erp_users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  dedupe_key TEXT NOT NULL UNIQUE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast filtering and chronological queries
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON public.tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_employee ON public.tasks(assigned_employee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status_priority ON public.tasks(status, priority);
CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON public.task_comments(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_attachments_task_id ON public.task_attachments(task_id);
CREATE INDEX IF NOT EXISTS idx_task_activity_logs_task_id ON public.task_activity_logs(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_notifications_recipient ON public.task_notifications(recipient_user_id, is_read);

-- Role-aware access helper (Admin accesses all tasks; Employees access only assigned/created tasks)
CREATE OR REPLACE FUNCTION public.ssa_can_access_task(p_assigned_employee_id TEXT, p_created_by_id TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT
    CASE
      WHEN auth.uid() IS NULL THEN TRUE
      WHEN EXISTS (
        SELECT 1 FROM public.ssa_erp_users u
        WHERE (u.id = auth.uid()::text OR u.user_id = (auth.jwt() ->> 'email'))
          AND u.role = 'Admin'
          AND u.status = 'Active'
      ) THEN TRUE
      ELSE (
        p_assigned_employee_id = auth.uid()::text
        OR p_created_by_id = auth.uid()::text
        OR EXISTS (
          SELECT 1 FROM public.ssa_erp_users u
          WHERE u.user_id = (auth.jwt() ->> 'email')
            AND u.status = 'Active'
            AND (u.id = p_assigned_employee_id OR u.id = p_created_by_id)
        )
      )
    END;
$$;

-- RLS Policies for Task Management tables
-- Consistent with the other ERP tables above (this app authenticates via ssa_erp_users
-- rather than Supabase Auth JWTs, so auth.uid() may be null or unrelated to ssa_erp_users.id).
-- Note: task access permissions are enforced inside the ERP application layer.
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authorized task access on tasks" ON public.tasks;
DROP POLICY IF EXISTS "Allow public read/write on tasks" ON public.tasks;
CREATE POLICY "Allow public read/write on tasks"
  ON public.tasks FOR ALL
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authorized task comment access" ON public.task_comments;
DROP POLICY IF EXISTS "Allow public read/write on task_comments" ON public.task_comments;
CREATE POLICY "Allow public read/write on task_comments"
  ON public.task_comments FOR ALL
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authorized task attachment access" ON public.task_attachments;
DROP POLICY IF EXISTS "Allow public read/write on task_attachments" ON public.task_attachments;
CREATE POLICY "Allow public read/write on task_attachments"
  ON public.task_attachments FOR ALL
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.task_activity_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authorized task activity read" ON public.task_activity_logs;
DROP POLICY IF EXISTS "Authorized task activity insert" ON public.task_activity_logs;
DROP POLICY IF EXISTS "Allow public read/write on task_activity_logs" ON public.task_activity_logs;
CREATE POLICY "Allow public read/write on task_activity_logs"
  ON public.task_activity_logs FOR ALL
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.task_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authorized task notifications access" ON public.task_notifications;
DROP POLICY IF EXISTS "Allow public read/write on task_notifications" ON public.task_notifications;
CREATE POLICY "Allow public read/write on task_notifications"
  ON public.task_notifications FOR ALL
  USING (true)
  WITH CHECK (true);

-- Explicit PostgREST role grants so anon & authenticated clients can read/write permanently
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated;

-- Idempotent Supabase Storage bucket & policies for Warehouse Receiving photos
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'receiving-photos',
      'receiving-photos',
      true,
      10485760,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE
    SET
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'objects'
  ) THEN
    DROP POLICY IF EXISTS "Allow public read on receiving-photos" ON storage.objects;
    CREATE POLICY "Allow public read on receiving-photos"
      ON storage.objects FOR SELECT
      USING (bucket_id = 'receiving-photos');

    DROP POLICY IF EXISTS "Allow public insert on receiving-photos" ON storage.objects;
    CREATE POLICY "Allow public insert on receiving-photos"
      ON storage.objects FOR INSERT
      WITH CHECK (bucket_id = 'receiving-photos');

    DROP POLICY IF EXISTS "Allow public update on receiving-photos" ON storage.objects;
    CREATE POLICY "Allow public update on receiving-photos"
      ON storage.objects FOR UPDATE
      USING (bucket_id = 'receiving-photos')
      WITH CHECK (bucket_id = 'receiving-photos');

    DROP POLICY IF EXISTS "Allow public delete on receiving-photos" ON storage.objects;
    CREATE POLICY "Allow public delete on receiving-photos"
      ON storage.objects FOR DELETE
      USING (bucket_id = 'receiving-photos');
  END IF;
END $$;

-- Automatic idempotent RPC so the ERP client/server can ensure receiving photo schema & bucket exist
CREATE OR REPLACE FUNCTION public.ensure_receiving_photos_schema()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_name TEXT;
  ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_details TEXT;
  ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_url TEXT;
  ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_at TIMESTAMPTZ;
  ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_by TEXT;

  CREATE TABLE IF NOT EXISTS public.ssa_receiving_photos (
    id TEXT PRIMARY KEY,
    receiving_id TEXT NOT NULL REFERENCES public.ssa_grn_records(id) ON DELETE CASCADE,
    rcv_number TEXT NOT NULL,
    photo_url TEXT NOT NULL,
    storage_path TEXT,
    file_name TEXT NOT NULL DEFAULT 'receiving-photo.jpg',
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    file_size INTEGER NOT NULL DEFAULT 0,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    uploaded_by TEXT NOT NULL DEFAULT 'Operator',
    uploaded_by_role TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_ssa_receiving_photos_receiving_id
    ON public.ssa_receiving_photos(receiving_id);

  ALTER TABLE public.ssa_receiving_photos ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Allow public read/write on ssa_receiving_photos" ON public.ssa_receiving_photos;
  CREATE POLICY "Allow public read/write on ssa_receiving_photos"
    ON public.ssa_receiving_photos FOR ALL USING (true) WITH CHECK (true);

  GRANT SELECT, INSERT, UPDATE, DELETE ON public.ssa_receiving_photos TO anon, authenticated;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'storage' AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'receiving-photos',
      'receiving-photos',
      true,
      10485760,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('ok', true, 'table', 'ssa_receiving_photos', 'bucket', 'receiving-photos');
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_receiving_photos_schema() TO anon, authenticated;

-- Sync Shobhit Enterprises TallyPrime Server (103.49.124.156:9472) & Gateway (103.49.124.155:20210) profile in Supabase
INSERT INTO public.ssa_erp_store (store_key, payload, updated_at)
VALUES (
  'ssa_cloud_erp_config',
  '{
    "connected": false,
    "providerName": "Shobhit TallyCloud",
    "endpointUrl": "https://shobhit.tallycloud.in",
    "tallyCompanyName": "Shobhit Enterprises",
    "tallyEndpointUrl": "http://103.49.124.156:9472",
    "serverName": "WIN-1RM12NA6Q6E",
    "serverIp": "103.49.124.156",
    "odbcPort": 9472,
    "gatewayAddress": "103.49.124.155:20210",
    "dataPath": "D:\\clients\\ShobhitEnterprises\\FileManager\\Data",
    "routingMode": "server-proxy",
    "syncSource": "tally-xml-9000",
    "lastError": null,
    "lastDiagnosticCode": null
  }'::jsonb,
  NOW()
)
ON CONFLICT (store_key) DO UPDATE
SET
  payload = public.ssa_erp_store.payload || jsonb_build_object(
    'tallyEndpointUrl', 'http://103.49.124.156:9472',
    'serverIp', '103.49.124.156',
    'odbcPort', 9472,
    'gatewayAddress', '103.49.124.155:20210',
    'serverName', 'WIN-1RM12NA6Q6E',
    'endpointUrl', 'https://shobhit.tallycloud.in',
    'tallyCompanyName', 'Shobhit Enterprises',
    'routingMode', 'server-proxy'
  ),
  updated_at = NOW();



