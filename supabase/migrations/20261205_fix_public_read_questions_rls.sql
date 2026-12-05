-- Supabase Migration: Public Read RLS Policies for Questions & Syllabus Topics
-- Fixes 0 Verified Qs in Student Portal when RLS is enabled on questions / syllabus_topics

ALTER TABLE IF EXISTS public.questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read verified questions" ON public.questions;
CREATE POLICY "Allow public read verified questions"
  ON public.questions
  FOR SELECT
  TO anon, authenticated
  USING (true);

ALTER TABLE IF EXISTS public.syllabus_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow public read syllabus_topics"
  ON public.syllabus_topics
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_questions_verified_mapping
  ON public.questions (is_chapter_verified, chapter_mapping);
