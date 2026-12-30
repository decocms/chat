import { browserAppOffer } from "../download/platform";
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
    /** Android, where the install offer opens the Play listing (installOffer). */
    android: browserAppOffer() === "android",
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
/** A flag kept for this tab's visit only (sessionStorage): it is gone on the next visit. */
export const storedForVisit = (key: string) => {
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
export function storeForVisit(key: string, enabled: boolean) {
  try {
    sessionStorage.setItem(key, enabled ? "1" : "");
    return true;
  } catch {
    return false;
  }
}
/**
 * The app offer of a phone (InstallCard): only on Android, where it opens the Play listing. Never on iPhone or iPad:
 * the iOS app is not in the App Store yet, so the web offers nothing there (Pamela, deco.chat thread bb0e1b19,
 * 2026-12-21). On Android the Play app is always the best option (Pamela, 2026-12-21): the offer also shows when the
 * web is installed to the home screen (standalone), and × hides it only for this visit (`dismissed`, kept in
 * sessionStorage), so it shows again on the next visit.
 */
export function installOffer(view: { android: boolean; dismissed: boolean }) {
  return view.android && !view.dismissed;
}
