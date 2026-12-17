// Room links in the desktop app (decocms/chat-desktop): a room page this browser loads goes to `decochat://`, when the
// person asked for that here (Settings → This device). Opt-in per browser instead of guessing whether the app is
// installed: a guess that misses leaves a link that does nothing, or a prompt for an app that isn't there.
import { roomIdFromPath } from "../app-navigation/router";
import { detectPlatform } from "./platform";

const KEY = "vb.openInDesktop";
/** The query param chat-desktop adds when it opens a room in the browser on purpose (`open_url`): no hand-off back. */
export const STAY = "web";

type Prefs =
  Pick<Storage, "getItem" | "setItem" | "removeItem"> | null | undefined;

/** localStorage, or null where reading it throws (blocked site data). */
export function browserPrefs(): Prefs {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function opensInDesktop(storage: Prefs): boolean {
  try {
    return storage?.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function setOpensInDesktop(storage: Prefs, on: boolean) {
  try {
    if (on) storage?.setItem(KEY, "1");
    else storage?.removeItem(KEY);
  } catch {
    /* Private window or blocked storage: links keep opening here. */
  }
}

/** The desktop app runs on macOS and Windows (its Linux build has no link handler yet). An iPad's Safari says
 *  "Macintosh": only its touch points tell it apart. */
export function hasDesktopApp(userAgent: string, touchPoints = 0): boolean {
  const { os } = detectPlatform(userAgent, { touchPoints });
  return os === "mac" || os === "windows";
}

/** A room page's address in the desktop app (`decochat://b/<id>?t=…#m…`, chat-desktop applinks::from_scheme), else null. */
export function desktopHref(href: string): string | null {
  const url = new URL(href);
  if (!roomIdFromPath(url.pathname)) return null;
  return `decochat:/${url.pathname}${url.search}${url.hash}`;
}

/** On a room page's load: hand it to the desktop app when this browser asked for that. The page stays open behind
 *  it (the browser hands the link over), so a missing app costs nothing but the browser's prompt. Only a link that
 *  was opened (`navigation` "navigate"): the tab left behind reloading (F5, a new build, a restored session) must not
 *  pull the app forward again. Only the app shell calls this: a room you can't open is the access page
 *  (src/index.ts), never sent to the app, so the app's "ask to join in the browser" can't bounce back. */
export function openInDesktop(
  win: {
    location: { href: string };
    navigator: { userAgent: string; maxTouchPoints?: number };
    navigation: string | undefined;
    history?: {
      replaceState(data: unknown, unused: string, url: string): void;
    };
  },
  storage: Prefs,
) {
  // The desktop app sends people here on purpose (join a call, webhooks, a room it can't open) with `?web`: stay.
  // Dropped from the address so a copied link still opens in the app.
  const url = new URL(win.location.href);
  if (url.searchParams.has(STAY)) {
    url.searchParams.delete(STAY);
    win.history?.replaceState(null, "", url.href);
    return;
  }
  if (
    win.navigation !== "navigate" ||
    !opensInDesktop(storage) ||
    !hasDesktopApp(win.navigator.userAgent, win.navigator.maxTouchPoints)
  )
    return;
  const href = desktopHref(win.location.href);
  if (href) win.location.href = href;
}
