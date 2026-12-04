-- Sign-in sessions. Only a SHA-256 hash of the cookie token is stored.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_user ON sessions (user_id);

-- Which words the test used, and per-key hits and misses as JSON
-- ({"a": [hits, misses], ...}) for targeted practice.
ALTER TABLE results ADD COLUMN source TEXT NOT NULL DEFAULT 'common';
ALTER TABLE results ADD COLUMN key_stats TEXT;
