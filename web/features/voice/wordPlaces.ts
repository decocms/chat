import { moveStarts } from "../../../shared/voiceWords";
import { spokenVoiceWords } from "./captions";

/** A word as the chat draws it: where it is, and when it starts, in ms. */
export type WordPlace = { range: Range; start: number };

/** The words on the screen, found in the text as it is drawn: a link, a mention or a mark can be in the middle of one, and
 *  a mention can show another name than the message's text. So nothing in the text changes for them: no element for each
 *  word, and a selection, a copy and a screen reader have the same text as before. */
export function wordPlaces(
  box: HTMLElement,
  text: string,
  words: readonly number[] | undefined,
): WordPlace[] {
  const said = spokenVoiceWords(text, words);
  if (!said.length) return [];
  const drawn: { word: string; range: Range }[] = [];
  let open = false;
  function readText(node: Text) {
    for (const { 0: part, index } of node.data.matchAll(/\s+|\S+/g)) {
      if (!part.trim()) {
        open = false;
        continue;
      }
      const last = drawn.at(-1);
      if (open && last) {
        last.word += part;
        last.range.setEnd(node, index + part.length);
      } else {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + part.length);
        drawn.push({ word: part, range });
        open = true;
      }
    }
  }
  function read(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      readText(node as Text);
      return;
    }
    // The transcript's rich text removes the newlines next to blocks. Inline marks can still split one word.
    const boundary =
      node instanceof Element && node.matches("blockquote, pre, br");
    if (boundary) open = false;
    for (const child of node.childNodes) read(child);
    if (boundary) open = false;
  }
  read(box);
  const moved = moveStarts(
    said.map((one) => one.word),
    said.map((one) => one.start),
    drawn.map((one) => one.word),
  ).starts;
  return drawn.map(({ range }, index) => ({ range, start: moved[index]! }));
}

/** The words of this moment, from the first to after the last one: more than one when they have the same time. */
export function wordsAt(
  starts: readonly { start: number }[],
  pos: number,
): [number, number] {
  let low = 0,
    high = starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (starts[middle]!.start <= pos) low = middle + 1;
    else high = middle;
  }
  let first = low;
  while (first > 0 && starts[first - 1]!.start === starts[low - 1]!.start)
    first--;
  return [first, low];
}

type Edges = { left: number; right: number; top: number; bottom: number };
/** The boxes of words that follow each other, one for each line: the space between two words is in it. */
export function lines(boxes: readonly Edges[]): Edges[] {
  const out: Edges[] = [];
  for (const { left, right, top, bottom } of boxes) {
    const last = out.at(-1);
    // The middle of a box is inside the box of its line, also when a link or a code is a little higher.
    if (
      last &&
      (top + bottom) / 2 > last.top &&
      (top + bottom) / 2 < last.bottom
    ) {
      last.left = Math.min(last.left, left);
      last.right = Math.max(last.right, right);
      last.top = Math.min(last.top, top);
      last.bottom = Math.max(last.bottom, bottom);
    } else out.push({ left, right, top, bottom });
  }
  return out;
}

/** The place in the text under a point. */
function caretAt(x: number, y: number): [Node, number] | undefined {
  if ("caretPositionFromPoint" in document) {
    const caret = document.caretPositionFromPoint(x, y);
    return caret ? [caret.offsetNode, caret.offset] : undefined;
  }
  // Safari before 26.
  const range = (document as Document).caretRangeFromPoint(x, y);
  return range ? [range.startContainer, range.startOffset] : undefined;
}
/** The word under a point. The browser gives the nearest text, so the point must also be on the word. */
export function wordUnder(
  places: readonly WordPlace[],
  x: number,
  y: number,
): WordPlace | undefined {
  const caret = caretAt(x, y);
  if (!caret) return;
  const found = places.find(({ range }) => range.isPointInRange(...caret));
  return found &&
    [...found.range.getClientRects()].some(
      (box) =>
        x >= box.left - 3 &&
        x <= box.right + 3 &&
        y >= box.top - 3 &&
        y <= box.bottom + 3,
    )
    ? found
    : undefined;
}
