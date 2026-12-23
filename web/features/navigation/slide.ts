import type { PageMotion } from "./motion";

/** The slide's time and curve: the drawer's (`--ease-drawer` in web/styles/tailwind.css), a little shorter. */
export const SLIDE_MS = 260;
const EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
/** How far the page under moves while the other one crosses the screen, and how much it fades. */
const UNDER = { opacity: 0.7, transform: "translateX(-24%)" };
const REST = { opacity: 1, transform: "none" };
const AWAY = { transform: "translateX(100%)" };

/** A step between two pages of a phone, as Android and iOS draw it. The page of the step crosses the screen over the
 *  other one, which moves a little under it. Both are pictures of the whole screen, so the bars and the composer move
 *  with their page. Only transform and opacity move: the compositor runs them while the new page still fills. */
export function slidePages(
  doc: Document,
  motion: NonNullable<PageMotion>,
  update: () => Promise<void>,
): ViewTransition {
  const root = doc.documentElement;
  const transition = doc.startViewTransition(update);
  // The pictures take no touch: a finger down during the slide ends it, so the tap reaches the new page.
  const skip = () => transition.skipTransition();
  doc.addEventListener("pointerdown", skip, { capture: true, once: true });
  void transition.finished.finally(() =>
    doc.removeEventListener("pointerdown", skip, { capture: true }),
  );
  void transition.ready.then(
    () => {
      // The browser's own crossfade.
      for (const animation of doc.getAnimations()) {
        const effect = animation.effect as KeyframeEffect | null;
        if (effect?.pseudoElement?.startsWith("::view-transition"))
          animation.cancel();
      }
      const over = `::view-transition-${motion === "in" ? "new" : "old"}(root)`,
        under = `::view-transition-${motion === "in" ? "old" : "new"}(root)`;
      const play = (pseudoElement: string, frames: Keyframe[]) =>
        root.animate(motion === "in" ? frames : frames.reverse(), {
          duration: SLIDE_MS,
          easing: EASING,
          fill: "both",
          pseudoElement,
        });
      // What does not move, apart from the slide, so it stays off the compositor's work.
      const hold = (pseudoElement: string, frame: Keyframe) =>
        root.animate([frame, frame], {
          duration: SLIDE_MS,
          fill: "both",
          pseudoElement,
        });
      hold(over, {
        zIndex: 1,
        mixBlendMode: "normal",
        boxShadow: "0 0 24px rgb(0 0 0 / 0.16)",
      });
      hold(under, { zIndex: 0, mixBlendMode: "normal" });
      play(over, [AWAY, { transform: "none" }]);
      play(under, [REST, UNDER]);
    },
    () => {},
  );
  return transition;
}
