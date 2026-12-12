// Browser RUM: the shared normalization and buckets (shared/rum.ts), the page's collector (web/features/rum/collector.ts)
// and the server rollup over an in-memory SQLite (src/rum.ts).
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  RUM_BODY_MAX,
  RUM_MSG_MAX,
  RUM_REPORT_ERRORS,
  RUM_REPORT_NAVS,
  RUM_REPORT_UNCLEAN,
  RUM_NEW_ERRORS_PER_DAY,
  RUM_VALUES,
  RumReportBody,
  bucketOf,
  deviceClass,
  errorSource,
  histQuantile,
  normalizeErrorMessage,
  routeKind,
  type RumDevice,
} from "../shared/rum";
import {
  createRum,
  stackFrame,
  BEAT_MS,
  DEAD_MS,
  RUM_KEY,
  SOON_MS,
  START_MS,
} from "../web/features/rum/collector";
import { pruneRum, recordRum, rumLine, RUM_SCHEMA } from "../src/rum";
import { fitRumReport } from "../web/features/rum/browser";
import { coverage, createNavTracker } from "../web/features/rum/nav";
import { BURST_MS, createTypingMeter } from "../web/features/rum/typing";

test("error messages lose emails, urls, ids, long quoted text and long numbers", () => {
  expect(
    normalizeErrorMessage(
      "Failed for ana@example.com at https://chat.decocms.com/b/f94aedb83899?x=1: room f94aedb83899 msg 123456",
    ),
  ).toBe("Failed for <email> at <url> room <id> msg <n>");
  expect(
    normalizeErrorMessage(
      `Unexpected token in JSON "hello this is my private chat message"`,
    ),
  ).toBe('Unexpected token in JSON "…"');
  // Short quoted names stay: they say which property failed.
  expect(
    normalizeErrorMessage("Cannot read properties of undefined (reading 'id')"),
  ).toBe("Cannot read properties of undefined (reading 'id')");
  expect(normalizeErrorMessage("x".repeat(500))).toHaveLength(160);
  expect(normalizeErrorMessage({ toString: () => "a\n\n b" })).toBe("a b");
});

test("errors that quote their input lose every quote; paths, base62 ids and half emoji go too", () => {
  expect(
    normalizeErrorMessage(
      `Unexpected token 'H', "Hello, can"... is not valid JSON`,
    ),
  ).toBe(`Unexpected token '…', "…"... is not valid JSON`);
  expect(
    normalizeErrorMessage(`JSON Parse error: Unexpected identifier "Bom"`),
  ).toBe(`JSON Parse error: Unexpected identifier "…"`);
  expect(normalizeErrorMessage(`'#joao' is not a valid selector`)).toBe(
    `'…' is not a valid selector`,
  );
  expect(
    normalizeErrorMessage("no room at /b/f94aedb83899/t/2 for /u/ana"),
  ).toBe("no room at <path> for <path>");
  expect(normalizeErrorMessage("key V1StGXR8_Z5jdHi6B refused")).toBe(
    "key <id> refused",
  );
  // 160 UTF-16 units at most, as the server's schema counts, without half an emoji.
  const cut = normalizeErrorMessage("a" + "😀".repeat(100));
  expect(cut.length).toBeLessThanOrEqual(160);
  expect(/[\uD800-\uDBFF]$/.test(cut)).toBe(false);
  expect(errorSource("blob:https://chat.decocms.com/0b6f-uuid")).toBe("blob");
  expect(errorSource("https://h/assets/V1StGXR8Z5jdHi6B.js")).toBe("other");
  expect(errorSource("ana@example.com secret text")).toBe("other");
});

test("error sources are file names without path, query or build hash", () => {
  const page = "https://chat.decocms.com/b/abc";
  expect(
    errorSource(
      "https://chat.decocms.com/assets/index-B3x9_kQa.js?v=2#x",
      page,
    ),
  ).toBe("index.js");
  expect(errorSource("https://chat.decocms.com/b/abc?t=1", page)).toBe(
    "inline",
  );
  expect(errorSource("chrome-extension://abc/content.js", page)).toBe("ext");
  expect(errorSource(undefined, page)).toBe("");
  expect(
    stackFrame(
      "TypeError: x\n    at f (https://chat.decocms.com/assets/Chat-AbCdEfGh.js:12:34)",
    ),
  ).toEqual({
    file: "https://chat.decocms.com/assets/Chat-AbCdEfGh.js",
    line: 12,
  });
  expect(stackFrame("f@https://h/assets/a.js:7:1")).toEqual({
    file: "https://h/assets/a.js",
    line: 7,
  });
});

test("device class and route kind are coarse", () => {
  const iphone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  expect(deviceClass(iphone, { standalone: true, width: 390 })).toEqual({
    os: "ios",
    br: "safari",
    app: "pwa",
    vw: "s",
  });
  const android =
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
  expect(deviceClass(android, { standalone: false, width: 800 })).toEqual({
    os: "android",
    br: "chrome",
    app: "web",
    vw: "m",
  });
  const edge =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Edg/130.0";
  expect(deviceClass(edge, { standalone: false, width: 1400 }).br).toBe("edge");
  // An iPad says "Macintosh"; its touch points tell it apart.
  const ipad =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  expect(
    deviceClass(ipad, { standalone: false, width: 1024, touchMac: true }).os,
  ).toBe("ios");
  expect(deviceClass(ipad, { standalone: false, width: 1024 }).os).toBe(
    "desktop",
  );
  expect(routeKind("/")).toBe("home");
  expect(routeKind("/b/f94aedb83899")).toBe("room");
  expect(routeKind("/u/ana")).toBe("profile");
  expect(routeKind("/download")).toBe("other");
});

test("histogram quantiles interpolate inside the bucket and flag the overflow", () => {
  const bounds = RUM_VALUES.lcp;
  const counts = Array(16).fill(0);
  counts[bucketOf(bounds, 900)]++; // (750, 1000]
  counts[bucketOf(bounds, 950)]++;
  expect(bucketOf(bounds, 1000)).toBe(6);
  expect(bucketOf(bounds, 99_999)).toBe(15);
  expect(histQuantile(bounds, counts, 0.5)).toEqual({ v: 875, over: false });
  expect(histQuantile(bounds, counts, 1)).toEqual({ v: 1000, over: false });
  counts[15] = 10;
  expect(histQuantile(bounds, counts, 0.95)).toEqual({ v: 15000, over: true });
  expect(histQuantile(bounds, Array(16).fill(0), 0.5)).toBeNull();
});

function page(opts: {
  storage: Map<string, string>;
  now: () => number;
  random?: number;
  path?: string;
  heap?: number;
  hidden?: boolean;
  device?: RumDevice;
}) {
  const timers: { fn: () => void; at: number }[] = [];
  const posts: RumReportBody[] = [],
    beacons: RumReportBody[] = [];
  let postOk = true,
    calls = 0,
    hold: Promise<void> | undefined;
  const rum = createRum({
    now: opts.now,
    // The first draw is the page's own id (unique), the second its sampling.
    random: () => (calls++ === 0 ? Math.random() : (opts.random ?? 0.5)),
    clock: {
      schedule: (fn, ms) => timers.push({ fn, at: opts.now() + ms }),
      cancel: () => {},
    },
    storage: {
      getItem: (k) => opts.storage.get(k) ?? null,
      setItem: (k, v) => void opts.storage.set(k, v),
    },
    path: () => opts.path ?? "/b/room1",
    pageUrl: () => "https://chat.decocms.com/b/room1",
    device: () =>
      opts.device ?? { os: "desktop", br: "chrome", app: "web", vw: "l" },
    hidden: opts.hidden ?? false,
    heapMb: () => opts.heap,
    beacon: (b) => {
      // Each body must pass the server's schema.
      expect(
        RumReportBody.safeParse(JSON.parse(JSON.stringify(b))).success,
      ).toBe(true);
      beacons.push(structuredClone(b));
      return true;
    },
    post: async (b) => {
      expect(RumReportBody.safeParse(b).success).toBe(true);
      posts.push(structuredClone(b));
      await hold;
      return postOk;
    },
  });
  /** Fires the timers due by `until` (the others stay). */
  const run = async (until: number) => {
    const due = timers.filter((t) => t.at <= until);
    for (const t of due) timers.splice(timers.indexOf(t), 1);
    for (const t of due) t.fn();
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    rum,
    posts,
    beacons,
    run,
    failPosts: () => (postOk = false),
    /** POSTs wait until the returned function is called. */
    holdPosts: () => {
      let release!: () => void;
      hold = new Promise((r) => (release = r));
      return release;
    },
  };
}

test("a page that died visible is reported once, at another page's heartbeat; a hidden or live one is not", async () => {
  let now = 1_000_000;
  const storage = new Map<string, string>();
  const a = page({ storage, now: () => now, heap: 812.4 });
  a.rum.beat();
  // Another tab, hidden (clean): never an unclean exit.
  const b = page({ storage, now: () => now, path: "/" });
  b.rum.hide();
  // A tab that starts in the background writes a clean marker.
  const bg = page({ storage, now: () => now, hidden: true });
  expect(bg.rum).toBeDefined();
  now += DEAD_MS + 1;
  const c = page({ storage, now: () => now });
  // Not at its start: after a machine wakes, the live pages may not have beaten yet.
  await c.run(now + START_MS);
  expect(c.posts[0]!.unclean).toBeUndefined();
  // a stopped beating while visible: a crash. c finds it at its heartbeat.
  now += BEAT_MS;
  c.rum.beat();
  await c.run(now + SOON_MS);
  expect(c.posts[1]!.unclean).toEqual([
    { route: "room", heap: 812, dev: c.posts[1]!.dev },
  ]);
  // Nobody reports it again.
  const d = page({ storage, now: () => now });
  now += BEAT_MS;
  c.rum.beat();
  d.rum.beat();
  await d.run(now + START_MS);
  expect(d.posts[0]!.unclean).toBeUndefined();
  // c and d beat; both are alive, so neither is unclean for the other.
  expect(Object.keys(JSON.parse(storage.get(RUM_KEY)!))).toHaveLength(2);
});

test("after a machine sleep, a page does not call the other sleeping pages dead", async () => {
  let now = 0;
  const storage = new Map<string, string>();
  const a = page({ storage, now: () => now });
  const b = page({ storage, now: () => now });
  now += BEAT_MS;
  a.rum.beat();
  b.rum.beat();
  // The lid closes for an hour: no heartbeat, no visibilitychange.
  now += 3_600_000;
  a.rum.beat(); // a's own last beat is an hour old: it slept, b too.
  now += BEAT_MS;
  b.rum.beat();
  a.rum.beat();
  await a.run(now + START_MS);
  await b.run(now + START_MS);
  expect([...a.posts, ...b.posts].some((p) => p.unclean)).toBe(false);
});

test("a marker from an unknown build cannot break the report", async () => {
  let now = 5_000_000;
  const storage = new Map([
    [
      RUM_KEY,
      JSON.stringify({
        x: {
          at: 1,
          route: "settings",
          heap: -4,
          clean: false,
          dev: { os: "future", br: "chrome", app: "pwa", vw: "l" },
        },
        y: "junk",
      }),
    ],
  ]);
  const p = page({ storage, now: () => now });
  now += BEAT_MS;
  p.rum.beat();
  await p.run(now + SOON_MS);
  expect(p.posts[0]!.unclean).toEqual([{ route: "other" }]);
  storage.set(RUM_KEY, "{not json");
  expect(() => page({ storage, now: () => now })).not.toThrow();
});

test("errors are deduplicated, normalized, sent soon, and counted once", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  await p.run(START_MS);
  expect(p.posts[0]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    start: true,
    sampled: false,
  });
  for (let i = 0; i < 3; i++)
    p.rum.error(
      "error",
      "boom for ana@example.com",
      "https://chat.decocms.com/assets/index-B3x9_kQa.js",
      10,
    );
  p.rum.error(
    "error",
    "ResizeObserver loop completed with undelivered notifications.",
    "",
    0,
  );
  p.rum.error("error", "injected", "chrome-extension://abc/x.js", 1);
  now = 1;
  await p.run(1 + SOON_MS);
  expect(p.posts[1]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    errors: [
      {
        kind: "error",
        msg: "boom for <email>",
        src: "index.js",
        line: 10,
        n: 3,
      },
    ],
  });
  // Sent: a hide with nothing new sends nothing.
  p.rum.hide();
  expect(p.beacons).toHaveLength(0);
});

test("a hide while a POST is in flight does not send the same things again; a failed POST puts them back", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  p.rum.error("error", "boom", "a.js", 1);
  p.rum.longTask(100);
  const release = p.holdPosts();
  await p.run(START_MS);
  expect(p.posts).toHaveLength(1);
  p.rum.longTask(50);
  p.rum.hide();
  // Only what came after the POST left.
  expect(p.beacons).toEqual([
    {
      dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
      lt: { n: 1, ms: 50 },
    },
  ]);
  release();
  await Promise.resolve();
  await Promise.resolve();

  const q = page({ storage: new Map(), now: () => now });
  q.failPosts();
  q.rum.longTask(100);
  await q.run(START_MS);
  q.rum.hide();
  expect(q.beacons[0]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    start: true,
    sampled: false,
    lt: { n: 1, ms: 100 },
  });
});

test("room boot at the initial POST keeps the usual delivery", async () => {
  let now = 0;
  const before = page({ storage: new Map(), now: () => now });
  const during = page({ storage: new Map(), now: () => now });
  const release = during.holdPosts();
  before.rum.value("boot_room", START_MS - 1);
  now = START_MS;
  await before.run(now);
  await during.run(now);
  expect(before.posts[0]?.values?.boot_room).toBe(START_MS - 1);
  expect(during.posts[0]?.values?.boot_room).toBeUndefined();
  now += 1000;
  const bootMs = now;
  during.rum.value("boot_room", bootMs);
  now += SOON_MS;
  await during.run(now);
  expect(during.posts).toHaveLength(1);
  release();
  await during.run(now);
  const next = now + SOON_MS;
  await during.run(next - 1);
  expect(during.posts).toHaveLength(1);
  now = next;
  await during.run(now);
  await before.run(now);
  expect(before.posts).toHaveLength(1);
  expect(during.posts[1]?.values?.boot_room).toBe(bootMs);
  expect(during.posts[1]?.start).toBeUndefined();
});

test("a late room boot joins one follow-up POST on a visible page", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  now = START_MS;
  await p.run(now);
  expect(p.posts[0]?.start).toBe(true);
  expect(p.posts[0]?.values?.boot_room).toBeUndefined();
  now += 1000;
  const bootMs = now;
  p.rum.value("boot_room", NaN);
  p.rum.value("boot_room", 600_001);
  p.rum.value("boot_room", bootMs);
  p.rum.value("boot_room", bootMs + 1);
  now += 1000;
  p.rum.error("error", "boom", "a.js", 1);
  await p.run(bootMs + SOON_MS - 1);
  expect(p.posts).toHaveLength(1);
  now = bootMs + SOON_MS;
  await p.run(now);
  expect(p.posts).toHaveLength(2);
  expect(p.posts[1]?.values?.boot_room).toBe(bootMs);
  expect(p.posts[1]?.start).toBeUndefined();
  expect(p.posts[1]?.errors).toHaveLength(1);
  p.rum.hide();
  expect(p.beacons).toHaveLength(0);
});

test("a hide delivers the late boot before its follow-up timer", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  now = START_MS;
  await p.run(now);
  now += 1000;
  p.rum.value("boot_room", now);
  p.rum.hide();
  expect(p.beacons[0]?.values?.boot_room).toBe(now);
  expect(p.beacons[0]?.start).toBeUndefined();
  now += SOON_MS;
  await p.run(now);
  expect(p.posts).toHaveLength(1);
  expect(p.beacons).toHaveLength(1);
});

test("a failed late boot POST waits for the next report trigger", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  now = START_MS;
  await p.run(now);
  now += 1000;
  const bootMs = now;
  p.rum.value("boot_room", bootMs);
  p.failPosts();
  now += SOON_MS;
  await p.run(now);
  expect(p.posts[1]?.values?.boot_room).toBe(bootMs);
  now += SOON_MS;
  await p.run(now);
  expect(p.posts).toHaveLength(2);
  p.rum.hide();
  expect(p.beacons[0]?.values?.boot_room).toBe(bootMs);
  expect(p.beacons[0]?.start).toBeUndefined();
});

test("values go once, long tasks as what is new; heap waits for pagehide or 5 minutes", async () => {
  let now = 0;
  const p = page({
    storage: new Map(),
    now: () => now,
    random: 0.1,
    heap: 100,
  });
  expect(p.rum.sampled).toBe(true);
  p.failPosts();
  await p.run(START_MS);
  p.rum.value("boot_app", 812.6);
  p.rum.value("boot_app", 5000);
  p.rum.longTask(120);
  p.rum.longTask(80);
  p.rum.beat();
  p.rum.hide();
  expect(p.beacons[0]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    start: true,
    sampled: true,
    values: { boot_app: 813 },
    lt: { n: 2, ms: 200 },
  });
  p.rum.show();
  p.rum.longTask(60);
  p.rum.value("lcp", 1200);
  p.rum.hide(true);
  expect(p.beacons[1]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    values: { lcp: 1200, heap_p95: 100, heap_max: 100 },
    lt: { n: 1, ms: 60 },
  });
});

function tracker(skipFirst = true) {
  let now = 1000;
  const paints: (() => void)[] = [];
  const measured: unknown[][] = [],
    synced: unknown[][] = [];
  let started = 0;
  const t = createNavTracker({
    skipFirst,
    now: () => now,
    afterPaint: (fn) => paints.push(fn),
    started: () => started++,
    measured: (...a) => measured.push(a),
    synced: (...a) => synced.push(a),
  });
  return {
    t,
    measured,
    synced,
    started: () => started,
    at: (ms: number) => (now = ms),
    paint: () => paints.splice(0).forEach((fn) => fn()),
  };
}
const DM = "dm0123456789abcdef0123";

test("navigation: from the input to the paint of the new room's messages, by kind and source", () => {
  const x = tracker();
  // The page's first chat is boot_room's, not a switch.
  x.t.rendered("r1", "main", 20, true);
  expect(x.started()).toBe(0);
  // A click, then the room opens from IndexedDB (read 12 ms, drawn), its list renders empty, then with messages.
  x.t.intent(2000);
  x.at(2010);
  x.t.opened("r2", false);
  x.t.rendered("r2", "main", 0, true);
  x.t.read("r2", 12, true);
  // Its messages are there at 2030 (the pre-effect), drawn at 2040, on screen at 2060: render 30 ms.
  x.at(2030);
  x.t.data("r2", "main", true);
  x.at(2040);
  x.t.rendered("r2", "main", 20, true);
  x.at(2060);
  x.paint();
  expect(x.measured).toEqual([
    ["room", "idb_full", 60, { idb: 12, render: 30, rows: 20 }],
  ]);
  // The server's first answer adds nothing: the replica was fresh.
  x.t.answered("r2", 0);
  expect(x.synced).toEqual([["room", true]]);
  // A thread of the open room that is not saved whole: it waits for the server.
  x.t.intent(3000);
  x.at(3005);
  x.t.rendered("r2", "t7", 0, true);
  x.at(3290);
  x.t.data("r2", "t7", true);
  x.at(3300);
  x.t.rendered("r2", "t7", 20, true);
  x.at(3320);
  x.paint();
  expect(x.measured[1]).toEqual([
    "thread",
    "idb_partial_plus_network",
    320,
    { render: 30, rows: 20 },
  ]);
  // A DM with nothing local: no input in NAV_INTENT_MS, so it starts at the switch.
  x.at(20_000);
  x.t.opened(DM, false);
  x.t.rendered(DM, "main", 0, true);
  x.t.answered(DM, null);
  x.at(20_380);
  x.t.data(DM, "main", true);
  x.at(20_400);
  x.t.rendered(DM, "main", 5, true);
  x.at(20_410);
  x.paint();
  expect(x.measured[2]).toEqual([
    "dm",
    "network_only",
    410,
    { render: 30, rows: 5 },
  ]);
  expect(x.synced).toHaveLength(1);
  expect(x.started()).toBe(3);
});

test("navigation: another switch or a hidden page before the paint drops it; a re-mount is no switch", () => {
  const x = tracker();
  x.t.rendered("r1", "main", 20, true);
  x.t.rendered("r2", "main", 20, true);
  // Before r2 paints, r3 starts: r2 is no measure.
  x.t.rendered("r3", "main", 20, true);
  x.paint();
  expect(x.measured).toHaveLength(1);
  expect(x.measured[0]![0]).toBe("room");
  x.t.rendered("r4", "main", 20, true);
  x.t.hidden();
  x.paint();
  expect(x.measured).toHaveLength(1);
  // The chat leaves and comes back (a layout change), its room not opened again: no switch. A late `gone` of an
  // older chat changes nothing.
  x.t.gone("r4", "main");
  x.t.gone("r1", "main");
  x.t.rendered("r4", "main", 20, true);
  x.paint();
  expect(x.measured).toHaveLength(1);
  expect(x.started()).toBe(3);
  // Home, then the same room again: the session opens it again, so it is a switch.
  x.t.gone("r4", "main");
  x.t.opened("r4", false);
  x.t.rendered("r4", "main", 20, true);
  x.paint();
  expect(x.measured).toHaveLength(2);
});

test("navigation: from Home the first chat is a switch; one input starts one switch; empty views are dropped", () => {
  const x = tracker(false);
  x.t.intent(900);
  x.at(1000);
  x.t.rendered("r1", "main", 20, true);
  x.at(1100);
  x.paint();
  expect(x.measured).toEqual([
    ["room", "idb_full", 200, { render: 100, rows: 20 }],
  ]);
  // A second switch with no new input starts at the switch, not at the old click.
  x.at(1500);
  x.t.rendered("r1", "t2", 20, true);
  x.at(1520);
  x.paint();
  expect(x.measured[1]).toEqual([
    "thread",
    "idb_full",
    20,
    { render: 20, rows: 20 },
  ]);
  // An empty DM after the server's answer: nothing to paint, no 30 s switch when the first message comes.
  x.t.opened(DM, false);
  x.t.rendered(DM, "main", 0, false);
  x.t.answered(DM, null);
  x.t.rendered(DM, "main", 0, true);
  x.at(9000);
  x.t.rendered(DM, "main", 20, true);
  x.paint();
  expect(x.measured).toHaveLength(2);
  // A new thread the person types in before it has messages.
  x.t.rendered(DM, "t9", 0, true);
  x.t.typing();
  x.t.rendered(DM, "t9", 20, true);
  x.paint();
  expect(x.measured).toHaveLength(2);
});

test("navigation: the source is taken when the messages render, not after the paint", () => {
  const x = tracker();
  x.t.rendered("r1", "main", 20, true);
  x.t.opened("r2", false);
  x.t.read("r2", 5, true);
  x.t.rendered("r2", "main", 0, false);
  x.t.rendered("r2", "main", 20, false);
  // The server answers between the render and the paint.
  x.t.answered("r2", 3);
  x.paint();
  expect(x.measured[0]![1]).toBe("idb_full");
  expect(x.synced).toEqual([["room", false]]);
});

test("render: data ready (before the DOM changes) → paint, apart from the wait for the data", () => {
  const x = tracker();
  x.t.rendered("r1", "main", 20, true);
  // A click at 1000; the room's messages are in memory, ready at 1100 (the pre-effect runs before the switch's
  // render), drawn at 1180, on screen at 1200: 200 ms switch, 100 ms render.
  x.t.intent(1000);
  x.at(1100);
  x.t.data("r2", "main", true);
  x.at(1180);
  x.t.rendered("r2", "main", 40, true);
  x.at(1200);
  x.paint();
  expect(x.measured).toEqual([
    ["room", "idb_full", 200, { render: 100, rows: 40 }],
  ]);
  // Room → Home (the chat goes) → the same room: its data is marked again, not taken from the first visit.
  x.t.gone("r2", "main");
  x.at(3000);
  x.t.opened("r2", true);
  x.t.intent(3000);
  x.at(3010);
  x.t.data("r2", "main", true);
  x.at(3040);
  x.t.rendered("r2", "main", 40, true);
  x.at(3050);
  x.paint();
  expect(x.measured[1]![2]).toBe(50);
  expect(x.measured[1]![3]).toEqual({ render: 40, rows: 40 });
  x.measured.splice(1);
  // Data marked long before (the view kept it): render starts no earlier than the switch.
  x.at(5000);
  x.t.data("r3", "main", true);
  x.at(9000);
  x.t.rendered("r3", "main", 10, true);
  x.at(9050);
  x.paint();
  expect(x.measured[1]![3]).toEqual({ render: 50, rows: 10 });
});

test("typing: every keystroke before a frame is measured; frames from the keystroke while typing and visible", () => {
  let now = 0,
    visible = true;
  const frames: ((at: number) => void)[] = [],
    paints: (() => void)[] = [],
    lat: number[] = [],
    took: number[] = [];
  const m = createTypingMeter({
    now: () => now,
    frame: (fn) => frames.push(fn),
    afterPaint: (fn) => paints.push(fn),
    visible: () => visible,
    keystroke: (ms) => lat.push(ms),
    frameTook: (ms) => took.push(ms),
  });
  const frame = (at: number) => {
    now = at;
    frames.splice(0).forEach((fn) => fn(at));
  };
  m.input(0);
  now = 5;
  // A second keystroke before the frame (a long task): both are measured, in one callback.
  m.input(5);
  expect(paints).toHaveLength(1);
  frame(16);
  frame(33);
  frame(100); // a janky frame (67 ms)
  now = 120;
  paints.splice(0).forEach((fn) => fn());
  expect(lat).toEqual([120, 115]);
  // The first frame counts from the keystroke.
  expect(took).toEqual([16, 17, 67]);
  // The typing stopped: the loop ends after BURST_MS.
  frame(5 + BURST_MS + 1);
  expect(frames).toHaveLength(0);
  // A hide drops the keystroke being measured and stops the loop; a stale frame callback counts nothing.
  m.input(now);
  m.hidden();
  visible = false;
  now += 3000;
  visible = true;
  paints.splice(0).forEach((fn) => fn());
  frame(now + 1);
  expect(lat).toHaveLength(2);
  expect(took).toHaveLength(3);
  // Hidden: no measure.
  visible = false;
  m.input(now);
  expect(frames).toHaveLength(0);
  expect(paints).toHaveLength(0);
});

test("coverage: the share of your rooms and DMs saved in IndexedDB", () => {
  expect(coverage(["r1", "r2", DM], new Set(["r1", DM, "old"]))).toEqual({
    room: 50,
    dm: 100,
  });
  expect(coverage([], new Set())).toEqual({ room: undefined, dm: undefined });
});

test("typing histograms ride the reports with a hide, once", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  await p.run(START_MS);
  p.rum.keystroke(12);
  p.rum.keystroke(40);
  p.rum.frame(16);
  p.rum.frame(70);
  p.rum.frame(-1);
  p.rum.frame(5_000); // not a frame of typing (over 1 s)
  // Typing alone waits for a hide.
  const posted = p.posts.length;
  await p.rum.flush();
  expect(p.posts).toHaveLength(posted);
  p.rum.hide();
  const lat = new Array(16).fill(0);
  lat[1] = 1; // 12 ms: ≤ 16
  lat[4] = 1; // 40 ms: ≤ 50
  expect(p.beacons[0]!.typing?.lat).toEqual({ b: lat, sum: 52 });
  expect(p.beacons[0]!.typing?.frame?.sum).toBe(86);
  expect(p.beacons[0]!.typing?.frame?.b.reduce((t, c) => t + c, 0)).toBe(2);
  expect(p.beacons[0]!.typing?.slow).toBe(70);
  p.rum.show();
  p.rum.hide();
  expect(p.beacons).toHaveLength(1);
});

test("navigations, syncs and counters ride the reports; absurd times are dropped", async () => {
  let now = 0;
  const p = page({ storage: new Map(), now: () => now });
  await p.run(START_MS);
  p.rum.navStarted();
  p.rum.navStarted();
  p.rum.input();
  p.rum.navMeasured("room", "idb_full", 42.4, {
    idb: 3.2,
    render: 10.2,
    rows: 20,
  });
  p.rum.navMeasured("room", "network_only", 40_000);
  p.rum.synced("dm", false);
  p.rum.hide();
  expect(p.beacons[0]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    navs: [
      { kind: "room", src: "idb_full", ms: 42, idb: 3, render: 10, rows: 20 },
    ],
    syncs: [{ kind: "dm", fresh: false }],
    counts: { navs: 2, inputs: 1 },
  });
  // Counters alone wait for a hide.
  p.rum.show();
  p.rum.input();
  await p.rum.flush();
  expect(p.posts).toHaveLength(1);
  p.rum.hide();
  expect(p.beacons[1]).toEqual({
    dev: { os: "desktop", br: "chrome", app: "web", vw: "l" },
    counts: { inputs: 1 },
  });
});

/** A D1 stand-in over bun:sqlite: prepare/bind/run/all/first/batch. */
function d1() {
  const db = new Database(":memory:");
  const prepare = (query: string) => {
    const stmt = (args: unknown[]) => ({
      run: async () => db.query(query).run(...(args as never[])),
      all: async <T>() => ({
        results: db.query(query).all(...(args as never[])) as T[],
      }),
      first: async <T>() => db.query(query).get(...(args as never[])) as T,
    });
    return { ...stmt([]), bind: (...args: unknown[]) => stmt(args) };
  };
  const DB = {
    prepare,
    batch: async (stmts: { run(): Promise<unknown> }[]) => {
      db.exec("BEGIN");
      for (const s of stmts) await s.run();
      db.exec("COMMIT");
      return [];
    },
  } as unknown as D1Database;
  for (const s of RUM_SCHEMA) db.exec(s);
  return { db, env: { DB } };
}

test.each(["web", "pwa"] as const)(
  "the rollup attributes an unclean signal to its %s origin, with legacy origins unknown",
  async (originApp) => {
    const { db, env } = d1();
    const storage = new Map<string, string>();
    let now = 1_000_000;
    const origin = {
      os: "desktop",
      br: "chrome",
      app: originApp,
      vw: "l",
    } as const;
    const observer = {
      ...origin,
      app: originApp === "web" ? "pwa" : "web",
    } as const;
    storage.set(
      RUM_KEY,
      JSON.stringify({ legacy: { at: now, route: "home", clean: false } }),
    );
    page({ storage, now: () => now, device: origin });
    now += DEAD_MS + 1;
    const p = page({ storage, now: () => now, device: observer });
    now += BEAT_MS;
    p.rum.beat();
    await p.rum.flush();

    const report = RumReportBody.parse(p.posts[0]);
    expect(report.dev).toEqual(observer);
    expect(report.unclean).toEqual([
      { route: "home" },
      { route: "room", dev: origin },
    ]);
    await recordRum(env, report, now);
    expect(
      db.query("SELECT metric, dev, n FROM rum_rollup ORDER BY metric").all(),
    ).toEqual([
      { metric: "session", dev: `desktop/chrome/${observer.app}/l`, n: 1 },
      { metric: "unclean:home", dev: "unknown", n: 1 },
      { metric: "unclean:room", dev: `desktop/chrome/${origin.app}/l`, n: 1 },
    ]);
    const line = await rumLine(env, now + 3_600_000);
    expect(line).toContain("saídas sujas (crash, OOM, kill): **2000.0/1k**");
    expect(line).not.toContain("`unknown`");
  },
);

test("the RUM report counts 24 complete UTC hours of receipt", async () => {
  const { db, env } = d1();
  const hour = 3_600_000;
  const end = Date.UTC(2026, 11, 12, 12);
  const from = end - 24 * hour;
  const dev = { os: "ios", br: "safari", app: "pwa", vw: "s" } as const;
  const excluded = { os: "android", br: "chrome", app: "web", vw: "s" } as const;
  const error = {
    kind: "error",
    msg: "sample error",
    src: "app.js",
    line: 1,
  } as const;
  await recordRum(env, { dev: excluded, start: true }, from - 1);
  await recordRum(env, { dev, start: true, sampled: true }, from);
  await recordRum(
    env,
    { dev, start: true, errors: [{ ...error, n: 2 }] },
    end - 1,
  );
  await recordRum(
    env,
    { dev: excluded, start: true, errors: [{ ...error, n: 3 }] },
    end,
  );

  const line = await rumLine(env, end + hour / 2);
  expect(line).toContain("24 horas UTC completas de recepção");
  expect(line).toContain("**2** sessões (1 com Web Vitals)");
  expect(line).toContain("Erros JS: **1000.0/1k sessões** (2)");
  expect(line).toContain("`ios/safari/pwa/s` 2 sessões");
  expect(line).not.toContain("`android/chrome/web/s`");
  expect(line).toContain("Erros vistos nas últimas 24h (total desde a 1ª vez)");
  expect(line).toContain("`sample error` app.js:1 ×5");
  db.close();
});

test("the server rolls reports up by hour, metric and device class, and caps new error fingerprints", async () => {
  const { db, env } = d1();
  const now = Date.UTC(2026, 11, 10, 12, 30);
  const dev = { os: "ios", br: "safari", app: "pwa", vw: "s" } as const;
  await recordRum(
    env,
    { dev, start: true, sampled: true, values: { lcp: 900, heap_p95: 120 } },
    now,
  );
  await recordRum(
    env,
    { dev, start: true, values: { lcp: 2600 } },
    now + 60_000,
  );
  await recordRum(
    env,
    {
      dev,
      errors: [
        {
          kind: "error",
          msg: "boom ana@example.com",
          src: "https://chat.decocms.com/assets/index-B3x9_kQa.js",
          line: 3,
          n: 2,
        },
      ],
      unclean: [{ route: "room", heap: 1800 }, { route: "home" }],
      lt: { n: 3, ms: 400 },
    },
    now + 120_000,
  );
  await recordRum(
    env,
    {
      dev,
      errors: [
        {
          kind: "error",
          msg: "boom ana@example.com",
          src: "index.js",
          line: 3,
          n: 1,
        },
      ],
    },
    now + 180_000,
  );
  const rows = db
    .query("SELECT metric, n, sum FROM rum_rollup ORDER BY metric")
    .all();
  expect(rows).toEqual([
    { metric: "error", n: 3, sum: 0 },
    { metric: "heap_p95", n: 1, sum: 120 },
    { metric: "lcp", n: 2, sum: 3500 },
    { metric: "longtask", n: 3, sum: 400 },
    { metric: "session", n: 2, sum: 0 },
    { metric: "unclean:home", n: 1, sum: 0 },
    { metric: "unclean:room", n: 1, sum: 1800 },
    { metric: "vitals", n: 1, sum: 0 },
  ]);
  expect(
    db
      .query(
        "SELECT count(DISTINCT hour) AS h, count(DISTINCT dev) AS d FROM rum_rollup",
      )
      .get(),
  ).toEqual({ h: 1, d: 2 });
  // The server normalizes again: a report can come from anything.
  expect(
    db.query("SELECT msg, src, n, first_seen, last_seen FROM rum_errors").all(),
  ).toEqual([
    {
      msg: "boom <email>",
      src: "index.js",
      n: 3,
      first_seen: now + 120_000,
      last_seen: now + 180_000,
    },
  ]);
  // Past the day's cap a new fingerprint only counts in the rollup.
  for (let i = 0; i < RUM_NEW_ERRORS_PER_DAY + 5; i++)
    await recordRum(
      env,
      {
        dev,
        errors: [{ kind: "rejection", msg: "e", src: "a.js", line: i, n: 1 }],
      },
      now,
    );
  expect(db.query("SELECT count(*) AS n FROM rum_errors").get()).toEqual({
    n: RUM_NEW_ERRORS_PER_DAY,
  });
  expect(
    db.query("SELECT n FROM rum_rollup WHERE metric = 'error'").get(),
  ).toEqual({ n: 3 + RUM_NEW_ERRORS_PER_DAY + 5 });

  const line = await rumLine(env, now + 3_600_000);
  expect(line).toContain("**2** sessões (1 com Web Vitals)");
  expect(line).toContain(
    "saídas sujas (crash, OOM, kill): **1000.0/1k** (home 1, room 1)",
  );
  expect(line).toContain("`ios/safari/pwa/s` 2 sessões");
  expect(line).toContain("LCP p75 3000 ms");

  await pruneRum(env, now + 31 * 86_400_000);
  expect(db.query("SELECT count(*) AS n FROM rum_rollup").get()).toEqual({
    n: 0,
  });
  expect(db.query("SELECT count(*) AS n FROM rum_errors").get()).toEqual({
    n: 0,
  });
});

test("the server rolls navigations up by kind and source, with the IndexedDB read, syncs, coverage and counters", async () => {
  const { db, env } = d1();
  const now = Date.UTC(2026, 11, 10, 12, 30);
  const dev = { os: "android", br: "chrome", app: "pwa", vw: "s" } as const;
  await recordRum(
    env,
    {
      dev,
      start: true,
      values: { cov_room: 80, cov_dm: 50 },
      navs: [
        { kind: "room", src: "idb_full", ms: 40, idb: 8, render: 20, rows: 30 },
        {
          kind: "room",
          src: "idb_full",
          ms: 90,
          idb: 20,
          render: 60,
          rows: 45,
        },
        { kind: "thread", src: "idb_partial_plus_network", ms: 600 },
        { kind: "dm", src: "network_only", ms: 1200 },
      ],
      syncs: [
        { kind: "room", fresh: true },
        { kind: "room", fresh: false },
        { kind: "dm", fresh: true },
      ],
      counts: { navs: 5, inputs: 70 },
      typing: {
        lat: { b: [0, 8, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], sum: 180 },
        frame: {
          b: [0, 0, 90, 0, 0, 0, 0, 0, 5, 5, 0, 0, 0, 0, 0, 0],
          sum: 2_400,
        },
        slow: 720,
      },
    },
    now,
  );
  expect(
    db
      .query(
        "SELECT metric, n, sum, b2, b4 FROM rum_rollup WHERE metric LIKE 'nav:%' OR metric = 'navs' OR metric LIKE 'sync%' OR metric IN ('idb_read', 'inputs') ORDER BY metric",
      )
      .all(),
  ).toEqual([
    { metric: "idb_read", n: 2, sum: 28, b2: 0, b4: 0 },
    { metric: "inputs", n: 70, sum: 0, b2: 0, b4: 0 },
    { metric: "nav:dm:network_only", n: 1, sum: 1200, b2: 0, b4: 0 },
    { metric: "nav:room:idb_full", n: 2, sum: 130, b2: 1, b4: 1 },
    {
      metric: "nav:thread:idb_partial_plus_network",
      n: 1,
      sum: 600,
      b2: 0,
      b4: 0,
    },
    { metric: "navs", n: 5, sum: 0, b2: 0, b4: 0 },
    { metric: "sync:dm", n: 1, sum: 1, b2: 0, b4: 0 },
    { metric: "sync:room", n: 2, sum: 1, b2: 0, b4: 0 },
  ]);
  const line = await rumLine(env, now + 3_600_000);
  expect(line).toContain(
    "Trocas de sala/thread/DM (intenção → mensagens pintadas): **5** (5.0 por sessão, 4 medidas) · entradas (toques, cliques, teclas) 70 (70.0 por sessão)",
  );
  expect(line).toContain("room/idb_full 50 ms / 100 ms (2)");
  expect(line).toContain("dm/network_only");
  // Rooms and DMs only (threads are always local): 2 of 3.
  expect(line).toContain(
    "Salas e DMs servidas do IndexedDB (ou da memória) sem esperar o servidor: **67%** de 3",
  );
  expect(line).toContain(
    "IndexedDB em dia na abertura (o servidor não trouxe mensagem nova): **67%** (sala 50% de 2, DM 100% de 1)",
  );
  expect(line).toContain("salas p50 80%");
  expect(line).toContain("troca p50 / p95");
  expect(line).toContain(
    "Render (mensagens prontas → pintadas; o resto da troca é espera pelos dados) p50 / p95: **",
  );
  expect(line).toContain("(room ");
  expect(line).toContain("mensagens desenhadas por troca p50 / p95 30 / ");
  expect(line).toContain("(10 teclas)");
  // 720 ms of 2.4 s in frames over 50 ms (10 of 100 frames); 100 frames in 2.4 s.
  expect(line).toContain(
    "tempo em quadros > 50 ms ao digitar: **30%** (10 de 100 quadros) · 42 fps efetivos",
  );
  expect(line).toContain("tempo em quadros lentos ao digitar 30%");
  expect(
    db
      .query(
        "SELECT metric, n, sum FROM rum_rollup WHERE metric LIKE 'type%' OR metric LIKE 'render%' OR metric LIKE 'nav_rows%' ORDER BY metric",
      )
      .all(),
  ).toEqual([
    { metric: "nav_rows:room", n: 2, sum: 75 },
    { metric: "render:room", n: 2, sum: 80 },
    { metric: "type_jank", n: 100, sum: 2400 },
    { metric: "type_lat", n: 10, sum: 180 },
    { metric: "type_slow", n: 0, sum: 720 },
  ]);
});

function largeReport(): RumReportBody {
  return {
    dev: { os: "android", br: "samsung", app: "web", vw: "m" },
    start: true,
    sampled: true,
    values: {
      lcp: 599_999.5,
      inp: 599_999.5,
      cls: 99_999.5,
      boot_app: 599_999.5,
      boot_room: 599_999.5,
      heap_p95: 65_535.5,
      heap_max: 65_535.5,
      cov_room: 99.5,
      cov_dm: 99.5,
    },
    lt: { n: 100_000, ms: 86_400_000 },
    errors: Array.from({ length: RUM_REPORT_ERRORS }, (_, i) => ({
      kind: "rejection" as const,
      msg: "é".repeat(RUM_MSG_MAX),
      src: "x".repeat(80),
      line: 10_000_000 - i,
      n: 10_000,
    })),
    unclean: Array.from({ length: RUM_REPORT_UNCLEAN }, () => ({
      route: "profile" as const,
      heap: 65_536,
      dev: { os: "android", br: "samsung", app: "web", vw: "m" },
    })),
    navs: Array.from({ length: RUM_REPORT_NAVS }, () => ({
      kind: "thread" as const,
      src: "idb_partial_plus_network" as const,
      ms: 29_999.5,
      idb: 29_999.5,
      render: 29_999.5,
      rows: 100_000,
    })),
    syncs: Array.from({ length: RUM_REPORT_NAVS }, () => ({
      kind: "room" as const,
      fresh: false,
    })),
    counts: { navs: 100_000, inputs: 1_000_000 },
    typing: {
      lat: { b: new Array(16).fill(1_000_000), sum: 86_400_000 },
      frame: { b: new Array(16).fill(1_000_000), sum: 86_400_000 },
      slow: 86_400_000,
    },
  };
}

test("the browser keeps unclean origins when the report fits", () => {
  const body = largeReport();
  const wire = JSON.stringify(fitRumReport(body));
  expect(new TextEncoder().encode(wire).byteLength).toBeLessThan(RUM_BODY_MAX);
  expect(RumReportBody.parse(JSON.parse(wire))).toEqual(body);
});

test("the browser drops only unclean origins when a multibyte report exceeds the body cap", () => {
  const body = largeReport();
  for (const error of body.errors!.slice(0, 12))
    error.msg = "界".repeat(RUM_MSG_MAX);
  const original = JSON.stringify(body);
  const utf8 = new TextEncoder();
  expect(original.length).toBeLessThan(RUM_BODY_MAX);
  expect(utf8.encode(original).byteLength).toBeGreaterThan(RUM_BODY_MAX);

  const wire = JSON.stringify(fitRumReport(body));
  expect(utf8.encode(wire).byteLength).toBeLessThanOrEqual(RUM_BODY_MAX);
  expect(RumReportBody.parse(JSON.parse(wire))).toEqual({
    ...body,
    unclean: Array.from({ length: RUM_REPORT_UNCLEAN }, () => ({
      route: "profile",
      heap: 65_536,
    })),
  });
  expect(JSON.stringify(body)).toBe(original);
});
