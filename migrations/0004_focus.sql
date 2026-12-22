-- The focus report. It's only recorded if the student agreed before starting:
-- empty means "not recorded" (including every test from before this existed).
ALTER TABLE attempts ADD COLUMN focus_agreed_at INTEGER;
ALTER TABLE essays ADD COLUMN focus_agreed_at INTEGER;

-- Each time a student left the test screen. Only times: never what they opened.
-- A row belongs to an attempt or to an essay, and is deleted together with it.
CREATE TABLE absences (
  attempt_id  TEXT REFERENCES attempts (id) ON DELETE CASCADE,
  essay_id    TEXT REFERENCES essays (id) ON DELETE CASCADE,
  left_at     INTEGER NOT NULL,
  returned_at INTEGER, -- empty while the student is away
  CHECK ((attempt_id IS NULL) <> (essay_id IS NULL))
);
-- The same absence can arrive twice (once more after a lost connection), so it can only be stored once.
CREATE UNIQUE INDEX absences_by_attempt ON absences (attempt_id, left_at);
CREATE UNIQUE INDEX absences_by_essay ON absences (essay_id, left_at);
