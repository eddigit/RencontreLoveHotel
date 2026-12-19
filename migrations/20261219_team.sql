-- Private workspace. The application's PostgreSQL owner uses the server-side
-- role checks. Other database roles have no policies allowing access.
CREATE TABLE IF NOT EXISTS team_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('work','reflection','idea','event','organisation')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 150),
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done')),
  due_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS team_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic_id UUID NOT NULL REFERENCES team_topics(id) ON DELETE CASCADE,
  author_id UUID REFERENCES users(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_topics_recent ON team_topics(updated_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS team_replies_thread ON team_replies(topic_id, created_at, id);
REVOKE ALL ON team_topics, team_replies FROM PUBLIC;
ALTER TABLE team_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_replies ENABLE ROW LEVEL SECURITY;
