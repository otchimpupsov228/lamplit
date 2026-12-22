-- People with an account. No email here: only the sign-in service has it.
CREATE TABLE users (
  id         TEXT PRIMARY KEY, -- the id from the sign-in service
  name       TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('student', 'teacher')),
  created_at INTEGER NOT NULL
);

-- Empty for guests. Once an attempt has an owner, only the owner can open it.
ALTER TABLE attempts ADD COLUMN user_id TEXT REFERENCES users (id) ON DELETE CASCADE;
CREATE INDEX attempts_by_user ON attempts (user_id, started_at);

CREATE TABLE essays (
  id           TEXT PRIMARY KEY,
  key_hash     TEXT NOT NULL,
  user_id      TEXT REFERENCES users (id) ON DELETE CASCADE,
  test_id      INTEGER NOT NULL,
  started_at   INTEGER NOT NULL,
  deadline     INTEGER NOT NULL,
  submitted_at INTEGER,
  task1        TEXT NOT NULL DEFAULT '',
  task2        TEXT NOT NULL DEFAULT ''
);
CREATE INDEX essays_by_user ON essays (user_id, started_at);
