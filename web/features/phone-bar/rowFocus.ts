/** The row at the top of a conversation and the bar of a list or a pane take turns, with the same two buttons. */
const BUTTONS = ["[data-phone-bar-back]", "[data-phone-bar-place]"];

/** The one of them that has the focus now. */
export const heldButton = () =>
  BUTTONS.find((button) => document.activeElement?.closest(button)) ?? null;

/** Nothing on screen has the focus: it went away with the row, the bar, the map or the search. */
export function focusLost() {
  const focused = document.activeElement;
  return (
    !focused ||
    focused === document.body ||
    !focused.checkVisibility({ visibilityProperty: true })
  );
}

/** A key that closes what is open: Escape, or Enter and Space on one of the two arrows. */
export const closedByKey = (event: KeyboardEvent) =>
  event.key === "Escape" ||
  ((event.key === "Enter" || event.key === " ") &&
    event.target instanceof Element &&
    !!event.target.closest("[data-phone-back], [data-phone-bar-back]"));

/** Gives the focus to the same button of the one on screen (not of the picture of a page that slides). */
export function focusButton(button: string) {
  [...document.querySelectorAll<HTMLElement>(button)]
    .find(
      (node) => node.checkVisibility() && !node.closest("[data-page-preview]"),
    )
    ?.focus({ preventScroll: true });
}
