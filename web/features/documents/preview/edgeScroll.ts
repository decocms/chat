const EDGE = 40;
/** How far past the top or the bottom edge (40 px) the pointer is: negative is up. */
function past(y: number, box: DOMRect) {
  if (y < box.top + EDGE) return y - (box.top + EDGE);
  return y > box.bottom - EDGE ? y - (box.bottom - EDGE) : 0;
}
/** A drag that selects text near the preview's top or bottom edge scrolls it. */
export function createEdgeScroll(root: () => HTMLElement | undefined) {
  let y: number | null = null,
    frame = 0;
  function step() {
    frame = 0;
    const node = root();
    if (y === null || !node) return;
    const over = past(y, node.getBoundingClientRect());
    if (!over) return;
    node.scrollTop +=
      Math.sign(over) * Math.min(24, Math.ceil(Math.abs(over) / 3));
    frame = requestAnimationFrame(step);
  }
  function stop() {
    y = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  return {
    start(event: PointerEvent) {
      y = event.clientY;
    },
    move(event: PointerEvent) {
      if (y === null) return;
      if (!(event.buttons & 1)) return stop();
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(step);
    },
    stop,
  };
}
