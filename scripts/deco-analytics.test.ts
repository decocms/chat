// Deco Analytics (web/features/analytics/client.ts) with the real package in a small fake page: what leaves the
// browser, byte by byte, from a private room. It never reaches the network.
import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  errorPlace,
  routeTemplate,
  startAnalytics,
  threadGone,
  threadShown,
  trackUse,
} from "../web/features/analytics/client";

const SECRETS = [
  "5ec4e7a00m01", // room
  "7h4ead5ecret", // thread
  "f11e5ecret", // file
  "998877", // message
  "ana.private",
  "salary",
  "campaign5ecret",
  "app5ecret",
  "referrer5ecret",
] as const;
const [ROOM, THREAD, FILE, MESSAGE] = SECRETS;
const SITE = "https://chat.decocms.com";

const b64 = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");
const token = (claims: unknown) =>
  `${b64({ alg: "EdDSA", typ: "JWT" })}.${b64(claims)}.${"A".repeat(86)}`;
const KEY = token({
  use: "analytics",
  site_id: "test-site",
  site_slug: "test-site",
  kid: "k1",
  iat: 1767000000,
});

let sent: { url: string; init: RequestInit }[] = [];
let network: () => Promise<Response> = async () =>
  new Response(null, { status: 204 });
const url = new URL(
  `/b/${ROOM}?t=${THREAD}&q=salary&utm_source=campaign5ecret#m${MESSAGE}`,
  SITE,
);
const page = new EventTarget();
const go = (_state: unknown, _title: string, to?: string | URL | null) => {
  if (to) url.href = new URL(to, url).href;
};
const fakes: Record<string, unknown> = {
  location: url,
  addEventListener: page.addEventListener.bind(page),
  document: Object.assign(new EventTarget(), {
    referrer: `${SITE}/b/${ROOM}?t=referrer5ecret`,
    title: "salary",
    visibilityState: "visible",
    currentScript: null,
    querySelector: () => null,
  }),
  history: { pushState: go, replaceState: go },
  navigator: {},
  fetch: async (to: string, init: RequestInit) => {
    sent.push({ url: String(to), init });
    return network();
  },
};
fakes.window = fakes.self = fakes.top = globalThis;
const before = new Map(
  [...Object.keys(fakes), "__dq", "__dqBooted", "__dqRegister"].map((k) => [
    k,
    Object.getOwnPropertyDescriptor(globalThis, k),
  ]),
);
const put = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
beforeAll(() => {
  for (const [name, value] of Object.entries(fakes)) put(name, value);
});
afterAll(() => {
  for (const [name, was] of before)
    if (was) Object.defineProperty(globalThis, name, was);
    else Reflect.deleteProperty(globalThis, name);
});

/** A page like this one with another address or browser; only what startAnalytics reads. */
const pageWith = (origin: string, navigator: object = {}, top?: object) =>
  ({
    location: { origin },
    navigator,
    top,
    addEventListener() {
      throw new Error("no listener");
    },
  }) as unknown as Window & typeof globalThis;
const settle = () => Bun.sleep(20);
const events = () =>
  sent.flatMap(({ init }) => JSON.parse(String(init.body)).events);

test("nothing starts without a key, off chat.decocms.com, or in a frame or with an opt-out", async () => {
  startAnalytics(pageWith(SITE)); // the key in the code
  startAnalytics(pageWith(SITE), "");
  startAnalytics(pageWith("https://feat-x-chat.deco-cx.workers.dev"), KEY);
  startAnalytics(pageWith("http://127.0.0.1:8797"), KEY);
  startAnalytics(pageWith(SITE, { globalPrivacyControl: true }), KEY);
  startAnalytics(pageWith(SITE, { doNotTrack: "1" }), KEY);
  startAnalytics(pageWith(SITE, {}, {}), KEY); // framed by another site
  trackUse("message_sent");
  threadShown(ROOM, THREAD);
  threadGone(ROOM, THREAD);
  await settle();
  expect(sent).toEqual([]);
  expect(Reflect.get(globalThis, "__dq")).toBeUndefined();
});

test("a private room sends only templates, names and numbers", async () => {
  startAnalytics(window, KEY);
  await settle();
  threadShown(ROOM, "main");
  threadShown(ROOM, THREAD);
  threadShown(ROOM, THREAD);
  trackUse("message_sent");
  trackUse("app_opened");
  const error = new TypeError("salary of ana.private");
  error.stack = `TypeError: salary of ana.private\n at x (${SITE}/assets/main-AbCd1234.js:12:9)`;
  page.dispatchEvent(Object.assign(new Event("error"), { error }));
  page.dispatchEvent(Object.assign(new Event("error"), { error }));
  // Chrome's stack starts with the message, and the message has an address that looks like a frame.
  const tricky = `x ${SITE}/assets/ana.private-AbCd1234.js:4242:1`;
  const withFrame = new RangeError(tricky);
  withFrame.stack = `RangeError: ${tricky}\n    at y (${SITE}/assets/room-AbCd1234.js:7:1)`;
  page.dispatchEvent(Object.assign(new Event("error"), { error: withFrame }));
  const other = new Error("salary");
  other.name = "ana.private";
  other.stack = `ana.private: salary\n at ${SITE}/b/${ROOM}:3:1`;
  page.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason: other }),
  );
  page.dispatchEvent(
    Object.assign(new Event("unhandledrejection"), { reason: "salary" }),
  );
  history.pushState(null, "", `/u/ana.private`);
  history.pushState(null, "", `/b/${ROOM}/apps/app5ecret#f${FILE}`);
  history.pushState(null, "", `/s/${FILE}`);
  page.dispatchEvent(new Event("pagehide"));
  await settle();

  const bytes = sent
    .map(({ url, init }) => url + JSON.stringify(init))
    .join("\n");
  for (const secret of SECRETS) expect(bytes).not.toContain(secret);
  expect(new Set(sent.map((s) => s.url))).toEqual(
    new Set(["https://analytics.decocms.com/_dq/e"]),
  );
  for (const { init } of sent)
    expect(Object.keys(JSON.parse(String(init.body))).sort()).toEqual([
      "events",
      "key",
      "site",
    ]);
  // n: name, p: path, d: our properties.
  expect(
    events()
      .filter((e) => e.n !== "$vitals")
      .map((e) => [e.n, e.p, e.d]),
  ).toEqual([
    ["$pageview", "/b/:room", {}],
    ["thread_opened", "/b/:room", {}],
    ["message_sent", "/b/:room", {}],
    ["app_opened", "/b/:room", {}],
    [
      "client_error",
      "/b/:room",
      { type: "TypeError", file: "main.js", line: 12 },
    ],
    [
      "client_error",
      "/b/:room",
      { type: "RangeError", file: "room.js", line: 7 },
    ],
    ["client_error", "/b/:room", { type: "Error", file: "other", line: 0 }],
    ["$pageview", "/u/:person", {}],
    ["$pageview", "/b/:room", {}],
    ["$pageview", "/other", {}],
  ]);
  // i: event id, t: time, r: referrer; v…: page speed.
  const allowed = ["i", "t", "n", "p", "d", "r", "vl", "vi", "vc", "vt", "vf"];
  for (const e of events()) {
    for (const field of Object.keys(e)) expect(allowed).toContain(field);
    expect(e.r).toBe(`${SITE}/b/:room`);
  }
});

test("a collector that is down changes nothing in the app", async () => {
  sent = [];
  network = () => Promise.reject(new TypeError("offline"));
  for (let i = 0; i < 60; i++) trackUse("message_sent");
  await settle();
  expect(sent.length).toBe(1);
  Reflect.set(globalThis, "fetch", () => {
    throw new Error("blocked");
  });
  expect(() => {
    for (let i = 0; i < 60; i++) trackUse("message_sent");
  }).not.toThrow();
});

test("a page that is not listed is /other", () => {
  for (const path of ["/", "/settings", "/archived"])
    expect(routeTemplate(path)).toBe(path);
  for (const path of ["/a/x", "/s/x", "/settings/x", "/ana.private", ""])
    expect(routeTemplate(path)).toBe("/other");
});

test("an error's place comes from a frame of our build, never from its message", () => {
  const place = (message: string, stack: string) =>
    errorPlace(Object.assign(new Error(message), { stack }));
  const url = `${SITE}/assets/ana.private-AbCd1234.js:4242:1`;
  const main = `${SITE}/assets/main-AbCd1234.js:12:9`;
  const found = { file: "main.js", line: 12 };
  // Chrome; no message; Safari and Firefox.
  expect(place(url, `Error: ${url}\n    at x (${main})`)).toEqual(found);
  expect(place("", `Error\n    at x (${main})`)).toEqual(found);
  expect(place(url, `x@${main}\n@${main}`)).toEqual(found);
  // Only the message has an address; a message that changed after the stack was made.
  expect(place(url, `Error: ${url}\n    at <anonymous>`)).toBeNull();
  expect(place("new", `Error: ${url}\n    at x (${main})`)).toBeNull();
  // Not a file of the build.
  for (const file of ["ana.private.js", "x/main-AbCd1234.js", "ana.html"])
    expect(
      place("m", `Error: m\n    at x (${SITE}/assets/${file}:1:1)`),
    ).toBeNull();
  expect(place("m", `Error: m\n    at x (${SITE}/b/${ROOM}:1:1)`)).toBeNull();
});
