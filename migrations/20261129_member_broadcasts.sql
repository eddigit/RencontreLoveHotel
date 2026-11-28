-- Admin « Animation »: history of messages sent to members, one row per send.
-- The e-mail side of a send is also an email_campaigns row (email_campaign_id),
-- with one email_send_logs row per attempt. Idempotent.

CREATE TABLE IF NOT EXISTS member_broadcasts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  audience TEXT NOT NULL,
  template_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channels TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  internal_sent_count INTEGER NOT NULL DEFAULT 0,
  internal_failed BOOLEAN NOT NULL DEFAULT FALSE,
  email_campaign_id UUID REFERENCES email_campaigns(id) ON DELETE SET NULL,
  email_sent_count INTEGER NOT NULL DEFAULT 0,
  email_failed_count INTEGER NOT NULL DEFAULT 0,
  email_skipped_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_member_broadcasts_created
  ON member_broadcasts (created_at DESC);

-- Lets a send skip members already e-mailed the same template recently.
CREATE INDEX IF NOT EXISTS idx_email_send_logs_animation
  ON email_send_logs (user_id, created_at DESC)
  WHERE purpose = 'campaign' AND status = 'sent';
