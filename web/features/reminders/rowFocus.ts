import { tick } from "svelte";

/** The row that takes the place of `id`: the next one in `order` that stays, else the previous one. */
export function neighborRow(
  order: readonly string[],
  id: string,
  stays: (id: string) => boolean,
): string | undefined {
  const at = Math.max(order.indexOf(id), 0);
  return (
    order.slice(at + 1).find(stays) ?? order.slice(0, at).reverse().find(stays)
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
  const firstControl = () =>
    props().panel?.querySelector<HTMLElement>(
      ":is(button, input, textarea):not(:disabled)",
    ) ?? props().panel;
  /** Where the focus goes without the row `id`: its neighbor's first button, else the panel's first control. */
  function after(id: string, order: readonly string[]): HTMLElement | null {
    const next = neighborRow(order, id, stays);
    return (
      (next &&
        props().panel?.querySelector<HTMLElement>(
          `[data-rem-open="${CSS.escape(next)}"]`,
        )) ||
      firstControl()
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
      if (!active || !panel?.contains(active)) return;
      const row = active.closest<HTMLElement>("[data-rem-row]")?.dataset.remRow;
      await tick();
      // Only a lost focus moves: its control is gone, and the person did not go somewhere else.
      if (active.isConnected || document.activeElement !== document.body)
        return;
      // Not in a row: "Novo lembrete" goes from the header to the empty list with the last reminder.
      (row ? after(row, order) : firstControl())?.focus();
    },
  };
}
