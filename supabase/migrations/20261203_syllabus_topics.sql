-- Supabase Migration: Dynamic Custom Syllabus Topics (2-Level & 3-Level Folders)
-- Applied on 2026-12-03 for bams-practice-mobile

CREATE TABLE IF NOT EXISTS public.syllabus_topics (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  parent_subject TEXT NOT NULL,
  topic_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_syllabus_topics_parent_topic UNIQUE (parent_subject, topic_name)
);

CREATE INDEX IF NOT EXISTS idx_syllabus_topics_parent_subject
  ON public.syllabus_topics (parent_subject);

ALTER TABLE IF EXISTS public.syllabus_topics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow read syllabus_topics"
  ON public.syllabus_topics FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow insert syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow insert syllabus_topics"
  ON public.syllabus_topics FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow update syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow update syllabus_topics"
  ON public.syllabus_topics FOR UPDATE USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow delete syllabus_topics" ON public.syllabus_topics;
CREATE POLICY "Allow delete syllabus_topics" ON public.syllabus_topics FOR DELETE USING (true);
