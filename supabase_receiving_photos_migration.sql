-- Focused Idempotent Migration: Purchase Receiving Delivery Details & Photo Storage
-- Safe to run repeatedly on existing Supabase projects without losing data.

-- 1. Add delivery person & photo summary columns to existing GRN table
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_name TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS delivery_person_details TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_url TEXT;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_at TIMESTAMPTZ;
ALTER TABLE public.ssa_grn_records ADD COLUMN IF NOT EXISTS receiving_photo_uploaded_by TEXT;

-- 2. Create relational receiving photos table linked to ssa_grn_records(id)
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

-- 3. Enable Row Level Security & grants
ALTER TABLE public.ssa_receiving_photos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow public read/write on ssa_receiving_photos" ON public.ssa_receiving_photos;
CREATE POLICY "Allow public read/write on ssa_receiving_photos"
  ON public.ssa_receiving_photos FOR ALL USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ssa_receiving_photos TO anon, authenticated;

-- 4. Create public Storage bucket 'receiving-photos' and idempotent access policies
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

-- 5. Automatic schema/bucket bootstrap RPC callable from the ERP app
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
