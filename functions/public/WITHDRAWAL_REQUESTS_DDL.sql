-- =========================================================================
-- DDL: public.withdrawal_requests (Payout Mitra & Agen + Anti-Double-Payout)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.withdrawal_requests (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id           UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount             NUMERIC(14, 2) NOT NULL CHECK (amount >= 10000),
  bank_name          TEXT NOT NULL,
  bank_account       TEXT NOT NULL,
  bank_account_name  TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  transfer_reference TEXT,
  rejection_reason   TEXT,
  processed_by       UUID REFERENCES public.users(id),
  processed_at       TIMESTAMPTZ,
  idempotency_key    TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawal_requests_idempotency
  ON public.withdrawal_requests (agent_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_withdrawal_requests_agent_status
  ON public.withdrawal_requests (agent_id, status, created_at DESC);

ALTER TABLE public.withdrawal_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "withdrawal_select_own_or_admin" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_select_own_or_admin"
  ON public.withdrawal_requests FOR SELECT
  USING (auth.uid() = agent_id OR public.is_admin());

DROP POLICY IF EXISTS "withdrawal_insert_own_pending" ON public.withdrawal_requests;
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

DROP POLICY IF EXISTS "withdrawal_update_admin_only" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_update_admin_only"
  ON public.withdrawal_requests FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "withdrawal_delete_admin_only" ON public.withdrawal_requests;
CREATE POLICY "withdrawal_delete_admin_only"
  ON public.withdrawal_requests FOR DELETE
  USING (public.is_admin());

-- Guard one-way status transition (pending -> approved/rejected) & single active pending guard optional override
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
