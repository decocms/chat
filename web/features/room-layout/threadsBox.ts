import { get, writable } from "svelte/store";
import { THREADS_CLOSED_KEY, threadsClosedBefore } from "./model";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

/** Whether the threads box is closed beside the app shell's list (the Inbox, a DM), the same choice as a room's box
 *  (`vb.threadsClosed`; Pamela, deco.chat thread a2bc8406, mock "sidebar-box": one ◫ for both). A room's own box is its
 *  layout's (controller.ts); this is the list that the shell draws (AppShell), its ◫ in the top bar (RoomHeader) and the
 *  width of the room beside it (RoomLayoutFrame). */
export function createThreadsBox(storage: () => Storage | null) {
  const read = () => {
    try {
      return threadsClosedBefore(storage());
    } catch {
      return false;
    }
  };
  const store = writable(read());
  return {
    subscribe: store.subscribe,
    /** A room may have changed the choice since: read it again. */
    sync: () => store.set(read()),
    toggle() {
      const next = !get(store);
      store.set(next);
      try {
        storage()?.setItem(THREADS_CLOSED_KEY, next ? "1" : "0");
      } catch {
        /* Disabled storage: the box stays as it is for this page. */
      }
    },
  };
}
export const threadsBox = createThreadsBox(() =>
  typeof window === "undefined" ? null : window.localStorage,
);

/** ⌘\ (Ctrl+\ elsewhere): closes the threads box or opens it again. */
export const isThreadsBoxShortcut = (
  event: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
) =>
  event.key === "\\" &&
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  !event.shiftKey;
