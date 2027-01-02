/** The room that the phone's bottom bar takes at the foot, with the card over it, in px: what scrolls behind it keeps
 *  that much free at its end (look.ts PILL_CLEAR). When it gets smaller, `--phone-bar-from` says what it was: the
 *  composer that closes goes back to the bar from there (`vb-pill-return`). Only the custom properties in
 *  scripts/style-policy.ts PHONE_BAR_PROPERTIES are written. Without the bar nothing is. A Svelte action. */
export function barStyle(frame: HTMLElement, height: number | undefined) {
  let last: number | undefined;
  const apply = (height: number | undefined) => {
    // 0: nothing floats (the search is open). The conversation behind keeps its room, so it does not move.
    if (height === last || height === 0) return;
    if (height !== undefined && last && height < last)
      frame.style.setProperty("--phone-bar-from", `${last}px`);
    last = height;
    frame.style.setProperty(
      "--phone-bar",
      height === undefined ? "" : `${height}px`,
    );
  };
  apply(height);
  return { update: apply };
}
