import { visible } from "../../lib/visible";

/** The two buttons that the bar has in each of its places. */
const BUTTONS = ["[data-phone-bar-back]", "[data-phone-bar-place]"];

/** The one of them that a node is, or is in. */
export const buttonAt = (node: Element | null) =>
  BUTTONS.find((button) => node?.closest(button)) ?? null;

/** Nothing on screen has the focus: it went away with the row, the bar, the map or the search. */
export function focusLost() {
  const focused = document.activeElement;
  return !focused || focused === document.body || !visible(focused);
}

/** A key that closes what is open: Escape, or Enter and Space on one of the two arrows. */
export const closedByKey = (event: KeyboardEvent) =>
  event.key === "Escape" ||
  ((event.key === "Enter" || event.key === " ") &&
    event.target instanceof Element &&
    !!event.target.closest("[data-phone-back], [data-phone-bar-back]"));

/** Gives the focus to the same button of the one on screen (not of the picture of a page that slides). */
export function focusButton(
  button: string,
  look: { focusVisible?: boolean } = {},
) {
  [...document.querySelectorAll<HTMLElement>(button)]
    .find((node) => visible(node) && !node.closest("[data-page-preview]"))
    ?.focus({ preventScroll: true, ...look } as FocusOptions);
}
