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
  const { mountApplication } = await import("./features/application/mount");
  mountApplication(target, document);
}
