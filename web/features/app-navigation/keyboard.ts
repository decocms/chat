/**
 * Marks the page while a phone's on-screen keyboard is open: `data-keyboard` on `<html>`. The phone's foot bar (the
 * thread's, PhoneBar) and its row hide on it (Gimenes, df22340d msg 3238).
 *
 * The focus alone is not the keyboard: iOS (Done, a swipe) and Android (back) put the keyboard away and leave the
 * field focused, so a bar hidden by `:focus-within` never came back. And the focus comes at the tap, before the
 * keyboard: the bar hid at once and the composer fell 58 px under the finger. The keyboard is the visual viewport
 * (zoom aside) ending well above the layout viewport while a text field has the focus.
 */
export const KEYBOARD_MIN_PX = 150;

export function keyboardOpen(input: {
  layoutHeight: number;
  visualHeight: number;
  scale: number;
  editing: boolean;
}) {
  return (
    input.editing &&
    input.layoutHeight - input.visualHeight * input.scale > KEYBOARD_MIN_PX
  );
}

function editing(element: Element | null) {
  if (!(element instanceof HTMLElement)) return false;
  if (element.isContentEditable || element instanceof HTMLTextAreaElement)
    return true;
  return (
    element instanceof HTMLInputElement &&
    !/^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/.test(
      element.type,
    )
  );
}

export function watchKeyboard(win: Window = window) {
  const viewport = win.visualViewport;
  const root = win.document.documentElement;
  if (!viewport) return () => {};
  let frame = 0;
  const measure = () => {
    frame = 0;
    root.toggleAttribute(
      "data-keyboard",
      keyboardOpen({
        layoutHeight: root.clientHeight,
        visualHeight: viewport.height,
        scale: viewport.scale || 1,
        editing: editing(win.document.activeElement),
      }),
    );
  };
  const changed = () => {
    if (!frame) frame = win.requestAnimationFrame(measure);
  };
  measure();
  viewport.addEventListener("resize", changed);
  win.addEventListener("resize", changed);
  win.document.addEventListener("focusin", changed);
  win.document.addEventListener("focusout", changed);
  return () => {
    win.cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", changed);
    win.removeEventListener("resize", changed);
    win.document.removeEventListener("focusin", changed);
    win.document.removeEventListener("focusout", changed);
    root.removeAttribute("data-keyboard");
  };
}
