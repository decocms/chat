import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import type { InboxListProps } from "./types";

const PINS_OPEN = "vb:room-pins-open";

function savedChoices(): [string, boolean][] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PINS_OPEN) ?? "{}");
    return saved && typeof saved === "object"
      ? Object.entries(saved).map(([id, open]) => [id, open === true])
      : [];
  } catch {
    return [];
  }
}

/**
 * The room's pinned items on top of the list, under every pill, on a computer and a phone (Gui, deco.chat b1e9be13fb69
 * thread 88ee3af0, m12181: B as Pamela made it, m12117): a "Fixados N" block on the list's own background, that its
 * header opens and closes, with a thin line before the threads while it is open. It starts open, or closed in a room
 * with no pins (Gui, same thread: "se o pinned esta vazio ele pode vir fechado default"); this browser keeps the
 * choice you made per room (localStorage, like the rail's folders), and that wins.
 */
export function createPinsBlock(props: () => InboxListProps) {
  const choices = new SvelteMap<string, boolean>(savedChoices());
  const room = () => props().room;
  const isOpen = () => choices.get(room().id) ?? Boolean(room().pins?.length);
  function set(open: boolean) {
    choices.delete(room().id);
    choices.set(room().id, open);
    try {
      // ponytail: the newest 300 rooms with a choice; a dropped room goes back to the default (open with pins).
      localStorage.setItem(
        PINS_OPEN,
        JSON.stringify(Object.fromEntries([...choices].slice(-300))),
      );
    } catch {
      /* Disabled storage: the block stays as it is for this page. */
    }
  }
  return {
    get open() {
      return isOpen();
    },
    toggle: () => set(!isOpen()),
    /** Closed, the header keeps a + so "Fixar um link" is one click away (in an empty room it starts closed): it opens
     *  the block and presses its add row, which owns the dialog. */
    async add(event: MouseEvent) {
      const block = (event.currentTarget as Element).closest(
        "[data-inbox-pinned]",
      );
      set(true);
      await tick();
      block?.querySelector<HTMLButtonElement>("[data-pin-add]")?.click();
    },
  };
}
