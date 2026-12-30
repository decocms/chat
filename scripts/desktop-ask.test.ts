// "Abrir links de sala no app?" (web/features/download/DesktopAsk.svelte): who the web asks, and when it asks again;
// and the server's `desktop` of GET /api/me/app (src/grantMetadata.ts usesDesktopApp).
import { expect, test } from "bun:test";
import {
  acceptDesktop,
  ASK_AGAIN,
  asksForDesktop,
  declineDesktop,
  opensInDesktop,
  setOpensInDesktop,
} from "../web/features/download/desktopLink";
import { DESKTOP_CLIENT, usesDesktopApp } from "../src/grantMetadata";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const LINUX =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const NOW = 1_800_000_000_000;

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}
const ask = (
  storage: ReturnType<typeof memory>,
  over: Partial<Parameters<typeof asksForDesktop>[1]> = {},
) =>
  asksForDesktop(storage, {
    desktop: true,
    userAgent: MAC,
    now: NOW,
    ...over,
  });

test("asks on macOS and Windows when the account uses the desktop app", () => {
  expect(ask(memory())).toBe(true);
  expect(ask(memory(), { userAgent: WINDOWS })).toBe(true);
});

test("does not ask on Linux, an iPad, or before the account is known to use the app", () => {
  expect(ask(memory(), { userAgent: LINUX })).toBe(false);
  expect(ask(memory(), { touchPoints: 5 })).toBe(false);
  expect(ask(memory(), { desktop: false })).toBe(false);
  expect(ask(memory(), { desktop: null })).toBe(false);
  expect(asksForDesktop(null, { desktop: true, userAgent: MAC })).toBe(false);
});

test("does not ask when the switch is already on", () => {
  const storage = memory();
  setOpensInDesktop(storage, true);
  expect(ask(storage)).toBe(false);
});

test("Agora não asks again in 30 days; the second Agora não ends the asks", () => {
  const storage = memory();
  declineDesktop(storage, NOW);
  expect(ask(storage, { now: NOW + ASK_AGAIN - 1 })).toBe(false);
  expect(ask(storage, { now: NOW + ASK_AGAIN })).toBe(true);
  declineDesktop(storage, NOW + ASK_AGAIN);
  expect(ask(storage, { now: NOW + 10 * ASK_AGAIN })).toBe(false);
});

test("Sim turns the switch on, and a switch turned off later does not bring the ask back", () => {
  const storage = memory();
  acceptDesktop(storage, NOW);
  expect(opensInDesktop(storage)).toBe(true);
  setOpensInDesktop(storage, false);
  expect(ask(storage, { now: NOW + 10 * ASK_AGAIN })).toBe(false);
});

const grant = (
  client: string,
  scope = ["person", "offline_access"],
  expiresAt?: number,
) => ({ scope, metadata: { client, gid: "g1" }, expiresAt });
const pages =
  (...list: ReturnType<typeof grant>[][]) =>
  async (cursor?: string) => {
    const at = cursor ? Number(cursor) : 0;
    return {
      items: list[at] ?? [],
      cursor: at + 1 < list.length ? String(at + 1) : undefined,
    };
  };

test("desktop: a live person grant of the desktop app", async () => {
  const live = (NOW + 1000) / 1000;
  expect(await usesDesktopApp(pages([grant(DESKTOP_CLIENT)]), NOW)).toBe(true);
  expect(
    await usesDesktopApp(pages([grant(DESKTOP_CLIENT, undefined, live)]), NOW),
  ).toBe(true);
  expect(
    await usesDesktopApp(
      pages([grant("Claude Code")], [grant(DESKTOP_CLIENT)]),
      NOW,
    ),
  ).toBe(true);
});

test("desktop: not the iOS app, an agent grant, or a grant idle for 30 days", async () => {
  const gone = (NOW - 1000) / 1000;
  expect(await usesDesktopApp(pages([grant("deco.chat iOS")]), NOW)).toBe(
    false,
  );
  expect(
    await usesDesktopApp(pages([grant(DESKTOP_CLIENT, ["rooms"])]), NOW),
  ).toBe(false);
  expect(
    await usesDesktopApp(pages([grant(DESKTOP_CLIENT, undefined, gone)]), NOW),
  ).toBe(false);
  expect(await usesDesktopApp(pages([]), NOW)).toBe(false);
});
