// Which app the web offers on each device (Pamela, deco.chat thread bb0e1b19, 2026-12-21): a computer gets the
// desktop app, Android gets the Play listing, iPhone and iPad get nothing (the iOS app is not in the App Store yet).
import { afterEach, describe, expect, test } from "bun:test";
import { appOfferFor } from "../web/features/download/platform";
import {
  installOffer,
  storeForVisit,
  storedForVisit,
} from "../web/features/pwa/platform";

const UA = {
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  linux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
  chromeOs:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("appOfferFor", () => {
  test("a computer gets the desktop app", () => {
    expect(appOfferFor(UA.mac, { touchPoints: 0 })).toBe("computer");
    expect(appOfferFor(UA.windows, { platform: "Windows" })).toBe("computer");
    expect(appOfferFor(UA.linux, { platform: "Linux" })).toBe("computer");
  });
  test("Android, phone or tablet, gets the Play listing", () => {
    expect(appOfferFor(UA.android, { mobile: true })).toBe("android");
    expect(appOfferFor(UA.androidTablet)).toBe("android");
    // Chrome's "desktop site" keeps the platform hint.
    expect(appOfferFor(UA.linux, { platform: "Android" })).toBe("android");
  });
  test("iPhone and iPad get nothing, also the iPad that says Macintosh", () => {
    expect(appOfferFor(UA.iphone)).toBeNull();
    expect(appOfferFor(UA.iphoneChrome)).toBeNull();
    expect(appOfferFor(UA.mac, { touchPoints: 5 })).toBeNull();
  });
  test("ChromeOS gets nothing", () => {
    expect(appOfferFor(UA.chromeOs)).toBeNull();
  });
});

describe("installOffer (the phone's offer)", () => {
  const view = { android: true, standalone: false, dismissed: false };
  test("always shows on Android, also when the web is installed to the home screen", () => {
    expect(installOffer(view)).toBe(true);
    expect(installOffer({ ...view, standalone: true })).toBe(true);
  });
  test("× hides it only for this visit", () => {
    expect(installOffer({ ...view, dismissed: true })).toBe(false);
    // The next visit starts with dismissed false again (sessionStorage).
    expect(installOffer({ ...view, dismissed: false })).toBe(true);
  });
  test("never on iPhone or iPad", () => {
    expect(installOffer({ ...view, android: false })).toBe(false);
    expect(installOffer({ ...view, android: false, standalone: true })).toBe(
      false,
    );
  });
});

describe("the offer's × is kept for the visit only", () => {
  const had = (["sessionStorage", "localStorage"] as const).map(
    (name) =>
      [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  afterEach(() => {
    for (const [name, real] of had)
      if (real) Object.defineProperty(globalThis, name, real);
      else Reflect.deleteProperty(globalThis, name);
  });
  test("it is saved in sessionStorage, not localStorage", () => {
    const session = new Map<string, string>(),
      local = new Map<string, string>();
    const fake = (map: Map<string, string>) => ({
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    });
    for (const [name, value] of [
      ["sessionStorage", fake(session)],
      ["localStorage", fake(local)],
    ] as const)
      Object.defineProperty(globalThis, name, { configurable: true, value });
    expect(storedForVisit("vb.playOff")).toBe(false);
    expect(storeForVisit("vb.playOff", true)).toBe(true);
    expect(storedForVisit("vb.playOff")).toBe(true);
    expect(local.size).toBe(0);
    // A new visit: a new sessionStorage.
    session.clear();
    expect(storedForVisit("vb.playOff")).toBe(false);
  });
});
