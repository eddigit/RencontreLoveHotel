-- Schéma SQL pour le système de matching du Love Hôtel

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Table des utilisateurs
CREATE TABLE users
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NULL,
    name VARCHAR(255) NOT NULL,
    role VARCHAR(50) DEFAULT 'user' NOT NULL,
    avatar VARCHAR(255) NULL,
    onboarding_completed BOOLEAN DEFAULT FALSE NULL,
    email_verified BOOLEAN DEFAULT FALSE NULL,
    -- Renamed from is_verified and made nullable
    is_banned BOOLEAN DEFAULT FALSE NULL,
    -- Made nullable
    status TEXT DEFAULT 'active' NULL,
    -- Made nullable
    email_verification_token VARCHAR(255) NULL,
    password_reset_token VARCHAR(255) NULL,
    -- Added for password reset
    password_reset_token_expires_at TIMESTAMPTZ NULL,
    -- Added for password reset token expiry
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NULL,
    -- Made nullable
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NULL,
    -- Made nullable
    last_seen_at TIMESTAMPTZ NULL,
    -- Last authenticated activity for online presence
    admin_starred_at TIMESTAMPTZ NULL
    -- Reversible curation marker reserved for administrators
);

CREATE TABLE member_referral_codes
(
    referrer_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    code UUID NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE member_referrals
(
    referee_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    referrer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT member_referrals_distinct_members CHECK (referee_id <> referrer_id)
);

CREATE INDEX idx_member_referrals_referrer_created ON member_referrals(referrer_id, created_at DESC);

-- Table des profils utilisateurs
CREATE TABLE user_profiles
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(50) NULL,
    -- 'couple', 'single_male', 'single_female'
    age INTEGER NULL,
    -- Explicitly NULL
    orientation VARCHAR(50) NULL,
    -- Explicitly NULL
    bio TEXT NULL,
    -- Explicitly NULL
    location VARCHAR(255) NULL,
    -- Explicitly NULL
    gender VARCHAR(50) NULL,
    -- Explicitly NULL
    birthday DATE NULL,
    -- Explicitly NULL
    interests TEXT NULL,
    -- Explicitly NULL, Storing as JSON string
    likes TEXT NULL,
    dislikes TEXT NULL,
    cover_theme text CHECK (cover_theme IN ('joug', 'classic', 'libertine', 'bdsm', 'discreet')),
    cover_accent text CHECK (cover_accent IN ('champagne', 'rose', 'sage', 'lilac')),
    cover_phrase text CHECK (char_length(btrim(cover_phrase)) BETWEEN 15 AND 80),
    featured BOOLEAN DEFAULT FALSE NULL,
    -- Added column
    display_profile BOOLEAN DEFAULT TRUE NULL,
    -- Controls whether the profile appears in discovery/search
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NULL,
    -- Explicitly NULL
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NULL
    -- Explicitly NULL
);

-- Table des préférences utilisateurs
CREATE TABLE user_preferences
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    interested_in_restaurant BOOLEAN DEFAULT FALSE,
    interested_in_events BOOLEAN DEFAULT FALSE,
    interested_in_dating BOOLEAN DEFAULT FALSE,
    prefer_curtain_open BOOLEAN DEFAULT FALSE,
    interested_in_lolib BOOLEAN DEFAULT FALSE,
    suggestions TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des types de rencontres recherchées
CREATE TABLE user_meeting_types
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friendly BOOLEAN DEFAULT FALSE,
    romantic BOOLEAN DEFAULT FALSE,
    playful BOOLEAN DEFAULT FALSE,
    open_curtains BOOLEAN DEFAULT FALSE,
    libertine BOOLEAN DEFAULT FALSE,
    open_to_other_couples BOOLEAN DEFAULT FALSE,
    specific_preferences TEXT,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des options supplémentaires
CREATE TABLE user_additional_options
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    join_exclusive_events BOOLEAN DEFAULT FALSE,
    premium_access BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des matchs entre utilisateurs
CREATE TABLE user_matches
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id_1 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_id_2 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_score DECIMAL(5,2),
    -- Score de compatibilité entre 0 et 100
    status VARCHAR(50) DEFAULT 'pending',
    -- 'pending', 'accepted', 'rejected'
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_match UNIQUE (user_id_1, user_id_2)
);

-- Table des conversations
CREATE TABLE conversations
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des participants aux conversations
CREATE TABLE conversation_participants
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_participant UNIQUE (conversation_id, user_id)
);

-- Table des messages
CREATE TABLE messages
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    -- Renamed from 'read'
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des pieces jointes de messagerie
CREATE TABLE IF NOT EXISTS message_attachments
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK (media_type IN ('image', 'audio', 'video')),
    file_name TEXT,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL,
    duration_seconds INTEGER,
    width INTEGER,
    height INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des notifications in-app
CREATE TABLE IF NOT EXISTS notifications
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    image VARCHAR(500),
    link VARCHAR(500),
    read BOOLEAN DEFAULT FALSE,
    priority TEXT NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'critical')),
    category TEXT,
    audience TEXT NOT NULL DEFAULT 'user'
        CHECK (audience IN ('user', 'admin')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    read_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Preferences et exclusions email
CREATE TABLE IF NOT EXISTS email_preferences
(
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    campaign_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    campaign_opt_in_at TIMESTAMPTZ,
    opted_out_at TIMESTAMPTZ,
    source TEXT NOT NULL DEFAULT 'default',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT email_preferences_opt_in_timestamp_check
        CHECK (campaign_opt_in = FALSE OR campaign_opt_in_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS email_suppression_list
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email TEXT NOT NULL UNIQUE,
    reason TEXT NOT NULL DEFAULT 'manual',
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Paramètres applicatifs administrables
CREATE TABLE IF NOT EXISTS options
(
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Templates et campagnes email admin
CREATE TABLE IF NOT EXISTS email_templates
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    purpose TEXT NOT NULL DEFAULT 'campaign'
        CHECK (purpose IN ('campaign', 'password_reset')),
    subject TEXT NOT NULL,
    preheader TEXT,
    body_html TEXT NOT NULL,
    body_text TEXT,
    cta_label TEXT,
    cta_url TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_campaigns
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    template_id UUID REFERENCES email_templates(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    audience_filter JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'tested', 'ready', 'sending', 'sent', 'cancelled', 'failed')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    tested_at TIMESTAMPTZ,
    scheduled_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    eligible_count INTEGER NOT NULL DEFAULT 0,
    skipped_count INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    error_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_campaign_recipients
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID NOT NULL REFERENCES email_campaigns(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'skipped_opt_out', 'skipped_no_consent', 'skipped_suppressed', 'skipped_banned', 'sent', 'error')),
    skip_reason TEXT,
    sent_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT email_campaign_recipient_unique UNIQUE (campaign_id, email)
);

CREATE TABLE IF NOT EXISTS email_send_logs
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    campaign_id UUID REFERENCES email_campaigns(id) ON DELETE SET NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('sent', 'blocked', 'error')),
    provider_message_id TEXT,
    error_message TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Moderation, audit et logs techniques admin
CREATE TABLE IF NOT EXISTS moderation_keywords
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    keyword TEXT NOT NULL UNIQUE,
    severity TEXT NOT NULL DEFAULT 'medium'
        CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    action TEXT NOT NULL DEFAULT 'flag'
        CHECK (action IN ('flag', 'hide', 'escalate')),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_queue
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_type TEXT NOT NULL
        CHECK (source_type IN ('message', 'profile', 'event', 'user')),
    source_id UUID,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
    severity TEXT NOT NULL DEFAULT 'medium'
        CHECK (severity IN ('low', 'medium', 'high', 'critical')),
    status TEXT NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'in_review', 'ignored', 'actioned', 'escalated')),
    reason TEXT NOT NULL,
    matched_keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    excerpt TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_audit_log
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id UUID,
    reason TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auth_logs
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    email TEXT,
    level TEXT NOT NULL DEFAULT 'info'
        CHECK (level IN ('info', 'warn', 'error')),
    event TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Table des photos utilisateurs
CREATE TABLE photos
(
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    url VARCHAR(255) NOT NULL
);

-- Table des événements
CREATE TABLE events
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(255) NOT NULL,
    description TEXT,
    event_date DATE NOT NULL,
    event_time TIME NOT NULL,
    location VARCHAR(255) NOT NULL,
    price DECIMAL(10,2) DEFAULT 0,
    prix_personne_seule DECIMAL(10,2) DEFAULT 0, -- Ajouté
    prix_couple DECIMAL(10,2) DEFAULT 0,        -- Ajouté
    max_participants INTEGER DEFAULT 50,
    image VARCHAR(500),
    category VARCHAR(100),
    creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Table des participants aux événements
CREATE TABLE event_participants
(
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_event_participation UNIQUE (event_id, user_id)
);

-- Table des demandes de conciergerie
CREATE TABLE IF NOT EXISTS conciergerie_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  nom VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(100),
  request_type VARCHAR(100) NOT NULL DEFAULT 'custom_evening',
  response_preference VARCHAR(20) NOT NULL DEFAULT 'email',
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  besoin TEXT NOT NULL,
  budget VARCHAR(100),
  email_sent BOOLEAN NOT NULL DEFAULT FALSE,
  admin_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Index pour améliorer les performances
CREATE INDEX idx_user_profiles_user_id ON user_profiles(user_id);
CREATE INDEX idx_user_preferences_user_id ON user_preferences(user_id);
CREATE INDEX idx_user_meeting_types_user_id ON user_meeting_types(user_id);
CREATE INDEX idx_user_additional_options_user_id ON user_additional_options(user_id);
CREATE INDEX idx_user_matches_user_id_1 ON user_matches(user_id_1);
CREATE INDEX idx_user_matches_user_id_2 ON user_matches(user_id_2);
CREATE INDEX IF NOT EXISTS idx_user_matches_accepted_at ON user_matches(accepted_at) WHERE status = 'accepted';
CREATE INDEX idx_conversation_participants_conversation_id ON conversation_participants(conversation_id);
CREATE INDEX idx_conversation_participants_user_id ON conversation_participants(user_id);
CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_message_attachments_message_id ON message_attachments(message_id, sort_order, created_at);
CREATE INDEX idx_messages_sender_id ON messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON notifications(user_id, read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_admin_unread ON notifications(audience, read, priority, created_at DESC) WHERE audience = 'admin';
CREATE INDEX IF NOT EXISTS idx_email_campaign_recipients_campaign_status ON email_campaign_recipients(campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_moderation_queue_status_created ON moderation_queue(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_queue_user ON moderation_queue(user_id, created_at DESC);

-- Versioned legal acceptance and focused anti-solicitation moderation evidence.
CREATE TABLE IF NOT EXISTS legal_acceptances (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    document_version TEXT NOT NULL,
    adult_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    accepted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (user_id, document_type, document_version)
);
CREATE INDEX IF NOT EXISTS idx_legal_acceptances_user
    ON legal_acceptances(user_id, accepted_at DESC);

CREATE TABLE IF NOT EXISTS moderation_policy_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    policy_version TEXT NOT NULL UNIQUE,
    active BOOLEAN NOT NULL DEFAULT FALSE,
    activated_by UUID REFERENCES users(id) ON DELETE SET NULL,
    activated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE moderation_keywords
    ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general',
    ADD COLUMN IF NOT EXISTS weight INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS phrase BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS policy_version TEXT NOT NULL DEFAULT 'legacy';

ALTER TABLE moderation_queue
    ADD COLUMN IF NOT EXISTS reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS score INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS outcome TEXT NOT NULL DEFAULT 'warn',
    ADD COLUMN IF NOT EXISTS policy_version TEXT NOT NULL DEFAULT 'legacy',
    ADD COLUMN IF NOT EXISTS subject_pseudonym TEXT,
    ADD COLUMN IF NOT EXISTS retention_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS legal_hold BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS messaging_restricted_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS moderation_case_access (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES moderation_queue(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'community_moderator')),
    purpose TEXT NOT NULL,
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_decisions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES moderation_queue(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('no_action', 'reminder', 'warning', 'message_restriction', 'suspension', 'permanent_ban', 'legal_escalation')),
    reason TEXT NOT NULL,
    statement_of_reasons TEXT NOT NULL,
    automation_contributed BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS moderation_appeals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    case_id UUID NOT NULL REFERENCES moderation_queue(id) ON DELETE CASCADE,
    appellant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'upheld', 'reversed')),
    reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    review_reason TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_target ON admin_audit_log(target_type, target_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_logs_level_created ON auth_logs(level, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_logs_event_created ON auth_logs(event, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_logs_email_created ON auth_logs(LOWER(email), created_at DESC) WHERE email IS NOT NULL;

-- Cockpit d'enquête de modération : appliquer la migration idempotente
-- migrations/20260718_moderation_investigation_cockpit.sql après ce schéma de base.
CREATE INDEX IF NOT EXISTS idx_conciergerie_requests_created ON conciergerie_requests(created_at DESC);
CREATE INDEX idx_events_date ON events(event_date);
CREATE INDEX idx_events_creator ON events(creator_id);
CREATE INDEX idx_event_participants_event_id ON event_participants(event_id);
CREATE INDEX idx_event_participants_user_id ON event_participants(user_id);

-- Compliance foundation. Kept aligned with the additive production migration.
-- Compliance foundation: additive, idempotent and disabled by application flags.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS compliance_audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  sequence_id BIGSERIAL UNIQUE NOT NULL,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  previous_hash CHAR(64),
  entry_hash CHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_compliance_audit_entity
  ON compliance_audit_log(entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compliance_audit_actor
  ON compliance_audit_log(actor_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS compliance_safety_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  surface TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('block', 'hold')),
  categories TEXT[] NOT NULL,
  rule_ids TEXT[] NOT NULL,
  content_hmac CHAR(64) NOT NULL,
  masked_excerpt TEXT,
  engine_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_compliance_safety_actor_created
  ON compliance_safety_events(actor_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_compliance_safety_hmac_created
  ON compliance_safety_events(content_hmac, created_at DESC);

ALTER TABLE moderation_case_access
  ADD COLUMN IF NOT EXISTS access_reason TEXT,
  ADD COLUMN IF NOT EXISTS scope_basis TEXT,
  ADD COLUMN IF NOT EXISTS authorized_by UUID REFERENCES users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'moderation_investigations'::regclass
      AND conname = 'moderation_investigations_category_check'
      AND pg_get_constraintdef(oid) NOT LIKE '%external_contact%'
  ) THEN
    ALTER TABLE moderation_investigations
      DROP CONSTRAINT moderation_investigations_category_check;
    ALTER TABLE moderation_investigations
      ADD CONSTRAINT moderation_investigations_category_check
      CHECK (category IN ('paid_solicitation', 'external_contact', 'safety', 'harassment', 'fraud', 'other'));
  END IF;
END
$$;
