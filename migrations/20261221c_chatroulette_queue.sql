-- Short-lived, one seat per member. A pairing uses one private room per
-- camera so neither direction can be reused by the next pair.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE IF NOT EXISTS roulette_queue (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seat uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  camera boolean NOT NULL,
  pair_id uuid REFERENCES roulette_rooms(id) ON DELETE SET NULL,
  previous_id uuid REFERENCES users(id) ON DELETE SET NULL,
  accepted boolean NOT NULL DEFAULT false,
  seen_at timestamptz NOT NULL DEFAULT now(),
  paired_at timestamptz,
  typing_at timestamptz
);
CREATE INDEX IF NOT EXISTS roulette_queue_pair ON roulette_queue(pair_id);
REVOKE ALL ON roulette_queue FROM PUBLIC;
COMMIT;
