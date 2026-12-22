import { Hono } from 'hono';
import { markTest, questionStats, scoreOf } from '../shared/marking';
import { acceptsAnswers, GRACE_MS, secondsUsed } from '../shared/timer';
import type { Answers, Assignment, AssignmentDetail, Kind, Mock, StudentRow, StudentWork } from '../shared/types';
import { countWords } from '../shared/words';
import type { AttemptRow } from './attempts';
import { needsTeacher, TABLES, type AppEnv, type Deps, type OwnedRow } from './context';
import { toEssayState, type EssayRow } from './essays';
import { reportFor, reportsFor } from './focus';
import { newKey } from './keys';
import { readAssignment } from './validate';

export const MAX_ASSIGNMENTS = 50;

export interface AssignmentRow {
  id: string;
  token: string;
  teacher_id: string;
  name: string;
  kind: Kind;
  test_id: number;
  created_at: number;
  closed_at: number | null;
}
type CountedRow = AssignmentRow & { started: number; finished: number };
/** `student` is the account's display name, or null for a guest. */
type WorkRow = OwnedRow & { guest_name: string | null; student: string | null };

/** The only name a teacher ever gets. Emails aren't even in our database. */
const shownName = (row: WorkRow) => (row.guest_name === null ? (row.student ?? 'Student') : `Guest: ${row.guest_name}`);

/** The teacher's side: their own assignments, and the work done through them. */
export function assignmentRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv & { Variables: { assignment: CountedRow; mock: Mock } }>();
  app.use(needsTeacher);

  const isFinished = (row: OwnedRow) => row.submitted_at !== null || !acceptsAnswers(row.deadline, now());
  // A test nobody handed in ended when its time ran out.
  const timeUsed = (row: OwnedRow) => secondsUsed(row.started_at, row.submitted_at ?? row.deadline);

  const toAssignment = (row: CountedRow): Assignment => ({
    id: row.id,
    token: row.token,
    name: row.name,
    kind: row.kind,
    testId: row.test_id,
    createdAt: row.created_at,
    closed: row.closed_at !== null,
    started: row.started,
    finished: row.finished,
  });

  /** Every query for assignments goes through here, so it always asks for the teacher's own. */
  async function mine(db: D1Database, teacherId: string, id?: string): Promise<CountedRow[]> {
    const count = (table: string, more = '') =>
      `(SELECT COUNT(*) FROM ${table} w WHERE w.assignment_id = a.id ${more})`;
    const done = 'AND (w.submitted_at IS NOT NULL OR w.deadline < ?2)';
    const { results } = await db
      .prepare(
        `SELECT a.*, ${count('attempts')} + ${count('essays')} AS started, ${count('attempts', done)} + ${count('essays', done)} AS finished
         FROM assignments a WHERE a.teacher_id = ?1 ${id === undefined ? '' : 'AND a.id = ?3'} ORDER BY a.created_at DESC`,
      )
      .bind(teacherId, now() - GRACE_MS, ...(id === undefined ? [] : [id]))
      .all<CountedRow>();
    return results;
  }

  app.get('/', async (c) => c.json((await mine(c.env.DB, c.get('user')!.id)).map(toAssignment)));

  app.post('/', async (c) => {
    const input = readAssignment(await c.req.json().catch(() => null));
    if (!input || !mocks.some((m) => m.id === input.testId)) return c.json({ error: 'bad_assignment' }, 400);
    const id = crypto.randomUUID();
    const { meta } = await c.env.DB.prepare(
      `INSERT INTO assignments (id, token, teacher_id, name, kind, test_id, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7 WHERE (SELECT COUNT(*) FROM assignments WHERE teacher_id = ?3) < ?8`,
    )
      .bind(id, newKey(), c.get('user')!.id, input.name, input.kind, input.testId, now(), MAX_ASSIGNMENTS)
      .run();
    return meta.changes > 0 ? c.json({ id }, 201) : c.json({ error: 'too_many_assignments' }, 409);
  });

  // Someone else's assignment looks the same as one that doesn't exist.
  const findMine = async (db: D1Database, teacherId: string, id: string) => (await mine(db, teacherId, id))[0];
  app.use('/:id/*', async (c, next) => {
    const assignment = await findMine(c.env.DB, c.get('user')!.id, c.req.param('id'));
    const mock = mocks.find((m) => m.id === assignment?.test_id);
    if (!assignment || !mock) return c.json({ error: 'not_found' }, 404);
    c.set('assignment', assignment);
    c.set('mock', mock);
    await next();
  });

  // Closing stops new students. Anyone who already started can finish.
  app.post('/:id/close', async (c) => {
    await c.env.DB.prepare('UPDATE assignments SET closed_at = ? WHERE id = ?').bind(now(), c.get('assignment').id).run();
    return c.json({ ok: true });
  });
  app.post('/:id/open', async (c) => {
    await c.env.DB.prepare('UPDATE assignments SET closed_at = NULL WHERE id = ?').bind(c.get('assignment').id).run();
    return c.json({ ok: true });
  });
  // The students keep their work: see 0003_assignments.sql.
  app.post('/:id/delete', async (c) => {
    await c.env.DB.prepare('DELETE FROM assignments WHERE id = ?').bind(c.get('assignment').id).run();
    return c.json({ ok: true });
  });

  const work = <Row extends WorkRow>(db: D1Database, a: AssignmentRow, only = '') =>
    db
      .prepare(
        `SELECT w.*, users.name AS student FROM ${TABLES[a.kind]} w LEFT JOIN users ON users.id = w.user_id
         WHERE w.assignment_id = ?1 AND (?2 = '' OR w.id = ?2) ORDER BY w.started_at DESC`,
      )
      .bind(a.id, only)
      .all<Row>();

  app.get('/:id/dashboard', async (c) => {
    const a = c.get('assignment');
    const mock = c.get('mock');
    const detail: AssignmentDetail = { assignment: toAssignment(a), students: [], questions: [] };
    const basics = (row: WorkRow): StudentRow => {
      const finished = isFinished(row);
      return { id: row.id, name: shownName(row), startedAt: row.started_at, finished, secondsUsed: finished ? timeUsed(row) : null, score: null, words: null, focus: null };
    };
    /** Fills in the focus column, for finished work only. */
    const addFocus = async (rows: WorkRow[]) => {
      const reports = await reportsFor(c.env.DB, TABLES[a.kind], a.id, rows.filter(isFinished));
      for (const student of detail.students) {
        const report = reports.get(student.id);
        if (report) student.focus = { times: report.times, totalSeconds: report.totalSeconds };
      }
    };
    if (a.kind === 'writing') {
      const { results } = await work<WorkRow & EssayRow>(c.env.DB, a);
      detail.students = results.map((row) => ({ ...basics(row), words: isFinished(row) ? [countWords(row.task1), countWords(row.task2)] : null }));
      await addFocus(results);
    } else {
      const { results } = await work<WorkRow & AttemptRow>(c.env.DB, a);
      const finished: Answers[] = [];
      detail.students = results.map((row) => {
        if (!isFinished(row)) return basics(row);
        const answers = JSON.parse(row.answers) as Answers;
        finished.push(answers);
        return { ...basics(row), score: row.score ?? scoreOf(mock, answers) };
      });
      detail.questions = questionStats(mock, finished);
      await addFocus(results);
    }
    return c.json(detail);
  });

  // One student's work, once it's finished.
  app.get('/:id/work/:work', async (c) => {
    const a = c.get('assignment');
    const mock = c.get('mock');
    const row = (await work<WorkRow>(c.env.DB, a, c.req.param('work'))).results[0];
    if (!row) return c.json({ error: 'not_found' }, 404);
    if (!isFinished(row)) return c.json({ error: 'not_finished' }, 409);
    const answer: StudentWork = { name: shownName(row), assignment: a.name, result: null, essay: null };
    const focus = await reportFor(c.env.DB, TABLES[a.kind], row);
    if (a.kind === 'writing') answer.essay = { ...toEssayState(row as WorkRow & EssayRow, mock, now(), true), report: focus };
    else {
      const { answers } = row as WorkRow & AttemptRow;
      answer.result = { ...markTest(mock, JSON.parse(answers), [], timeUsed(row)), focus }; // flags are the student's own notes
    }
    return c.json(answer);
  });

  return app;
}
