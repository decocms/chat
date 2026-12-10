// The rail with names (Slack's sidebar, Hugo 2026-12-08): each room's, folder's and new DM's name beside its tile.
// Per device (localStorage "vb_rail_names"), as the desktop app's eframe `rail_wide`: a width is the screen's call,
// not the account's. AppShell shows the names only on a window of RAIL_NAMES_QUERY (lib/breakpoints.ts); narrower,
// the rail keeps its icons and the choice waits. The sidebar never closes for it.
import { writable } from "svelte/store";

const KEY = "vb_rail_names";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

/** The person's choice: names on the rail. */
export const railNamesChosen = writable(load());

/** Flips the choice (the rail's button, ⌘⇧D / Ctrl+Shift+D). */
export function toggleRailNames(): void {
  railNamesChosen.update((on) => {
    try {
      localStorage.setItem(KEY, on ? "0" : "1");
    } catch {}
    return !on;
  });
}
