-- Permit the optional shared desires stored by the profile editor.
BEGIN;
SET LOCAL lock_timeout = '4s';

ALTER TABLE user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_relationship_intents_check;

ALTER TABLE user_profiles
  ADD CONSTRAINT user_profiles_relationship_intents_check
  CHECK (relationship_intents <@ ARRAY['classic', 'serious', 'regular', 'casual', 'libertine', 'bdsm', 'friendship', 'discreet', 'fantasy_stories', 'fantasy_group', 'fantasy_sapio', 'fantasy_touch', 'fantasy_massage_give', 'fantasy_massage_receive', 'fantasy_blindfold_give', 'fantasy_blindfold_receive', 'fantasy_spank_give', 'fantasy_spank_receive', 'fantasy_belt_give', 'fantasy_belt_receive', 'fantasy_words', 'fantasy_film', 'fantasy_cam', 'fantasy_show', 'fantasy_watch']::text[]);

COMMIT;
