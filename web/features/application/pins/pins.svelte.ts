import { untrack } from "svelte";
import type { PinnedThreads } from "../pinnedThreads";

/** After a click on a tile, its list stays shut this long. */
const CLICK_MS = 1000;
function keptOpen(key: string) {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
}
/** The folder of the pinned rooms (open or closed, kept per person on this browser), and the room whose list is open. */
export class Pins {
  folderOpen = $state(true);
  /** The room whose list is open. */
  open = $state<string | null>(null);
  /** The list was opened with the keyboard, so it takes the focus. */
  keyboard = false;
  #clickedAt = -Infinity;
  #email: () => string;
  /** Derived: an update of the account that keeps the email does not read the storage again, which would undo a click. */
  #key = $derived.by(() => `vb:pins-open:${this.#email()}`);
  #threads: PinnedThreads;
  constructor(email: () => string, threads: PinnedThreads) {
    this.#email = email;
    this.#threads = threads;
    const read = (key: string) => (this.folderOpen = keptOpen(key));
    $effect(() => {
      const key = this.#key;
      untrack(() => read(key));
    });
  }
  toggleFolder() {
    this.folderOpen = !this.folderOpen;
    this.open = null;
    // Opening it reads the hover lists ahead (?via=folder counts it: pinned_folder_opened).
    if (this.folderOpen) void this.#threads.read(false, "folder");
    try {
      localStorage.setItem(this.#key, this.folderOpen ? "1" : "0");
    } catch {
      /* Disabled storage: the folder stays as it is for this page. */
    }
  }
  show(id: string, next: boolean) {
    // A click on the tile opened the room: no list over it. The page draws the room under a still pointer, which the
    // browser reports as a new pointerenter, so it is a time, not "until the pointer leaves".
    if (next && !this.keyboard && Date.now() - this.#clickedAt < CLICK_MS)
      return;
    if (!next) {
      if (this.open === id) this.open = null;
      return;
    }
    if (this.open === id) return;
    this.open = id;
    void this.#threads.read();
  }
  /** → on the focused tile. */
  showFromKeyboard(id: string) {
    this.keyboard = true;
    this.show(id, true);
  }
  /** The tile's own click (its link opens the room), never the list's toggle. */
  clicked() {
    this.#clickedAt = Date.now();
    this.open = null;
  }
  /** The list went away: the next one is the pointer's, until → opens it. */
  closed() {
    this.keyboard = false;
  }
  /** A row or "Abrir sala" opens its place. */
  close() {
    this.keyboard = false;
    this.open = null;
  }
}
