-- =========================================================================
-- MIGRATION DDL: SIKLUS HIDUP KOSTMANAGER, SUBSCRIPTION PER-PROPERTI & OAUTH OWNER
-- =========================================================================
-- Skrip idempotent aman dijalankan berulang kali di SQL Editor Supabase.

BEGIN;

-- 1. Tambah kolom lifecycle & langganan per-properti pada tabel kostmanager_requests
ALTER TABLE public.kostmanager_requests
  ADD COLUMN IF NOT EXISTS property_id             UUID REFERENCES public.properties(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS onboarding_mode         TEXT DEFAULT 'UPGRADE',
  ADD COLUMN IF NOT EXISTS package_name            TEXT,
  ADD COLUMN IF NOT EXISTS package_duration_months INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS subscription_starts_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_downgraded_at      TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_kostmanager_requests_status_expiry
  ON public.kostmanager_requests (status, subscription_expires_at);

CREATE INDEX IF NOT EXISTS idx_kostmanager_requests_property_id
  ON public.kostmanager_requests (property_id);

-- 2. Pastikan kolom status, total_rooms, dan type tersedia di mitra_kostmanager
ALTER TABLE public.mitra_kostmanager
  ADD COLUMN IF NOT EXISTS total_rooms INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS type        TEXT DEFAULT 'Campur',
  ADD COLUMN IF NOT EXISTS status      TEXT NOT NULL DEFAULT 'draft';

-- 3. Sinkronisasi status mitra_kostmanager untuk properti KM yang sudah aktif
UPDATE public.mitra_kostmanager mk
SET status = 'active', updated_at = NOW()
FROM public.properties p
WHERE mk.property_id = p.id
  AND p.is_managed = TRUE
  AND mk.status = 'draft';

-- 4. Pastikan setiap user ber-role owner/mitra punya baris di tabel public.mitra
INSERT INTO public.mitra (user_id, created_at, updated_at)
SELECT u.id, COALESCE(u.created_at, NOW()), NOW()
FROM public.users u
WHERE u.role IN ('owner', 'mitra')
  AND NOT EXISTS (
    SELECT 1 FROM public.mitra m WHERE m.user_id = u.id
  )
ON CONFLICT (user_id) DO NOTHING;

COMMIT;
