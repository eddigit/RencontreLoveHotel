-- Replayed agent calls must never send the same message twice. No message content is stored here.
CREATE TABLE IF NOT EXISTS mcp_idempotency_keys (
  agent_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  tool TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (agent_id, idempotency_key)
);
