import type { SentVia } from "../../../shared/sentVia";
export type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
export function platform() {
  const ios =
    /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone =
    matchMedia("(display-mode: standalone)").matches ||
    Reflect.get(navigator, "standalone") === true;
  return {
    ios,
    standalone,
    iosWeb: ios && !standalone,
    coarse: matchMedia("(pointer: coarse)").matches,
    safari:
      !ios ||
      (/Safari\//.test(navigator.userAgent) &&
        !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram/.test(
          navigator.userAgent,
        )),
  };
}
/** The app this page sends a message from (shared/sentVia.ts): the installed web app (display-mode standalone), else
 *  the web. The desktop app is native (decocms/chat-desktop), not this page: it sends its own. */
export function sentViaHere(): Extract<SentVia, "pwa" | "web"> {
  try {
    return platform().standalone ? "pwa" : "web";
  } catch {
    return "web"; // no navigator or matchMedia (a test, a worker)
  }
}
export function installEvent(event: Event): event is InstallEvent {
  return (
    "prompt" in event &&
    typeof event.prompt === "function" &&
    "userChoice" in event
  );
}
export function installOutcome(value: unknown): "accepted" | "dismissed" {
  if (
    typeof value !== "object" ||
    value === null ||
    !("outcome" in value) ||
    (value.outcome !== "accepted" && value.outcome !== "dismissed")
  )
    throw new Error("invalid-install-result");
  return value.outcome;
}
export const stored = (key: string) => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
export function store(key: string, enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? "1" : "");
    return true;
  } catch {
    return false;
  }
}
/** The install offer of a phone (InstallCard): not installed yet, not closed, a touch screen. */
export function installOffer(view: {
  standalone: boolean;
  dismissed: boolean;
  coarse: boolean;
}) {
  return !view.standalone && !view.dismissed && view.coarse;
}
