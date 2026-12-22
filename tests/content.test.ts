import { describe, expect, it } from 'vitest';
import { loadMocks, toPublicTest } from '../src/shared/content';
import { mocks, rawContent } from './helpers';

describe('loadMocks', () => {
  it('accepts the real test file: 10 tests of 40 questions', () => {
    expect(mocks).toHaveLength(10);
    for (const mock of mocks) {
      expect(mock.passages.flatMap((p) => p.groups.flatMap((g) => g.questions))).toHaveLength(40);
    }
  });

  it('says exactly where a mistake in the file is', () => {
    const broken = rawContent();
    broken.mocks[2]!.passages[0]!.groups[0]!.questions[1]!.answer = 'MAYBE';
    expect(() => loadMocks(broken)).toThrow('Test 3, question 2: answer must be one of TRUE, FALSE, NOT GIVEN');
  });

  it('refuses a file without tests', () => {
    expect(() => loadMocks({})).toThrow('no "mocks" list');
  });
});

describe('the questions are fair', () => {
  const all = mocks.flatMap((mock) => mock.passages.flatMap((passage) => passage.groups.flatMap((group) => group.questions.map((q) => ({ mock, passage, group, q })))));

  it('typed answers are in the passage and keep to the word limit', () => {
    const typed = all.filter(({ group }) => ['completion', 'shortanswer', 'summary'].includes(group.type));
    for (const { mock, passage, group, q } of typed) {
      const text = passage.paras.map(([, words]) => words).join(' ').toLowerCase();
      const where = `Test ${mock.id}, question ${q.n}`;
      expect(text, where).toContain(q.answer.toLowerCase());
      expect(q.answer.split(' ').length, where).toBeLessThanOrEqual(group.type === 'shortanswer' ? 3 : 2);
    }
  });

  it('no letter is right much more often than the others', () => {
    const letters = all.filter(({ group }) => group.type === 'mcq').map(({ q }) => q.answer);
    for (const letter of 'ABCD') expect(letters.filter((l) => l === letter).length / letters.length).toBeCloseTo(0.25, 1);
  });

  it('every explanation says more than where to look', () => {
    for (const { mock, q } of all) expect(q.exp, `Test ${mock.id}, question ${q.n}`).not.toMatch(/^Paragraph [A-G]\.?$/);
  });
});

describe('toPublicTest', () => {
  it('never contains an answer, an alternative or an explanation', () => {
    for (const mock of mocks) {
      const sent = JSON.stringify(toPublicTest(mock));
      expect(sent).not.toMatch(/"(answer|alt|exp)":/);
    }
  });
});
