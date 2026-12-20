import { countsOf, totalNeedsYou } from "../waits/model";

/** The installed app's icon badge (the Badging API): the red number (the conversations unread for you,
 *  shared/state/facts.ts) on the Dock or taskbar icon, the same number as the window's title and the tray. A browser
 *  without the API, or a page that is not an installed app, does nothing. */
export type BadgeNavigator = {
  setAppBadge?: (contents?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

/** The icon's number: the tray's (totalNeedsYou), not the length of the waits list (which has t, a, b, e, m and a
 *  cap). */
export const appBadgeCount = (me: Parameters<typeof countsOf>[0]) =>
  totalNeedsYou(countsOf(me));

/** Returns `set(count)`: it changes the badge only when the count changes, and 0 clears it. */
export function createAppBadge(nav: BadgeNavigator | undefined) {
  let shown: number | null = null;
  return function set(count: number) {
    const next = Math.max(0, Math.floor(count));
    if (!nav || next === shown) return;
    shown = next;
    const call =
      next > 0
        ? nav.setAppBadge?.call(nav, next)
        : nav.clearAppBadge?.call(nav);
    // Safari refuses the badge without notification permission; the badge is extra, so a refusal is not an error.
    void call?.catch(() => {});
  };
}
