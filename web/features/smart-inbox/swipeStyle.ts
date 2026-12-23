/** The triage's phone sheet (TriageFocus): the item follows the finger while you swipe it sideways (Pamela, deco.chat
 *  thread 2ab5c1c0, m6614). Only the custom properties in scripts/style-policy.ts SWIPE_PROPERTIES are written; the
 *  item's Tailwind classes read them. A Svelte action; `dx` is the finger's offset in px (0: in place). */
export function swipeStyle(item: HTMLElement, dx: number) {
  const apply = (offset: number) => {
    item.style.setProperty("--swipe-x", `${offset.toFixed(1)}px`);
    item.style.setProperty("--swipe-r", `${(offset / 60).toFixed(2)}deg`);
    item.style.setProperty(
      "--swipe-o",
      (1 - Math.min(0.5, Math.abs(offset) / 500)).toFixed(3),
    );
  };
  apply(dx);
  return { update: apply };
}
