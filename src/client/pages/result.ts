import '../styles/result.css';
import { TYPE_LABELS } from '../../shared/content';
import { weakestType } from '../../shared/marking';
import type { MarkedQuestion, Tally, TestResult } from '../../shared/types';
import { api, ApiError } from '../api';
import { go, type Page } from '../router';
import { store } from '../store';
import { button, messageState, progressRing, tabs } from '../ui/components';
import { h } from '../ui/h';
import { icon } from '../ui/icons';
import { countUp, lessMotion } from '../ui/motion';
import { shell } from '../ui/shell';

export async function resultPage(id: string): Promise<Page> {
  const saved = store.attempt(id);
  const missing = (): Page => ({
    title: 'Result not found',
    node: messageState('This result isn’t on this device', 'It belongs to another browser, or this browser’s data was cleared.', button('Go to the tests', { href: '/' })),
  });
  if (!saved) return missing();
  let result: TestResult;
  try {
    result = await api.result(saved);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not_found') return missing();
    if (error instanceof ApiError && error.code === 'not_finished') {
      go(`/test/${id}`, true); // still running: back to the test
      return { title: 'Test', node: h('div') };
    }
    throw error;
  }
  // A first look counts the score up. Coming back later doesn't repeat it.
  const seenKey = `lamplit:seen:${id}`;
  const firstLook = sessionStorage.getItem(seenKey) === null;
  sessionStorage.setItem(seenKey, '1');
  store.finishAttempt(id);
  return { title: `Test ${result.testId} result`, node: resultView(result, firstLook) };
}

function resultView(result: TestResult, firstLook: boolean): HTMLElement {
  return shell(
    summaryView(result, firstLook),
    h(
      'div.breakdowns',
      null,
      h('section.card', null, h('h2', null, 'By passage'), bars(result.passages.map((p) => ({ ...p, label: p.title })))),
      h('section.card', null, h('h2', null, 'By question type'), bars(byWeakness(result.types).map((t) => ({ ...t, label: TYPE_LABELS[t.type] })))),
    ),
    reviewView(result),
  );
}

// ---------- Score ----------
function summaryView(result: TestResult, firstLook: boolean): HTMLElement {
  const number = h('span.score-number', { 'aria-hidden': 'true' }, result.score);
  const ring = progressRing(
    208,
    14,
    result.total,
    h('div.ring-label', null, number, h('span.quiet', { 'aria-hidden': 'true' }, `out of ${result.total}`), h('span.sr-only', null, `${result.score} out of ${result.total}`)),
  );
  if (firstLook && !lessMotion()) {
    countUp(number, result.score);
    setTimeout(() => ring.set(result.score), 50);
  } else ring.set(result.score);

  const weakest = weakestType(result.types);
  const minutes = Math.max(1, Math.round(result.secondsUsed / 60));
  const answered = result.questions.filter((q) => q.yours !== '').length;
  return h(
    'section.score',
    null,
    ring.node,
    h(
      'div.score-text',
      null,
      h('p.quiet', null, `Test ${result.testId} · ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} · ${answered} of ${result.total} answered`),
      h('h1', null, headline(result, weakest, answered)),
      h('p.quiet', null, advice(result, weakest, answered)),
      h(
        'div.score-actions',
        null,
        button(weakest ? 'Review your mistakes' : 'Review your answers', {
          onclick: () => document.getElementById('review')!.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth' }),
        }),
        button('Choose another test', { kind: 'secondary', href: '/' }),
      ),
    ),
  );
}

type TypeTally = TestResult['types'][number];

function headline(result: TestResult, weakest: TypeTally | null, answered: number): string {
  if (answered === 0) return 'You didn’t answer any questions this time.';
  if (!weakest) return `All ${result.total} right.`;
  // With most questions blank, a "weakest type" would only show where the time ran out.
  if (answered < result.total / 2) return `You left ${result.total - answered} questions blank.`;
  return `You miss ${TYPE_LABELS[weakest.type]} the most.`;
}

function advice(result: TestResult, weakest: TypeTally | null, answered: number): string {
  if (answered === 0) return 'You can still read every explanation below.';
  if (!weakest) return 'Nothing to fix here. Try another test when you like.';
  if (answered < result.total / 2) return 'A guess never costs you a point, so it’s worth answering everything. The explanations are below.';
  return `${weakest.correct} of ${weakest.total} right. Start with those explanations below.`;
}

// ---------- Bars ----------
const byWeakness = (types: TypeTally[]) => [...types].sort((a, b) => a.correct / a.total - b.correct / b.total);

/** Every bar has its numbers next to it, so the chart can also be read as plain text. */
function bars(rows: (Tally & { label: string })[]): HTMLElement {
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

// ---------- Review list, with the lamp ----------
function reviewView(result: TestResult): HTMLElement {
  const filters: [string, (q: MarkedQuestion) => boolean][] = [
    ['All', () => true],
    ['Mistakes', (q) => !q.isCorrect],
    ['Flagged', (q) => q.flagged],
  ];
  const sheet = h('div.paper.review-sheet', { tabindex: '0', role: 'region', 'aria-label': 'Passage' });
  const list = h('div.review-list');
  let shownPassage = -1;

  /** Opening a question points the lamp at the paragraphs that hold its answer. */
  function light(q: MarkedQuestion | null): void {
    const index = q?.passage ?? 0;
    const passage = result.passages[index]!;
    if (index !== shownPassage) {
      shownPassage = index;
      sheet.replaceChildren(h('p.passage-number', null, `Passage ${index + 1}`), h('h2', null, passage.title), ...passage.paras.map(paragraph));
      sheet.scrollTop = 0;
    }
    const lit = q?.paras ?? [];
    sheet.classList.toggle('has-light', lit.length > 0);
    const nodes = [...sheet.querySelectorAll<HTMLElement>('.para')];
    nodes.forEach((node) => node.classList.toggle('is-lit', lit.includes(node.dataset.letter!)));
    const first = nodes.find((node) => node.classList.contains('is-lit'));
    if (first) sheet.scrollTo({ top: first.offsetTop - 80, behavior: lessMotion() ? 'auto' : 'smooth' });
  }

  function draw(filter: number): void {
    const shown = result.questions.filter(filters[filter]![1]);
    list.replaceChildren(
      ...(shown.length === 0
        ? [h('p.card.quiet', null, filter === 1 ? 'No mistakes in this test.' : 'You didn’t flag any questions.')]
        : result.passages.flatMap((p, i) => {
            const questions = shown.filter((q) => q.passage === i);
            return questions.length === 0
              ? []
              : [h('section', null, h('h3', null, `Passage ${i + 1}: ${p.title}`), questions.map((q) => reviewItem(q, p.paras, light)))];
          })),
    );
  }

  const start = result.score < result.total ? 1 : 0;
  const filterTabs = tabs('Show', filters.map(([name, test]) => `${name} (${result.questions.filter(test).length})`), draw);
  filterTabs.show(start);
  draw(start);
  light(null);

  return h('section.review', { id: 'review' }, h('div.review-head', null, h('h2', null, 'Your answers'), filterTabs.node), h('div.review-body', null, list, sheet));
}

const paragraph = ([letter, text]: [string, string]) =>
  h('div.para', { 'data-letter': letter }, h('span.para-letter', null, letter), h('p.para-text', null, text));

function reviewItem(q: MarkedQuestion, paras: [string, string][], light: (q: MarkedQuestion) => void): HTMLElement {
  const status = q.isCorrect ? 'Correct' : q.yours === '' ? 'Not answered' : 'Wrong';
  const evidence = paras.filter(([letter]) => q.paras.includes(letter));
  const item: HTMLDetailsElement = h(
    `details.review-item.is-${q.isCorrect ? 'right' : 'wrong'}`,
    { ontoggle: () => item.open && light(q) },
    h(
      'summary',
      null,
      h('span.question-number', null, q.n),
      h('span.review-text', null, q.text),
      h('span.review-status', null, icon(q.isCorrect ? 'check' : q.yours === '' ? 'dash' : 'cross'), status),
    ),
    h(
      'div.review-detail',
      null,
      h(
        'dl.answers',
        null,
        h('div', null, h('dt', null, 'Your answer'), h('dd', null, q.yoursLabel || 'None')),
        !q.isCorrect && h('div', null, h('dt', null, 'Correct answer'), h('dd.answer-correct', null, q.correctLabel)),
        q.also.length > 0 && h('div', null, h('dt', null, 'Also accepted'), h('dd', null, q.also.join(', '))),
      ),
      h('p', null, q.exp),
      evidence.length === 0 && h('p.quiet', null, 'No single paragraph holds this answer.'),
      // On phones there's no room for the passage beside the list, so the paragraph is shown here.
      evidence.length > 0 && h('div.paper.evidence', null, evidence.map(paragraph)),
    ),
  );
  return item;
}
