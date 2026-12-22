import { FIXED_CHOICES, GAP, SUMMARY_GAP } from '../../../shared/content';
import type { Answers, PublicGroup, PublicPassage, PublicQuestion } from '../../../shared/types';
import { h } from '../../ui/h';

// Draws every kind of question. Each one gets the same outer element
// (data-q="12"), so the rest of the test screen can treat them all alike.

type OnAnswer = (n: number, value: string) => void;

interface Choice {
  value: string;
  text: string;
}

function choicesFor(group: PublicGroup, q: PublicQuestion, letters: string[]): Choice[] | null {
  const fixed = FIXED_CHOICES[group.type];
  if (fixed) return fixed.map((value) => ({ value, text: value[0] + value.slice(1).toLowerCase() }));
  if (group.type === 'mcq') return Object.entries(q.opts ?? {}).map(([value, text]) => ({ value, text }));
  if (group.type === 'matchinfo') return letters.map((value) => ({ value, text: value }));
  return null;
}

function radios(q: PublicQuestion, choices: Choice[], style: 'cards' | 'row', answers: Answers, onAnswer: OnAnswer): HTMLElement {
  return h(
    `div.choices.choices-${style}`,
    { role: 'radiogroup', 'aria-labelledby': `q${q.n}-text` },
    choices.map(({ value, text }) =>
      h(
        'label.choice',
        null,
        h('input', { type: 'radio', name: `q${q.n}`, value, checked: answers[q.n] === value, onchange: () => onAnswer(q.n, value) }),
        style === 'cards' && h('span.choice-letter', null, value),
        h('span', null, text),
      ),
    ),
  );
}

function textInput(n: number, label: string, answers: Answers, onAnswer: OnAnswer): HTMLInputElement {
  const input = h('input.field', {
    type: 'text',
    value: answers[n] ?? '',
    'aria-label': label,
    maxlength: 100,
    autocomplete: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    enterkeyhint: 'done',
  });
  const mark = () => input.classList.toggle('is-filled', input.value.trim() !== '');
  input.addEventListener('input', () => {
    mark();
    onAnswer(n, input.value);
  });
  mark();
  return input;
}

function headingSelect(group: PublicGroup, q: PublicQuestion, answers: Answers, onAnswer: OnAnswer): HTMLElement {
  const select = h(
    'select.field',
    { 'aria-labelledby': `q${q.n}-text` },
    h('option', { value: '' }, 'Choose a heading'),
    Object.entries(group.options ?? {}).map(([value, text]) => h('option', { value }, `${value}. ${text}`)),
  );
  select.value = answers[q.n] ?? '';
  const mark = () => select.classList.toggle('is-filled', select.value !== '');
  select.addEventListener('change', () => {
    mark();
    onAnswer(q.n, select.value);
  });
  mark();
  return select;
}

function question(group: PublicGroup, q: PublicQuestion, letters: string[], answers: Answers, onAnswer: OnAnswer): HTMLElement {
  const choices = choicesFor(group, q, letters);
  const text = q.text ?? '';
  let body: (Node | string)[];
  if (choices) body = [h('p', { id: `q${q.n}-text` }, text), radios(q, choices, group.type === 'mcq' ? 'cards' : 'row', answers, onAnswer)];
  else if (group.type === 'headings') body = [h('p', { id: `q${q.n}-text` }, text), headingSelect(group, q, answers, onAnswer)];
  else if (group.type === 'completion') {
    const [before = '', after = ''] = text.split(GAP);
    body = [h('p.with-gap', null, before, textInput(q.n, `Question ${q.n}: ${before} blank ${after}`, answers, onAnswer), after)];
  } else body = [h('p', null, text), textInput(q.n, `Question ${q.n}: ${text}`, answers, onAnswer)];

  return h(
    'div.question',
    { 'data-q': q.n, tabindex: '-1', role: 'group', 'aria-label': `Question ${q.n}` },
    h('span.question-number', { 'aria-hidden': 'true' }, q.n),
    h('div.question-body', null, body),
  );
}

/** A summary is one paragraph with several gaps, so its questions sit inside the text. */
function summary(group: PublicGroup, answers: Answers, onAnswer: OnAnswer): HTMLElement {
  const parts: (Node | string)[] = [];
  let at = 0;
  const text = group.summary ?? '';
  for (const match of text.matchAll(SUMMARY_GAP)) {
    const n = Number(match[1]);
    parts.push(
      text.slice(at, match.index),
      h(
        'span.gap',
        { 'data-q': n, tabindex: '-1', role: 'group', 'aria-label': `Question ${n}` },
        h('span.question-number', { 'aria-hidden': 'true' }, n),
        textInput(n, `Question ${n}, gap in the summary`, answers, onAnswer),
      ),
    );
    at = match.index + match[0].length;
  }
  parts.push(text.slice(at));
  return h('p.summary.with-gap', null, parts);
}

function groupView(group: PublicGroup, letters: string[], answers: Answers, onAnswer: OnAnswer): HTMLElement {
  const first = group.questions[0]!.n;
  const last = group.questions.at(-1)!.n;
  return h(
    'section.group',
    null,
    h('h3', null, first === last ? `Question ${first}` : `Questions ${first} to ${last}`),
    h('p.quiet', null, group.instruction),
    group.type === 'headings' &&
      h('dl.headings-list', null, Object.entries(group.options ?? {}).map(([key, text]) => h('div', null, h('dt', null, key), h('dd', null, text)))),
    group.type === 'summary'
      ? summary(group, answers, onAnswer)
      : group.questions.map((q) => question(group, q, letters, answers, onAnswer)),
  );
}

export function questionsView(passage: PublicPassage, answers: Answers, onAnswer: OnAnswer): HTMLElement {
  const letters = passage.paras.map(([letter]) => letter);
  return h('div.groups', null, passage.groups.map((group) => groupView(group, letters, answers, onAnswer)));
}
