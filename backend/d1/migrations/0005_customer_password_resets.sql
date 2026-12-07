CREATE TABLE customer_password_resets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX customer_password_reset_expiry ON customer_password_resets(expires_at);
