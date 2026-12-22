import { allQuestions } from '../shared/content';
import type { Absence, Answers, Essay, Mock, NewAssignment, User } from '../shared/types';
import { MAX_ESSAY_CHARS } from '../shared/words';

// Never trust what a browser sends: anyone can send anything to an API.

const MAX_ANSWER_LENGTH = 100;

export interface Progress {
  answers: Answers;
  flags: number[];
}

/** Returns clean answers and flags, or null if anything about them is wrong. */
export function readProgress(body: unknown, mock: Mock): Progress | null {
  if (typeof body !== 'object' || body === null) return null;
  const { answers, flags } = body as Record<string, unknown>;
  if (typeof answers !== 'object' || answers === null || Array.isArray(answers) || !Array.isArray(flags)) return null;

  const numbers = new Set(allQuestions(mock).map(({ q }) => q.n));
  const clean: Answers = {};
  for (const [key, value] of Object.entries(answers)) {
    if (!numbers.has(Number(key)) || typeof value !== 'string' || value.length > MAX_ANSWER_LENGTH) return null;
    if (value.trim() !== '') clean[Number(key)] = value;
  }
  if (!flags.every((n) => typeof n === 'number' && numbers.has(n))) return null;
  return { answers: clean, flags: [...new Set(flags as number[])] };
}

export function readEssay(body: unknown): Essay | null {
  if (typeof body !== 'object' || body === null) return null;
  const { task1, task2 } = body as Record<string, unknown>;
  if (typeof task1 !== 'string' || typeof task2 !== 'string') return null;
  return task1.length <= MAX_ESSAY_CHARS && task2.length <= MAX_ESSAY_CHARS ? { task1, task2 } : null;
}

/** A one-line text without extra spaces, or null if it's empty or too long. */
function readLine(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length >= 1 && clean.length <= max ? clean : null;
}

export const readNickname = (body: unknown) => readLine((body as { nickname?: unknown } | null)?.nickname, 30);

export function readAssignment(body: unknown): NewAssignment | null {
  if (typeof body !== 'object' || body === null) return null;
  const { name, kind, testId } = body as Record<string, unknown>;
  const clean = readLine(name, 60);
  if (!clean || (kind !== 'reading' && kind !== 'writing') || typeof testId !== 'number') return null;
  return { name: clean, kind, testId };
}

export function readUser(body: unknown): User | null {
  if (typeof body !== 'object' || body === null) return null;
  const { name, role } = body as Record<string, unknown>;
  const clean = readLine(name, 40);
  return clean && (role === 'student' || role === 'teacher') ? { name: clean, role } : null;
}

/** A list of up to 50 { id, key } pairs. */
export function readKeys(list: unknown): { id: string; key: string }[] | null {
  if (!Array.isArray(list) || list.length > 50) return null;
  const ok = list.every((x) => typeof x?.id === 'string' && typeof x?.key === 'string' && x.id.length <= 64 && x.key.length <= 64);
  return ok ? list.map(({ id, key }) => ({ id, key })) : null;
}

/** Times come from the student's browser. Its clock follows ours, but not to the millisecond. */
const CLOCK_SLACK_MS = 10_000;

/** A list of 1 to 50 absences between the start of the test and now. */
export function readAbsences(body: unknown, startedAt: number, now: number): Absence[] | null {
  const list = (body as { absences?: unknown } | null)?.absences;
  if (!Array.isArray(list) || list.length < 1 || list.length > 50) return null;
  const isTime = (t: unknown, from: number): t is number => Number.isInteger(t) && (t as number) >= from && (t as number) <= now + CLOCK_SLACK_MS;
  const ok = list.every((x) => isTime(x?.leftAt, startedAt - CLOCK_SLACK_MS) && (x.returnedAt === null || isTime(x.returnedAt, x.leftAt)));
  return ok ? list.map(({ leftAt, returnedAt }) => ({ leftAt, returnedAt })) : null;
}
