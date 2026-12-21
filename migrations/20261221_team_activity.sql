-- Apply as one transaction. Keep all existing categories and topics.
ALTER TABLE team_topics DROP CONSTRAINT IF EXISTS team_topics_category_check;
ALTER TABLE team_topics ADD CONSTRAINT team_topics_category_check CHECK
  (category IN ('work','reflection','idea','event','organisation','request','improvement','bug','suspicion','partner'));

CREATE TABLE IF NOT EXISTS team_stream (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  body TEXT CHECK (char_length(btrim(body)) BETWEEN 1 AND 3000),
  parent_id BIGINT REFERENCES team_stream(id) ON DELETE SET NULL,
  topic_id UUID REFERENCES team_topics(id) ON DELETE CASCADE,
  reply_id UUID REFERENCES team_replies(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((body IS NOT NULL AND topic_id IS NULL AND reply_id IS NULL)
    OR (body IS NULL AND topic_id IS NOT NULL AND parent_id IS NULL))
);
CREATE TABLE IF NOT EXISTS team_reads (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_id BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS team_partner_proposals (
  topic_id UUID PRIMARY KEY REFERENCES team_topics(id) ON DELETE CASCADE,
  venue_name TEXT NOT NULL, venue_type TEXT NOT NULL, city TEXT NOT NULL,
  website TEXT, contact_email TEXT,
  decision TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','accepted','declined')),
  decision_by UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  reason TEXT,
  partner_id UUID REFERENCES partners(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS team_pending_venue
  ON team_partner_proposals (lower(btrim(venue_name)), lower(btrim(city))) WHERE decision = 'pending';
REVOKE ALL ON team_stream, team_reads, team_partner_proposals FROM PUBLIC;
ALTER TABLE team_stream ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_partner_proposals ENABLE ROW LEVEL SECURITY;

-- One shared timeline, without copying private topic or reply content.
CREATE OR REPLACE FUNCTION joug_team_activity() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_TABLE_NAME = 'team_topics' THEN
    INSERT INTO public.team_stream (author_id, topic_id) VALUES (NEW.author_id, NEW.id);
  ELSE
    INSERT INTO public.team_stream (author_id, topic_id, reply_id) VALUES (NEW.author_id, NEW.topic_id, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER joug_team_topic_activity AFTER INSERT ON team_topics
FOR EACH ROW EXECUTE FUNCTION joug_team_activity();
CREATE OR REPLACE TRIGGER joug_team_reply_activity AFTER INSERT ON team_replies
FOR EACH ROW EXECUTE FUNCTION joug_team_activity();
