import { Hono } from 'hono';
import { acceptsAnswers, deadlineFor } from '../shared/timer';
import type { EssayState, Mock } from '../shared/types';
import { findOwned, type AppEnv, type Deps, type OwnedRow } from './context';
import { hashKey, newKey } from './keys';
import { readEssay } from './validate';

interface EssayRow extends OwnedRow {
  task1: string;
  task2: string;
}

/** Writing: start, save, hand in. Essays are stored as written and never graded. */
export function essayRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv & { Variables: { essay: EssayRow; mock: Mock } }>();

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { testId?: unknown } | null;
    const mock = mocks.find((m) => m.id === body?.testId);
    if (!mock) return c.json({ error: 'no_such_test' }, 400);
    const id = crypto.randomUUID();
    const key = newKey();
    const startedAt = now();
    await c.env.DB.prepare('INSERT INTO essays (id, key_hash, user_id, test_id, started_at, deadline) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, await hashKey(key), c.get('user')?.id ?? null, mock.id, startedAt, deadlineFor(startedAt))
      .run();
    return c.json({ id, key }, 201);
  });

  app.use('/:id/*', async (c, next) => {
    const essay = await findOwned<EssayRow>(c, 'essays');
    const mock = mocks.find((m) => m.id === essay?.test_id);
    if (!essay || !mock) return c.json({ error: 'not_found' }, 404);
    c.set('essay', essay);
    c.set('mock', mock);
    await next();
  });

  const isFinished = (e: EssayRow) => e.submitted_at !== null || !acceptsAnswers(e.deadline, now());

  app.get('/:id/state', (c) => {
    const e = c.get('essay');
    const { task1, task2 } = c.get('mock');
    const state: EssayState = {
      id: e.id,
      testId: e.test_id,
      task1,
      task2,
      text: { task1: e.task1, task2: e.task2 },
      deadline: e.deadline,
      serverNow: now(),
      finished: isFinished(e),
    };
    return c.json(state);
  });

  /** One statement saves the text and, when handing in, also closes the essay. */
  async function save(db: D1Database, e: EssayRow, body: unknown, submittedAt: number | null) {
    const text = readEssay(body);
    if (!text) return 'bad_essay';
    if (isFinished(e)) return 'time_up';
    const { meta } = await db
      .prepare('UPDATE essays SET task1 = ?, task2 = ?, submitted_at = ? WHERE id = ? AND submitted_at IS NULL')
      .bind(text.task1, text.task2, submittedAt, e.id)
      .run();
    return meta.changes > 0 ? 'saved' : 'time_up';
  }

  app.put('/:id/text', async (c) => {
    const outcome = await save(c.env.DB, c.get('essay'), await c.req.json().catch(() => null), null);
    if (outcome === 'saved') return c.json({ savedAt: now() });
    return c.json({ error: outcome }, outcome === 'bad_essay' ? 400 : 409);
  });

  app.post('/:id/submit', async (c) => {
    const e = c.get('essay');
    const outcome = await save(c.env.DB, e, await c.req.json().catch(() => null), Math.min(now(), e.deadline));
    if (outcome === 'bad_essay') return c.json({ error: outcome }, 400);
    // Too late? The text saved in time stays, and the essay is over either way.
    return c.json({ ok: true });
  });

  return app;
}
