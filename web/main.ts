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
  // A design preview of the onboarding flow (web/features/onboarding-flow): a board, not the app.
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing application root");
  const { mountOnboardingFlow } =
    await import("./features/onboarding-flow/mount");
  mountOnboardingFlow(target, document);
} else {
  const target = document.getElementById("app");
  if (!target) throw new Error("Missing application root");
  const { mountApplication } = await import("./features/application/mount");
  mountApplication(target, document);
}
