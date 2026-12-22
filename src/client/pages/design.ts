import '../styles/design.css';
import { HIGHLIGHT_COLOURS } from '../../shared/highlights';
import type { Page } from '../router';
import { button, loadingState, messageState, openModal, progressRing, tabs, toast } from '../ui/components';
import { h } from '../ui/h';
import { icon, type IconName } from '../ui/icons';
import { shell } from '../ui/shell';

// The design system on one page. Not linked anywhere; open /design to see it.

const COLOURS: [name: string, use: string][] = [
  ['bg', 'The dark room'],
  ['surface', 'Bars and cards'],
  ['raised', 'Hover, tracks'],
  ['text', 'Main text'],
  ['quiet', 'Less important text'],
  ['control-line', 'Borders of controls'],
  ['accent', 'Main buttons, progress'],
  ['good', 'Right answers'],
  ['bad', 'Wrong answers'],
  ['time', 'Low time and flags only'],
  ['paper', 'The reading page'],
  ['paper-ink', 'Text on paper'],
  ['paper-lit', 'The paragraph the lamp is on'],
  ...HIGHLIGHT_COLOURS.map((c): [string, string] => [`hl-${c}`, 'Highlighter']),
];

const ICONS: IconName[] = ['flag', 'check', 'cross', 'dash', 'help', 'sun', 'moon', 'arrow', 'clock'];

const section = (title: string, note: string, ...content: HTMLElement[]) =>
  h('section.ds-section', null, h('h2', null, title), h('p.quiet', null, note), h('div.ds-row', null, content));

const chip = (n: number, classes: string, current = false, flagged = false) =>
  h(`button.chip${classes}`, { type: 'button', 'aria-current': current ? 'true' : null }, n, flagged && h('span.chip-flag', null, icon('flag')));

export async function designPage(): Promise<Page> {
  const label = h('span.ring-label.numbers', null, '27/40');
  const ring = progressRing(96, 8, 40, label);
  requestAnimationFrame(() => ring.set(27));

  const node = shell(
    h('h1', null, 'Design system'),
    h('p.quiet', null, 'A quiet exam hall at night: a dark room, one lit page, one bright accent.'),
    section(
      'Colour',
      'Every text colour is at least 4.5:1 on its background. Change the theme at the top right.',
      ...COLOURS.map(([name, use]) =>
        h('div.ds-colour', null, h('span', { style: { background: `var(--${name})` } }), h('strong', null, name), h('span.quiet', null, use)),
      ),
    ),
    section(
      'Type',
      'Geist for the interface, Newsreader for anything you read closely.',
      h(
        'div.ds-type',
        null,
        h('p', { style: { 'font-size': 'var(--size-3xl)', 'font-weight': '600', 'letter-spacing': '-0.03em', 'line-height': '1.05' } }, 'Display'),
        h('h1', null, 'Page heading'),
        h('h2', null, 'Section heading'),
        h('h3', null, 'Small heading'),
        h('p', null, 'Body text, 16px. Numbers in timers and scores all have the same width: ', h('span.numbers', null, '59:41, 11:11')),
      ),
      h('div.paper.ds-paper', null, h('div.para', null, h('span.para-letter', null, 'A'), h('p.para-text', null, 'Passages are set at 19px with a line height of 1.7 and about 68 letters to a line, so the eye finds the next line without searching for it.'))),
    ),
    section(
      'Button',
      'One lime button per screen, for the main step.',
      button('Primary'),
      button('Secondary', { kind: 'secondary' }),
      button('Ghost', { kind: 'ghost' }),
      button('Big', { big: true }),
      button('Help', { kind: 'ghost', icon: 'help', iconOnly: true }),
    ),
    section(
      'Question chip',
      'Windows in a dark building: answering a question turns its light on.',
      chip(1, ''),
      chip(2, '.is-answered'),
      chip(3, '.is-answered', false, true),
      chip(4, '', false, true),
      chip(5, '', true),
      chip(6, '.is-answered', true),
    ),
    section('Tabs', 'For switching between two or three views.', tabs('Example', ['Passage', 'Questions'], () => {}).node),
    section('Progress ring', 'Fills as questions are answered. Also shows the score.', ring.node),
    section(
      'Modal and toast',
      'A modal asks a question. A toast only tells you something.',
      button('Open a modal', {
        kind: 'secondary',
        onclick: () => openModal('A question', [h('p', null, 'Escape closes it, and focus goes back to the button.')], (close) => [button('Close it', { onclick: close })]),
      }),
      button('Show a toast', { kind: 'secondary', onclick: () => toast('5 minutes left') }),
    ),
    section('Icons', 'One set, one line width. Always next to a word or with a hidden label.', ...ICONS.map((name) => h('span.ds-icon', null, icon(name), h('span.quiet', null, name)))),
    section(
      'Page states',
      'Every page has a loading, an error and an empty state.',
      h('div.card', null, loadingState()),
      h('div.card', null, messageState('Nothing here yet', 'One sentence and one clear next step.', button('Go to the tests', { href: '/tests' }))),
    ),
  );
  return { title: 'Design system', node };
}
