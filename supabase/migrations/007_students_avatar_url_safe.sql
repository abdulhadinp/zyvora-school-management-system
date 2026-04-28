-- Ensure students table supports profile images used by student form and ID cards.
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT NULL;
