/** On close, focuses `target` in place of the element that opened the dialog, when it is still on the page. */
export function returnFocusTo(
  event: Event,
  target: HTMLElement | null | undefined,
) {
  if (!target?.isConnected) return;
  event.preventDefault();
  target.focus();
}
