import { TOUR_STOPS, type Box } from "../model";

/** A stop's area on the page, if it is drawn. */
export function tourArea(index: number): Box | null {
  const stop = TOUR_STOPS[index];
  if (!stop || typeof document === "undefined") return null;
  for (const selector of stop.selectors) {
    let box: Box | null = null;
    for (const node of document.querySelectorAll<HTMLElement>(selector)) {
      const r = node.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (!stop.union)
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      const x = Math.min(box?.x ?? r.x, r.x),
        y = Math.min(box?.y ?? r.y, r.y),
        right = Math.max(box ? box.x + box.width : r.right, r.right),
        bottom = Math.max(box ? box.y + box.height : r.bottom, r.bottom);
      box = { x, y, width: right - x, height: bottom - y };
    }
    if (box) return box;
  }
  return null;
}
/** Which stops have their area on the page now. */
export const stopsOnScreen = () =>
  TOUR_STOPS.map((_, index) => !!tourArea(index));
export const sameBox = (a: Box | null, b: Box) =>
  a?.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
/** The lit area: 6px around the stop's, kept 2px inside the window (the app's `expand(6).intersect(screen.shrink(2))`). */
export function litArea(hole: Box | null): Box | null {
  if (!hole) return null;
  const pad = 6,
    left = Math.max(2, hole.x - pad),
    top = Math.max(2, hole.y - pad),
    right = Math.min(window.innerWidth - 2, hole.x + hole.width + pad),
    bottom = Math.min(window.innerHeight - 2, hole.y + hole.height + pad);
  return { x: left, y: top, width: right - left, height: bottom - top };
}
