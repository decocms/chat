import { tick } from "svelte";

/** The row that takes the place of `id`: the next one in `order` that stays, else the previous one. */
export function neighborRow(
  order: readonly string[],
  id: string,
  stays: (id: string) => boolean,
): string | undefined {
  const at = order.indexOf(id);
  return (
    order.slice(at + 1).find(stays) ??
    order.slice(0, Math.max(at, 0)).findLast(stays)
  );
}

type Props = {
  panel: HTMLElement | null;
  /** The reminders on screen, in order. */
  ids: readonly string[];
  /** The person's own delete of this reminder is on its way: its row is about to leave. */
  leaving: (id: string) => boolean;
};

/** Keeps the keyboard's place in the panel when a row leaves it. */
export function createRowFocus(props: () => Props) {
  let shown: readonly string[] = [];
  const stays = (id: string) =>
    props().ids.includes(id) && !props().leaving(id);
  /** Where the focus goes without the row `id`: its neighbor's first button, else the panel's first control. */
  function after(id: string, order: readonly string[]): HTMLElement | null {
    const { panel } = props(),
      next = neighborRow(order, id, stays);
    return (
      (next &&
        panel?.querySelector<HTMLElement>(
          `[data-rem-open="${CSS.escape(next)}"]`,
        )) ||
      panel?.querySelector<HTMLElement>(
        ":is(button, input, textarea):not(:disabled)",
      ) ||
      panel
    );
  }
  return {
    stays,
    after,
    /** Call before the page changes: after that, nothing says which row had the focus. */
    async follow() {
      const { panel, ids } = props(),
        order = shown,
        active = document.activeElement;
      shown = ids;
      const row =
        active && panel?.contains(active)
          ? active.closest<HTMLElement>("[data-rem-row]")?.dataset.remRow
          : undefined;
      if (!row || ids.includes(row)) return;
      await tick();
      // Only a lost focus moves: the person may have put it somewhere else.
      if (!document.activeElement || document.activeElement === document.body)
        after(row, order)?.focus();
    },
  };
}
