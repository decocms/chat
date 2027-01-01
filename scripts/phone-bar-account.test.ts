// Whose answer the phone's bottom bar remembers (web/features/phone-bar/flag.ts): a browser that two people use must
// not show the second one the first one's bars while /api/me is on its way, nor after a sign-out.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { HomeApi } from "../web/features/home/api";
import { accountHint } from "../shared/accountHint";
import { createApplicationServices } from "../web/features/application/services";

const ANA = "ana@example.com",
  BIA = "bia@example.com";
const settled = () => new Promise((done) => setTimeout(done, 20));

/** One browser: its storage stays between the pages it loads. */
function computer() {
  const kept = new Map<string, string>();
  /** A page of `email`: its cookie says who, and /api/me answers when told. */
  return async (email: string, flag: boolean) => {
    let answer = () => {};
    const asked = new Promise<void>((done) => (answer = done));
    const homeApi = new Proxy({} as HomeApi, {
      get: (_api, name) => async () => {
        if (name !== "me") throw new Error("offline");
        await asked;
        return {
          email,
          name: "",
          books: [],
          waits: [],
          v: "1",
          flags: flag ? { phone_bar: true } : {},
        };
      },
    });
    const services = createApplicationServices({
      browser: {
        origin: "http://x",
        href: () => "http://x/",
        history: {
          state: null,
          pushState() {},
          replaceState() {},
          back() {},
        },
        socketUrl: (path) => path,
        visible: () => true,
        listenVisibility: () => () => {},
        seen: () => true,
        listenSeen: () => () => {},
        listenPop: () => () => {},
        enqueue: queueMicrotask,
        navigateDocument() {},
        reload() {},
        logoutPost: async () => ({ ok: true }),
        logoutWarning() {},
        logoutFailure() {},
        shellVersion: null,
        storage: {
          getItem: (key: string) => kept.get(key) ?? null,
          setItem: (key: string, value: string) => void kept.set(key, value),
        },
        clock: { now: () => Date.now(), schedule: () => 0, cancel() {} },
      },
      pwa: () =>
        ({
          account() {},
          beforeLogout: async () => ({ confirmed: true }),
          dispose() {},
          alert() {},
        }) as never,
      homeApi,
      accountCopy: {
        key: await accountHint(email),
        cache: { load: async () => null, save() {}, clear() {} },
        ready: Promise.resolve(null),
        value: () => null,
      },
      personalConnection: () =>
        ({ start() {}, dispose() {}, visibility() {}, online() {} }) as never,
    });
    services.start();
    return {
      services,
      bar: () => get(services.phoneBar),
      async answer() {
        answer();
        await settled();
      },
    };
  };
}

test("the next person of the browser starts without the bar", async () => {
  const load = computer();
  const first = await load(ANA, true);
  expect(first.bar()).toBe(false);
  await first.answer();
  expect(first.bar()).toBe(true);
  first.services.dispose();

  const again = await load(ANA, true);
  expect(again.bar()).toBe(true);
  again.services.dispose();

  const second = await load(BIA, false);
  expect(second.bar()).toBe(false);
  await second.answer();
  expect(second.bar()).toBe(false);
  second.services.dispose();
  // Bia's answer took Ana's away: this browser keeps one.
  const back = await load(ANA, true);
  expect(back.bar()).toBe(false);
  back.services.dispose();
});

test("a sign-out keeps nothing", async () => {
  const load = computer();
  const page = await load(ANA, true);
  await page.answer();
  await page.services.actions.logout(false);
  page.services.dispose();
  const after = await load(ANA, true);
  expect(after.bar()).toBe(false);
  after.services.dispose();
});

test("another account on the open page: the bar goes, and comes with that account's own answer", async () => {
  const load = computer();
  const page = await load(ANA, true);
  await page.answer();
  const seen: boolean[] = [];
  const stop = page.services.phoneBar.subscribe((on) => void seen.push(on));
  // A room says that the cookie is another person's now. This page's /api/me still says Ana when it answers.
  page.services.personal.acceptIdentity(BIA);
  expect(page.bar()).toBe(false);
  expect(seen).toEqual([true, false]);
  stop();
  page.services.dispose();
  // Nothing is kept, also not by Ana's hash that was still on its way.
  await settled();
  const again = await load(ANA, true);
  expect(again.bar()).toBe(false);
  again.services.dispose();
});
