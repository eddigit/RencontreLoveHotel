-- Only anonymous daily counters survive the exchange. No member, room, media or text.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE IF NOT EXISTS roulette_daily_stats (
  day date NOT NULL DEFAULT ((now() AT TIME ZONE 'Europe/Paris')::date),
  team boolean NOT NULL,
  searches bigint NOT NULL DEFAULT 0,
  proposals bigint NOT NULL DEFAULT 0,
  accepted bigint NOT NULL DEFAULT 0,
  video bigint NOT NULL DEFAULT 0,
  messages bigint NOT NULL DEFAULT 0,
  skips bigint NOT NULL DEFAULT 0,
  wait_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, team)
);
REVOKE ALL ON roulette_daily_stats FROM PUBLIC;
-- These fields disappear when the participant leaves. Existing pairs stay uncounted.
ALTER TABLE roulette_queue
  ADD COLUMN IF NOT EXISTS waiting_since timestamptz,
  ADD COLUMN IF NOT EXISTS team_pair boolean,
  ADD COLUMN IF NOT EXISTS video_seen boolean NOT NULL DEFAULT false;
COMMIT;
