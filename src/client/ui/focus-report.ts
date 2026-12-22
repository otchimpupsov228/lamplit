import '../styles/focus.css';
import type { FocusReport } from '../../shared/types';
import { duration, minutes } from './dates';
import { h } from './h';

export const timesText = (n: number) => (n === 0 ? 'Never' : `${n} ${n === 1 ? 'time' : 'times'}`);

/** The test as a line from start to end. The gaps are the times the student was away. */
export function testLine({ away, testSeconds, times }: Pick<FocusReport, 'away' | 'testSeconds' | 'times'>): HTMLElement {
  const percent = (seconds: number) => `${(seconds / testSeconds) * 100}%`;
  return h(
    'div.test-line',
    { 'aria-hidden': 'true' }, // the numbers and the list say the same in words
    h('div.line', null, away.map((a) => h('span', { style: { left: percent(a.start), width: percent(a.seconds) } }))),
    h('div.line-labels.numbers', null, h('span', null, 'Start'), h('span', null, `Left ${timesText(times).toLowerCase()}`), h('span', null, minutes(testSeconds))),
  );
}

/** The same report for the student and the teacher; only "you" changes. Null means it wasn't recorded. */
export function focusReportView(report: FocusReport | null, forTeacher = false): HTMLElement {
  const title = h('h2', null, 'Focus report');
  if (!report) return h('section.card.focus-report', null, title, h('p.quiet', null, 'Not recorded for this test.'));
  const number = (label: string, value: string) => h('div', null, h('dt', null, label), h('dd', null, value));
  const at = (start: number) => (start < 60 ? 'In the first minute' : `After ${Math.floor(start / 60)} min`);
  return h(
    'section.card.focus-report',
    null,
    title,
    report.times === 0
      ? h('p', null, `${forTeacher ? 'They' : 'You'} never left the test screen.`)
      : [
          h(
            'dl.numbers',
            null,
            number('Left the test screen', timesText(report.times)),
            number('Away in total', duration(report.totalSeconds)),
            number('Longest absence', duration(report.longestSeconds)),
          ),
          testLine(report),
          h('details', null, h('summary', null, 'See each time'), h('ol', null, report.away.map((a) => h('li.numbers', null, h('span', null, at(a.start)), h('span', null, duration(a.seconds)))))),
        ],
    report.times > 0 && h(
      'p.quiet',
      null,
      'This is a hint, not proof of cheating. A notification, a phone call, a locked screen or the browser’s own search also counts as leaving. What was opened is never recorded.',
    ),
  );
}
