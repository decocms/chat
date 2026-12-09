import type { Box } from "./model";

/** Places the tour's lit area (Tour.svelte). Only the custom properties in scripts/style-policy.ts TOUR_PROPERTIES are
 *  written; the element's Tailwind classes read them. A Svelte action. */
export function spotStyle(node: HTMLElement, box: Box | null) {
  const apply = (value: Box | null) => {
    if (!value) return;
    node.style.setProperty("--tour-x", `${value.x}px`);
    node.style.setProperty("--tour-y", `${value.y}px`);
    node.style.setProperty("--tour-w", `${value.width}px`);
    node.style.setProperty("--tour-h", `${value.height}px`);
  };
  apply(box);
  return { update: apply };
}
/** Places the tour's card beside the lit area, the same way. */
export function cardStyle(
  node: HTMLElement,
  at: { x: number; y: number } | null,
) {
  const apply = (value: { x: number; y: number } | null) => {
    if (!value) return;
    node.style.setProperty("--tour-card-x", `${value.x}px`);
    node.style.setProperty("--tour-card-y", `${value.y}px`);
  };
  apply(at);
  return { update: apply };
}
