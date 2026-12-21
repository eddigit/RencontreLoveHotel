-- Joug event broadcasts. Media is never stored. The private pair queue
-- deliberately has no references to these rooms or their participants.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE IF NOT EXISTS event_lives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid UNIQUE NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  host_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  ready boolean NOT NULL DEFAULT false,
  mic boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS event_live_members (
  room_id uuid NOT NULL REFERENCES event_lives(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seat uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  socket_hash text UNIQUE CHECK (socket_hash ~ '^[0-9a-f]{64}$'),
  seen_at timestamptz NOT NULL DEFAULT now(),
  excluded boolean NOT NULL DEFAULT false,
  liked boolean NOT NULL DEFAULT false,
  PRIMARY KEY(room_id, user_id)
);
CREATE INDEX IF NOT EXISTS event_live_members_present ON event_live_members(room_id,seen_at);
CREATE TABLE IF NOT EXISTS event_live_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES event_lives(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 400),
  sent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS event_live_comments_room ON event_live_comments(room_id,sent_at DESC);
CREATE INDEX IF NOT EXISTS event_live_comments_author ON event_live_comments(author_id,sent_at DESC);
REVOKE ALL ON event_lives, event_live_members, event_live_comments FROM PUBLIC;
COMMIT;
