// The rail with names, as the deco.chat app's (chat-desktop #464 option B, #468): ◧ at the rail's foot, or ⌘⇧D
// (Ctrl+Shift+D), switches the rail between only the icons (68 px) and the icons with each room's name (232 px). The
// choice is kept on this device (localStorage "vb.railNames", "1" or "0"), as the other layout choices are
// (`vb.threadsClosed`, `vb.docClosed`). Off when never set. A phone has no rail, so it does not change.
import { writable } from "svelte/store";
import { recordSettingsUsage } from "../account/api";

const KEY = "vb.railNames";

function load(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

const store = writable(load());
let value = false;
store.subscribe((next) => (value = next));

export const railNames = {
  subscribe: store.subscribe,
  /** ◧ or the keys: the other state, kept on this device and counted (settings_usage, section rail_names). */
  toggle(via: "button" | "keys") {
    const next = !value;
    store.set(next);
    try {
      window.localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      /* Disabled storage: the rail stays as it is for this page. */
    }
    recordSettingsUsage({
      section: "rail_names",
      kind: next ? "show" : "hide",
      via,
    });
  },
};

/** ⌘⇧D (Ctrl+Shift+D elsewhere), as the deco.chat app's. */
export const isRailNamesShortcut = (event: KeyboardEvent) =>
  (event.metaKey || event.ctrlKey) &&
  event.shiftKey &&
  !event.altKey &&
  event.key.toLowerCase() === "d";
