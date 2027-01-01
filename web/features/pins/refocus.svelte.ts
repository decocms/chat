import { tick } from "svelte";

/**
 * Unpinning removes the row that its menu returns the focus to. Once the row is gone, the focus moves to a neighbour,
 * else to the element that `rest` gives.
 */
export function createRowRefocus(options: {
  ids: () => string[];
  section: () => HTMLElement | null;
  rest: () => HTMLElement | null;
}) {
  let removed: { id: string; index: number } | null = null;
  let disposed = false;
  function focusNear(ids: string[], index: number) {
    const active = document.activeElement;
    // Only when focus was lost with the row; never steal it from wherever the person moved on to.
    if (disposed || (active && active !== document.body && active.isConnected))
      return;
    const next = ids[Math.min(Math.max(index, 0), ids.length - 1)];
    const row = [
      ...(options.section()?.querySelectorAll<HTMLElement>("[data-pin-id]") ??
        []),
    ].find((element) => element.dataset.pinId === next);
    (
      row?.querySelector<HTMLElement>("[data-context-menu-trigger]") ??
      options.rest()
    )?.focus();
  }
  $effect(() => {
    const ids = options.ids();
    if (!removed || ids.includes(removed.id)) return;
    const { index } = removed;
    removed = null;
    void tick().then(() => focusNear(ids, index));
  });
  $effect(() => () => {
    disposed = true;
  });
  return {
    /** Call it before the row goes. */
    removing(id: string) {
      removed = { id, index: options.ids().indexOf(id) };
    },
  };
}
