-- One row per attempt at a test. Times are milliseconds since 1970.
CREATE TABLE attempts (
  id           TEXT PRIMARY KEY,
  -- Only a hash of the attempt's secret key is stored. If the database ever
  -- leaked, the hashes couldn't be used to open anyone's attempt.
  key_hash     TEXT NOT NULL,
  test_id      INTEGER NOT NULL,
  started_at   INTEGER NOT NULL,
  deadline     INTEGER NOT NULL,
  submitted_at INTEGER,
  answers      TEXT NOT NULL DEFAULT '{}', -- JSON: { "1": "TRUE", ... }
  flags        TEXT NOT NULL DEFAULT '[]', -- JSON: [4, 17]
  score        INTEGER
);
