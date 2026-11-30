-- Supabase Migration: Student Progress Logs for "My Growth" Analytics
-- Applied for bams-practice-mobile

CREATE TABLE IF NOT EXISTS student_progress_logs (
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

-- Index for ultra-fast, low-bandwidth querying of student's recent sessions
CREATE INDEX IF NOT EXISTS idx_student_progress_phone_created 
  ON student_progress_logs (student_phone, created_at DESC);

-- Enable Row Level Security (RLS) if enabled in Supabase
ALTER TABLE student_progress_logs ENABLE ROW LEVEL SECURITY;

-- Allow read & write access for authenticated users & anon (or service key)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'student_progress_logs' AND policyname = 'Allow public insert for progress logs'
  ) THEN
    CREATE POLICY "Allow public insert for progress logs" ON student_progress_logs
      FOR INSERT WITH CHECK (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'student_progress_logs' AND policyname = 'Allow public select for progress logs'
  ) THEN
    CREATE POLICY "Allow public select for progress logs" ON student_progress_logs
      FOR SELECT USING (true);
  END IF;
END $$;
