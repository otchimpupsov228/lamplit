import '../styles/heatmap.css';
import { TYPE_LABELS } from '../../shared/content';
import type { QuestionStat } from '../../shared/types';
import { h } from './h';

// All 40 questions at a glance: the redder a question, the more students
// missed it. The share is also written in each cell, so colour is never needed.

const LEVELS = ['Nobody', 'Up to 25%', 'Up to 50%', 'Up to 75%', 'More'];
export const heatLevel = (missed: number, students: number) => (missed === 0 ? 0 : Math.min(4, Math.ceil((missed / students) * 4)));

export function heatmap(questions: QuestionStat[], students: number): HTMLElement {
  if (students === 0) {
    return h('section.dash-questions', null, h('h2', null, 'Questions'), h('p.quiet', null, 'The most missed questions show up here once someone finishes.'));
  }
  const detail = h('div.question-detail', { 'aria-live': 'polite' });
  const cells = questions.map((q) => {
    const share = Math.round((q.missed / students) * 100);
    return h(
      `button.heat-cell.heat-${heatLevel(q.missed, students)}`,
      { type: 'button', 'aria-label': `Question ${q.n}: ${share}% missed it`, onclick: () => select(q) },
      h('strong', null, q.n),
      h('span', null, `${share}%`),
    );
  });
  function select(q: QuestionStat): void {
    cells.forEach((cell, i) => cell.setAttribute('aria-pressed', String(questions[i] === q)));
    detail.replaceChildren(questionDetail(q, students));
  }
  // Starts with the question most students missed: the one to talk about first.
  select(questions.reduce((most, q) => (q.missed > most.missed ? q : most)));

  const passages = [...new Set(questions.map((q) => q.passage))];
  return h(
    'section.dash-questions',
    null,
    h('h2', null, 'Questions'),
    h('p.quiet', null, 'How many students missed each one. Choose a question to see why.'),
    passages.map((p) =>
      h('div.heat-passage', { role: 'group', 'aria-label': `Passage ${p + 1}` }, h('h3', null, `Passage ${p + 1}`), h('div.heat-cells', null, cells.filter((_, i) => questions[i]!.passage === p))),
    ),
    h('ul.heat-key', { 'aria-hidden': 'true' }, LEVELS.map((text, i) => h('li', null, h(`span.heat-${i}`), text))),
    detail,
  );
}

function questionDetail(q: QuestionStat, students: number): HTMLElement {
  const count = (n: number) => `${n} of ${students}`;
  return h(
    'div',
    null,
    h('p.quiet', null, `Question ${q.n}, ${TYPE_LABELS[q.type].toLowerCase()}`),
    h('p.question-text', null, q.text),
    h(
      'dl',
      null,
      h('div', null, h('dt', null, 'Correct answer'), h('dd', null, q.correct), h('dd.numbers', null, count(students - q.missed))),
      q.wrong.map(({ answer, count: n }) => h('div.is-wrong-answer', null, h('dt', null, 'Wrong answer'), h('dd', null, answer), h('dd.numbers', null, count(n)))),
      q.blank > 0 && h('div', null, h('dt', null, 'Left blank'), h('dd'), h('dd.numbers', null, count(q.blank))),
    ),
  );
}
