import '../styles/focus.css';
import { h } from './h';

const WHAT = 'records when you leave the test screen (tab switches and window focus loss) and for how long.';
const NOT = 'No camera, no microphone, no screenshots.';

function box(label: string, ...text: string[]) {
  const tick = h('input', { type: 'checkbox', 'aria-describedby': 'consent-text' });
  const node = h('div.consent', null, h('div', { id: 'consent-text' }, text.map((t) => h('p', null, t))),
    h('p', null, h('a', { href: '/privacy', target: '_blank' }, 'More about privacy', h('span.sr-only', null, ' (opens in a new tab)'))), h('label.check', null, tick, h('span', null, label)));
  return { node, tick, agreed: () => tick.checked };
}

/** Before a teacher's test: it can't start without this tick. */
export const linkConsent = (teacher: string) =>
  box('I agree to this being recorded', `This test ${WHAT} ${NOT}`, `You and ${teacher} see it afterwards. It’s a hint, not proof of cheating.`);

/** Before practicing alone: the student's own choice, and off by default. */
export const ownConsent = () => box('Make a focus report for me', `Want to see how focused you were? Then this test ${WHAT} ${NOT} Only you see the report.`);
