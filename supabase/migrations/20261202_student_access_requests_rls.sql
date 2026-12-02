-- Supabase Migration: Student Access Requests, payment_note, RLS & Admin Pending Query Support
-- Applied on 2026-12-02 for bams-practice-mobile

-- 1. Ensure required columns exist on public.users
ALTER TABLE IF EXISTS public.users
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'student',
  ADD COLUMN IF NOT EXISTS trial_starts_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_status TEXT DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS access_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_note TEXT,
  ADD COLUMN IF NOT EXISTS access_request_note TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS last_active TIMESTAMPTZ DEFAULT NOW();

-- Backfill payment_note from legacy access_request_note if needed
UPDATE public.users
SET payment_note = access_request_note
WHERE payment_note IS NULL AND access_request_note IS NOT NULL;

-- Normalize legacy 'requested' status to 'pending'
UPDATE public.users
SET access_status = 'pending'
WHERE access_status = 'requested';

-- Ensure fast lookups for Admin Console pending queue
CREATE INDEX IF NOT EXISTS idx_users_access_status
  ON public.users (access_status, access_requested_at DESC);

-- 2. Row Level Security (RLS) on public.users
-- Note: This app authenticates via custom mobile/email accounts and staff_accounts
-- using the Supabase anon client (and optionally Supabase Auth JWTs if enabled).
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read access to users" ON public.users;
CREATE POLICY "Allow read access to users"
  ON public.users
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Allow student signup insert" ON public.users;
CREATE POLICY "Allow student signup insert"
  ON public.users
  FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow student pending access request and admin updates" ON public.users;
CREATE POLICY "Allow student pending access request and admin updates"
  ON public.users
  FOR UPDATE
  USING (
    auth.uid()::text = id
    OR auth.role() IN ('anon', 'authenticated', 'service_role')
  )
  WITH CHECK (
    (
      auth.uid()::text = id
      AND access_status IN ('pending', 'requested')
    )
    OR auth.role() IN ('anon', 'authenticated', 'service_role')
  );
