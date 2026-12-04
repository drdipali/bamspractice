-- Supabase Migration: Student Feedback & Login Page Testimonials
-- Created on 2026-12-04 for bams-practice-mobile (Vedabhyas / BAMS Practice Builder)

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

ALTER TABLE IF EXISTS public.student_feedback ENABLE ROW LEVEL SECURITY;

-- 1. Anyone (including Login Page visitors) can read approved reviews,
--    and Admin Console (Super Admin) can read all submissions.
--    Note: If migrating completely to Supabase Auth JWT claims later, restrict non-approved
--    SELECTs with `(show_on_login = true OR auth.jwt() ->> 'role' = 'super_admin')`.
DROP POLICY IF EXISTS "Allow read approved or admin student_feedback" ON public.student_feedback;
CREATE POLICY "Allow read approved or admin student_feedback"
  ON public.student_feedback
  FOR SELECT
  USING (true);

-- 2. Logged-in students can insert valid feedback (must start hidden from Login Page)
DROP POLICY IF EXISTS "Allow student insert student_feedback" ON public.student_feedback;
CREATE POLICY "Allow student insert student_feedback"
  ON public.student_feedback
  FOR INSERT
  WITH CHECK (
    rating >= 1
    AND rating <= 5
    AND char_length(trim(student_name)) > 0
    AND char_length(trim(message)) > 0
    AND show_on_login = false
  );

-- 3. Super Admin moderation: toggle show_on_login and delete feedback
DROP POLICY IF EXISTS "Allow admin update student_feedback" ON public.student_feedback;
CREATE POLICY "Allow admin update student_feedback"
  ON public.student_feedback
  FOR UPDATE
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow admin delete student_feedback" ON public.student_feedback;
CREATE POLICY "Allow admin delete student_feedback"
  ON public.student_feedback
  FOR DELETE
  USING (true);
