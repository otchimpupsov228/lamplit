import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { GRACE_MS, TEST_MS } from '../src/shared/timer';
import type { AttemptState, TestResult } from '../src/shared/types';
import { createApp } from '../src/worker/app';
import { mocks } from './helpers';

// These run the real API against a real (temporary, in-memory) D1 database.

const START = 1_800_000_000_000;
let clock = START;
const app = createApp(mocks, () => clock);
let platform: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;

beforeAll(async () => {
  platform = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  const sql = readFileSync('migrations/0001_attempts.sql', 'utf8').replace(/--.*$/gm, '').replace(/\s+/g, ' ');
  await platform.env.DB.exec(sql);
});
afterAll(() => platform.dispose());
beforeEach(() => {
  clock = START;
});

async function call(method: string, path: string, key?: string, body?: unknown) {
  const res = await app.request(
    `/api${path}`,
    { method, headers: key ? { Authorization: `Bearer ${key}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) },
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
    expect((await call('PUT', `/attempts/${id}/answers`, key, progress({ 1: 'a'.repeat(40_000) }))).status).toBe(413);
  });
});
