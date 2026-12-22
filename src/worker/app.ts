import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { toPublicTest, toSummary } from '../shared/content';
import { markTest } from '../shared/marking';
import { acceptsAnswers, deadlineFor, secondsUsed } from '../shared/timer';
import type { Answers, AttemptState, Mock } from '../shared/types';
import { hashKey, newKey } from './keys';
import { readProgress } from './validate';

interface Env {
  DB: D1Database;
}

interface AttemptRow {
  id: string;
  test_id: number;
  started_at: number;
  deadline: number;
  submitted_at: number | null;
  answers: string;
  flags: string;
}

/**
 * The API. `now` is the clock; tests pass in their own so they can jump
 * past the deadline without waiting an hour.
 */
export function createApp(mocks: Mock[], now: () => number = Date.now) {
  const app = new Hono<{ Bindings: Env; Variables: { attempt: AttemptRow; mock: Mock } }>().basePath('/api');
  const findMock = (id: unknown) => mocks.find((m) => m.id === id);

  app.use(bodyLimit({ maxSize: 32 * 1024, onError: (c) => c.json({ error: 'too_big' }, 413) }));
  app.use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store'); // answers and results must not be cached
    c.header('X-Content-Type-Options', 'nosniff');
  });
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  app.onError((err, c) => {
    console.error(err); // details go to the server log, not to the browser
    return c.json({ error: 'server_error' }, 500);
  });

  app.get('/tests', (c) => c.json(mocks.map(toSummary)));

  // Starting a test: the server notes the time, so the browser can't change it.
  app.post('/attempts', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { testId?: unknown } | null;
    const mock = findMock(body?.testId);
    if (!mock) return c.json({ error: 'no_such_test' }, 400);
    const id = crypto.randomUUID();
    const key = newKey();
    const startedAt = now();
    await c.env.DB.prepare('INSERT INTO attempts (id, key_hash, test_id, started_at, deadline) VALUES (?, ?, ?, ?, ?)')
      .bind(id, await hashKey(key), mock.id, startedAt, deadlineFor(startedAt))
      .run();
    return c.json({ id, key }, 201);
  });

  // Everything below needs the attempt's key. A wrong key and a wrong id get
  // the same reply, so the API doesn't reveal which attempts exist.
  app.use('/attempts/:id/*', async (c, next) => {
    const key = c.req.header('Authorization')?.replace(/^Bearer /, '') ?? '';
    const attempt = await c.env.DB.prepare('SELECT * FROM attempts WHERE id = ? AND key_hash = ?')
      .bind(c.req.param('id'), await hashKey(key))
      .first<AttemptRow>();
    const mock = findMock(attempt?.test_id);
    if (!attempt || !mock) return c.json({ error: 'not_found' }, 404);
    c.set('attempt', attempt);
    c.set('mock', mock);
    await next();
  });

  const isFinished = (a: AttemptRow) => a.submitted_at !== null || !acceptsAnswers(a.deadline, now());

  app.get('/attempts/:id/state', (c) => {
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

  app.put('/attempts/:id/answers', async (c) => {
    const progress = readProgress(await c.req.json().catch(() => null), c.get('mock'));
    if (!progress) return c.json({ error: 'bad_answers' }, 400);
    const saved = await save(c.env.DB, c.get('attempt'), progress.answers, progress.flags);
    return saved ? c.json({ savedAt: now() }) : c.json({ error: 'time_up' }, 409);
  });

  app.post('/attempts/:id/submit', async (c) => {
    const a = c.get('attempt');
    const mock = c.get('mock');
    const progress = readProgress(await c.req.json().catch(() => null), mock);
    if (!progress) return c.json({ error: 'bad_answers' }, 400);
    // Too late? Then the answers sent now don't count, only the ones saved in time.
    const saved = await save(c.env.DB, a, progress.answers, progress.flags);
    const { answers, flags } = saved ? progress : { answers: JSON.parse(a.answers), flags: JSON.parse(a.flags) };
    await finish(c.env.DB, a, mock, answers, flags);
    return c.json({ ok: true });
  });

  /** Marks the test and closes it. Does nothing if it was already closed. */
  async function finish(db: D1Database, a: AttemptRow, mock: Mock, answers: Answers, flags: number[]): Promise<number> {
    if (a.submitted_at !== null) return a.submitted_at;
    const finishedAt = Math.min(now(), a.deadline);
    const { score } = markTest(mock, answers, flags, 0);
    await db
      .prepare('UPDATE attempts SET submitted_at = ?, score = ? WHERE id = ? AND submitted_at IS NULL')
      .bind(finishedAt, score, a.id)
      .run();
    return finishedAt;
  }

  // The only place where correct answers leave the server, and only once the test is over.
  app.get('/attempts/:id/result', async (c) => {
    const a = c.get('attempt');
    if (!isFinished(a)) return c.json({ error: 'not_finished' }, 409);
    const answers = JSON.parse(a.answers) as Answers;
    const flags = JSON.parse(a.flags) as number[];
    const finishedAt = await finish(c.env.DB, a, c.get('mock'), answers, flags);
    return c.json(markTest(c.get('mock'), answers, flags, secondsUsed(a.started_at, finishedAt)));
  });

  return app;
}
