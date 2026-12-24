-- Reply of the Joug support shown to the member under their own report, and internal follow-up reference.
ALTER TABLE community_feedback
  ADD COLUMN IF NOT EXISTS team_reply TEXT,
  ADD COLUMN IF NOT EXISTS team_replied_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tracking_ref TEXT;
