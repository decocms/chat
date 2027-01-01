import { tick } from "svelte";
import { MediaQuery } from "svelte/reactivity";
import { waitKind, type Wait, type WaitKind } from "../model";

/** The desk home's hand of cards: what waits on you, the filter over it, and whether the hand is dealt into a grid. */
export class Desk {
  /** Triage filters over the cards; picking one scrolls down to the cards, so they deal out already filtered. */
  filter = $state<"all" | WaitKind>("all");
  dealt = $state(false);
  /** The desk's box on screen (DeskHome). */
  home: HTMLElement | null = null;
  #reducedMotion = new MediaQuery("(prefers-reduced-motion: reduce)");
  #waits: () => readonly Wait[];
  shown = $derived.by(() => ofKind(this.#waits(), this.filter));
  constructor(waits: () => readonly Wait[]) {
    this.#waits = waits;
    $effect(() => {
      // A filter that emptied (its last wait was answered) falls back to all.
      if (this.filter !== "all" && !this.shown.length) this.filter = "all";
    });
    $effect(() => {
      // Capture: scroll events from the frame do not bubble to the window.
      const moved = () => this.#scrolled();
      document.addEventListener("scroll", moved, {
        passive: true,
        capture: true,
      });
      return () =>
        document.removeEventListener("scroll", moved, { capture: true });
    });
  }
  get waits() {
    return this.#waits();
  }
  async pick(kind: "all" | WaitKind) {
    this.filter = kind;
    await tick();
    const bar = this.home?.querySelector<HTMLElement>("[data-home-filters]");
    if (!bar?.isConnected) return;
    const box = this.#scroller(),
      behavior: ScrollBehavior = this.#reducedMotion.current
        ? "auto"
        : "smooth";
    const offset =
      bar.getBoundingClientRect().top -
      (box ? box.getBoundingClientRect().top : 0) -
      16;
    if (box)
      box.scrollTo({ top: Math.max(box.scrollTop + offset, 8), behavior });
    else scrollTo({ top: Math.max(scrollY + offset, 8), behavior });
  }
  // Scrolling down deals the hand into a grid; back at the top it fans again.
  // What scrolls depends on the width: the app frame on a desktop (#92), the
  // window on a phone. Both are read through the nearest scrolling ancestor.
  #scroller() {
    for (let el = this.home?.parentElement; el; el = el.parentElement) {
      const overflow = getComputedStyle(el).overflowY;
      if (overflow === "auto" || overflow === "scroll") return el;
    }
    return null;
  }
  #scrolled() {
    const box = this.#scroller(),
      y = box ? box.scrollTop : scrollY;
    const next = y > 4 ? true : y <= 0 ? false : this.dealt;
    if (next !== this.dealt) void this.#deal(next);
  }
  // The deal moves each card from where it stood to where it lands (FLIP):
  // measured before and after the classes change, played with the Web
  // Animations API so nothing but the motion lives in script.
  async #deal(next: boolean) {
    const cards = [
      ...(this.home?.querySelectorAll<HTMLElement>("[data-home-card]") ?? []),
    ];
    const before = cards.map((card) => card.getBoundingClientRect());
    this.dealt = next;
    if (this.#reducedMotion.current || !cards.length) return;
    await tick();
    cards.forEach((card, i) => {
      const from = before[i];
      if (from && card.isConnected) land(card, from, i);
    });
  }
}
function ofKind(waits: readonly Wait[], filter: "all" | WaitKind) {
  return filter === "all"
    ? waits
    : waits.filter((wait) => waitKind(wait) === filter);
}
function land(card: HTMLElement, from: DOMRect, i: number) {
  card.getAnimations().forEach((animation) => animation.cancel());
  const to = card.getBoundingClientRect();
  if (!to.width || !to.height) return;
  const final = getComputedStyle(card).transform;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2),
    dy = from.top + from.height / 2 - (to.top + to.height / 2);
  card.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height}) ${final === "none" ? "" : final}`,
      },
      { transform: final },
    ],
    {
      duration: 280,
      delay: Math.min(i, 6) * 8,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      fill: "backwards",
    },
  );
}
