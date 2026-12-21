import "./styles";
import { syncThemeColor } from "./features/pwa/themeColor";
import { readAccountCopy } from "./features/state/accountCache";
import { preloadedViews } from "./features/deferred-view/preloaded";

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
  const [{ mountApplication }] = await Promise.all([
    import("./features/application/mount"),
    Promise.race([
      home,
      new Promise((done) => setTimeout(done, ACCOUNT_COPY_WAIT_MS)),
    ]),
  ]);
  mountApplication(target, document);
}
