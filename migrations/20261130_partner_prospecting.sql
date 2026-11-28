-- Prospection des lieux partenaires (onglet admin « Partenaires ») : colonnes
-- de maillage (identité, adresse, contacts, sources, périmètre) et de suivi
-- (responsable, statuts détaillés, RDV, accord, opposition au contact), clé
-- d'import et historique des interactions. Additive et idempotente.
ALTER TABLE partners
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS subcategory TEXT,
  ADD COLUMN IF NOT EXISTS brand_group TEXT,
  ADD COLUMN IF NOT EXISTS site_label TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS postal_code TEXT,
  ADD COLUMN IF NOT EXISTS arrondissement SMALLINT,
  ADD COLUMN IF NOT EXISTS district TEXT,
  ADD COLUMN IF NOT EXISTS contact_form_url TEXT,
  ADD COLUMN IF NOT EXISTS contact_role TEXT,
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS source_level TEXT,
  ADD COLUMN IF NOT EXISTS verified_on DATE,
  ADD COLUMN IF NOT EXISTS scope TEXT,
  ADD COLUMN IF NOT EXISTS priority SMALLINT,
  ADD COLUMN IF NOT EXISTS possible_offers TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS owner TEXT,
  ADD COLUMN IF NOT EXISTS last_contact_channel TEXT,
  ADD COLUMN IF NOT EXISTS next_action TEXT,
  ADD COLUMN IF NOT EXISTS meeting_on DATE,
  ADD COLUMN IF NOT EXISTS meeting_report TEXT,
  ADD COLUMN IF NOT EXISTS loss_reason TEXT,
  ADD COLUMN IF NOT EXISTS contact_opposed BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS agreement_on DATE,
  ADD COLUMN IF NOT EXISTS agreement_formula TEXT,
  ADD COLUMN IF NOT EXISTS partner_referent TEXT,
  ADD COLUMN IF NOT EXISTS review_on DATE,
  ADD COLUMN IF NOT EXISTS import_key TEXT,
  ADD COLUMN IF NOT EXISTS source_note TEXT;

-- Statuts détaillés : les cinq identifiants existants sont conservés.
ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_status_check;
ALTER TABLE partners ADD CONSTRAINT partners_status_check CHECK (status IN (
  'to_qualify', 'to_contact', 'contacted', 'interested', 'meeting_planned', 'meeting_done',
  'in_discussion', 'partner', 'to_follow_up', 'declined', 'no_follow_up'
));

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_venue_type_check;
ALTER TABLE partners ADD CONSTRAINT partners_venue_type_check CHECK (venue_type IN (
  'restaurant', 'love_room', 'club', 'bar', 'spa', 'hotel', 'theatre', 'sauna', 'other'
));

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_scope_check;
ALTER TABLE partners ADD CONSTRAINT partners_scope_check CHECK (scope IS NULL OR scope IN ('core', 'complementary', 'to_confirm'));

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_arrondissement_check;
ALTER TABLE partners ADD CONSTRAINT partners_arrondissement_check CHECK (arrondissement IS NULL OR arrondissement BETWEEN 1 AND 20);

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_priority_check;
ALTER TABLE partners ADD CONSTRAINT partners_priority_check CHECK (priority IS NULL OR priority BETWEEN 1 AND 5);

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_possible_offers_check;
ALTER TABLE partners ADD CONSTRAINT partners_possible_offers_check CHECK (
  possible_offers <@ ARRAY['joint_event', 'member_benefit', 'cross_visibility', 'ticketing']::TEXT[]
);

ALTER TABLE partners DROP CONSTRAINT IF EXISTS partners_last_contact_channel_check;
ALTER TABLE partners ADD CONSTRAINT partners_last_contact_channel_check CHECK (
  last_contact_channel IS NULL OR last_contact_channel IN ('email', 'phone', 'visit', 'meeting', 'message', 'other')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_import_key_unique
  ON partners (import_key) WHERE import_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_partners_arrondissement
  ON partners (arrondissement) WHERE arrondissement IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_partners_owner
  ON partners (owner) WHERE owner IS NOT NULL;

CREATE TABLE IF NOT EXISTS partner_interactions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  channel TEXT NOT NULL,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT partner_interactions_channel_check CHECK (channel IN ('email', 'phone', 'visit', 'meeting', 'message', 'other'))
);

CREATE INDEX IF NOT EXISTS idx_partner_interactions_partner
  ON partner_interactions (partner_id, occurred_at DESC);
