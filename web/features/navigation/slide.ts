import type { PageMotion } from "./motion";

/** The slide's time and curve: the drawer's (`--ease-drawer` in web/styles/tailwind.css), a little shorter. */
const SLIDE_MS = 260;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** How far the page under moves while the other one crosses the screen, and how much it fades. */
const UNDER = { opacity: 0.7, transform: "translateX(-24%)" };
const REST = { opacity: 1, transform: "none" };
const AWAY = { transform: "translateX(100%)" };

/** Ends the entrances (a fade, a row that opens) of what was just drawn. */
export function endEntrances(doc: Document) {
  for (const animation of doc.getAnimations()) {
    const effect = animation.effect as KeyframeEffect | null;
    if (
      animation instanceof CSSAnimation &&
      !effect?.pseudoElement &&
      Number.isFinite(effect?.getComputedTiming().endTime)
    )
      animation.finish();
  }
}

/** A step between two pages of a phone, as Android and iOS draw it. The page of the step crosses the screen over the
 *  other one, which moves a little under it. Both are pictures of the whole screen, so the bars and the composer move
 *  with their page. Only transform and opacity move: the compositor runs them while the new page still fills. */
export function slidePages(
  doc: Document,
  motion: NonNullable<PageMotion>,
  update: () => Promise<void>,
  /** The pages move, or they will not: called once, before a touch that ends the slide is passed on. */
  onmoving: () => void = () => {},
): ViewTransition {
  const root = doc.documentElement;
  let told = false;
  const moving = () => {
    if (told) return;
    told = true;
    onmoving();
  };
  const transition = doc.startViewTransition(update);
  // The pictures take no touch: a finger down during the slide ends it. That press began on no element, so its click
  // goes to the document; it is passed on to what the finger is on, so the tap is not lost.
  const skip = () => {
    moving();
    transition.skipTransition();
    const pass = (event: MouseEvent) => {
      if (event.target !== root) return;
      const hit = doc.elementFromPoint(event.clientX, event.clientY);
      if (!(hit instanceof HTMLElement) || hit === root) return;
      event.stopPropagation();
      hit
        .closest<HTMLElement>("input, textarea, [contenteditable=true]")
        ?.focus();
      hit.click();
    };
    doc.addEventListener("click", pass, { capture: true, once: true });
    // The next press is an ordinary one.
    doc.addEventListener(
      "pointerdown",
      () => doc.removeEventListener("click", pass, { capture: true }),
      { capture: true, once: true },
    );
  };
  doc.addEventListener("pointerdown", skip, { capture: true, once: true });
  const held: Animation[] = [];
  void transition.finished.finally(() => {
    doc.removeEventListener("pointerdown", skip, { capture: true });
    for (const animation of held) animation.cancel();
  });
  void transition.ready.then(() => {
    // The browser's own crossfade. The phone's floating bar keeps it: the bar stays, and its content changes.
    for (const animation of doc.getAnimations()) {
      const effect = animation.effect as KeyframeEffect | null;
      const pseudo = effect?.pseudoElement ?? "";
      if (
        pseudo.startsWith("::view-transition") &&
        !pseudo.endsWith("(phone-bar)")
      )
        animation.cancel();
    }
    const over = `::view-transition-${motion === "in" ? "new" : "old"}(root)`,
      under = `::view-transition-${motion === "in" ? "old" : "new"}(root)`;
    const play = (pseudoElement: string, frames: Keyframe[]) =>
      held.push(
        root.animate(motion === "in" ? frames : frames.reverse(), {
          duration: SLIDE_MS,
          easing: EASING,
          fill: "both",
          pseudoElement,
        }),
      );
    // What does not move, apart from the slide, so it stays off the compositor's work.
    const hold = (pseudoElement: string, frame: Keyframe) =>
      held.push(
        root.animate([frame, frame], {
          duration: SLIDE_MS,
          fill: "both",
          pseudoElement,
        }),
      );
    hold(over, {
      zIndex: 1,
      mixBlendMode: "normal",
      boxShadow: "0 0 24px rgb(0 0 0 / 0.16)",
    });
    hold(under, { zIndex: 0, mixBlendMode: "normal" });
    play(over, [AWAY, { transform: "none" }]);
    play(under, [REST, UNDER]);
    // The compositor has the slide after its first frame: from then on, work here does not hold it.
    const win = doc.defaultView!;
    void Promise.all(held.map((animation) => animation.ready)).then(
      () => win.requestAnimationFrame(() => win.setTimeout(moving, 0)),
      moving,
    );
    // A page that is not in view gets no frame.
    win.setTimeout(moving, SLIDE_MS);
  }, moving);
  return transition;
}
