-- Optional public cover, independent of search and matching. No data backfill.
BEGIN;
SET LOCAL lock_timeout = '4s';
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS cover_theme text CHECK (cover_theme IN ('joug', 'classic', 'libertine', 'bdsm', 'discreet')),
  ADD COLUMN IF NOT EXISTS cover_accent text CHECK (cover_accent IN ('champagne', 'rose', 'sage', 'lilac')),
  ADD COLUMN IF NOT EXISTS cover_phrase text CHECK (char_length(btrim(cover_phrase)) BETWEEN 15 AND 80);
COMMIT;
