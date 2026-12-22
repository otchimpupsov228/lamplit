import { Hono } from 'hono';
import { markTest } from '../shared/marking';
import { acceptsAnswers } from '../shared/timer';
import type { History, QuestionType, Tally, User } from '../shared/types';
import { finishAttempt, type AttemptRow } from './attempts';
import { needsAccount, type AppEnv, type Deps, type OwnedRow } from './context';
import { deleteAccount } from './delete';
import { hashKey } from './keys';
import { readKeys, readUser } from './validate';

/** How many of the latest tests count towards "weakest question types". */
const RECENT_TESTS = 10;

/** The signed-in person's own profile and history. */
export function meRoutes({ mocks, now }: Deps) {
  const app = new Hono<AppEnv>();

  app.get('/', (c) => {
    if (!c.get('userId')) return c.json({ error: 'sign_in_first' }, 401);
    const user = c.get('user');
    const me: User | null = user && { name: user.name, role: user.role };
    return c.json({ user: me });
  });

  // The last step of signing up: a name to show, and student or teacher.
  app.post('/', async (c) => {
    const userId = c.get('userId');
    if (!userId) return c.json({ error: 'sign_in_first' }, 401);
    const user = readUser(await c.req.json().catch(() => null));
    if (!user) return c.json({ error: 'bad_profile' }, 400);
    // The role can't be changed later, so an existing profile stays as it is.
    const { meta } = await c.env.DB.prepare('INSERT INTO users (id, name, role, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(userId, user.name, user.role, now())
      .run();
    return meta.changes > 0 ? c.json({ user }, 201) : c.json({ error: 'already_exists' }, 409);
  });

  // Works without a profile too, so trying again after a lost connection is fine.
  // The sign-in itself, with the email address, is deleted by the browser at Clerk.
  app.post('/delete', async (c) => {
    const userId = c.get('userId');
    if (!userId) return c.json({ error: 'sign_in_first' }, 401);
    await deleteAccount(c.env.DB, userId);
    return c.json({ ok: true });
  });

  // Moves tests taken as a guest on this device into the account. Each one needs
  // its key, and one that already has an owner is left alone.
  app.post('/claim', needsAccount, async (c) => {
    const body = (await c.req.json().catch(() => null)) as { attempts?: unknown; essays?: unknown } | null;
    const attempts = readKeys(body?.attempts);
    const essays = readKeys(body?.essays);
    if (!attempts || !essays) return c.json({ error: 'bad_keys' }, 400);
    const claim = async (table: 'attempts' | 'essays', { id, key }: { id: string; key: string }) =>
      c.env.DB.prepare(`UPDATE ${table} SET user_id = ? WHERE id = ? AND key_hash = ? AND user_id IS NULL`).bind(c.get('user')!.id, id, await hashKey(key));
    const updates = await Promise.all([...attempts.map((a) => claim('attempts', a)), ...essays.map((e) => claim('essays', e))]);
    const results = updates.length > 0 ? await c.env.DB.batch(updates) : [];
    return c.json({ claimed: results.reduce((sum, r) => sum + r.meta.changes, 0) });
  });

  app.get('/history', needsAccount, async (c) => {
    const mine = <Row>(table: 'attempts' | 'essays') =>
      c.env.DB.prepare(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY started_at DESC LIMIT 100`).bind(c.get('user')!.id).all<Row>();
    const [attempts, essays] = await Promise.all([mine<AttemptRow>('attempts'), mine<OwnedRow>('essays')]);

    const history: History = { attempts: [], essays: [], types: [] };
    const types = new Map<QuestionType, Tally>();
    let counted = 0;
    for (const a of attempts.results) {
      const mock = mocks.find((m) => m.id === a.test_id);
      if (!mock) continue;
      const item = { id: a.id, testId: a.test_id, startedAt: a.started_at };
      if (a.submitted_at === null && acceptsAnswers(a.deadline, now())) {
        history.attempts.push({ ...item, finished: false, score: null });
        continue;
      }
      const answers = JSON.parse(a.answers);
      const flags = JSON.parse(a.flags);
      // A test nobody submitted is marked the first time it's needed.
      const { score } = await finishAttempt(c.env.DB, a, mock, now(), answers, flags);
      history.attempts.push({ ...item, finished: true, score });
      if (counted++ >= RECENT_TESTS) continue;
      for (const t of markTest(mock, answers, flags, 0).types) {
        const sum = types.get(t.type) ?? { correct: 0, total: 0 };
        types.set(t.type, { correct: sum.correct + t.correct, total: sum.total + t.total });
      }
    }
    history.types = [...types].map(([type, tally]) => ({ type, ...tally }));
    history.essays = essays.results.map((e) => ({
      id: e.id,
      testId: e.test_id,
      startedAt: e.started_at,
      finished: e.submitted_at !== null || !acceptsAnswers(e.deadline, now()),
    }));
    return c.json(history);
  });

  return app;
}
