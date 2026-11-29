-- Supabase Migration: 24-Hour Auto-Lock Trial, Student Subscription Controls & Staff Role Accounts
-- Applied on 2026-11-28 for bams-practice-mobile

-- 1. Student Users Subscription & 24-Hour Trial columns
ALTER TABLE IF EXISTS users
  ADD COLUMN IF NOT EXISTS trial_starts_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_status TEXT DEFAULT 'trial',
  ADD COLUMN IF NOT EXISTS access_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_request_note TEXT;

-- 2. Staff Accounts Table for Question Editors & Super Admins
CREATE TABLE IF NOT EXISTS staff_accounts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  passcode TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'question_editor',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Initial Super Admin Seed (if not already present)
INSERT INTO staff_accounts (id, name, username, passcode, role, is_active)
VALUES ('staff_super_admin_001', 'Super Admin', 'admin@bams.com', 'iamthebest@999', 'super_admin', true)
ON CONFLICT (username) DO NOTHING;

-- 3. Questions created_by column for tracking question editor additions
ALTER TABLE IF EXISTS questions
  ADD COLUMN IF NOT EXISTS created_by TEXT;

-- 4. Lightweight Server Time RPC for Anti-Tamper Clock Verification
CREATE OR REPLACE FUNCTION get_server_time()
RETURNS TIMESTAMPTZ
LANGUAGE SQL
STABLE
AS $$
  SELECT NOW();
$$;
