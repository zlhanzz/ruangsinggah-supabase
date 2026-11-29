-- =========================================================================
-- MIGRATION DDL: PENINGKATAN OPERASIONAL PAYOUT & TELEMETRI ERROR PRODUKSI
-- =========================================================================
-- Jalankan skrip ini secara idempoten di Supabase Dashboard -> SQL Editor.
-- Cakupan:
--   1. Audit columns, RLS, idempotency_key, & trigger one-way status transition
--      pada public.withdrawal_requests (Anti-Double-Payout).
--   2. Tabel baru public.client_error_logs + RLS untuk observabilitas error UI.
-- =========================================================================

BEGIN;

-- Pastikan helper public.is_admin() tersedia & aman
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

-- ── 1. HARDENING & AUDIT TRAIL: public.withdrawal_requests ────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'withdrawal_requests'
  ) THEN
    ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS transfer_reference TEXT;
    ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
    ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS processed_by UUID REFERENCES public.users(id);
    ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ;
    ALTER TABLE public.withdrawal_requests ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawal_requests_idempotency
  ON public.withdrawal_requests (agent_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_agent_status
  ON public.withdrawal_requests (agent_id, status, created_at DESC);

ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "withdrawal_select_own_or_admin" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "withdrawal_insert_own_pending" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "withdrawal_update_admin_only" ON public.withdrawal_requests;
DROP POLICY IF EXISTS "withdrawal_delete_admin_only" ON public.withdrawal_requests;

CREATE POLICY "withdrawal_select_own_or_admin"
  ON public.withdrawal_requests FOR SELECT
  USING (auth.uid() = agent_id OR public.is_admin());

CREATE POLICY "withdrawal_insert_own_pending"
  ON public.withdrawal_requests FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = agent_id
    AND status = 'pending'
    AND amount >= 10000
    AND transfer_reference IS NULL
    AND processed_by IS NULL
    AND processed_at IS NULL
  );

CREATE POLICY "withdrawal_update_admin_only"
  ON public.withdrawal_requests FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "withdrawal_delete_admin_only"
  ON public.withdrawal_requests FOR DELETE
  USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.guard_withdrawal_state_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'Pengajuan penarikan sudah diproses (%). Transisi ulang ke % ditolak untuk mencegah double-payout.', OLD.status, NEW.status;
      END IF;
      IF NEW.status NOT IN ('approved', 'rejected') THEN
        RAISE EXCEPTION 'Status target penarikan tidak valid: %', NEW.status;
      END IF;
    END IF;
    NEW.updated_at := NOW();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_withdrawal_state ON public.withdrawal_requests;
CREATE TRIGGER trg_guard_withdrawal_state
  BEFORE UPDATE ON public.withdrawal_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_withdrawal_state_transition();

-- ── 2. TELEMETRI ERROR PRODUKSI: public.client_error_logs ─────────────────
CREATE TABLE IF NOT EXISTS public.client_error_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID REFERENCES public.users(id) ON DELETE SET NULL,
  source       TEXT NOT NULL,
  severity     TEXT NOT NULL DEFAULT 'error' CHECK (severity IN ('warning', 'error', 'critical')),
  message      TEXT NOT NULL,
  stack_trace  TEXT,
  route        TEXT,
  user_agent   TEXT,
  metadata     JSONB DEFAULT '{}'::jsonb,
  resolved     BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at  TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_error_logs_created
  ON public.client_error_logs (resolved, created_at DESC);

ALTER TABLE public.client_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_errors_insert_any" ON public.client_error_logs;
DROP POLICY IF EXISTS "client_errors_select_admin" ON public.client_error_logs;
DROP POLICY IF EXISTS "client_errors_update_admin" ON public.client_error_logs;
DROP POLICY IF EXISTS "client_errors_delete_admin" ON public.client_error_logs;

CREATE POLICY "client_errors_insert_any"
  ON public.client_error_logs FOR INSERT
  WITH CHECK (
    (user_id IS NULL OR auth.uid() = user_id)
    AND char_length(message) > 0
  );

CREATE POLICY "client_errors_select_admin"
  ON public.client_error_logs FOR SELECT
  USING (public.is_admin());

CREATE POLICY "client_errors_update_admin"
  ON public.client_error_logs FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "client_errors_delete_admin"
  ON public.client_error_logs FOR DELETE
  USING (public.is_admin());

COMMIT;
