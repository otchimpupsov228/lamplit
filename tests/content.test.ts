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

describe('toPublicTest', () => {
  it('never contains an answer, an alternative or an explanation', () => {
    for (const mock of mocks) {
      const sent = JSON.stringify(toPublicTest(mock));
      expect(sent).not.toMatch(/"(answer|alt|exp)":/);
    }
  });
});
