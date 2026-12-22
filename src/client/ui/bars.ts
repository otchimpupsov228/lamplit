import '../styles/bars.css';
import type { Tally } from '../../shared/types';
import { h } from './h';

/** Lowest share of right answers first. */
export const byWeakness = <T extends Tally>(types: T[]) => [...types].sort((a, b) => a.correct / a.total - b.correct / b.total);

/** Every bar has its numbers next to it, so the chart can also be read as plain text. */
export function bars(rows: (Tally & { label: string })[]): HTMLElement {
  return h(
    'ul.bars',
    null,
    rows.map(({ label, correct, total }) =>
      h(
        'li',
        null,
        h('span', null, label),
        h('span.numbers', null, `${correct} of ${total}`),
        h('span.bar', { 'aria-hidden': 'true' }, h('span', { style: { width: `${(correct / total) * 100}%` } })),
      ),
    ),
  );
}
