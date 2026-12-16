import { mount } from "svelte";
import { resolveApplicationLanguage } from "../application/copy";
import FlowCanvas from "./FlowCanvas.svelte";

/** `/?preview=onboarding-flow`: the onboarding flow board in place of the app (a design preview, no data). */
export const ONBOARDING_FLOW_PREVIEW = "onboarding-flow";
export function mountOnboardingFlow(target: Element, document: Document) {
  const lang = resolveApplicationLanguage(document.cookie, navigator.language);
  document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  return mount(FlowCanvas, { target, props: { lang } });
}
