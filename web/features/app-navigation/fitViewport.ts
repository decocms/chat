/**
 * Keeps a dialog inside the visible part of a phone's screen: its max-height follows the visual viewport, which ends
 * above the on-screen keyboard. `dvh` doesn't shrink for the keyboard on iOS (an installed PWA above all), so the
 * search palette's list ended under the keyboard and could not be scrolled to its end (Gui #7848, #7967). Played as a
 * held Web Animation, like keyboardInset, so no inline style is written.
 */
export function fitViewport(node: HTMLElement) {
  const viewport = window.visualViewport;
  if (!viewport) return;
  let frame = 0,
    fit: Animation | null = null,
    last = -1;
  const measure = () => {
    frame = 0;
    const top = node.getBoundingClientRect().top;
    const room = Math.floor(
      viewport.height + viewport.offsetTop - Math.max(0, top) - 12,
    );
    if (room === last || room < 120) return;
    last = room;
    fit?.cancel();
    fit = node.animate([{ maxHeight: `${room}px` }], {
      duration: 0,
      fill: "forwards",
    });
  };
  const changed = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  changed();
  viewport.addEventListener("resize", changed);
  viewport.addEventListener("scroll", changed);
  return {
    destroy() {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", changed);
      viewport.removeEventListener("scroll", changed);
      fit?.cancel();
    },
  };
}
