// Highlighter marks in the passage. A mark is a range of letters inside one
// paragraph. These functions only do the arithmetic, so they're easy to test.

export const HIGHLIGHT_COLOURS = ['yellow', 'green', 'blue', 'pink'] as const;
export type HighlightColour = (typeof HIGHLIGHT_COLOURS)[number];

export interface Mark {
  start: number;
  end: number;
  colour: HighlightColour;
}

/** Removes everything between start and end, cutting marks that overlap it. */
export function eraseMarks(marks: Mark[], start: number, end: number): Mark[] {
  return marks.flatMap((m) => {
    if (m.end <= start || m.start >= end) return [m];
    const parts: Mark[] = [];
    if (m.start < start) parts.push({ ...m, end: start });
    if (m.end > end) parts.push({ ...m, start: end });
    return parts;
  });
}

/** Adds a mark. It paints over older marks, like a real highlighter would. */
export function addMark(marks: Mark[], mark: Mark): Mark[] {
  if (mark.end <= mark.start) return marks;
  return [...eraseMarks(marks, mark.start, mark.end), mark].sort((a, b) => a.start - b.start);
}

/** Splits a paragraph into plain and highlighted pieces, in order. */
export function splitByMarks(text: string, marks: Mark[]): { text: string; colour: HighlightColour | null; start: number }[] {
  const pieces: { text: string; colour: HighlightColour | null; start: number }[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start > at) pieces.push({ text: text.slice(at, m.start), colour: null, start: at });
    pieces.push({ text: text.slice(m.start, m.end), colour: m.colour, start: m.start });
    at = m.end;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), colour: null, start: at });
  return pieces;
}

/** The sentence around a position, so one click can highlight a whole sentence. */
export function sentenceAt(text: string, index: number): { start: number; end: number } {
  for (const s of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)) {
    const end = s.index + s.segment.length;
    if (index < end) return { start: s.index, end: s.index + s.segment.trimEnd().length };
  }
  return { start: 0, end: 0 };
}
