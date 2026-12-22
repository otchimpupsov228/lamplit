import type { Chart, Group, Mock, PublicTest, Question, QuestionType, TestSummary } from './types';

// Checks the test file once when it's loaded, so a typo in the content shows a
// clear message ("Test 3, question 14: ...") instead of a strange bug later.

export const TYPE_LABELS: Record<QuestionType, string> = {
  tfng: 'True / False / Not Given',
  ynng: 'Yes / No / Not Given',
  mcq: 'Multiple choice',
  matchinfo: 'Finding information',
  headings: 'Matching headings',
  completion: 'Sentence completion',
  shortanswer: 'Short answers',
  summary: 'Summary completion',
};

/** The fixed choices for the two "Not Given" types. */
export const FIXED_CHOICES: Partial<Record<QuestionType, string[]>> = {
  tfng: ['TRUE', 'FALSE', 'NOT GIVEN'],
  ynng: ['YES', 'NO', 'NOT GIVEN'],
};

/** A gap in a sentence ("_____") or, in a summary, "(37) _____". */
export const GAP = /_{3,}/;
export const SUMMARY_GAP = /\((\d+)\)\s*_{3,}/g;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function questionProblem(group: Group, q: Question, letters: string[]): string | null {
  if (!isText(q.answer)) return 'has no answer';
  if (!isText(q.exp)) return 'has no explanation';
  if (group.type !== 'summary' && !isText(q.text)) return 'has no text';
  const fixed = FIXED_CHOICES[group.type];
  if (fixed && !fixed.includes(q.answer)) return `answer must be one of ${fixed.join(', ')}`;
  if (group.type === 'mcq' && !(q.opts && q.answer in q.opts)) return 'answer is not one of its options';
  if (group.type === 'headings' && !(group.options && q.answer in group.options)) return 'answer is not in the list of headings';
  if (group.type === 'matchinfo' && !letters.includes(q.answer)) return 'answer is not a paragraph letter';
  if (group.type === 'completion' && !GAP.test(q.text ?? '')) return 'has no gap (_____)';
  return null;
}

/** Checks that a chart has a number for every place on it. */
function chartProblem(chart: Chart | undefined): string | null {
  if (!chart || !isText(chart.title)) return 'has no title';
  const numbers = (values: unknown[], length: number) => values.length === length && values.every((v) => typeof v === 'number');
  switch (chart.kind) {
    case 'bar':
    case 'stacked':
    case 'line': {
      const places = chart.kind === 'line' ? chart.x : chart.categories;
      return Object.values(chart.series).every((s) => numbers(s, places.length)) ? null : 'has a series with missing numbers';
    }
    case 'pie':
      return chart.charts.every((c) => numbers(c.values, c.labels.length)) ? null : 'has a pie with missing numbers';
    case 'table':
      return chart.rows.every((row) => row.length === chart.headers.length) ? null : 'has a row with missing cells';
    case 'process':
      return chart.steps.length > 1 ? null : 'needs at least two steps';
    default:
      return 'has an unknown kind';
  }
}

/** Reads the content file. Throws an Error that lists every problem it finds. */
export function loadMocks(raw: unknown): Mock[] {
  const mocks = (raw as { mocks?: unknown })?.mocks;
  if (!Array.isArray(mocks) || mocks.length === 0) throw new Error('The test file has no "mocks" list.');

  const problems: string[] = [];
  const ids = new Set<number>();
  for (const mock of mocks as Mock[]) {
    const where = `Test ${mock.id}`;
    if (!Number.isInteger(mock.id) || ids.has(mock.id)) problems.push(`${where}: id must be a unique whole number`);
    ids.add(mock.id);
    if (!Array.isArray(mock.passages) || mock.passages.length !== 3) {
      problems.push(`${where}: needs exactly 3 passages`);
      continue;
    }
    if (!isText(mock.task1?.prompt) || !isText(mock.task2?.prompt)) problems.push(`${where}: a writing task has no prompt`);
    const chart = chartProblem(mock.task1?.chart);
    if (chart) problems.push(`${where}: the chart ${chart}`);
    let expected = 1;
    for (const passage of mock.passages) {
      if (!isText(passage.title) || !passage.paras?.length) problems.push(`${where}: a passage has no title or no paragraphs`);
      const letters = passage.paras.map(([letter]) => letter);
      for (const group of passage.groups) {
        if (!(group.type in TYPE_LABELS)) problems.push(`${where}: unknown question type "${group.type}"`);
        for (const q of group.questions) {
          if (q.n !== expected) problems.push(`${where}, question ${q.n}: expected number ${expected}`);
          expected += 1;
          const problem = questionProblem(group, q, letters);
          if (problem) problems.push(`${where}, question ${q.n}: ${problem}`);
        }
        if (group.type === 'summary') {
          const gaps = [...(group.summary ?? '').matchAll(SUMMARY_GAP)].map((m) => Number(m[1]));
          if (gaps.join() !== group.questions.map((q) => q.n).join()) {
            problems.push(`${where}: the summary's gaps don't match its questions`);
          }
        }
      }
    }
  }
  if (problems.length > 0) throw new Error(`Problems in the test file:\n- ${problems.join('\n- ')}`);
  return mocks as Mock[];
}

/** Every question of a test in one list, with its group and passage number (0, 1 or 2). */
export function allQuestions(mock: Mock): { q: Question; group: Group; passage: number }[] {
  return mock.passages.flatMap((p, passage) =>
    p.groups.flatMap((group) => group.questions.map((q) => ({ q, group, passage }))),
  );
}

/**
 * The version of a test that is safe to send to the browser during a test.
 * It copies only the fields we list, so a new field in the content file
 * can never leak: it's left out unless we add it here on purpose.
 */
export function toPublicTest(mock: Mock): PublicTest {
  return {
    id: mock.id,
    passages: mock.passages.map((p) => ({
      title: p.title,
      paras: p.paras,
      groups: p.groups.map((g) => ({
        type: g.type,
        instruction: g.instruction,
        options: g.options ?? null,
        summary: g.summary,
        questions: g.questions.map((q) => ({ n: q.n, text: q.text, opts: q.opts })),
      })),
    })),
  };
}

export function toSummary(mock: Mock): TestSummary {
  const words = mock.passages.flatMap((p) => p.paras.map(([, text]) => text.split(/\s+/).length));
  return {
    id: mock.id,
    titles: mock.passages.map((p) => p.title),
    questions: allQuestions(mock).length,
    words: words.reduce((a, b) => a + b, 0),
  };
}
