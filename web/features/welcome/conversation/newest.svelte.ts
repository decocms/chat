import { prefersReducedMotion } from "svelte/motion";
import { SECTION_KEYS, type WelcomeLine } from "../model";

/** The newest line in view: a new part of the conversation comes in at the top of the page, so it is read from its
 *  start; a line inside a part only scrolls as far as it needs. */
export function keepNewestInView(
  props: () => {
    scroller: HTMLElement | null;
    visible: readonly WelcomeLine[];
  },
) {
  $effect(() => {
    const { scroller, visible } = props();
    const count = visible.length;
    const newest = visible[count - 1];
    if (!scroller || count < 2) return;
    const node = scroller.querySelector<HTMLElement>(
      `[data-welcome-line="${count - 1}"]`,
    );
    if (!node) return;
    const opens = newest?.kind === "guide" && SECTION_KEYS.has(newest.key);
    node.scrollIntoView({
      block: opens ? "start" : "nearest",
      behavior: prefersReducedMotion.current ? "auto" : "smooth",
    });
  });
}
