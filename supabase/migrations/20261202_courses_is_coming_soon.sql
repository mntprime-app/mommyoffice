-- Add is_coming_soon flag to mo_courses
-- Safe: IF NOT EXISTS, DEFAULT false → all existing courses unaffected
ALTER TABLE mo_courses
  ADD COLUMN IF NOT EXISTS is_coming_soon boolean NOT NULL DEFAULT false;
