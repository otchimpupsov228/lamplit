import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { GRACE_MS, TEST_MS } from '../src/shared/timer';
import type { AttemptState, EssayState, History, TestResult } from '../src/shared/types';
import { createApp } from '../src/worker/app';
import { mocks } from './helpers';

// These run the real API against a real (temporary, in-memory) D1 database.

const START = 1_800_000_000_000;
let clock = START;
// In these tests a token is simply "user:<id>". Real tokens are tested in auth.test.ts.
const verify = async (token: string) => (token.startsWith('user:') ? token.slice(5) : null);
const app = createApp(mocks, { now: () => clock, verify });
let platform: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;

beforeAll(async () => {
  platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  for (const file of readdirSync('migrations').sort()) {
    const sql = readFileSync(`migrations/${file}`, 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ');
    await platform.env.DB.exec(sql.replaceAll(';', ';\n').trim());
  }
});
afterAll(() => platform.dispose());
beforeEach(() => {
  clock = START;
});

async function call(method: string, path: string, key?: string, body?: unknown, user?: string) {
  const headers: Record<string, string> = {};
  if (key) headers['X-Key'] = key;
  if (user) headers.Authorization = `Bearer user:${user}`;
  const res = await app.request(
    `/api${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    platform.env,
  );
  return { status: res.status, body: (await res.json()) as any };
}
const start = async () => (await call('POST', '/attempts', undefined, { testId: 1 })).body as { id: string; key: string };
const progress = (answers: Record<string, string>, flags: number[] = []) => ({ answers, flags });

describe('taking a test', () => {
  it('starts, saves, submits and marks', async () => {
    const { id, key } = await start();
    clock += 60_000;
    expect((await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE' }, [2]))).status).toBe(200);
    const state = (await call('GET', `/attempts/${id}/state`, key)).body as AttemptState;
    expect(state).toMatchObject({ answers: { 1: 'TRUE' }, flags: [2], finished: false, deadline: START + TEST_MS });

    clock += 60_000;
    await call('POST', `/attempts/${id}/submit`, key, progress({ 1: 'TRUE', 2: 'FALSE' }));
    const result = (await call('GET', `/attempts/${id}/result`, key)).body as TestResult;
    expect(result).toMatchObject({ score: 2, total: 40, secondsUsed: 120 });
  });

  it('never sends answers while the test is running', async () => {
    const { id, key } = await start();
    expect(JSON.stringify((await call('GET', `/attempts/${id}/state`, key)).body)).not.toMatch(/"(answer|alt|exp)":/);
    expect((await call('GET', `/attempts/${id}/result`, key)).body).toEqual({ error: 'not_finished' });
  });

  it('cannot be changed after submitting', async () => {
    const { id, key } = await start();
    await call('POST', `/attempts/${id}/submit`, key, progress({}));
    expect((await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE' }))).status).toBe(409);
    await call('POST', `/attempts/${id}/submit`, key, progress({ 1: 'TRUE' }));
    expect((await call('GET', `/attempts/${id}/result`, key)).body.score).toBe(0);
  });
});

describe('the 60-minute rule', () => {
  it('still accepts answers during the short grace time', async () => {
    const { id, key } = await start();
    clock = START + TEST_MS + GRACE_MS;
    expect((await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE' }))).status).toBe(200);
  });

  it('refuses answers after it, and only counts what was saved in time', async () => {
    const { id, key } = await start();
    await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE' }));
    clock = START + TEST_MS + GRACE_MS + 1;
    expect(await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE', 2: 'FALSE' }))).toMatchObject({
      status: 409,
      body: { error: 'time_up' },
    });
    await call('POST', `/attempts/${id}/submit`, key, progress({ 1: 'TRUE', 2: 'FALSE' }));
    expect((await call('GET', `/attempts/${id}/result`, key)).body).toMatchObject({ score: 1, secondsUsed: 3600 });
  });

  it('marks a test that was never submitted once the time is over', async () => {
    const { id, key } = await start();
    await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'TRUE' }));
    clock = START + 5 * TEST_MS;
    expect((await call('GET', `/attempts/${id}/result`, key)).body.score).toBe(1);
  });
});

describe('keeping attempts private', () => {
  it("refuses another attempt's key, no key, and an unknown id in the same way", async () => {
    const mine = await start();
    const other = await start();
    for (const [id, key] of [[mine.id, other.key], [mine.id, undefined], ['made-up', mine.key]] as const) {
      for (const path of ['state', 'result']) {
        expect(await call('GET', `/attempts/${id}/${path}`, key)).toMatchObject({ status: 404, body: { error: 'not_found' } });
      }
      expect((await call('PUT', `/attempts/${id}/answers`, key, progress({}))).status).toBe(404);
      expect((await call('POST', `/attempts/${id}/submit`, key, progress({}))).status).toBe(404);
    }
  });

  it('stores only a hash of the key', async () => {
    const { id, key } = await start();
    const row = await platform.env.DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(id).first();
    expect(JSON.stringify(row)).not.toContain(key);
  });
});

describe('bad input', () => {
  it('is refused', async () => {
    expect((await call('POST', '/attempts', undefined, { testId: 999 })).status).toBe(400);
    const { id, key } = await start();
    const bad = [null, 'text', {}, progress({ 41: 'A' }), progress({ x: 'A' }), { answers: { 1: 5 }, flags: [] }, progress({ 1: 'a'.repeat(101) }), progress({}, [99]), { answers: [], flags: [] }];
    for (const body of bad) expect((await call('PUT', `/attempts/${id}/answers`, key, body)).status, JSON.stringify(body)).toBe(400);
    expect((await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'a'.repeat(200_000) }))).status).toBe(413);
  });
});

let people = 0;
/** Makes a new account and returns its id. */
async function signUp(role = 'student'): Promise<string> {
  const user = `u${++people}`;
  expect((await call('POST', '/me', undefined, { name: ' Test  Person ', role }, user)).status).toBe(201);
  return user;
}

describe('accounts', () => {
  it('refuses a bad token everywhere, even where guests are welcome', async () => {
    const headers = { Authorization: 'Bearer made-up' };
    for (const path of ['/api/me', '/api/tests', '/api/me/history']) {
      expect((await app.request(path, { headers }, platform.env)).status).toBe(401);
    }
  });

  it('needs an account for the profile and the history', async () => {
    expect((await call('GET', '/me')).status).toBe(401);
    expect((await call('POST', '/me', undefined, { name: 'A', role: 'student' })).status).toBe(401);
    expect((await call('GET', '/me/history')).status).toBe(401);
    expect((await call('GET', '/me/history', undefined, undefined, 'no-profile-yet')).status).toBe(401);
  });

  it('saves a tidy name and a role, once', async () => {
    const user = await signUp();
    expect((await call('GET', '/me', undefined, undefined, user)).body).toEqual({ user: { name: 'Test Person', role: 'student' } });
    expect((await call('POST', '/me', undefined, { name: 'A', role: 'teacher' }, user)).status).toBe(409);
    expect((await call('GET', '/me', undefined, undefined, user)).body.user.role).toBe('student');
  });

  it('refuses a bad name or role', async () => {
    for (const body of [null, {}, { name: ' ', role: 'student' }, { name: 'A', role: 'admin' }, { name: 'a'.repeat(41), role: 'student' }]) {
      expect((await call('POST', '/me', undefined, body, 'new')).status).toBe(400);
    }
  });

  it("a student cannot open another student's test or essay, even with its key", async () => {
    const [ada, bo] = [await signUp(), await signUp()];
    for (const [kind, save] of [['attempts', 'answers'], ['essays', 'text']] as const) {
      const { id, key } = (await call('POST', `/${kind}`, undefined, { testId: 1 }, ada)).body;
      expect((await call('GET', `/${kind}/${id}/state`, undefined, undefined, ada)).status).toBe(200);
      for (const user of [bo, undefined]) {
        expect((await call('GET', `/${kind}/${id}/state`, key, undefined, user)).status).toBe(404);
        expect((await call('PUT', `/${kind}/${id}/${save}`, key, {}, user)).status).toBe(404);
        expect((await call('POST', `/${kind}/${id}/submit`, key, {}, user)).status).toBe(404);
      }
      expect((await call('GET', `/${kind}/${id}/state`, key, undefined, 'no-profile')).status).toBe(404);
    }
    const history = (await call('GET', '/me/history', undefined, undefined, bo)).body as History;
    expect(history).toEqual({ attempts: [], essays: [], types: [] });
  });

  it('shows scores, running tests and question types in the history', async () => {
    const user = await signUp();
    const first = (await call('POST', '/attempts', undefined, { testId: 1 }, user)).body;
    await call('PUT', `/attempts/${first.id}/answers`, undefined, progress({ 1: 'TRUE' }), user);
    clock = START + 2 * TEST_MS; // never submitted, but the time is over
    await call('POST', '/attempts', undefined, { testId: 2 }, user);
    const history = (await call('GET', '/me/history', undefined, undefined, user)).body as History;
    expect(history.attempts.map((a) => [a.testId, a.finished, a.score])).toEqual([[2, false, null], [1, true, 1]]);
    expect(history.types.find((t) => t.type === 'tfng')).toEqual({ type: 'tfng', correct: 1, total: 7 });
  });

  it('moves guest tests into the account only with the right key, and only once', async () => {
    const [ada, bo] = [await signUp(), await signUp()];
    const guest = await start();
    const claim = (key: string, user: string) => call('POST', '/me/claim', undefined, { attempts: [{ id: guest.id, key }], essays: [] }, user);
    expect((await claim('wrong', bo)).body).toEqual({ claimed: 0 });
    expect((await claim(guest.key, ada)).body).toEqual({ claimed: 1 });
    expect((await claim(guest.key, bo)).body).toEqual({ claimed: 0 });
    expect((await call('GET', `/attempts/${guest.id}/state`, undefined, undefined, ada)).status).toBe(200);
    expect((await call('POST', '/me/claim', undefined, { attempts: 'x', essays: [] }, ada)).status).toBe(400);
  });
});

describe('essays', () => {
  const startEssay = async () => (await call('POST', '/essays', undefined, { testId: 1 })).body as { id: string; key: string };

  it('saves, hands in, and then stays as it is', async () => {
    const { id, key } = await startEssay();
    expect((await call('PUT', `/essays/${id}/text`, key, { task1: 'One', task2: '' })).status).toBe(200);
    await call('POST', `/essays/${id}/submit`, key, { task1: 'One', task2: 'Two' });
    expect((await call('PUT', `/essays/${id}/text`, key, { task1: 'Changed', task2: '' })).status).toBe(409);
    const state = (await call('GET', `/essays/${id}/state`, key)).body as EssayState;
    expect(state).toMatchObject({ finished: true, text: { task1: 'One', task2: 'Two' } });
  });

  it('follows the same 60-minute rule', async () => {
    const { id, key } = await startEssay();
    await call('PUT', `/essays/${id}/text`, key, { task1: 'In time', task2: '' });
    clock = START + TEST_MS + GRACE_MS + 1;
    expect((await call('PUT', `/essays/${id}/text`, key, { task1: 'Late', task2: '' })).status).toBe(409);
    await call('POST', `/essays/${id}/submit`, key, { task1: 'Late', task2: '' });
    expect((await call('GET', `/essays/${id}/state`, key)).body).toMatchObject({ finished: true, text: { task1: 'In time' } });
  });

  it('refuses bad text', async () => {
    const { id, key } = await startEssay();
    for (const body of [null, {}, { task1: 'a' }, { task1: 1, task2: '' }, { task1: 'a'.repeat(10_001), task2: '' }]) {
      expect((await call('PUT', `/essays/${id}/text`, key, body)).status).toBe(400);
    }
  });
});
