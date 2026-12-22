import { describe, expect, it } from 'vitest';
import { focusReport } from '../src/shared/focus';

const S = 1000;
/** A 100-second test that starts at 1,000,000. Times are in seconds from the start. */
const report = (...absences: [number, number | null][]) =>
  focusReport(absences.map(([l, r]) => ({ leftAt: 1_000_000 + l * S, returnedAt: r === null ? null : 1_000_000 + r * S })), 1_000_000, 1_000_000 + 100 * S);

describe('focusReport', () => {
  it('is all zeros when nobody left', () => {
    expect(report()).toEqual({ times: 0, totalSeconds: 0, longestSeconds: 0, away: [], testSeconds: 100 });
  });
  it('counts times, total and longest, in any order', () => {
    expect(report([50, 70], [10, 15])).toMatchObject({ times: 2, totalSeconds: 25, longestSeconds: 20, away: [{ start: 10, seconds: 5 }, { start: 50, seconds: 20 }] });
  });
  it('counts overlapping absences once', () => {
    expect(report([10, 30], [20, 40], [22, 25])).toMatchObject({ times: 1, totalSeconds: 30 });
  });
  it('ignores flickers under a second', () => {
    expect(report([10, 10.9], [20, 21])).toMatchObject({ times: 1, totalSeconds: 1 });
  });
  it('ends an open absence with the test', () => {
    expect(report([80, null])).toMatchObject({ times: 1, totalSeconds: 20 });
  });
  it('ends an open absence at the next one if the return got lost', () => {
    expect(report([10, null], [30, 35])).toMatchObject({ totalSeconds: 25 });
  });
  it('leaves out anything before the start or after the end', () => {
    expect(report([-5, 5], [95, 200], [120, 130])).toMatchObject({ times: 2, totalSeconds: 10 });
  });
});
