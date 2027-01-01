/** The row at the top of a conversation and the bar of a list or a pane take turns, with the same two buttons. */
const BUTTONS = ["[data-phone-bar-back]", "[data-phone-bar-place]"];

/** The one of them that has the focus now. */
export const heldButton = () =>
  BUTTONS.find((button) => document.activeElement?.closest(button)) ?? null;

/** Nothing has the focus: it went away with the row, the bar or the map. */
export const focusLost = () =>
  !document.activeElement || document.activeElement === document.body;

/** Gives the focus to the same button of the one on screen (not of the picture of a page that slides). */
export function focusButton(button: string) {
  [...document.querySelectorAll<HTMLElement>(button)]
    .find(
      (node) => node.checkVisibility() && !node.closest("[data-page-preview]"),
    )
    ?.focus({ preventScroll: true });
}
