// Room links in the desktop app (web/features/download/desktopLink.ts): only room pages, only when asked for here, only
// where the app exists.
import { expect, test } from "bun:test";
import {
  desktopHref,
  openInDesktop,
  opensInDesktop,
  setOpensInDesktop,
} from "../web/features/download/desktopLink";

const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const LINUX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

test("a room page keeps its thread and message in the app's address; other pages have none", () => {
  expect(
    desktopHref("https://chat.decocms.com/b/ce4397b5caf8?t=c57c5bfc"),
  ).toBe("decochat://b/ce4397b5caf8?t=c57c5bfc");
  expect(desktopHref("https://chat.decocms.com/b/ce4397b5caf8#m42")).toBe(
    "decochat://b/ce4397b5caf8#m42",
  );
  expect(desktopHref("https://chat.decocms.com/")).toBeNull();
  expect(desktopHref("https://chat.decocms.com/settings")).toBeNull();
});

test("the page goes to the app only when this browser asked, on a system the app runs on", () => {
  const prefs = memory();
  const at = (userAgent: string) => ({
    location: { href: "https://chat.decocms.com/b/ce4397b5caf8?t=c57c5bfc" },
    navigator: { userAgent },
  });
  const off = at(WINDOWS);
  openInDesktop(off, prefs);
  expect(off.location.href).toStartWith("https://");

  setOpensInDesktop(prefs, true);
  expect(opensInDesktop(prefs)).toBe(true);
  const on = at(WINDOWS);
  openInDesktop(on, prefs);
  expect(on.location.href).toBe("decochat://b/ce4397b5caf8?t=c57c5bfc");

  for (const ua of [IPHONE, LINUX]) {
    const elsewhere = at(ua);
    openInDesktop(elsewhere, prefs);
    expect(elsewhere.location.href).toStartWith("https://");
  }

  setOpensInDesktop(prefs, false);
  expect(opensInDesktop(prefs)).toBe(false);
});

test("blocked storage reads as off and never throws", () => {
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };
  expect(opensInDesktop(blocked)).toBe(false);
  expect(() => setOpensInDesktop(blocked, true)).not.toThrow();
});
