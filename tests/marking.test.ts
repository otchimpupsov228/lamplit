import { describe, expect, it } from 'vitest';
import { evidenceParas, isCorrect, markTest, weakestType } from '../src/shared/marking';
import { allQuestions } from '../src/shared/content';
import type { Answers } from '../src/shared/types';
import { mocks } from './helpers';

const mock = mocks[0]!;
const perfect: Answers = Object.fromEntries(allQuestions(mock).map(({ q }) => [q.n, q.answer]));

describe('isCorrect', () => {
  const typed = { answer: 'twenty years', alt: ['20 years'] };

  it('ignores capital letters and extra spaces', () => {
    expect(isCorrect('shortanswer', typed, '  Twenty   YEARS ')).toBe(true);
  });
  it('accepts alternative answers', () => {
    expect(isCorrect('shortanswer', typed, '20 years')).toBe(true);
  });
  it('treats curly and straight apostrophes the same', () => {
    expect(isCorrect('completion', { answer: "bee's wing" }, 'bee\u2019s wing')).toBe(true);
  });
  it('refuses blank, partly right and wrong answers', () => {
    for (const given of [undefined, '', '   ', 'twenty', 'twenty years ago']) {
      expect(isCorrect('shortanswer', typed, given)).toBe(false);
    }
  });
  it('needs the exact choice for choice questions, and ignores alternatives there', () => {
    expect(isCorrect('tfng', { answer: 'NOT GIVEN' }, 'NOT GIVEN')).toBe(true);
    expect(isCorrect('tfng', { answer: 'NOT GIVEN' }, 'FALSE')).toBe(false);
    expect(isCorrect('mcq', { answer: 'B', alt: ['C'] }, 'C')).toBe(false);
  });
});

describe('evidenceParas', () => {
  const letters = ['A', 'B', 'C', 'D'];
  const q = (exp: string, extra = {}) => ({ n: 1, text: '', answer: 'TRUE', exp, ...extra });

  it('reads the paragraph from the explanation', () => {
    expect(evidenceParas('tfng', q('Paragraph B says so.'), letters)).toEqual(['B']);
    expect(evidenceParas('tfng', q('Paragraphs A and C agree.'), letters)).toEqual(['A', 'C']);
  });
  it('uses the answer or the question for matching types', () => {
    expect(evidenceParas('matchinfo', q('It is there.', { answer: 'D' }), letters)).toEqual(['D']);
    expect(evidenceParas('headings', q('Because.', { text: 'Paragraph C', answer: 'ii' }), letters)).toEqual(['C']);
  });
  it('is empty when nothing is named', () => {
    expect(evidenceParas('tfng', q('The passage does not compare them.'), letters)).toEqual([]);
  });
  it('finds a paragraph for every real question except some "Not Given" ones', () => {
    for (const m of mocks) {
      for (const question of markTest(m, {}, [], 0).questions) {
        if (question.correct !== 'NOT GIVEN') expect(question.paras, `test ${m.id} q${question.n}`).not.toEqual([]);
      }
    }
  });
});

describe('markTest', () => {
  it('gives 40 out of 40 for every test when all answers are right', () => {
    for (const m of mocks) {
      const answers = Object.fromEntries(allQuestions(m).map(({ q }) => [q.n, q.answer.toLowerCase()]));
      expect(markTest(m, answers, [], 0).score).toBe(40);
    }
  });
  it('gives 0 for an empty test', () => {
    expect(markTest(mock, {}, [], 0).score).toBe(0);
  });
  it('counts per passage and per type, and both add up to the score', () => {
    const result = markTest(mock, { ...perfect, 1: 'NOT GIVEN', 14: 'G', 37: '' }, [14], 90);
    expect(result.score).toBe(37);
    expect(result.passages.map((p) => p.correct).reduce((a, b) => a + b)).toBe(37);
    expect(result.types.map((t) => t.correct).reduce((a, b) => a + b)).toBe(37);
    expect(result.questions.filter((q) => q.flagged).map((q) => q.n)).toEqual([14]);
  });
  it('shows the words of a choice, and the sentence around a summary gap', () => {
    const result = markTest(mock, { 20: 'A' }, [], 0);
    expect(result.questions[19]!.yoursLabel).toBe('A. They need less water than expected.');
    expect(result.questions[36]!.text).toContain('_____');
    expect(result.questions[36]!.text).not.toContain('(37)');
  });
});

describe('weakestType', () => {
  it('picks the lowest share, then the most mistakes', () => {
    expect(weakestType([{ correct: 3, total: 4 }, { correct: 1, total: 5 }])).toEqual({ correct: 1, total: 5 });
    expect(weakestType([{ correct: 1, total: 2 }, { correct: 3, total: 6 }])).toEqual({ correct: 3, total: 6 });
  });
  it('is null when everything is right', () => {
    expect(weakestType([{ correct: 4, total: 4 }])).toBeNull();
  });
});
