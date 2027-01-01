/** The room that the phone's bottom bar takes at the foot, with the card over it, in px: what scrolls behind it keeps
 *  that much free at its end (look.ts PILL_CLEAR). Only the custom property in scripts/style-policy.ts
 *  PHONE_BAR_PROPERTIES is written. Without the bar nothing is. A Svelte action. */
export function barStyle(frame: HTMLElement, height: number | undefined) {
  let written = false;
  const apply = (height: number | undefined) => {
    if (height === undefined && !written) return;
    written = height !== undefined;
    frame.style.setProperty("--phone-bar", written ? `${height}px` : "");
  };
  apply(height);
  return { update: apply };
}
