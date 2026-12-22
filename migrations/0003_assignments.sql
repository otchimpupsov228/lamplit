-- A test that a teacher gives to students through a link.
CREATE TABLE assignments (
  id         TEXT PRIMARY KEY,
  -- The random part of the link. Stored as it is, so the teacher can copy the
  -- link again. It lets people take the test, never see anyone's results.
  token      TEXT NOT NULL UNIQUE,
  -- Deleting a teacher's account deletes their assignments too.
  teacher_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('reading', 'writing')),
  test_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  closed_at  INTEGER
);
CREATE INDEX assignments_by_teacher ON assignments (teacher_id, created_at);

-- Work done through a link. When the assignment goes away, the work stays with
-- the student and only loses its connection to the teacher.
ALTER TABLE attempts ADD COLUMN assignment_id TEXT REFERENCES assignments (id) ON DELETE SET NULL;
ALTER TABLE attempts ADD COLUMN guest_name TEXT;
ALTER TABLE essays ADD COLUMN assignment_id TEXT REFERENCES assignments (id) ON DELETE SET NULL;
ALTER TABLE essays ADD COLUMN guest_name TEXT;
CREATE INDEX attempts_by_assignment ON attempts (assignment_id, user_id);
CREATE INDEX essays_by_assignment ON essays (assignment_id, user_id);

-- A nickname is only there for the teacher, so it goes when the assignment goes.
CREATE TRIGGER forget_nicknames BEFORE DELETE ON assignments BEGIN
  UPDATE attempts SET guest_name = NULL WHERE assignment_id = OLD.id;
  UPDATE essays SET guest_name = NULL WHERE assignment_id = OLD.id;
END;
