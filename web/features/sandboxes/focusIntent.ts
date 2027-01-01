/** Whether the terminal may still take the focus when its screen is ready: until you press or Tab to something else, and
 *  only while the focus is in its dialog. */
export function watchFocusIntent(node: HTMLElement) {
  let allowed = true;
  const document = node.ownerDocument;
  const intent = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== "Tab") return;
    if (!(event.target instanceof Node) || !node.contains(event.target))
      allowed = false;
  };
  document.addEventListener("pointerdown", intent, true);
  document.addEventListener("keydown", intent, true);
  return {
    allowed() {
      const dialog = node.closest('[role="dialog"]'),
        focused = document.activeElement;
      return allowed && !!dialog && !!focused && dialog.contains(focused);
    },
    stop() {
      document.removeEventListener("pointerdown", intent, true);
      document.removeEventListener("keydown", intent, true);
    },
  };
}
