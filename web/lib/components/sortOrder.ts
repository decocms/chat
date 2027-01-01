// Row order for SortableList (drag to sort). Rows are named by id: indices change when the list changes.

/** The drag order kept in line with `ids` when the list changes mid-drag: gone ids leave, new ones
 *  take their place in `ids`. */
export function current(order: string[] | null, ids: readonly string[]) {
  if (!order) return [...ids];
  const known = new Set(ids);
  const next = order.filter((id) => known.has(id));
  const placed = new Set(next);
  ids.forEach((id, index) => {
    if (!placed.has(id)) next.splice(index, 0, id);
  });
  return next;
}

/** The parent decides what a drag does from the pointer (the rail: a room on a room makes a folder). Then the
 *  list neither reorders nor calls `onmove`: it reports where the pointer is, and the drop. */
export type SortByPointer = {
  move: (id: string, x: number, y: number) => void;
  drop: (id: string, canceled: boolean) => void;
};

/** `order` with the row `id` in the place of the row `target` (the whole list); null when one of them is gone. */
export function takePlace(
  order: readonly string[],
  id: string,
  target: string,
): string[] | null {
  const from = order.indexOf(id),
    to = order.indexOf(target);
  if (from < 0 || to < 0) return null;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

/** What a row says it is and takes, so that rows sort only within their group. */
export const sortKind = (group: string) => `sort:${group}`;

/** The part of an element that `relift` uses. `showPopover` is on an `HTMLElement`, not on every `Element`. */
type Liftable = {
  readonly isConnected: boolean;
  hasAttribute(name: string): boolean;
  matches(selectors: string): boolean;
  showPopover?: () => void;
};

/**
 * Shows the dragged row above the page again after the list moved its node. dnd-kit lifts the row into
 * the top layer as a popover. A node that leaves the DOM (Svelte moves the row when the order changes)
 * also leaves the top layer, with no "toggle" event, so dnd-kit does not show it again: the row
 * disappeared on a drag down (Gimenes #4232).
 */
export function relift(element: Liftable | null | undefined) {
  if (
    !element?.isConnected ||
    !element.showPopover ||
    !element.hasAttribute("popover") ||
    element.matches(":popover-open")
  )
    return false;
  try {
    element.showPopover();
    return true;
  } catch {
    return false;
  }
}
