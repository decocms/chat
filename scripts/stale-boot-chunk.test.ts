import { expect, test } from "bun:test";
import {
  loadBootChunk,
  reloadForNewBuild,
} from "../web/features/deferred-view/staleBuild";

const stale = new TypeError(
  "Failed to fetch dynamically imported module: https://chat.example/assets/mount-old.js",
);

/** One tab: its sessionStorage stays across reloads. */
function tab() {
  const saved = new Map<string, string>();
  let reloads = 0;
  const win = {
    sessionStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    },
    location: { reload: () => void reloads++ },
    navigator: { onLine: true },
  };
  return {
    win,
    reloads: () => reloads,
    boot: (error: Error, now: number) =>
      loadBootChunk(() => Promise.reject(error), win, now),
  };
}

/** "pending" when the promise has not settled after the queued work ran. */
const outcome = (promise: Promise<unknown>) =>
  Promise.race([
    promise.then(
      () => "loaded",
      (error: unknown) => error,
    ),
    Bun.sleep(5).then(() => "pending"),
  ]);

const NOW = 1_000_000;

test("a chunk that loads is returned with no reload", async () => {
  const page = tab();
  const module = { mount: () => {} };
  expect(
    await loadBootChunk(() => Promise.resolve(module), page.win, NOW),
  ).toBe(module);
  expect(page.reloads()).toBe(0);
});

test("a stale chunk reloads the page once and does not continue", async () => {
  const page = tab();
  expect(await outcome(page.boot(stale, NOW))).toBe("pending");
  expect(page.reloads()).toBe(1);
});

test("a second stale chunk within 60 seconds gives the import error", async () => {
  const page = tab();
  await outcome(page.boot(stale, NOW));
  expect(await outcome(page.boot(stale, NOW + 59_999))).toBe(stale);
  expect(page.reloads()).toBe(1);
});

test("a recent reload for a lazy chunk does not block the one boot reload", async () => {
  const page = tab();
  expect(reloadForNewBuild(page.win, NOW)).toBe(true);
  expect(await outcome(page.boot(stale, NOW + 1_000))).toBe("pending");
  expect(page.reloads()).toBe(2);
  expect(await outcome(page.boot(stale, NOW + 2_000))).toBe(stale);
  expect(page.reloads()).toBe(2);
});

test("offline, a stale chunk gives the import error", async () => {
  const page = tab();
  page.win.navigator.onLine = false;
  expect(await outcome(page.boot(stale, NOW))).toBe(stale);
  expect(page.reloads()).toBe(0);
});

test("another error goes to the caller with no reload", async () => {
  const page = tab();
  const other = new Error("Missing page root");
  expect(await outcome(page.boot(other, NOW))).toBe(other);
  expect(page.reloads()).toBe(0);
});
