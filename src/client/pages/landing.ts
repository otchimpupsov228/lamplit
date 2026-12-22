import '../styles/landing.css';
import type { Page } from '../router';
import { bars } from '../ui/bars';
import { button } from '../ui/components';
import { h } from '../ui/h';
import { preview } from '../ui/preview';
import { progressText, seats } from '../ui/seats';
import { shell } from '../ui/shell';

/** The first page for someone who isn't signed in. */
export function landingPage(): Page {
  const example = preview();
  const node = shell(
    h(
      'section.hero',
      null,
      h(
        'div.hero-words',
        null,
        h('h1', null, 'Find out why you missed question 14'),
        h('p.quiet', null, 'Timed English reading and writing tests. When the hour is up, every reading mistake comes with the reason.'),
        h(
          'div.hero-actions',
          null,
          button('Practice on my own', { href: '/tests', big: true }),
          button('I’m a teacher', { href: '/sign-in', big: true, kind: 'secondary' }),
        ),
        h('p.quiet.hero-note', null, 'You can practice without an account.'),
      ),
      example.node,
    ),
    h('div.features', null, mistakes(), focus(), teachers()),
    h('footer.landing-foot.quiet', null, 'No ads and no trackers.'),
  );
  return { title: 'Lamplit', node, leave: example.stop };
}

/** The pictures in the cards are made of the app's own parts, filled with example numbers. */
const example = (label: string, ...content: HTMLElement[]) => h('div.feature-example', { role: 'img', 'aria-label': `Example: ${label}` }, content);

function mistakes(): HTMLElement {
  return h(
    'section.card.feature',
    null,
    h('div', null, h('h2', null, 'Explains every mistake'), h('p.quiet', null, 'See the right answer, the paragraph it came from, and the question types that cost you the most.')),
    example(
      '2 of 7 right in Yes / No / Not Given, 3 of 6 in finding information, 6 of 6 in sentence completion.',
      bars([
        { label: 'Yes / No / Not Given', correct: 2, total: 7 },
        { label: 'Finding information', correct: 3, total: 6 },
        { label: 'Sentence completion', correct: 6, total: 6 },
      ]),
    ),
  );
}

// Remove the "Coming soon" label when the focus report ships.
function focus(): HTMLElement {
  const away: [number, number][] = [[31, 2.5], [68, 6]]; // where the gaps start and how long they are, in % of the hour
  return h(
    'section.card.feature',
    null,
    h(
      'div',
      null,
      h('div.feature-title', null, h('h2', null, 'Focus report'), h('span.soon', null, 'Coming soon')),
      h('p.quiet', null, 'How often you left the test and for how long. No camera, no microphone. It’s a hint, not proof of cheating.'),
    ),
    example(
      'a 60-minute test, left twice.',
      h('div.hour', null, away.map(([left, width]) => h('span', { style: { left: `${left}%`, width: `${width}%` } }))),
      h('div.hour-labels.numbers', null, h('span', null, '0 min'), h('span', null, 'Left twice'), h('span', null, '60 min')),
    ),
  );
}

function teachers(): HTMLElement {
  const group = { started: 28, finished: 23 };
  return h(
    'section.card.feature.feature-wide',
    null,
    h(
      'div',
      null,
      h('h2', null, 'Teacher links'),
      h('p.quiet', null, 'Send one link to the whole class. Students join with a nickname, and you see each score, each essay, and the questions most of them missed.'),
    ),
    example('a lamp for each of 28 students. 23 have finished.', seats(group), h('p.numbers', null, progressText(group))),
  );
}
