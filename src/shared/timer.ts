// The rule for the 60-minute limit. The server uses it to accept or refuse
// answers; the browser only uses the deadline to draw the clock.

export const TEST_MS = 60 * 60 * 1000;
/** A little extra for answers that were sent in time but arrived late (slow internet). */
export const GRACE_MS = 15 * 1000;

export function deadlineFor(startedAt: number): number {
  return startedAt + TEST_MS;
}

export function acceptsAnswers(deadline: number, now: number): boolean {
  return now <= deadline + GRACE_MS;
}

/** Time spent on the test, never more than the full hour. */
export function secondsUsed(startedAt: number, finishedAt: number): number {
  return Math.round(Math.min(Math.max(finishedAt - startedAt, 0), TEST_MS) / 1000);
}
