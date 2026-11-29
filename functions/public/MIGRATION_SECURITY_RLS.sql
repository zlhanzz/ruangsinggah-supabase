-- =========================================================================
-- MIGRATION DDL: PENGETATAN KEAMANAN RLS PRA-KOMERSIAL (COMPLAINTS & REPORTS)
-- =========================================================================
-- Jalankan skrip ini secara idempoten di Supabase Dashboard -> SQL Editor.
-- Tujuan: Menghapus kebijakan RLS permisif USING (true) / WITH CHECK (true)
-- pada tabel public.complaints dan public.property_reports.
-- =========================================================================

BEGIN;

-- Pastikan helper public.is_admin() tersedia & aman (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND (role = 'admin' OR is_admin = true)
  );
END;
$$;

-- ── 1. HARDENING RLS: public.complaints ───────────────────────────────────
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "complaints_select_policy" ON public.complaints;
DROP POLICY IF EXISTS "complaints_insert_policy" ON public.complaints;
DROP POLICY IF EXISTS "complaints_update_policy" ON public.complaints;
DROP POLICY IF EXISTS "complaints_delete_policy" ON public.complaints;
DROP POLICY IF EXISTS "complaints_select_all" ON public.complaints;
DROP POLICY IF EXISTS "complaints_insert_own" ON public.complaints;
DROP POLICY IF EXISTS "complaints_admin_all" ON public.complaints;

CREATE POLICY "complaints_select_policy"
  ON public.complaints FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = complaints.kost_id AND p.owner_uid = auth.uid()
    )
  );

CREATE POLICY "complaints_insert_policy"
  ON public.complaints FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);

CREATE POLICY "complaints_update_policy"
  ON public.complaints FOR UPDATE
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.properties p
      WHERE p.id = complaints.kost_id AND p.owner_uid = auth.uid()
    )
  );

CREATE POLICY "complaints_delete_policy"
  ON public.complaints FOR DELETE
  USING (public.is_admin());

-- ── 2. HARDENING RLS: public.property_reports ─────────────────────────────
ALTER TABLE public.property_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "property_reports_select_policy" ON public.property_reports;
DROP POLICY IF EXISTS "property_reports_insert_policy" ON public.property_reports;
DROP POLICY IF EXISTS "property_reports_update_policy" ON public.property_reports;
DROP POLICY IF EXISTS "property_reports_delete_policy" ON public.property_reports;

CREATE POLICY "property_reports_insert_policy"
  ON public.property_reports FOR INSERT
  WITH CHECK (reporter_id IS NULL OR auth.uid() = reporter_id);

CREATE POLICY "property_reports_select_policy"
  ON public.property_reports FOR SELECT
  USING (auth.uid() = reporter_id OR public.is_admin());

CREATE POLICY "property_reports_update_policy"
  ON public.property_reports FOR UPDATE
  USING (public.is_admin());

CREATE POLICY "property_reports_delete_policy"
  ON public.property_reports FOR DELETE
  USING (public.is_admin());

COMMIT;
