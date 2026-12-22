import { addMark, eraseMarks, HIGHLIGHT_COLOURS, sentenceAt, splitByMarks, type HighlightColour } from '../../../shared/highlights';
import type { PublicPassage } from '../../../shared/types';
import { store } from '../../store';
import { button } from '../../ui/components';
import { h } from '../../ui/h';

/** The highlighter that all three passages share: which colour is on, if any. */
export function createHighlighter(attemptId: string) {
  const marks = store.marks(attemptId);
  const listeners: (() => void)[] = [];
  const state = {
    marks,
    colour: null as HighlightColour | null,
    onChange: (listener: () => void) => void listeners.push(listener),
    choose(colour: HighlightColour) {
      state.colour = state.colour === colour ? null : colour;
      listeners.forEach((listener) => listener());
    },
    save: () => store.setMarks(attemptId, marks),
  };
  return state;
}

type Highlighter = ReturnType<typeof createHighlighter>;

/** How many letters into the paragraph a place on the page is. */
function offsetIn(paragraph: Element, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** The letter under the mouse or finger. Browsers have two names for this. */
function letterAt(paragraph: Element, x: number, y: number): number | null {
  const position = document.caretPositionFromPoint?.(x, y);
  if (position && paragraph.contains(position.offsetNode)) return offsetIn(paragraph, position.offsetNode, position.offset);
  const range = document.caretRangeFromPoint?.(x, y);
  return range && paragraph.contains(range.startContainer) ? offsetIn(paragraph, range.startContainer, range.startOffset) : null;
}

export function passageView(passage: PublicPassage, index: number, highlighter: Highlighter): HTMLElement {
  const paragraphs = passage.paras.map(([letter, text]) => {
    const key = `${index}${letter}`;
    const body = h('p.para-text');
    const letterButton = h('button.para-letter', { type: 'button', onclick: () => toggleAll() }, letter) as HTMLButtonElement;

    const draw = () => {
      body.replaceChildren(
        ...splitByMarks(text, highlighter.marks[key] ?? []).map((piece) =>
          piece.colour ? h(`mark.hl-${piece.colour}`, { 'data-start': piece.start }, piece.text) : document.createTextNode(piece.text),
        ),
      );
      letterButton.disabled = highlighter.colour === null;
      letterButton.setAttribute('aria-label', highlighter.colour ? `Highlight paragraph ${letter}` : `Paragraph ${letter}`);
    };
    const set = (next: (typeof highlighter.marks)[string]) => {
      highlighter.marks[key] = next;
      highlighter.save();
      draw();
      updateClear();
    };
    const paint = (start: number, end: number) => set(addMark(highlighter.marks[key] ?? [], { start, end, colour: highlighter.colour! }));
    const erase = (start: number, end: number) => set(eraseMarks(highlighter.marks[key] ?? [], start, end));
    /** The letter in the margin highlights the whole paragraph, so it also works from the keyboard. */
    const toggleAll = () => ((highlighter.marks[key] ?? []).length > 0 ? erase(0, text.length) : paint(0, text.length));

    return { text, body, node: h('div.para', null, letterButton, body), draw, paint, erase };
  });

  const swatches = HIGHLIGHT_COLOURS.map((colour) =>
    h('button.swatch', { type: 'button', 'aria-label': `Highlight in ${colour}`, title: `Highlight in ${colour}`, onclick: () => highlighter.choose(colour) }, h(`span.hl-${colour}`)),
  );
  const hint = h('span.highlighter-hint');
  const clear = button('Clear', { kind: 'ghost', onclick: () => paragraphs.forEach((p) => p.erase(0, p.text.length)) });
  const updateClear = () => {
    clear.hidden = !passage.paras.some(([letter]) => (highlighter.marks[`${index}${letter}`] ?? []).length > 0);
  };

  const sheet = h(
    'article.paper.passage-sheet',
    { onclick: onClick },
    h('p.passage-number', null, `Passage ${index + 1}`),
    h('h2', null, passage.title),
    h('div.passage-text', null, paragraphs.map((p) => p.node)),
  );

  function onClick(e: MouseEvent): void {
    if (!highlighter.colour) return;
    const selection = window.getSelection();
    // Some text is selected: highlight exactly that, even across paragraphs.
    if (selection && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      for (const p of paragraphs) {
        if (!range.intersectsNode(p.body)) continue;
        const start = p.body.contains(range.startContainer) ? offsetIn(p.body, range.startContainer, range.startOffset) : 0;
        const end = p.body.contains(range.endContainer) ? offsetIn(p.body, range.endContainer, range.endOffset) : p.text.length;
        p.paint(start, end);
      }
      selection.removeAllRanges();
      return;
    }
    const target = e.target as Element;
    const p = paragraphs.find(({ body }) => body.contains(target));
    if (!p) return;
    // A click on a highlight removes it. A click on plain text highlights the sentence.
    if (target instanceof HTMLElement && target.dataset.start) {
      const start = Number(target.dataset.start);
      p.erase(start, start + target.textContent.length);
      return;
    }
    const letter = letterAt(p.body, e.clientX, e.clientY);
    if (letter === null) return;
    const sentence = sentenceAt(p.text, letter);
    p.paint(sentence.start, sentence.end);
  }

  const update = () => {
    swatches.forEach((s, i) => s.setAttribute('aria-pressed', String(HIGHLIGHT_COLOURS[i] === highlighter.colour)));
    if (highlighter.colour) hint.replaceChildren('Pick a sentence', h('span.wide-only', null, ' or select words. Click a highlight to remove it.'));
    else hint.textContent = 'Pick a colour to highlight';
    sheet.classList.toggle('is-highlighting', highlighter.colour !== null);
    paragraphs.forEach((p) => p.draw());
    updateClear();
  };
  highlighter.onChange(update);
  update();

  return h('div.passage', null, h('div.highlighter', { role: 'group', 'aria-label': 'Highlighter' }, swatches, hint, clear), sheet);
}
