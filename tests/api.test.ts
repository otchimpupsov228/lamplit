import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { guestCutoff } from '../src/shared/keep';
import { GRACE_MS, TEST_MS } from '../src/shared/timer';
import type { AssignmentDetail, AttemptState, EssayState, History, LinkInfo, StudentWork, TestResult } from '../src/shared/types';
import { createApp } from '../src/worker/app';
import { MAX_ASSIGNMENTS } from '../src/worker/assignments';
import { MAX_ABSENCES } from '../src/worker/focus';
import { deleteOldGuestWork } from '../src/worker/delete';
import { addressGroup } from '../src/worker/limit';
import { MAX_PER_LINK } from '../src/worker/start';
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
    // One statement at a time. A trigger has semicolons inside, so it's matched whole.
    for (const statement of sql.match(/\s*CREATE TRIGGER.*?END;|[^;]+;/g)!) await platform.env.DB.prepare(statement).run();
  }
});
afterAll(() => platform.dispose());
// Stands in for Cloudflare's counter: allows `tries` more lookups per address.
let tries: Record<string, number> = {};
const LINK_LIMIT = { limit: async ({ key }: { key: string }) => ({ success: (tries[key] = (tries[key] ?? 1000) - 1) >= 0 }) };
const env = () => ({ DB: platform.env.DB, LINK_LIMIT });
beforeEach(() => {
  clock = START;
  tries = {};
});

async function call(method: string, path: string, key?: string, body?: unknown, user?: string) {
  const headers: Record<string, string> = {};
  if (key) headers['X-Key'] = key;
  if (user) headers.Authorization = `Bearer user:${user}`;
  const res = await app.request(
    `/api${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env(),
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
      expect((await app.request(path, { headers }, env())).status).toBe(401);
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

/** Makes an assignment and returns its id and the random part of its link. */
async function assign(teacher: string, kind = 'reading') {
  const { id } = (await call('POST', '/assignments', undefined, { name: ' Class  9B ', kind, testId: 1 }, teacher)).body;
  const list = (await call('GET', '/assignments', undefined, undefined, teacher)).body as { id: string; token: string }[];
  return { id: id as string, token: list.find((a) => a.id === id)!.token };
}
const begin = (token: string, user?: string, nickname?: string) => call('POST', `/links/${token}/start`, undefined, { nickname, focus: true }, user);
const dashboard = async (id: string, teacher: string) =>
  (await call('GET', `/assignments/${id}/dashboard`, undefined, undefined, teacher)).body as AssignmentDetail;

describe('teacher links', () => {
  it('lets a guest and a signed-in student take the test, and shows the teacher names and scores', async () => {
    const teacher = await signUp('teacher');
    const student = await signUp();
    const { id, token } = await assign(teacher);
    expect(token).toMatch(/^[\w-]{43}$/);
    const info = (await call('GET', `/links/${token}/info`)).body as LinkInfo;
    expect(info).toEqual({ name: 'Class 9B', teacher: 'Test Person', kind: 'reading', testId: 1, isMine: false, earlier: null });

    const guest = (await begin(token, undefined, ' Sam ')).body;
    clock += 60_000;
    await call('POST', `/attempts/${guest.id}/submit`, guest.key, progress({ 1: 'TRUE', 2: 'TRUE' }));
    const own = (await begin(token, student)).body;
    expect(own.kind).toBe('reading');

    const detail = await dashboard(id, teacher);
    expect(detail.assignment).toMatchObject({ started: 2, finished: 1, closed: false });
    expect(detail.students).toMatchObject([
      { name: 'Test Person', finished: false, score: null, secondsUsed: null },
      { name: 'Guest: Sam', finished: true, score: 1, secondsUsed: 60 },
    ]);
    expect(detail.questions[0]).toMatchObject({ n: 1, missed: 0, blank: 0, wrong: [] });
    expect(detail.questions[1]).toMatchObject({ n: 2, missed: 1, blank: 0, wrong: [{ answer: 'TRUE', count: 1 }] });
    expect(detail.questions[2]).toMatchObject({ n: 3, missed: 1, blank: 1 });
    // Exactly these fields, so an account id, key or email can't slip in later.
    for (const row of detail.students) {
      expect(Object.keys(row).sort()).toEqual(['finished', 'focus', 'id', 'name', 'score', 'secondsUsed', 'startedAt', 'words']);
    }
    expect(JSON.stringify(detail)).not.toContain(`"${student}"`);
    expect(JSON.stringify(detail)).not.toContain('@');
  });

  it('shows one student\'s answers or essay to the teacher, once finished', async () => {
    const teacher = await signUp('teacher');
    const { id, token } = await assign(teacher, 'writing');
    const guest = (await begin(token, undefined, 'Sam')).body;
    const open = () => call('GET', `/assignments/${id}/work/${guest.id}`, undefined, undefined, teacher);
    expect(await open()).toMatchObject({ status: 409, body: { error: 'not_finished' } });
    await call('POST', `/essays/${guest.id}/submit`, guest.key, { task1: 'One two', task2: 'Three' });
    expect((await open()).body as StudentWork).toMatchObject({ name: 'Guest: Sam', result: null, essay: { text: { task1: 'One two' } } });
    expect((await dashboard(id, teacher)).students[0]!.words).toEqual([2, 1]);
  });

  it('counts a test nobody handed in as finished once its time is over', async () => {
    const teacher = await signUp('teacher');
    const { id, token } = await assign(teacher);
    const guest = (await begin(token, undefined, 'Sam')).body;
    await call('PUT', `/attempts/${guest.id}/answers`, guest.key, progress({ 1: 'TRUE' }));
    clock = START + 2 * TEST_MS;
    const detail = await dashboard(id, teacher);
    expect(detail.assignment.finished).toBe(1);
    expect(detail.students[0]).toMatchObject({ finished: true, score: 1, secondsUsed: 3600 });
  });

  it('a teacher can only see and change their own assignments', async () => {
    const [owner, other, student] = [await signUp('teacher'), await signUp('teacher'), await signUp()];
    const { id, token } = await assign(owner);
    const guest = (await begin(token, undefined, 'Sam')).body;
    await call('POST', `/attempts/${guest.id}/submit`, guest.key, progress({}));
    const otherOwn = await assign(other);
    const routes = [
      ['GET', `/assignments/${id}/dashboard`],
      ['GET', `/assignments/${id}/work/${guest.id}`],
      ['POST', `/assignments/${id}/close`],
      ['POST', `/assignments/${id}/open`],
      ['POST', `/assignments/${id}/delete`],
    ] as const;
    for (const [method, path] of routes) {
      expect((await call(method, path, undefined, undefined, other)).status, path).toBe(404);
      expect((await call(method, path, undefined, undefined, student)).status, path).toBe(403);
      expect((await call(method, path)).status, path).toBe(401);
    }
    // Another teacher's student can't be opened through an assignment of your own either.
    expect((await call('GET', `/assignments/${otherOwn.id}/work/${guest.id}`, undefined, undefined, other)).status).toBe(404);
    expect(((await call('GET', '/assignments', undefined, undefined, other)).body as unknown[]).length).toBe(1);
    expect((await call('GET', '/assignments', undefined, undefined, student)).status).toBe(403);
    expect((await dashboard(id, owner)).students).toHaveLength(1);
  });

  it('gives wrong, closed and deleted links exactly the same answer', async () => {
    const teacher = await signUp('teacher');
    const [closed, deleted] = [await assign(teacher), await assign(teacher)];
    await call('POST', `/assignments/${closed.id}/close`, undefined, undefined, teacher);
    await call('POST', `/assignments/${deleted.id}/delete`, undefined, undefined, teacher);
    for (const token of ['made-up', 'A'.repeat(43), closed.token, deleted.token]) {
      const expected = { status: 404, body: { error: 'no_such_link' } };
      expect(await call('GET', `/links/${token}/info`)).toEqual(expected);
      expect(await begin(token, undefined, 'Sam')).toEqual(expected);
      expect(await begin(token, undefined, '')).toEqual(expected);
    }
    await call('POST', `/assignments/${closed.id}/open`, undefined, undefined, teacher);
    expect((await call('GET', `/links/${closed.token}/info`)).status).toBe(200);
  });

  it('lets a student who already started finish after the link closes', async () => {
    const teacher = await signUp('teacher');
    const { id, token } = await assign(teacher);
    const guest = (await begin(token, undefined, 'Sam')).body;
    await call('POST', `/assignments/${id}/close`, undefined, undefined, teacher);
    expect((await call('POST', `/attempts/${guest.id}/submit`, guest.key, progress({ 1: 'TRUE' }))).status).toBe(200);
    expect((await dashboard(id, teacher)).students[0]!.score).toBe(1);
  });

  it('gives an account one try per link, even with two clicks at once', async () => {
    const [teacher, student] = [await signUp('teacher'), await signUp()];
    const { id, token } = await assign(teacher);
    const [a, b] = await Promise.all([begin(token, student), begin(token, student)]);
    expect(a.body.id).toBe(b.body.id);
    expect(((await call('GET', `/links/${token}/info`, undefined, undefined, student)).body as LinkInfo).earlier).toEqual({ id: a.body.id, finished: false });
    expect((await dashboard(id, teacher)).students).toHaveLength(1);
    expect((await begin(token, teacher)).body).toEqual({ error: 'own_link' });
    expect((await begin(token, 'no-profile')).body).toEqual({ error: 'no_profile' });
  });

  it('limits lookups per address, for good links and bad ones alike', async () => {
    const { token } = await assign(await signUp('teacher'));
    const from = (ip: string, t = token) => app.request(`/api/links/${t}/info`, { headers: { 'CF-Connecting-IP': ip } }, env());
    tries['203.0.113.5'] = 2;
    expect((await from('203.0.113.5', 'wrong')).status).toBe(404);
    expect((await from('203.0.113.5')).status).toBe(200);
    expect((await from('203.0.113.5')).status).toBe(429);
    expect((await from('203.0.113.5', 'wrong')).status).toBe(429);
    expect((await from('203.0.113.6')).status).toBe(200);
  });

  it('counts a whole IPv6 block as one address', () => {
    expect(addressGroup('2001:db8:1:2:aaaa::1')).toBe(addressGroup('2001:db8:1:2:bbbb:0:0:9'));
    expect(addressGroup('2001:db8::1')).toBe('2001:db8:0:0');
    expect(addressGroup('2001:db8:1:3::1')).not.toBe(addressGroup('2001:db8:1:2::1'));
    expect(addressGroup('203.0.113.5')).toBe('203.0.113.5');
  });

  it('refuses bad input and stops at the limits', async () => {
    const teacher = await signUp('teacher');
    const good = { name: 'A', kind: 'reading', testId: 1 };
    for (const body of [null, {}, { ...good, name: ' ' }, { ...good, name: 'a'.repeat(61) }, { ...good, kind: 'maths' }, { ...good, testId: 99 }]) {
      expect((await call('POST', '/assignments', undefined, body, teacher)).status).toBe(400);
    }
    const { id, token } = await assign(teacher);
    for (const name of [undefined, '  ', 'a'.repeat(31)]) expect((await begin(token, undefined, name)).status).toBe(400);

    const many = (count: number, sql: string) => platform.env.DB.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${count}) ${sql}`);
    await many(MAX_PER_LINK, "INSERT INTO attempts (id, key_hash, test_id, started_at, deadline, assignment_id, guest_name) SELECT 'full' || i, '', 1, 0, 0, ?, 'x' FROM n").bind(id).run();
    expect((await begin(token, undefined, 'Sam')).body).toEqual({ error: 'link_full' });
    await many(MAX_ASSIGNMENTS - 1, "INSERT INTO assignments (id, token, teacher_id, name, kind, test_id, created_at) SELECT 'as' || i, 'to' || i, ?, 'x', 'reading', 1, 0 FROM n").bind(teacher).run();
    expect((await call('POST', '/assignments', undefined, good, teacher)).body).toEqual({ error: 'too_many_assignments' });
  });
});

describe('when an assignment or an account goes away', () => {
  /** A guest and a student who both finished a test through a teacher's link. */
  async function classroom(kind: 'reading' | 'writing') {
    const [teacher, student] = [await signUp('teacher'), await signUp()];
    const { id, token } = await assign(teacher, kind);
    const guest = (await begin(token, undefined, 'Sam')).body as { id: string; key: string };
    const own = (await begin(token, student)).body as { id: string };
    return { teacher, student, id, token, guest, own };
  }
  const table = { reading: 'attempts', writing: 'essays' } as const;

  for (const kind of ['reading', 'writing'] as const) {
    for (const what of ['account', 'assignment'] as const) {
      it(`deleting a teacher's ${what} leaves the ${kind} work with the students`, async () => {
        const { teacher, student, id, token, guest, own } = await classroom(kind);
        if (what === 'account') expect((await call('POST', '/me/delete', undefined, undefined, teacher)).status).toBe(200);
        else expect((await call('POST', `/assignments/${id}/delete`, undefined, undefined, teacher)).status).toBe(200);

        expect(await platform.env.DB.prepare('SELECT * FROM assignments WHERE id = ?').bind(id).first()).toBeNull();
        expect((await call('GET', `/links/${token}/info`)).status).toBe(404);
        // Both students can still open their work...
        expect((await call('GET', `/${table[kind]}/${guest.id}/state`, guest.key)).status).toBe(200);
        expect((await call('GET', `/${table[kind]}/${own.id}/state`, undefined, undefined, student)).status).toBe(200);
        // ...and nothing links it to the teacher any more, nor keeps the nickname.
        const row = await platform.env.DB.prepare(`SELECT * FROM ${table[kind]} WHERE id = ?`).bind(guest.id).first();
        expect(row).toMatchObject({ assignment_id: null, guest_name: null });
      });
    }
  }

  it("deleting a student's account removes their work from the teacher's dashboard", async () => {
    const { teacher, student, id } = await classroom('reading');
    await call('POST', '/me/delete', undefined, undefined, student);
    expect((await dashboard(id, teacher)).students.map((s) => s.name)).toEqual(['Guest: Sam']);
  });
});

describe('the focus report', () => {
  const kinds = [
    ['reading', 'attempts', progress({})],
    ['writing', 'essays', { task1: '', task2: '' }],
  ] as const;
  const agree = async (table: string, focus: unknown = true) =>
    (await call('POST', `/${table}`, undefined, { testId: 1, focus })).body as { id: string; key: string };
  const away = (leftAt: number, returnedAt: number | null) => ({ leftAt: START + leftAt, returnedAt: returnedAt === null ? null : START + returnedAt });

  for (const [kind, table, empty] of kinds) {
    const send = (w: { id: string; key: string }, ...absences: unknown[]) => call('POST', `/${table}/${w.id}/absences`, w.key, { absences });
    const report = async (w: { id: string; key: string }) =>
      kind === 'reading'
        ? ((await call('GET', `/attempts/${w.id}/result`, w.key)).body as TestResult).focus
        : ((await call('GET', `/essays/${w.id}/state`, w.key)).body as EssayState).report;

    it(`${kind}: records absences once, however often they are sent`, async () => {
      const w = await agree(table);
      clock += 60_000;
      expect((await send(w, away(10_000, null))).status).toBe(200);
      expect((await call('GET', `/${table}/${w.id}/state`, w.key)).body.focus).toEqual({ open: [START + 10_000] });
      await send(w, away(10_000, 15_000), away(30_000, 50_000));
      await send(w, away(10_000, 15_000), away(30_000, 50_000));
      // The first return time stays, and a late "still away" message doesn't reopen it.
      await send(w, away(10_000, 11_000), away(30_000, null));
      expect((await call('GET', `/${table}/${w.id}/state`, w.key)).body.focus).toEqual({ open: [] });
      await call('POST', `/${table}/${w.id}/submit`, w.key, empty);
      expect(await report(w)).toMatchObject({ times: 2, totalSeconds: 25, longestSeconds: 20, testSeconds: 60 });
      // Handed in: the report can't change any more.
      expect((await send(w, away(40_000, 41_000))).body).toEqual({ error: 'handed_in' });
    });

    it(`${kind}: ends an open absence when the time runs out`, async () => {
      const w = await agree(table);
      clock += TEST_MS - 60_000;
      await send(w, away(TEST_MS - 60_000, null));
      clock = START + 2 * TEST_MS;
      expect(await report(w)).toMatchObject({ times: 1, totalSeconds: 60 });
    });

    it(`${kind}: records nothing unless the student agreed`, async () => {
      for (const focus of [null, false, 'yes', 1]) {
        const w = await agree(table, focus);
        expect((await call('GET', `/${table}/${w.id}/state`, w.key)).body.focus).toBeNull();
        expect(await send(w, away(0, 0))).toMatchObject({ status: 409, body: { error: 'not_recording' } });
        await call('POST', `/${table}/${w.id}/submit`, w.key, empty);
        expect(await report(w)).toBeNull();
      }
    });

    it(`${kind}: nobody else can add to a report`, async () => {
      const [w, other] = [await agree(table), await agree(table)];
      expect((await send({ id: w.id, key: other.key }, away(0, 0))).status).toBe(404);
      const [owner, stranger] = [await signUp(), await signUp()];
      const own = (await call('POST', `/${table}`, undefined, { testId: 1, focus: true }, owner)).body as { id: string; key: string };
      const path = `/${table}/${own.id}/absences`;
      expect((await call('POST', path, own.key, { absences: [away(0, 0)] }, stranger)).status).toBe(404);
      expect((await call('POST', path, own.key, { absences: [away(0, 0)] })).status).toBe(404);
      expect((await call('POST', path, undefined, { absences: [away(0, 0)] }, owner)).status).toBe(200);
    });
  }

  it('refuses impossible times and stops at the limit', async () => {
    const w = await agree('attempts');
    clock += 60_000;
    const send = (absences: unknown) => call('POST', `/attempts/${w.id}/absences`, w.key, { absences });
    const bad = [undefined, [], 'x', [null], [{}], [away(-20_000, 5000)], [away(5000, 4000)], [away(5000, 80_000)], [away(80_000, null)], [away(1.5, null)], [{ leftAt: START }], Array(51).fill(away(1, 2))];
    for (const absences of bad) expect((await send(absences)).status, JSON.stringify(absences)).toBe(400);
    for (let i = 0; i < MAX_ABSENCES + 50; i += 50) await send(Array.from({ length: 50 }, (_, j) => away((i + j) * 100, null)));
    const count = await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM absences WHERE attempt_id = ?').bind(w.id).first<{ n: number }>();
    expect(count!.n).toBe(MAX_ABSENCES);
    // An absence that's already stored can still get its return time.
    await send([away(0, 50)]);
    const first = await platform.env.DB.prepare('SELECT returned_at FROM absences WHERE attempt_id = ? AND left_at = ?').bind(w.id, START).first();
    expect(first).toEqual({ returned_at: START + 50 });
  });

  it('a link cannot be started without agreeing', async () => {
    const [teacher, student] = [await signUp('teacher'), await signUp()];
    const { id, token } = await assign(teacher);
    const path = `/links/${token}/start`;
    expect((await call('POST', path, undefined, { nickname: 'Sam' })).body).toEqual({ error: 'consent_needed' });
    expect((await call('POST', path, undefined, { focus: false }, student)).body).toEqual({ error: 'consent_needed' });
    expect((await dashboard(id, teacher)).students).toEqual([]);
  });

  it('the teacher sees the report once the student has finished, and "not recorded" as null', async () => {
    const teacher = await signUp('teacher');
    const { id, token } = await assign(teacher);
    const [sam, mei] = [(await begin(token, undefined, 'Sam')).body, (await begin(token, undefined, 'Mei')).body];
    // As if Mei had started before the focus report existed.
    await platform.env.DB.prepare('UPDATE attempts SET focus_agreed_at = NULL WHERE id = ?').bind(mei.id).run();
    clock += 60_000;
    await call('POST', `/attempts/${sam.id}/absences`, sam.key, { absences: [away(10_000, 15_000)] });
    const focusOf = async (name: string) => (await dashboard(id, teacher)).students.find((s) => s.name === `Guest: ${name}`)!.focus;
    expect(await focusOf('Sam')).toBeNull();
    for (const w of [sam, mei]) await call('POST', `/attempts/${w.id}/submit`, w.key, progress({}));
    expect(await focusOf('Sam')).toEqual({ times: 1, totalSeconds: 5 });
    expect(await focusOf('Mei')).toBeNull();
    const work = (await call('GET', `/assignments/${id}/work/${sam.id}`, undefined, undefined, teacher)).body as StudentWork;
    expect(work.result!.focus!.away).toEqual([{ start: 10, seconds: 5 }]);
    // Deleting the assignment keeps the student's own report.
    await call('POST', `/assignments/${id}/delete`, undefined, undefined, teacher);
    expect(((await call('GET', `/attempts/${sam.id}/result`, sam.key)).body as TestResult).focus).toMatchObject({ times: 1 });
  });

  it("deleting a student's account deletes the absences too", async () => {
    const student = await signUp();
    const own = (await call('POST', '/attempts', undefined, { testId: 1, focus: true }, student)).body as { id: string };
    await call('POST', `/attempts/${own.id}/absences`, undefined, { absences: [away(0, 0)] }, student);
    await call('POST', '/me/delete', undefined, undefined, student);
    expect(await platform.env.DB.prepare('SELECT * FROM absences WHERE attempt_id = ?').bind(own.id).first()).toBeNull();
  });
});

describe('deleting data', () => {
  const count = async (table: string, where: string, value: string | number) =>
    (await platform.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).bind(value).first<{ n: number }>())!.n;
  const away = { absences: [{ leftAt: START, returnedAt: START }] };

  it('an account goes with everything in it, and nobody else loses anything', async () => {
    const [mine, other] = [await signUp(), await signUp()];
    for (const user of [mine, other]) {
      for (const table of ['attempts', 'essays']) {
        const { id } = (await call('POST', `/${table}`, undefined, { testId: 1, focus: true }, user)).body;
        await call('POST', `/${table}/${id}/absences`, undefined, away, user);
      }
    }
    const absences = async (user: string) =>
      (await count('absences', 'attempt_id IN (SELECT id FROM attempts WHERE user_id = ?)', user)) + (await count('absences', 'essay_id IN (SELECT id FROM essays WHERE user_id = ?)', user));
    const all = (await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM absences').first<{ n: number }>())!.n;
    expect(await absences(mine)).toBe(2);

    expect((await call('POST', '/me/delete', undefined, undefined, mine)).status).toBe(200);
    expect([await count('users', 'id = ?', mine), await count('attempts', 'user_id = ?', mine), await count('essays', 'user_id = ?', mine)]).toEqual([0, 0, 0]);
    expect((await platform.env.DB.prepare('SELECT COUNT(*) AS n FROM absences').first<{ n: number }>())!.n).toBe(all - 2);
    expect([await count('users', 'id = ?', other), await count('attempts', 'user_id = ?', other), await absences(other)]).toEqual([1, 1, 2]);
    // Asking again does no harm.
    expect((await call('POST', '/me/delete', undefined, undefined, mine)).status).toBe(200);
  });

  it('needs a sign-in', async () => {
    expect((await call('POST', '/me/delete')).status).toBe(401);
  });

  for (const table of ['attempts', 'essays'] as const) {
    it(`${table}: a guest can delete their own, only with the key`, async () => {
      const begin = async () => (await call('POST', `/${table}`, undefined, { testId: 1, focus: true })).body as { id: string; key: string };
      const [a, b] = [await begin(), await begin()];
      await call('POST', `/${table}/${a.id}/absences`, a.key, away);
      expect((await call('POST', `/${table}/${a.id}/delete`)).status).toBe(404);
      expect((await call('POST', `/${table}/${a.id}/delete`, b.key)).status).toBe(404);
      expect((await call('POST', `/${table}/${a.id}/delete`, a.key)).status).toBe(200);
      expect((await call('GET', `/${table}/${a.id}/state`, a.key)).status).toBe(404);
      expect(await count('absences', table === 'attempts' ? 'attempt_id = ?' : 'essay_id = ?', a.id)).toBe(0);
      expect((await call('GET', `/${table}/${b.id}/state`, b.key)).status).toBe(200);
    });

    it(`${table}: a student with an account cannot delete one test to try a link again`, async () => {
      const [teacher, student] = [await signUp('teacher'), await signUp()];
      const { token } = await assign(teacher, table === 'attempts' ? 'reading' : 'writing');
      const { id } = (await begin(token, student)).body;
      expect((await call('POST', `/${table}/${id}/delete`, undefined, undefined, student)).status).toBe(409);
      expect((await call('POST', `/${table}/${id}/delete`, undefined, undefined, teacher)).status).toBe(404);
      expect((await call('GET', `/${table}/${id}/state`, undefined, undefined, student)).status).toBe(200);
    });

    it(`${table}: only guest work older than 90 days is deleted automatically`, async () => {
      const student = await signUp();
      const make = async (startedAt: number, user?: string) => {
        clock = startedAt;
        return (await call('POST', `/${table}`, undefined, { testId: 1 }, user)).body.id as string;
      };
      const cutoff = guestCutoff(START);
      const [old, recent, account] = [await make(cutoff - 1), await make(cutoff), await make(cutoff - 1, student)];
      await deleteOldGuestWork(platform.env.DB, START);
      expect([await count(table, 'id = ?', old), await count(table, 'id = ?', recent), await count(table, 'id = ?', account)]).toEqual([0, 1, 1]);
    });
  }
});
