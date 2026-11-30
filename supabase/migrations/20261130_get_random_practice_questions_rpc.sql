-- Supabase RPC Migration: High-Performance POST RPC for Practice Test Generation
-- Prevents HTTP 414 URI Too Long when 20–58+ chapters are selected simultaneously.
-- Filters strictly by verified status and classical Samhita chapters.

CREATE OR REPLACE FUNCTION get_random_practice_questions(
  chapter_mappings TEXT[],
  limit_count INT DEFAULT 100,
  verified_only BOOLEAN DEFAULT true
)
RETURNS SETOF questions
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT *
  FROM questions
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

-- Grant execution to anon and authenticated roles
GRANT EXECUTE ON FUNCTION get_random_practice_questions(TEXT[], INT, BOOLEAN) TO anon, authenticated, service_role;
