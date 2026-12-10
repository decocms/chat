// Browser RUM: the shared normalization and buckets (shared/rum.ts), the page's collector (web/features/rum/collector.ts)
// and the server rollup over an in-memory SQLite (src/rum.ts).
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  RUM_NEW_ERRORS_PER_DAY,
  RUM_VALUES,
  RumReportBody,
  bucketOf,
  deviceClass,
  errorSource,
  histQuantile,
  normalizeErrorMessage,
  routeKind,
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
    device: () => ({ os: "desktop", br: "chrome", app: "web", vw: "l" }),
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
  expect(c.posts[1]!.unclean).toEqual([{ route: "room", heap: 812 }]);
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
        x: { at: 1, route: "settings", heap: -4, clean: false },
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
  ).toEqual({ h: 1, d: 1 });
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
