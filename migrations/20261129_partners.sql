-- Recrutement des lieux partenaires (onglet admin « Partenaires ») :
-- fiches partenaires, lieu présenté, offres, modèles d'email, journal d'envoi
-- et adresses qui ne souhaitent plus être contactées. Idempotent.
CREATE TABLE IF NOT EXISTS partners (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  venue_name TEXT NOT NULL,
  venue_type TEXT NOT NULL DEFAULT 'other',
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  city TEXT,
  website TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'to_contact',
  last_contacted_at TIMESTAMPTZ,
  next_follow_up_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT partners_venue_type_check CHECK (venue_type IN ('restaurant', 'love_room', 'club', 'bar', 'spa', 'other')),
  CONSTRAINT partners_status_check CHECK (status IN ('to_contact', 'contacted', 'in_discussion', 'partner', 'declined'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_partners_email_unique
  ON partners (lower(email)) WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_partners_status ON partners (status);

CREATE INDEX IF NOT EXISTS idx_partners_follow_up
  ON partners (next_follow_up_on) WHERE next_follow_up_on IS NOT NULL;

CREATE TABLE IF NOT EXISTS partner_venues (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  description TEXT,
  address TEXT,
  opening_hours TEXT,
  ambiance TEXT NOT NULL DEFAULT 'both',
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT partner_venues_partner_unique UNIQUE (partner_id),
  CONSTRAINT partner_venues_ambiance_check CHECK (ambiance IN ('duo', 'group', 'both')),
  CONSTRAINT partner_venues_status_check CHECK (status IN ('draft', 'published'))
);

CREATE TABLE IF NOT EXISTS partner_offers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  promo_code TEXT,
  valid_from DATE,
  valid_until DATE,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT partner_offers_status_check CHECK (status IN ('draft', 'active', 'ended'))
);

CREATE INDEX IF NOT EXISTS idx_partner_offers_partner ON partner_offers (partner_id);

CREATE TABLE IF NOT EXISTS partner_email_templates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS partner_email_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  partner_id UUID NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  template_key TEXT,
  subject TEXT,
  status TEXT NOT NULL,
  error TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_by UUID REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT partner_email_log_status_check CHECK (status IN ('sent', 'failed', 'skipped'))
);

CREATE INDEX IF NOT EXISTS idx_partner_email_log_partner
  ON partner_email_log (partner_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_partner_email_log_sent_day
  ON partner_email_log (sent_at) WHERE status = 'sent';

CREATE TABLE IF NOT EXISTS partner_email_optouts (
  email TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT partner_email_optouts_lowercase CHECK (email = lower(email))
);
