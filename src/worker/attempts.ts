import { Hono } from 'hono';
import { toPublicTest } from '../shared/content';
import { markTest } from '../shared/marking';
import { acceptsAnswers, secondsUsed } from '../shared/timer';
import type { Answers, AttemptState, Mock, TestResult } from '../shared/types';
import { findOwned, type AppEnv, type Deps, type OwnedRow } from './context';
import { deleteGuestWork } from './delete';
import { focusState, reportFor, saveAbsences } from './focus';
import { startWork } from './start';
import { readProgress } from './validate';

export interface AttemptRow extends OwnedRow {
  answers: string;
  flags: string;
  score: number | null;
}

/** Marks a test and closes it. Does nothing if it was already closed. */
export async function finishAttempt(db: D1Database, a: AttemptRow, mock: Mock, now: number, answers: Answers, flags: number[]) {
  if (a.submitted_at !== null) return { finishedAt: a.submitted_at, score: a.score };
  const finishedAt = Math.min(now, a.deadline);
  const { score } = markTest(mock, answers, flags, 0);
  await db
    .prepare('UPDATE attempts SET submitted_at = ?, score = ? WHERE id = ? AND submitted_at IS NULL')
    .bind(finishedAt, score, a.id)
    .run();
  return { finishedAt, score };
}

/** Reading tests: start, save, submit, result. */
export function attemptRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv & { Variables: { attempt: AttemptRow; mock: Mock } }>();

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { testId?: unknown; focus?: unknown } | null;
    const mock = mocks.find((m) => m.id === body?.testId);
    if (!mock) return c.json({ error: 'no_such_test' }, 400);
    const work = { testId: mock.id, userId: c.get('user')?.id ?? null, focus: body?.focus === true };
    return c.json(await startWork(c.env.DB, 'attempts', work, now()), 201);
  });

  app.use('/:id/*', async (c, next) => {
    const attempt = await findOwned<AttemptRow>(c, 'attempts');
    const mock = mocks.find((m) => m.id === attempt?.test_id);
    if (!attempt || !mock) return c.json({ error: 'not_found' }, 404);
    c.set('attempt', attempt);
    c.set('mock', mock);
    await next();
  });

  const isFinished = (a: AttemptRow) => a.submitted_at !== null || !acceptsAnswers(a.deadline, now());

  app.get('/:id/state', async (c) => {
    const a = c.get('attempt');
    const state: AttemptState = {
      id: a.id,
      test: toPublicTest(c.get('mock')),
      answers: JSON.parse(a.answers) as Answers,
      flags: JSON.parse(a.flags) as number[],
      startedAt: a.started_at,
      deadline: a.deadline,
      serverNow: now(),
      finished: isFinished(a),
      focus: await focusState(c.env.DB, 'attempts', a),
    };
    return c.json(state);
  });

  /** Saves answers, unless the test is over. The SQL checks again, so a late save can't slip in after a submit. */
  async function save(db: D1Database, a: AttemptRow, answers: Answers, flags: number[]): Promise<boolean> {
    if (isFinished(a)) return false;
    const { meta } = await db
      .prepare('UPDATE attempts SET answers = ?, flags = ? WHERE id = ? AND submitted_at IS NULL')
      .bind(JSON.stringify(answers), JSON.stringify(flags), a.id)
      .run();
    return meta.changes > 0;
  }

  app.put('/:id/answers', async (c) => {
    const progress = readProgress(await c.req.json().catch(() => null), c.get('mock'));
    if (!progress) return c.json({ error: 'bad_answers' }, 400);
    const saved = await save(c.env.DB, c.get('attempt'), progress.answers, progress.flags);
    return saved ? c.json({ savedAt: now() }) : c.json({ error: 'time_up' }, 409);
  });

  app.post('/:id/absences', async (c) => {
    const problem = await saveAbsences(c.env.DB, 'attempts', c.get('attempt'), await c.req.json().catch(() => null), now());
    return problem ? c.json({ error: problem }, problem === 'bad_absences' ? 400 : 409) : c.json({ ok: true });
  });

  app.post('/:id/submit', async (c) => {
    const a = c.get('attempt');
    const progress = readProgress(await c.req.json().catch(() => null), c.get('mock'));
    if (!progress) return c.json({ error: 'bad_answers' }, 400);
    // Too late? Then the answers sent now don't count, only the ones saved in time.
    const saved = await save(c.env.DB, a, progress.answers, progress.flags);
    const { answers, flags } = saved ? progress : { answers: JSON.parse(a.answers), flags: JSON.parse(a.flags) };
    await finishAttempt(c.env.DB, a, c.get('mock'), now(), answers, flags);
    return c.json({ ok: true });
  });

  // The only place where correct answers leave the server, and only once the test is over.
  app.get('/:id/result', async (c) => {
    const a = c.get('attempt');
    const mock = c.get('mock');
    if (!isFinished(a)) return c.json({ error: 'not_finished' }, 409);
    const answers = JSON.parse(a.answers) as Answers;
    const flags = JSON.parse(a.flags) as number[];
    const { finishedAt } = await finishAttempt(c.env.DB, a, mock, now(), answers, flags);
    const focus = await reportFor(c.env.DB, 'attempts', { ...a, submitted_at: finishedAt });
    return c.json({ ...markTest(mock, answers, flags, secondsUsed(a.started_at, finishedAt)), focus } satisfies TestResult);
  });

  app.post('/:id/delete', async (c) => {
    const deleted = await deleteGuestWork(c.env.DB, 'attempts', c.get('attempt'));
    return deleted ? c.json({ ok: true }) : c.json({ error: 'in_account' }, 409);
  });

  return app;
}
