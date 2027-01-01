/** ⌘A / Ctrl+A with the preview focused selects only the doc, not the page. */
export function selectAllIn(
  content: HTMLElement | undefined,
  event: KeyboardEvent,
) {
  if (!content || event.altKey || event.key.toLowerCase() !== "a") return;
  if (!event.metaKey && !event.ctrlKey) return;
  const field = "input, textarea, select, [contenteditable]";
  if (event.target instanceof Element && event.target.closest(field)) return;
  event.preventDefault();
  const range = document.createRange();
  range.selectNodeContents(content);
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
/** The passage selected inside `content`, and where it is. */
export function selectedIn(content: HTMLElement | undefined) {
  const selection = getSelection();
  if (!content || !selection || selection.isCollapsed || !selection.rangeCount)
    return null;
  const range = selection.getRangeAt(0),
    text = selection.toString().trim();
  return text && content.contains(range.commonAncestorContainer)
    ? { text, rect: range.getBoundingClientRect() }
    : null;
}
