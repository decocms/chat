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

/** A message of yours that waits is at the end of the DM: it comes into view when it is sent and when it was refused
 *  ("Não enviada", "Tentar de novo"). With a phone's keyboard open the end is out of view. */
export function keepUnsentInView(
  props: () => { scroller: HTMLElement | null; unsent: readonly unknown[] },
) {
  $effect(() => {
    const { scroller, unsent } = props();
    if (!scroller || !unsent.length) return;
    scroller.scrollTo({
      top: scroller.scrollHeight,
      behavior: prefersReducedMotion.current ? "auto" : "smooth",
    });
  });
}
