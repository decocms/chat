/** The app's name, as `short_name` in `public/manifest.webmanifest` (a test keeps the two equal). */
export const APP_NAME = "deco.chat";

/** The display modes of an installed app's own window. */
export const INSTALLED_QUERY =
  "(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)";

const count = (inbox: number) =>
  inbox > 0 ? `(${inbox > 99 ? "99+" : inbox})` : "";

/** The window's name, with the number of things in your Inbox so a window in the background shows that something
 *  waits for you. `page` is the room's name ("" on Home).
 *  - Browser tab: the number first, like "(3) Room · deco.chat", because a narrow tab cuts the end.
 *  - Installed app (`installed`): the app name first, like "deco.chat (3) · Room". Chrome shows `document.title` in
 *    the app's window only when it starts with the app's `short_name`. Else, in a single app window, it shows only
 *    the app name, and the number is lost (`WebAppBrowserController::GetTitle`). */
export function tabTitle(page: string, inbox: number, installed = false) {
  const n = count(inbox);
  if (installed)
    return [APP_NAME, n, page && `· ${page}`].filter(Boolean).join(" ");
  const name = page ? `${page} · ${APP_NAME}` : APP_NAME;
  return n ? `${n} ${name}` : name;
}
