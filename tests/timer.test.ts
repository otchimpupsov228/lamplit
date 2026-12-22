import { describe, expect, it } from 'vitest';
import { acceptsAnswers, deadlineFor, GRACE_MS, secondsUsed, TEST_MS } from '../src/shared/timer';

describe('timer', () => {
  it('ends 60 minutes after the start', () => {
    expect(deadlineFor(1000) - 1000).toBe(60 * 60 * 1000);
  });
  it('accepts answers until the end of the grace time, not a moment longer', () => {
    expect(acceptsAnswers(5000, 5000 + GRACE_MS)).toBe(true);
    expect(acceptsAnswers(5000, 5001 + GRACE_MS)).toBe(false);
  });
  it('never reports more than the full hour, or less than nothing', () => {
    expect(secondsUsed(0, 90_000)).toBe(90);
    expect(secondsUsed(0, TEST_MS + GRACE_MS)).toBe(3600);
    expect(secondsUsed(5000, 0)).toBe(0);
  });
});
