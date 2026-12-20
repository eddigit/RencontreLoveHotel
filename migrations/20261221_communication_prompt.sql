-- No backfill. NULL represents an old subscription with no device information.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS device_kind TEXT
  CHECK (device_kind IN ('phone','tablet','computer','unknown'));

CREATE TABLE IF NOT EXISTS communication_prompt_responses (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('registration','registration_google','login')),
  push_requested BOOLEAN NOT NULL,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- At registration, device permission can only be completed once signed in.
  completed_at TIMESTAMPTZ
);
REVOKE ALL ON communication_prompt_responses FROM PUBLIC;
ALTER TABLE communication_prompt_responses ENABLE ROW LEVEL SECURITY;
