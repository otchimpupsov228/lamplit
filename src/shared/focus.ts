import type { Absence, FocusReport } from './types';

/** Shorter than this is a flicker (a system message, a slip of the hand), not leaving. */
export const SHORTEST_MS = 1000;

/**
 * Turns the recorded absences into the report. Overlapping ones count once,
 * and nothing before the start or after the end of the test counts.
 */
export function focusReport(absences: Absence[], startedAt: number, endedAt: number): FocusReport {
  const sorted = [...absences].sort((a, b) => a.leftAt - b.leftAt);
  const merged: { from: number; to: number }[] = [];
  sorted.forEach(({ leftAt, returnedAt }, i) => {
    // No return known? Then it lasted until the next absence, or until the test ended.
    const from = Math.max(leftAt, startedAt);
    const to = Math.min(returnedAt ?? sorted[i + 1]?.leftAt ?? endedAt, endedAt);
    const last = merged.at(-1);
    if (to <= from) return;
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else merged.push({ from, to });
  });
  const away = merged
    .filter(({ from, to }) => to - from >= SHORTEST_MS)
    .map(({ from, to }) => ({ start: Math.round((from - startedAt) / 1000), seconds: Math.round((to - from) / 1000) }));
  return {
    times: away.length,
    totalSeconds: away.reduce((sum, a) => sum + a.seconds, 0),
    longestSeconds: Math.max(0, ...away.map((a) => a.seconds)),
    away,
    testSeconds: Math.max(1, Math.round((endedAt - startedAt) / 1000)),
  };
}
