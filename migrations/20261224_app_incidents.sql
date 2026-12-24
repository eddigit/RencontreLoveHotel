-- LHR-38: technical incidents, grouped by cause. No member content, name or address is stored:
-- affected members are counted through a keyed hash.
CREATE TABLE IF NOT EXISTS app_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('client', 'server', 'business', 'database', 'synthetic', 'availability', 'integrity', 'feedback')),
  severity TEXT NOT NULL CHECK (severity IN ('P0', 'P1', 'P2', 'P3')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  route TEXT NOT NULL DEFAULT '' CHECK (char_length(route) <= 180),
  release TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  is_test BOOLEAN NOT NULL DEFAULT FALSE,
  occurrences INTEGER NOT NULL DEFAULT 1,
  reopened_count INTEGER NOT NULL DEFAULT 0,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolution TEXT,
  plane_id TEXT,
  plane_key TEXT,
  plane_synced JSONB NOT NULL DEFAULT '{}'::jsonb,
  alerted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_app_incidents_status_seen ON app_incidents (status, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS app_incident_members (
  incident_id UUID NOT NULL REFERENCES app_incidents(id) ON DELETE CASCADE,
  member_hash TEXT NOT NULL,
  PRIMARY KEY (incident_id, member_hash)
);
