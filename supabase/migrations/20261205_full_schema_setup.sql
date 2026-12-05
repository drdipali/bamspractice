-- Full Idempotent Supabase Schema Setup for Vedabhyas / BAMS Practice Builder
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Questions Bank Table
CREATE TABLE IF NOT EXISTS public.questions (
  id TEXT PRIMARY KEY,
  ch TEXT,
  "chapterName" TEXT,
  chapter_mapping TEXT,
  "questionType" TEXT DEFAULT 'standard',
  d INTEGER DEFAULT 1,
  c INTEGER DEFAULT 0,
  stem TEXT,
  o JSONB DEFAULT '[]'::jsonb,
  r TEXT,
  explanation TEXT,
  "assertionText" TEXT,
  "reasonText" TEXT,
  statement1 TEXT,
  statement2 TEXT,
  "matchPairs" JSONB,
  hi JSONB,
  is_chapter_verified BOOLEAN DEFAULT true,
  is_manually_verified BOOLEAN DEFAULT true,
  created_by TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_chapter_mapping
  ON public.questions (chapter_mapping);

CREATE INDEX IF NOT EXISTS idx_questions_verified_mapping
  ON public.questions (is_chapter_verified, chapter_mapping);

ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read verified questions" ON public.questions;
DROP POLICY IF EXISTS "Allow public read all questions" ON public.questions;
CREATE POLICY "Allow public read all questions"
  ON public.questions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert questions" ON public.questions;
CREATE POLICY "Allow insert questions"
  ON public.questions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update questions" ON public.questions;
CREATE POLICY "Allow update questions"
  ON public.questions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete questions" ON public.questions;
CREATE POLICY "Allow delete questions"
  ON public.questions FOR DELETE TO anon, authenticated USING (true);

-- 2. Student Users & Access Control Table
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  phone TEXT,
  role TEXT DEFAULT 'student',
  trial_starts_at TIMESTAMPTZ DEFAULT NOW(),
  subscription_expires_at TIMESTAMPTZ,
  access_status TEXT DEFAULT 'trial',
  access_requested_at TIMESTAMPTZ,
  access_request_note TEXT,
  payment_note TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_active TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_access_status_requested
  ON public.users (access_status, access_requested_at DESC);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read users" ON public.users;
CREATE POLICY "Allow read users"
  ON public.users FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert users" ON public.users;
CREATE POLICY "Allow insert users"
  ON public.users FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update users" ON public.users;
CREATE POLICY "Allow update users"
  ON public.users FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

-- 3. Staff Accounts Table (Super Admin & Question Editors)
CREATE TABLE IF NOT EXISTS public.staff_accounts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  passcode TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'question_editor',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO public.staff_accounts (id, name, username, passcode, role, is_active)
VALUES
  ('staff_super_admin_001', 'Super Admin', 'admin@bams.com', 'iamthebest@999', 'super_admin', true),
  ('staff_editor_001', 'Staff Editor', 'editor', 'editor123', 'question_editor', true)
ON CONFLICT (username) DO NOTHING;

ALTER TABLE public.staff_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read staff_accounts" ON public.staff_accounts;
CREATE POLICY "Allow read staff_accounts"
  ON public.staff_accounts FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow write staff_accounts" ON public.staff_accounts;
CREATE POLICY "Allow write staff_accounts"
  ON public.staff_accounts FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 4. Dynamic Custom Syllabus Topics (2-Level & 3-Level Folders)
CREATE TABLE IF NOT EXISTS public.syllabus_topics (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  parent_subject TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_syllabus_topics_parent_topic UNIQUE (parent_subject, topic_name)
);

CREATE INDEX IF NOT EXISTS idx_syllabus_topics_parent_subject
  ON public.syllabus_topics (parent_subject);

ALTER TABLE public.syllabus_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read syllabus_topics" ON public.syllabus_topics;
DROP POLICY IF EXISTS "Allow public read syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow read syllabus_topics"
  ON public.syllabus_topics FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow insert syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow insert syllabus_topics"
  ON public.syllabus_topics FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow update syllabus_topics"
  ON public.syllabus_topics FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow delete syllabus_topics"
  ON public.syllabus_topics FOR DELETE TO anon, authenticated USING (true);

-- 5. Student Feedback & Login Page Testimonials
CREATE TABLE IF NOT EXISTS public.student_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name TEXT NOT NULL,
  college_or_year TEXT,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  message TEXT NOT NULL,
  show_on_login BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_feedback_login_created
  ON public.student_feedback (show_on_login, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_student_feedback_created_at
  ON public.student_feedback (created_at DESC);

ALTER TABLE public.student_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read approved or admin student_feedback" ON public.student_feedback;
CREATE POLICY "Allow read approved or admin student_feedback"
  ON public.student_feedback FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow student insert student_feedback" ON public.student_feedback;
CREATE POLICY "Allow student insert student_feedback"
  ON public.student_feedback FOR INSERT TO anon, authenticated
  WITH CHECK (
    rating >= 1
    AND rating <= 5
    AND char_length(trim(student_name)) > 0
    AND char_length(trim(message)) > 0
    AND show_on_login = false
  );

DROP POLICY IF EXISTS "Allow admin update student_feedback" ON public.student_feedback;
CREATE POLICY "Allow admin update student_feedback"
  ON public.student_feedback FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow admin delete student_feedback" ON public.student_feedback;
CREATE POLICY "Allow admin delete student_feedback"
  ON public.student_feedback FOR DELETE TO anon, authenticated USING (true);

-- 6. Student Progress Logs ("My Growth")
CREATE TABLE IF NOT EXISTS public.student_progress_logs (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  student_phone TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('chapter', 'mock', 'custom')),
  samhita TEXT,
  chapter_mapping TEXT,
  total_questions INT NOT NULL DEFAULT 0,
  correct_count INT NOT NULL DEFAULT 0,
  wrong_count INT NOT NULL DEFAULT 0,
  score NUMERIC NOT NULL DEFAULT 0,
  accuracy_pct NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_progress_phone_created
  ON public.student_progress_logs (student_phone, created_at DESC);

ALTER TABLE public.student_progress_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public insert for progress logs" ON public.student_progress_logs;
CREATE POLICY "Allow public insert for progress logs"
  ON public.student_progress_logs FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public select for progress logs" ON public.student_progress_logs;
CREATE POLICY "Allow public select for progress logs"
  ON public.student_progress_logs FOR SELECT TO anon, authenticated USING (true);

-- 7. Helper RPCs
CREATE OR REPLACE FUNCTION get_server_time()
RETURNS TIMESTAMPTZ
LANGUAGE SQL
STABLE
AS $$
  SELECT NOW();
$$;

CREATE OR REPLACE FUNCTION get_random_practice_questions(
  chapter_mappings TEXT[],
  limit_count INT DEFAULT 100,
  verified_only BOOLEAN DEFAULT false
)
RETURNS SETOF public.questions
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT *
  FROM public.questions
  WHERE (
    chapter_mapping = ANY(chapter_mappings)
    OR "chapterName" = ANY(chapter_mappings)
    OR ch = ANY(chapter_mappings)
  )
  AND (
    NOT verified_only
    OR is_chapter_verified = true
    OR is_manually_verified = true
  )
  AND (
    chapter_mapping IS NULL
    OR (
      LOWER(chapter_mapping) NOT LIKE '%uncategorized%'
      AND LOWER(chapter_mapping) NOT LIKE '%needs review%'
    )
  )
  ORDER BY random()
  LIMIT limit_count;
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION get_server_time() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION get_random_practice_questions(TEXT[], INT, BOOLEAN) TO anon, authenticated, service_role;
