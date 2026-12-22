import { Hono } from 'hono';
import { acceptsAnswers } from '../shared/timer';
import type { EssayState, Mock } from '../shared/types';
import { findOwned, type AppEnv, type Deps, type OwnedRow } from './context';
import { deleteGuestWork } from './delete';
import { focusState, reportFor, saveAbsences } from './focus';
import { startWork } from './start';
import { readEssay } from './validate';

export interface EssayRow extends OwnedRow {
  task1: string;
  task2: string;
}

export const toEssayState = (e: EssayRow, { task1, task2 }: Mock, serverNow: number, finished: boolean): EssayState => ({
  id: e.id,
  testId: e.test_id,
  task1,
  task2,
  text: { task1: e.task1, task2: e.task2 },
  deadline: e.deadline,
  serverNow,
  finished,
  focus: null,
  report: null,
});

/** Writing: start, save, hand in. Essays are stored as written and never graded. */
export function essayRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv & { Variables: { essay: EssayRow; mock: Mock } }>();

  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { testId?: unknown; focus?: unknown } | null;
    const mock = mocks.find((m) => m.id === body?.testId);
    if (!mock) return c.json({ error: 'no_such_test' }, 400);
    const work = { testId: mock.id, userId: c.get('user')?.id ?? null, focus: body?.focus === true };
    return c.json(await startWork(c.env.DB, 'essays', work, now()), 201);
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

  app.get('/:id/state', async (c) => {
    const e = c.get('essay');
    const state = toEssayState(e, c.get('mock'), now(), isFinished(e));
    if (state.finished) state.report = await reportFor(c.env.DB, 'essays', e);
    else state.focus = await focusState(c.env.DB, 'essays', e);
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

  app.post('/:id/absences', async (c) => {
    const problem = await saveAbsences(c.env.DB, 'essays', c.get('essay'), await c.req.json().catch(() => null), now());
    return problem ? c.json({ error: problem }, problem === 'bad_absences' ? 400 : 409) : c.json({ ok: true });
  });

  app.post('/:id/submit', async (c) => {
    const e = c.get('essay');
    const outcome = await save(c.env.DB, e, await c.req.json().catch(() => null), Math.min(now(), e.deadline));
    if (outcome === 'bad_essay') return c.json({ error: outcome }, 400);
    // Too late? The text saved in time stays, and the essay is over either way.
    return c.json({ ok: true });
  });

  app.post('/:id/delete', async (c) => {
    const deleted = await deleteGuestWork(c.env.DB, 'essays', c.get('essay'));
    return deleted ? c.json({ ok: true }) : c.json({ error: 'in_account' }, 409);
  });

  return app;
}
