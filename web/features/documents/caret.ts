// Click the doc's text to edit it (Pamela, deco.chat thread 831557c7): where in the Markdown the click landed.
// The preview does not keep a map from what it draws to the source, so this finds the clicked text in the source,
// near the place that the click's share of the drawn text gives.

/** What a click in the drawn doc does not turn into an edit: it keeps its own action. */
export const OWN_ACTION =
  "a, button, input, select, textarea, label, summary, img, video, audio, iframe, [role=button], [role=checkbox], [role=link], [role=menuitem], [contenteditable], [data-document-app], [data-document-card], [data-document-diagram], [data-document-tasks], [data-doc-table-toggle]";

const WINDOW = 16;

/**
 * The offset in `source` of a caret at `offset` in a drawn text `piece` (a text node's text). `near` is where in the
 * source the piece is expected (from its share of the drawn text): when the piece is in the source more than once,
 * the nearest one wins. When the piece is not in the source as drawn (an entity, an escape), the few characters
 * before the caret, then the few after it, are looked for. Else `near`.
 */
export function sourceOffset(
  source: string,
  piece: string,
  offset: number,
  near: number,
): number {
  const clamp = (value: number) =>
    Math.min(Math.max(0, Math.round(value)), source.length);
  const at = Math.min(Math.max(0, offset), piece.length);
  const nearest = (needle: string) => {
    if (!needle.trim()) return -1;
    let best = -1;
    for (
      let index = source.indexOf(needle);
      index !== -1;
      index = source.indexOf(needle, index + 1)
    )
      if (best === -1 || Math.abs(index - near) < Math.abs(best - near))
        best = index;
    return best;
  };
  const whole = nearest(piece);
  if (whole !== -1) return whole + at;
  const before = piece.slice(Math.max(0, at - WINDOW), at),
    found = nearest(before);
  if (before.trim() && found !== -1) return found + before.length;
  const after = piece.slice(at, at + WINDOW),
    next = nearest(after);
  if (after.trim() && next !== -1) return next;
  return clamp(near);
}

/** The text node and offset under a point, in browsers with either API. */
export function caretAtPoint(
  x: number,
  y: number,
): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?(
      x: number,
      y: number,
    ): { offsetNode: Node; offset: number } | null;
  };
  if (doc.caretPositionFromPoint) {
    const position = doc.caretPositionFromPoint(x, y);
    return position
      ? { node: position.offsetNode, offset: position.offset }
      : null;
  }
  const range = document.caretRangeFromPoint?.(x, y);
  return range
    ? { node: range.startContainer, offset: range.startOffset }
    : null;
}

/** Where a click at (x, y) in the drawn doc `root` lands in `source`. */
export function clickOffset(
  root: HTMLElement,
  source: string,
  x: number,
  y: number,
): number {
  const total = root.textContent?.length || 1;
  const share = (node: Node, offset: number) => {
    const range = document.createRange();
    range.setStart(root, 0);
    range.setEnd(node, offset);
    return (range.toString().length / total) * source.length;
  };
  const hit = caretAtPoint(x, y);
  if (hit && hit.node.nodeType === Node.TEXT_NODE && root.contains(hit.node)) {
    const piece = hit.node.textContent ?? "";
    return sourceOffset(source, piece, hit.offset, share(hit.node, hit.offset));
  }
  // Between blocks (a margin, the padding): the end of the last text above the click.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.data.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    if (range.getBoundingClientRect().top > y) break;
    last = text;
  }
  if (!last) return 0;
  return sourceOffset(
    source,
    last.data,
    last.data.length,
    share(last, last.data.length),
  );
}
