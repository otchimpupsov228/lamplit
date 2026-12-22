import '../../styles/test.css';
import type { AttemptState } from '../../../shared/types';
import { api, ApiError, type AttemptKey } from '../../api';
import { go, type Page } from '../../router';
import { store } from '../../store';
import { button, messageState, openModal, progressRing, tabs, toast } from '../../ui/components';
import { h } from '../../ui/h';
import { createAutosave } from '../../ui/autosave';
import { createFocusRecorder } from '../../ui/away';
import { createClock } from '../../ui/clock';
import { icon, lamp } from '../../ui/icons';
import { replay } from '../../ui/motion';
import { themeButton } from '../../ui/theme';
import { createHighlighter, passageView } from './passage';
import { questionsView } from './questions';

export async function testPage(id: string): Promise<Page> {
  const saved = store.keyFor(id);
  let state: AttemptState;
  try {
    state = await api.state(saved);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not_found') return missing();
    throw error; // the router shows "Try again"
  }
  if (state.finished) {
    go(`/result/${id}`, true);
    return { title: 'Result', node: h('div') };
  }
  return testScreen(saved, state);
}

function missing(): Page {
  const text = 'It was started in another browser, or it belongs to an account you aren’t signed in to.';
  return { title: 'Test not found', node: messageState('This test isn’t on this device', text, button('Go to the tests', { href: '/tests' })) };
}

function testScreen(saved: AttemptKey, state: AttemptState): Page {
  const { test } = state;
  // Answers that never reached the server (a lost connection) are newer than the server's copy.
  const backup = store.backup(saved.id);
  const answers = { ...(backup?.answers ?? state.answers) };
  const flags = new Set(backup?.flags ?? state.flags);
  const passageOf = new Map<number, number>();
  test.passages.forEach((p, i) => p.groups.forEach((g) => g.questions.forEach((q) => passageOf.set(q.n, i))));
  const total = passageOf.size;
  const isAnswered = (n: number) => (answers[n] ?? '').trim() !== '';
  const progress = () => ({ answers, flags: [...flags] });

  let current = 1;
  let passage = 0;
  let ending = false;

  const autosave = createAutosave({
    send: (closing) => api.save(saved, progress(), closing),
    keepCopy: () => store.setBackup(saved.id, progress()),
    dropCopy: () => store.clearBackup(saved.id),
    onServerTime: (now) => clock.sync(now),
    onTimeUp: () => void finish(),
  });
  if (backup) autosave.changed();

  // ---------- Top bar ----------
  const clock = createClock({ deadline: state.deadline, serverNow: state.serverNow, onTick: drawSaved, onEnd: () => void finish() });
  const recorder = createFocusRecorder({ id: saved.id, focus: state.focus, now: clock.now, send: (list) => api.absences(saved, list) });
  const ringLabel = h('span.ring-label');
  const ring = progressRing(44, 4, total, ringLabel);
  const savedText = h('span.saved');
  const flagLabel = h('span.wide-only', null, 'Flag for review');
  const flagButton = h('button.btn.btn-secondary.flag-button', { type: 'button', onclick: toggleFlag }, icon('flag'), flagLabel);
  const panes = tabs('Show', ['Passage', 'Questions'], (i) => showPane(i === 0 ? 'passage' : 'questions'));

  const bar = h(
    'header.test-bar',
    null,
    h('a.logo.wide-only', { href: '/tests', 'aria-label': 'Lamplit. Leave the test; the timer keeps running' }, lamp()),
    h('h1.bar-title', null, `Test ${test.id}`),
    clock.node,
    ring.node,
    recorder.label,
    h('span.bar-space'),
    savedText,
    flagButton,
    h('span.wide-only', null, button('Keyboard shortcuts', { kind: 'ghost', icon: 'help', iconOnly: true, onclick: openHelp })),
    h('span.wide-only', null, themeButton()),
    button('Submit', { onclick: confirmSubmit }),
    h('span.bar-break'),
    panes.node,
  );

  // ---------- Passage and questions ----------
  const highlighter = createHighlighter(saved.id);
  const passagePane = h('section.pane.passage-pane', { tabindex: '0', 'aria-label': 'Passage' });
  const questionPane = h('section.pane.question-pane', { tabindex: '0', 'aria-label': 'Questions' });
  const views = test.passages.map((p, i) => ({
    passage: passageView(p, i, highlighter),
    questions: h(
      'div',
      null,
      questionsView(p, answers, onAnswer),
      i < test.passages.length - 1
        ? button(`Go to passage ${i + 2}`, { kind: 'secondary', icon: 'arrow', onclick: () => showPassage(i + 1) })
        : button('Submit the test', { kind: 'secondary', onclick: confirmSubmit }),
    ),
    scroll: [0, 0] as [number, number],
  }));
  const questionNode = (n: number) => views[passageOf.get(n)!]!.questions.querySelector<HTMLElement>(`[data-q="${n}"]`)!;

  // ---------- Question navigator ----------
  const chips = new Map<number, HTMLButtonElement>();
  for (const n of passageOf.keys()) {
    chips.set(n, h('button.chip', { type: 'button', onclick: () => goTo(n) }, n, h('span.chip-flag', { hidden: true }, icon('flag'))));
  }
  const parts = test.passages.map((p, i) => {
    const count = h('span.numbers');
    const numbers = p.groups.flatMap((g) => g.questions.map((q) => q.n));
    const toggle = h('button.part-button', { type: 'button', onclick: () => showPassage(i) }, h('span', null, `Passage ${i + 1}`), count);
    const list = h('div.part-chips', null, numbers.map((n) => chips.get(n)!));
    return { node: h('div.part', null, toggle, list), toggle, count, list, numbers };
  });
  const nav = h('nav.test-nav', { 'aria-label': 'Questions' }, parts.map((p) => p.node));

  const node = h('div.test', { 'data-pane': 'passage' }, bar, h('main.test-main', null, passagePane, questionPane), nav);

  // ---------- Keeping the screen up to date ----------
  function drawChip(n: number): void {
    const chip = chips.get(n)!;
    chip.classList.toggle('is-answered', isAnswered(n));
    chip.querySelector<HTMLElement>('.chip-flag')!.hidden = !flags.has(n);
    if (n === current) chip.setAttribute('aria-current', 'true');
    else chip.removeAttribute('aria-current');
    chip.setAttribute('aria-label', `Question ${n}, ${isAnswered(n) ? 'answered' : 'not answered'}${flags.has(n) ? ', flagged' : ''}`);
    questionNode(n).classList.toggle('is-flagged', flags.has(n));
    questionNode(n).classList.toggle('is-current', n === current);
  }

  function drawProgress(): void {
    const done = [...passageOf.keys()].filter(isAnswered).length;
    ring.set(done);
    ringLabel.replaceChildren(h('span', { 'aria-hidden': 'true' }, done), h('span.sr-only', null, `${done} of ${total} answered`));
    parts.forEach((p) => (p.count.textContent = `${p.numbers.filter(isAnswered).length}/${p.numbers.length}`));
  }

  function drawFlagButton(): void {
    flagButton.setAttribute('aria-pressed', String(flags.has(current)));
    flagButton.setAttribute('aria-label', `Flag question ${current} for review`);
    flagLabel.textContent = flags.has(current) ? `Flagged: ${current}` : `Flag ${current}`;
  }

  function onAnswer(n: number, value: string): void {
    const before = isAnswered(n);
    if (value.trim() === '') delete answers[n];
    else answers[n] = value;
    autosave.changed();
    drawChip(n);
    drawProgress();
    if (!before && isAnswered(n)) replay(chips.get(n)!, 'just-answered');
  }

  function toggleFlag(): void {
    if (!flags.delete(current)) flags.add(current);
    autosave.changed();
    drawChip(current);
    drawFlagButton();
  }

  // ---------- Moving around ----------
  function setCurrent(n: number): void {
    if (n === current) return;
    const old = current;
    current = n;
    drawChip(old);
    drawChip(n);
    drawFlagButton();
    // Only the row of chips scrolls sideways, never the page.
    const chip = chips.get(n)!;
    nav.scrollTo({ left: chip.offsetLeft - nav.clientWidth / 2 });
  }

  function showPane(pane: 'passage' | 'questions'): void {
    keepScroll();
    node.dataset.pane = pane;
    panes.show(pane === 'passage' ? 0 : 1);
    restoreScroll();
  }

  // A hidden pane forgets how far it was scrolled, so we remember it.
  function keepScroll(): void {
    const { scroll } = views[passage]!;
    if (passagePane.offsetParent) scroll[0] = passagePane.scrollTop;
    if (questionPane.offsetParent) scroll[1] = questionPane.scrollTop;
  }
  function restoreScroll(): void {
    [passagePane.scrollTop, questionPane.scrollTop] = views[passage]!.scroll;
  }

  function showPassage(index: number, moveCurrent = true): void {
    if (passagePane.childElementCount > 0) keepScroll();
    passage = index;
    passagePane.replaceChildren(views[index]!.passage);
    questionPane.replaceChildren(views[index]!.questions);
    restoreScroll();
    parts.forEach((p, i) => {
      p.list.hidden = i !== index;
      p.toggle.setAttribute('aria-expanded', String(i === index));
    });
    if (moveCurrent && passageOf.get(current) !== index) setCurrent(parts[index]!.numbers[0]!);
  }

  function goTo(n: number): void {
    if (passageOf.get(n) !== passage) showPassage(passageOf.get(n)!, false);
    setCurrent(n);
    if (node.dataset.pane === 'passage') showPane('questions');
    const target = questionNode(n);
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }

  questionPane.addEventListener('focusin', (e) => {
    const q = (e.target as Element).closest<HTMLElement>('[data-q]');
    if (q) setCurrent(Number(q.dataset.q));
  });

  // ---------- Keyboard ----------
  function onKey(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    const target = e.target as HTMLElement;
    const typing = target.matches('input[type="text"], select');
    if (typing) {
      // Escape steps out of the field, so the shortcuts work again.
      if (e.key === 'Escape') questionNode(current).focus({ preventScroll: true });
      return;
    }
    if (e.key === 'Enter' && target.matches('[data-q]')) {
      e.preventDefault();
      target.querySelector<HTMLElement>('input, select')?.focus();
      return;
    }
    if (!store.shortcutsOn()) return;
    const key = e.key.toLowerCase();
    if (key === 'j') goTo(Math.min(current + 1, total));
    else if (key === 'k') goTo(Math.max(current - 1, 1));
    else if (key === 'f') toggleFlag();
    else if (key === '?') openHelp();
    else if (/^[1-9]$/.test(key)) questionNode(current).querySelectorAll<HTMLInputElement>('input[type="radio"]')[Number(key) - 1]?.click();
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  function openHelp(): void {
    const row = (keys: string[], text: string) => h('div', null, h('dt', null, keys.map((k) => h('kbd', null, k))), h('dd', null, text));
    const toggle = h('input', { type: 'checkbox', checked: store.shortcutsOn(), onchange: () => store.setShortcutsOn(toggle.checked) });
    openModal(
      'Keyboard shortcuts',
      [
        h(
          'dl.shortcuts',
          null,
          row(['J'], 'Next question'),
          row(['K'], 'Previous question'),
          row(['1', '2', '3', '4'], 'Pick that option'),
          row(['F'], 'Flag the question for review'),
          row(['Enter'], 'Type in the question’s answer box'),
          row(['Esc'], 'Leave the answer box'),
          row(['?'], 'Open this list'),
        ),
        h('label.check', null, toggle, h('span', null, 'Use single-key shortcuts')),
      ],
      (close) => [button('Done', { onclick: close })],
    );
  }

  function drawSaved(): void {
    savedText.textContent = autosave.status();
    savedText.classList.toggle('has-failed', autosave.hasFailed());
  }

  // ---------- Submitting ----------
  function confirmSubmit(): void {
    const open = [...passageOf.keys()].filter((n) => !isAnswered(n));
    const flagged = [...flags].sort((a, b) => a - b);
    openModal(
      'Submit your test?',
      [
        h('p', null, open.length === 0 ? 'You answered all 40 questions.' : `You answered ${total - open.length} of ${total} questions.`),
        h('div', null, open.length > 0 && h('p.quiet', null, `Not answered: ${open.join(', ')}`), flagged.length > 0 && h('p.quiet', null, `Flagged: ${flagged.join(', ')}`)),
        h('p.quiet', null, 'You can’t change your answers after this.'),
      ],
      (close) => [
        button('Keep working', { kind: 'secondary', onclick: close }),
        button('Submit test', { onclick: () => (close(), void finish()) }),
      ],
    );
  }

  /** Sends the final answers and opens the result. Also runs when the time is up. */
  async function finish(): Promise<void> {
    if (ending) return;
    ending = true;
    try {
      await recorder.flush();
      await api.submit(saved, progress());
      store.finishAttempt(saved.id);
      document.querySelector('dialog')?.remove();
      go(`/result/${saved.id}`, true);
    } catch {
      const timeUp = clock.left() <= 0;
      if (timeUp) {
        stop();
        const retry = button('Try again', { onclick: () => ((ending = false), void finish()) });
        node.replaceChildren(messageState('Time’s up, but we’re offline', 'Reconnect, then try again. Answers saved before the time ran out will count.', retry));
      } else {
        ending = false;
        toast('Couldn’t reach the server. Your answers are kept on this device. Try again in a moment.');
      }
    }
  }

  function stop(): void {
    clock.stop();
    autosave.stop();
    recorder.stop();
    document.removeEventListener('keydown', onKey);
  }

  showPassage(0);
  for (const n of passageOf.keys()) drawChip(n);
  drawProgress();
  drawFlagButton();
  clock.start();

  return {
    title: `Test ${test.id}`,
    node,
    leave() {
      stop();
      if (ending) return;
      void autosave.save(true);
      recorder.leftPage();
    },
  };
}
