import { describe, expect, it } from 'vitest';
import { addMark, eraseMarks, sentenceAt, splitByMarks, type Mark } from '../src/shared/highlights';

const mark = (start: number, end: number, colour: Mark['colour'] = 'yellow'): Mark => ({ start, end, colour });

describe('highlights', () => {
  it('paints over an older mark, cutting it in two', () => {
    expect(addMark([mark(0, 10)], mark(3, 6, 'blue'))).toEqual([mark(0, 3), mark(3, 6, 'blue'), mark(6, 10)]);
  });
  it('erases only the chosen part', () => {
    expect(eraseMarks([mark(0, 4), mark(6, 9)], 3, 7)).toEqual([mark(0, 3), mark(7, 9)]);
  });
  it('ignores an empty mark', () => {
    expect(addMark([], mark(5, 5))).toEqual([]);
  });
  it('never loses or changes the text', () => {
    const text = 'The lamp was lit. Nobody spoke.';
    const pieces = splitByMarks(text, [mark(4, 8), mark(18, 24, 'pink')]);
    expect(pieces.map((p) => p.text).join('')).toBe(text);
    expect(pieces.filter((p) => p.colour).map((p) => p.text)).toEqual(['lamp', 'Nobody']);
  });
  it('finds the sentence under a click', () => {
    const text = 'The lamp was lit. Nobody spoke.';
    const { start, end } = sentenceAt(text, 20);
    expect(text.slice(start, end)).toBe('Nobody spoke.');
  });
});
