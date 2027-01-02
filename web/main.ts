import "./styles";
import { syncThemeColor } from "./features/pwa/themeColor";
import { readAccountCopy } from "./features/state/accountCache";
import { preloadedViews } from "./features/deferred-view/preloaded";
import { MOBILE_QUERY } from "./lib/breakpoints";

syncThemeColor(document);
/** How long the first frame waits at most for the account's saved copy (IndexedDB: a few ms) and, with one, for the
 *  home's code (the HTTP cache). */
const ACCOUNT_COPY_WAIT_MS = 600;

if (document.querySelector('meta[name="vb-page"]')) {
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing page root");
  const { mountAuthPage } = await import("./features/auth/mount");
  mountAuthPage(target, document);
} else if (
  new URLSearchParams(location.search).get("preview") === "onboarding-flow"
) {
  // The onboarding board moved to a static page that needs no session (public/onboarding-flow/; the Worker sends
  // `/?preview=onboarding-flow` there before the sign-in too).
  location.replace("/onboarding-flow/");
} else {
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing application root");
  // The account's saved copy is read while the app's code loads: the first frame draws it (state/accountCache.ts).
  const copy = readAccountCopy(window);
  // The app's code first: what comes after it in this list waits behind it for the network.
  const app = import("./features/application/mount");
  // With a copy, the home's code too (the phone's home, the computer's Inbox): the first frame is the list, not a
  // loading state while that code comes (#1520: a skeleton only when nothing is saved).
  const home = copy.ready.then((saved) =>
    saved && location.pathname === "/"
      ? Promise.all([
          import("./features/home/HomePanel.svelte"),
          import("./features/application/HomeInbox.svelte"),
        ]).then(
          ([home, homeInbox]) => {
            preloadedViews.set("home", home.default);
            preloadedViews.set("homeInbox", homeInbox.default);
          },
          () => {},
        )
      : undefined,
  );
  // A page that opens with a room asks for the room's code now, beside the app's. The app does not wait for it: it draws
  // the loading room first. A computer opens a room beside its Inbox too; a phone's home asks for the code later
  // (Application.svelte).
  if (location.pathname.startsWith("/b/") || !matchMedia(MOBILE_QUERY).matches)
    void import("./features/room-shell/RoomScene.svelte").then(
      (room) => preloadedViews.set("room", room.default),
      // The room asks again when it opens, and says so when that fails too (RoomShell).
      () => {},
    );
  // a room page this browser asked to open in the desktop app (Settings → This device); this page stays behind it.
  // It loads alongside the app's chunks: no round trip added to first paint.
  // Optional: a chunk that fails to load (deploy skew, flaky network) must not keep the app from mounting.
  // Nor may the hand-off itself throwing (an unhandled scheme on an old browser, a refused replaceState).
  const handOff = import("./features/download/desktopLink")
    .then(({ browserPrefs, openInDesktop }) => {
      const entry = performance.getEntriesByType("navigation")[0] as
        PerformanceNavigationTiming | undefined;
      openInDesktop(
        { location, navigator, history, navigation: entry?.type },
        browserPrefs(),
      );
    })
    .catch(() => {});
  const [{ mountApplication }] = await Promise.all([
    app,
    Promise.race([
      home,
      new Promise((done) => setTimeout(done, ACCOUNT_COPY_WAIT_MS)),
    ]),
    handOff,
  ]);
  mountApplication(target, document);
}
