import "./styles";
import { syncThemeColor } from "./features/pwa/themeColor";

syncThemeColor(document);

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
  const app = import("./features/application/mount");
  // a room page this browser asked to open in the desktop app (Settings → This device); this page stays behind it.
  // The app's chunks load meanwhile: the check adds no round trip to first paint.
  // Optional: a chunk that fails to load (deploy skew, flaky network) must not keep the app from mounting.
  // Nor may the hand-off itself throwing (an unhandled scheme on an old browser, a refused replaceState).
  await import("./features/download/desktopLink")
    .then(({ browserPrefs, openInDesktop }) => {
      const entry = performance.getEntriesByType("navigation")[0] as
        PerformanceNavigationTiming | undefined;
      openInDesktop(
        { location, navigator, history, navigation: entry?.type },
        browserPrefs(),
      );
    })
    .catch(() => {});
  const { mountApplication } = await app;
  mountApplication(target, document);
}
