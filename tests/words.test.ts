import { expect, it } from 'vitest';
import { countWords } from '../src/shared/words';

it('counts words like a person would', () => {
  expect(countWords('')).toBe(0);
  expect(countWords('  \n ')).toBe(0);
  expect(countWords("It's a well-known fact: 2.5 hours, on average.")).toBe(8);
  expect(countWords('Yes - no — maybe…')).toBe(3);
});
