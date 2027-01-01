/** What answers a press by itself: a press on it does not fold the message. */
export const INTERACTIVE =
  "a, button, input, select, textarea, label, summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable], [role=button], [role=link]";
const FOLDS = "[data-message-head], [data-message-avatar], [data-message-fold]";

const plainPress = (event: MouseEvent) =>
  !event.defaultPrevented &&
  event.button === 0 &&
  event.detail <= 1 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

/** A press on the message itself (its head, picture or body) folds it. Not on a control, and not with selected text. */
export function foldsMessage(
  event: MouseEvent,
  row: HTMLElement,
  content: HTMLElement | undefined,
) {
  const target = event.target;
  if (!(target instanceof Element) || !plainPress(event)) return false;
  const control = target.closest(INTERACTIVE);
  return (
    !!target.closest(FOLDS) &&
    (!control || control === content) &&
    row.ownerDocument.getSelection()?.isCollapsed !== false
  );
}
