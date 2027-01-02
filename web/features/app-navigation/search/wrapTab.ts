import { visible } from "../../../lib/visible";

/** Tab and Shift+Tab go round the field and the stars of the results and
 *  stay in the dialog. The focus trap of the dialog let Tab leave it from
 *  the last star (browser-app on main after #831). */
export function wrapTab(
  event: KeyboardEvent,
  input: HTMLElement | null,
  list: HTMLElement | null,
) {
  if (event.key !== "Tab" || event.defaultPrevented || !input) return;
  const stars = [
    ...(list?.querySelectorAll<HTMLElement>("[data-favorite-star]") ?? []),
  ].filter(visible);
  const last = stars.at(-1);
  if (!last) return;
  const at = document.activeElement;
  if (event.shiftKey ? at === input : at === last) {
    event.preventDefault();
    (event.shiftKey ? last : input).focus();
  }
}
