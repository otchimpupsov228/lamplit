import { allQuestions } from '../shared/content';
import type { Answers, Mock } from '../shared/types';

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
