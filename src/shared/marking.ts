import { allQuestions, SUMMARY_GAP } from './content';
import type { Answers, Group, MarkedQuestion, Mock, Question, QuestionStat, QuestionType, Tally, MarkedTest } from './types';

// Pure functions that check answers and work out the score.

/** Makes two answers comparable: small letters, single spaces, plain apostrophes. */
export function normalise(answer: string): string {
  return answer.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();
}

/** Right if it matches the answer or, for typed answers, one of the accepted alternatives. */
export function isCorrect(type: QuestionType, q: Pick<Question, 'answer' | 'alt'>, given: string | undefined): boolean {
  const mine = normalise(given ?? '');
  if (mine === '') return false;
  const isTyped = type === 'completion' || type === 'shortanswer' || type === 'summary';
  const accepted = isTyped ? [q.answer, ...(q.alt ?? [])] : [q.answer];
  return accepted.some((answer) => normalise(answer) === mine);
}

/**
 * The paragraphs an answer comes from. The content file names them inside the
 * explanation ("Paragraph B says..."), in the answer itself (finding
 * information) or in the question ("Paragraph C", matching headings).
 */
export function evidenceParas(type: QuestionType, q: Question, letters: string[]): string[] {
  const found: string[] = [];
  if (type === 'matchinfo') found.push(q.answer);
  const source = type === 'headings' ? (q.text ?? '') : q.exp;
  for (const match of source.matchAll(/paragraphs?\s+([A-Z])\b(?:(?:\s*,\s*|\s+and\s+|\s*-\s*)([A-Z])\b)?/gi)) {
    if (match[1]) found.push(match[1]);
    if (match[2]) found.push(match[2]);
  }
  return [...new Set(found)].filter((letter) => letters.includes(letter));
}

/** A choice with its words, e.g. "B" becomes "B. There may not be enough space". */
function withLabel(group: Group, q: Question, value: string): string {
  const words = q.opts?.[value] ?? group.options?.[value];
  if (words) return `${value}. ${words}`;
  return group.type === 'matchinfo' && value ? `Paragraph ${value}` : value;
}

/** The sentence of the summary that holds this question's gap. */
function summarySentence(summary: string, n: number): string {
  const sentence = summary.split(/(?<=[.!?])\s+/).find((s) => s.includes(`(${n})`)) ?? '';
  return sentence.replace(SUMMARY_GAP, (_, gap: string) => (Number(gap) === n ? '_____' : '…'));
}

const tally = (questions: MarkedQuestion[]): Tally => ({
  correct: questions.filter((q) => q.isCorrect).length,
  total: questions.length,
});

/** Marks a whole test. */
export function markTest(mock: Mock, answers: Answers, flags: number[], secondsUsed: number): MarkedTest {
  const questions: MarkedQuestion[] = allQuestions(mock).map(({ q, group, passage }) => {
    const yours = (answers[q.n] ?? '').trim();
    return {
      n: q.n,
      type: group.type,
      passage,
      text: group.type === 'summary' ? summarySentence(group.summary ?? '', q.n) : (q.text ?? ''),
      yours,
      yoursLabel: withLabel(group, q, yours),
      correct: q.answer,
      correctLabel: withLabel(group, q, q.answer),
      also: q.alt ?? [],
      isCorrect: isCorrect(group.type, q, yours),
      exp: q.exp,
      paras: evidenceParas(group.type, q, mock.passages[passage]!.paras.map(([letter]) => letter)),
      flagged: flags.includes(q.n),
    };
  });

  const types = [...new Set(questions.map((q) => q.type))];
  const { correct, total } = tally(questions);
  return {
    testId: mock.id,
    score: correct,
    total,
    secondsUsed,
    passages: mock.passages.map((p, i) => ({ title: p.title, paras: p.paras, ...tally(questions.filter((q) => q.passage === i)) })),
    types: types.map((type) => ({ type, ...tally(questions.filter((q) => q.type === type)) })),
    questions,
  };
}

/** The type with the lowest share of right answers, or null if nothing was wrong. */
export function weakestType<T extends Tally>(types: T[]): T | null {
  const missed = types.filter((t) => t.correct < t.total);
  // Same share? Then the one with more mistakes is the bigger problem.
  missed.sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - b.correct - (a.total - a.correct));
  return missed[0] ?? null;
}

/** Only the score: much less work than markTest, for when there are many tests to go through. */
export const scoreOf = (mock: Mock, answers: Answers): number =>
  allQuestions(mock).filter(({ q, group }) => isCorrect(group.type, q, answers[q.n])).length;

/** For each question: how many students missed it, and which wrong answers were the most common. */
export function questionStats(mock: Mock, students: Answers[]): QuestionStat[] {
  return allQuestions(mock).map(({ q, group, passage }) => {
    const wrong = new Map<string, { answer: string; count: number }>();
    let blank = 0;
    let missed = 0;
    for (const answers of students) {
      const given = (answers[q.n] ?? '').trim();
      if (isCorrect(group.type, q, given)) continue;
      missed++;
      if (given === '') blank++;
      else {
        const same = wrong.get(normalise(given)) ?? { answer: withLabel(group, q, given), count: 0 };
        wrong.set(normalise(given), { ...same, count: same.count + 1 });
      }
    }
    return {
      n: q.n,
      passage,
      type: group.type,
      text: group.type === 'summary' ? summarySentence(group.summary ?? '', q.n) : (q.text ?? ''),
      correct: withLabel(group, q, q.answer),
      missed,
      blank,
      wrong: [...wrong.values()].sort((a, b) => b.count - a.count).slice(0, 3),
    };
  });
}
