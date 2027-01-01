-- « J'aime » sur les publications du mur : un seul par membre et par publication.
CREATE TABLE IF NOT EXISTS wall_post_likes (
  post_id UUID NOT NULL REFERENCES wall_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_wall_post_likes_user ON wall_post_likes (user_id);
