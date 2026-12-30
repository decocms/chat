/**
 * A keyed list's rows slide to their new places when the order changes (FLIP: first, last, invert, play), so a
 * conversation that jumps to the top on a new message is seen moving there. Played with the Web Animations API: the
 * style policy bans `animate:flip` (runtime transition styles), and nothing but the motion lives in script, as the
 * Home's hand of cards (HomePanel). The keyed `{#each}` keeps each row's element, so a row moves and never remounts.
 * prefers-reduced-motion: the rows take their places at once.
 *
 * In a component: `$effect.pre` (before the DOM changes) calls `measure`, `$effect` (after) calls `play`, both when
 * the order changes.
 */
export const FLIP_MS = 220;
const FLIP_ID = "flip-list";
const reduced = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
export function createFlipList(rows: () => Iterable<HTMLElement>) {
  let before = new Map<HTMLElement, number>();
  return {
    /** Before the DOM update: where each row is drawn now (mid-slide too). */
    measure() {
      before = new Map();
      if (reduced()) return;
      for (const row of rows())
        before.set(row, row.getBoundingClientRect().top);
    },
    /** The next update does not slide (a new filter, another room): its rows take their places at once. */
    forget() {
      before = new Map();
    },
    /** After the DOM update: each row that moved slides from where it was drawn to its new place. */
    play() {
      const from = before;
      before = new Map();
      if (!from.size) return;
      for (const row of rows()) {
        const top = from.get(row);
        if (top === undefined || typeof row.animate !== "function") continue;
        // A slide still running: its row's place is read without it, and the new slide starts where it was drawn.
        for (const running of row.getAnimations?.() ?? [])
          if (running.id === FLIP_ID) running.cancel();
        const dy = top - row.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) continue;
        const slide = row.animate(
          [{ transform: `translateY(${dy}px)` }, { transform: "none" }],
          { duration: FLIP_MS, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
        );
        slide.id = FLIP_ID;
      }
    },
  };
}
