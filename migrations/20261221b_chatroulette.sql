-- Ephemeral presence and text only. No media, public URLs or recordings.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE IF NOT EXISTS roulette_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  socket_hash text UNIQUE NOT NULL CHECK (socket_hash ~ '^[0-9a-f]{64}$'),
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS roulette_viewers (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES roulette_rooms(id) ON DELETE CASCADE,
  id uuid UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  socket_hash text UNIQUE NOT NULL CHECK (socket_hash ~ '^[0-9a-f]{64}$'),
  seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS roulette_viewers_room ON roulette_viewers(room_id, seen_at);
CREATE TABLE IF NOT EXISTS roulette_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES roulette_rooms(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 400),
  sent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS roulette_messages_room ON roulette_messages(room_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS roulette_messages_author ON roulette_messages(author_id, sent_at DESC);
REVOKE ALL ON roulette_rooms, roulette_viewers, roulette_messages FROM PUBLIC;
COMMIT;
