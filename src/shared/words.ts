/** Counts words the way a person would: "well-known" and "don't" are one word each. */
export function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['\u2019.,-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

/** The usual minimum length for each task. */
export const MIN_WORDS = { task1: 150, task2: 250 } as const;
export const MAX_ESSAY_CHARS = 10_000;
