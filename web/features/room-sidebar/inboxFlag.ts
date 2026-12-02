// The flag sidebarInbox (src/flags.ts) as the app reads it before /api/me answers. The last answer is kept in this
// browser, so a reload draws the inbox (and its skeleton) at once and never the old sidebar first.
const KEY = "vb:sidebarInbox";
type Me = { flags?: { sidebarInbox?: true } } | null | undefined;
function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
/** Is the inbox on? /api/me when it is known (kept for the next load), else what the last answer said. */
export function sidebarInbox(me: Me, store = storage()): boolean {
  if (me) {
    const on = !!me.flags?.sidebarInbox;
    try {
      if (store?.getItem(KEY) !== (on ? "1" : "0"))
        store?.setItem(KEY, on ? "1" : "0");
    } catch {
      /* Disabled storage: the next load waits for /api/me. */
    }
    return on;
  }
  try {
    return store?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
