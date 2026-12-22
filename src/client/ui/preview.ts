import '../styles/preview.css';
import { button } from './components';
import { h } from './h';
import { icon, lamp } from './icons';
import { lessMotion } from './motion';

// The small test screen on the landing page. It plays one question over and
// over: read, answer, time's up, see why. The CSS decides how each step looks;
// this file only counts the steps. The passage was written for this preview.

/** How long each step stays on screen, in milliseconds. */
const STEPS = [2600, 2000, 1500, 5200];
const LAST = STEPS.length - 1;
const CLOCK = ['12:41', '12:38', '00:00', '00:00'];

export function preview(): { node: HTMLElement; stop: () => void } {
  const clock = h('span.mini-clock');
  const option = (name: string, kind = '') => h(`span.mini-option${kind}`, null, name, kind === '.is-answer' ? icon('check') : kind === '.is-picked' && icon('cross'));
  const screen = h(
    'div.mini',
    { role: 'img', 'aria-label': 'Example: a student answers question 14, gets it wrong, and sees the sentence in the passage that proves the right answer.' },
    h('div.mini-lamp', null, lamp()),
    h('div.mini-bar', null, clock, h('span.mini-chips', null, [11, 12, 13, 14, 15, 16].map((n) => h(`span.mini-chip${n < 14 ? '.is-lit' : n === 14 ? '.is-now' : ''}`, null, n)))),
    h(
      'div.mini-paper',
      null,
      h('strong', null, 'The Light at Carrow Point'),
      h('p', null, 'The lamp at Carrow Point was first lit in 1871. Each evening its keeper carried oil up 163 steps.'),
      h('p', null, 'Electricity arrived in 1934. ', h('mark', null, 'The keeper stayed on, because the fog bell still had to be rung by hand.')),
    ),
    h(
      'div.mini-question',
      null,
      h('p', null, h('strong', null, '14'), 'The keeper’s job ended when electricity arrived.'),
      option('True', '.is-picked'),
      option('False', '.is-answer'),
      option('Not given'),
      h('p.mini-why', null, 'False. The keeper stayed on to ring the fog bell, so the job didn’t end.'),
    ),
  );

  let timer: ReturnType<typeof setTimeout> | undefined;
  function show(step: number): void {
    screen.dataset.step = String(step);
    clock.textContent = CLOCK[step]!;
  }
  function play(step: number): void {
    show(step);
    timer = setTimeout(() => play(step === LAST ? 0 : step + 1), STEPS[step]);
  }
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  // Anything that moves by itself needs a way to stop it.
  const toggle = button('Pause', {
    kind: 'ghost',
    onclick: () => {
      if (timer) stop();
      else play(0);
      toggle.textContent = timer ? 'Pause' : 'Play';
      toggle.setAttribute('aria-label', timer ? 'Pause the example' : 'Play the example');
    },
  });
  toggle.setAttribute('aria-label', 'Pause the example');
  if (lessMotion()) {
    show(LAST); // the last step, standing still, tells the whole story
    toggle.textContent = 'Play';
    toggle.setAttribute('aria-label', 'Play the example');
  } else play(0);
  return { node: h('div.preview', null, screen, toggle), stop };
}
