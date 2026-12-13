-- Journal horodaté des choix e-mail des membres (chaque oui comme chaque non),
-- et origine des adresses bloquées (rebond, plainte, désinscription fournisseur).
CREATE TABLE IF NOT EXISTS email_consent_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  granted BOOLEAN NOT NULL,
  source TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT email_consent_events_kind_check
    CHECK (kind IN ('news', 'activity', 'message', 'match', 'event'))
);

CREATE INDEX IF NOT EXISTS email_consent_events_user_created_idx
  ON email_consent_events (user_id, created_at DESC);

ALTER TABLE email_suppression_list
  ADD COLUMN IF NOT EXISTS source TEXT;

ALTER TABLE email_templates
  DROP CONSTRAINT IF EXISTS email_templates_purpose_check;

ALTER TABLE email_templates
  ADD CONSTRAINT email_templates_purpose_check
    CHECK (purpose IN ('campaign', 'password_reset', 'service_notice'));
