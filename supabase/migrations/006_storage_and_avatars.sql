-- ============================================================
-- Migration 006: Storage buckets for school assets + RLS
-- Run this in Supabase SQL Editor (Dashboard > SQL Editor)
-- ============================================================

-- 1. Create storage buckets (via Supabase storage API)
-- NOTE: You MUST also create these buckets manually in Supabase Dashboard:
--   Dashboard > Storage > New bucket:
--     Name: "school-assets"   (Public: YES)
--     Name: "user-avatars"    (Public: YES)
--   Then come back and run the RLS policies below.
-- ============================================================

-- 2. Add avatar_url columns to users, students tables
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;

-- 3. Storage RLS: school-assets bucket (school logo)
-- Authenticated users can upload to their school's folder
CREATE POLICY "School admins can upload school assets"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'school-assets'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can read school assets"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'school-assets');

CREATE POLICY "School admins can update school assets"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'school-assets'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

CREATE POLICY "School admins can delete school assets"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'school-assets'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

-- 4. Storage RLS: user-avatars bucket (student/teacher/parent photos)
CREATE POLICY "Users can upload their own avatars"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can read avatars"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (bucket_id = 'user-avatars');

CREATE POLICY "Users can update avatars in their school"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

CREATE POLICY "Users can delete avatars in their school"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (storage.foldername(name))[1] IN (
      SELECT school_id::text FROM public.users WHERE id = auth.uid()
    )
  );

-- ============================================================
-- MANUAL STEPS IN SUPABASE DASHBOARD:
-- 1. Go to Storage > Create bucket "school-assets" (Public ON)
-- 2. Go to Storage > Create bucket "user-avatars" (Public ON)
-- 3. Run this SQL in the SQL Editor
-- 4. The app will handle uploads via /api/school/profile (logo)
--    and direct Supabase storage client calls for avatars.
-- ============================================================
