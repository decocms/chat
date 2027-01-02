import { recordSettingsUsage } from "../api";
import { watch } from "../../../lib/cell.svelte";
import type { DeviceLock } from "../device";
import type { AccountBinding } from "../session";

/** Counts which sections a person saw and used: an action for the page's element. Nothing counts behind the device lock. */
export function settingsUsage(
  lock: DeviceLock["state"],
  owns: (binding: AccountBinding) => boolean,
) {
  return function trackUsage(node: HTMLElement, binding: AccountBinding) {
    if (typeof IntersectionObserver === "undefined") return;
    const headings = {
      sign_in: "#settings-signin",
      agents: "#agents h2",
      cloud: "#cloud h2",
    } as const;
    type Section = keyof typeof headings;
    // The headings not counted yet, each with the timer that counts it.
    let waiting: { heading: Element; section: Section; timer?: number }[] = [];
    let acted: readonly Section[] = [];
    let locked = lock.peek().locked;
    const canMeasure = () =>
      !lock.peek().locked && !document.hidden && owns(binding);
    const observing = (element: Element, visible: boolean) => {
      const entry = waiting.find(({ heading }) => heading === element);
      window.clearTimeout(entry?.timer);
      if (!entry || !visible || !canMeasure()) return;
      entry.timer = window.setTimeout(() => {
        if (!canMeasure()) return;
        observer.unobserve(element);
        waiting = waiting.filter((other) => other !== entry);
        recordSettingsUsage({ section: entry.section, kind: "view" });
      }, 1000);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          observing(entry.target, entry.intersectionRatio >= 0.75);
      },
      { threshold: 0.75 },
    );
    for (const section of ["sign_in", "agents", "cloud"] as const) {
      const heading = node.querySelector(headings[section]);
      if (!heading) continue;
      waiting.push({ heading, section });
    }
    let countedPage = false;
    const visibility = () => {
      observer.disconnect();
      observer.takeRecords();
      for (const { timer } of waiting) window.clearTimeout(timer);
      if (!canMeasure()) return;
      if (!countedPage) {
        countedPage = true;
        recordSettingsUsage({ section: "settings", kind: "view" });
      }
      for (const { heading } of waiting) observer.observe(heading);
    };
    // Delegation stays within these sections and records only the category of the control.
    function action(event: Event) {
      if (
        !event.isTrusted ||
        !canMeasure() ||
        !(event.target instanceof Element)
      )
        return;
      if (
        event instanceof KeyboardEvent &&
        event.key !== "Enter" &&
        event.key !== " "
      )
        return;
      const control = event.target.closest(
        event.type === "change"
          ? "select, input:is([type=checkbox], [type=radio])"
          : "button, a[href]",
      );
      if (!control) return;
      const section = control.closest(
        '#agents, #cloud, [aria-labelledby="settings-signin"]',
      );
      const area = section?.id || (section ? "sign_in" : undefined);
      if (area !== "sign_in" && area !== "agents" && area !== "cloud") return;
      if (acted.includes(area)) return;
      acted = [...acted, area];
      recordSettingsUsage({ section: area, kind: "action" });
    }
    document.addEventListener("visibilitychange", visibility);
    node.addEventListener("click", action, true);
    node.addEventListener("change", action, true);
    node.addEventListener("keydown", action, true);
    const stopLock = watch(
      () => lock.current.locked,
      (next) => {
        if (next === locked) return;
        locked = next;
        visibility();
      },
    );
    visibility();
    return {
      destroy() {
        stopLock();
        observer.disconnect();
        for (const { timer } of waiting) window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", visibility);
        node.removeEventListener("click", action, true);
        node.removeEventListener("change", action, true);
        node.removeEventListener("keydown", action, true);
      },
    };
  };
}
