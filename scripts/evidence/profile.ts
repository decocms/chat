// Throw-away: where the time goes on one build. Clean rounds give the times; traced rounds (with CPU samples) the causes.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type {
  Browser,
  BrowserContext,
  CDPSession,
  Page,
} from "@playwright/test";
import { launchBrowser, openContext, PROFILES, requireBuild } from "./driver";
import { NOW, type World } from "./seed";
import { ORIGIN, startServer } from "./server";

const { values } = parseArgs({
  options: {
    head: { type: "string" },
    base: { type: "string" },
    state: { type: "string" },
    out: { type: "string" },
    profile: { type: "string" },
  },
});
const build = resolve(values.head!),
  state = resolve(values.state!),
  out = resolve(values.out!),
  profile = PROFILES.find(({ name }) => name === values.profile)!;
requireBuild(build);
await mkdir(out, { recursive: true });
const world = JSON.parse(
  await readFile(join(state, "world.json"), "utf8"),
) as World;
const CPU = profile.phone ? 4 : 1;
const results: Record<string, unknown>[] = [];
const say = (row: Record<string, unknown>) => {
  results.push(row);
  console.log(JSON.stringify(row));
};
const CATEGORIES = [
  "-*",
  "toplevel",
  "v8",
  "loading",
  "blink.user_timing",
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.stack",
  "disabled-by-default-v8.compile",
  "disabled-by-default-v8.cpu_profiler",
];

const sides = [];
for (const [name, folder] of [
  ["base", resolve(values.base!)],
  ["head", build],
] as const) {
  requireBuild(folder);
  const server = await startServer({ build: folder, state });
  await server.clock(NOW);
  sides.push({ name, server, browser: await launchBrowser(server.port) });
}

/** What the person waits for: seen by each frame. */
function init({ offset }: { offset: number }) {
  const RealDate = Date;
  class RunDate extends RealDate {
    constructor(...args: [] | [number]) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static override now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = RunDate as DateConstructor;
  const seen: Record<string, number> = {},
    shown = (selector: string) =>
      [...document.querySelectorAll(selector)].some(
        (node) => node.getBoundingClientRect().height > 0,
      );
  const tasks: [number, number][] = [],
    events: [string, number, number, number][] = [];
  Object.assign(window, { __seen: seen, __tasks: tasks, __events: events });
  const look = () => {
    for (const [name, selector] of [
      ["any", "#app *"],
      ["roomLink", '[data-home-chat], [data-inbox-row], #app a[href*="/b/"]'],
      ["skeleton", "[data-room-skeleton]"],
      ["composer", "[data-composer] textarea"],
      ["message", "[data-chat-message]"],
    ] as const)
      if (!(name in seen) && shown(selector)) seen[name] = performance.now();
    // After a tap on a row: a frame with no home, no loading room and no message is a blank.
    if (
      seen.tap &&
      !shown(
        "[data-room-skeleton], [data-chat-message], [data-home-chat], [data-inbox-row], [data-composer]",
      )
    )
      seen.blank = (seen.blank ?? 0) + 1;
    if (!("message" in seen) && performance.now() < 30_000)
      requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  addEventListener("pointerdown", () => (seen.tap ??= performance.now()), {
    capture: true,
  });
  new PerformanceObserver((list) => {
    for (const one of list.getEntries())
      tasks.push([one.startTime, one.duration]);
  }).observe({ type: "longtask", buffered: true });
  new PerformanceObserver((list) => {
    for (const one of list.getEntries() as PerformanceEventTiming[])
      events.push([
        one.name,
        one.duration,
        one.processingEnd - one.processingStart,
        one.startTime,
      ]);
  }).observe({
    type: "event",
    buffered: true,
    durationThreshold: 16,
  } as PerformanceObserverInit);
  new PerformanceObserver((list) => {
    for (const one of list.getEntries()) seen.lcp = one.startTime;
  }).observe({ type: "largest-contentful-paint", buffered: true });
}

const KEYS = [
  "TaskDuration",
  "ScriptDuration",
  "LayoutDuration",
  "RecalcStyleDuration",
  "V8CompileDuration",
  "LayoutCount",
  "RecalcStyleCount",
  "Nodes",
] as const;
async function metrics(cdp: CDPSession) {
  const { metrics: list } = await cdp.send("Performance.getMetrics");
  const all = Object.fromEntries(list.map(({ name, value }) => [name, value]));
  return Object.fromEntries(
    KEYS.map((key) => [
      key,
      key.endsWith("Duration") ? (all[key] ?? 0) * 1000 : (all[key] ?? 0),
    ]),
  ) as Record<(typeof KEYS)[number], number>;
}
const less = (after: Record<string, number>, before: Record<string, number>) =>
  Object.fromEntries(
    Object.keys(after).map((key) => [
      key,
      Math.round((after[key]! - before[key]!) * 10) / 10,
    ]),
  );

async function newPage(context: BrowserContext, net: boolean) {
  const page = await context.newPage(),
    cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await cdp.send("Network.enable");
  await cdp.send("Network.setBlockedURLs", {
    urls: ["https://*", "http://localhost*"],
  });
  if (net)
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 165,
      downloadThroughput: (9e6 / 8) * 0.9,
      uploadThroughput: (1.5e6 / 8) * 0.9,
    });
  if (CPU > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  return { page, cdp };
}
async function context(browser: Browser) {
  const made = await openContext(browser, profile, "ana");
  // A route turns the HTTP cache off; the addresses of other places are blocked in `newPage`.
  await made.unrouteAll();
  made.setDefaultTimeout(60_000);
  await made.addInitScript(init, { offset: NOW - Date.now() });
  return made;
}

async function load(page: Page, cdp: CDPSession, path: string) {
  let bytes = 0,
    scripts = 0,
    requests = 0;
  const kind = new Map<string, string>(),
    encodings = new Set<string>();
  const onResponse = (e: {
    requestId: string;
    type: string;
    response: { url: string; headers: Record<string, string> };
  }) => {
    kind.set(e.requestId, e.response.url);
    if (e.response.url.endsWith(".js"))
      encodings.add(
        e.response.headers["content-encoding"] ??
          e.response.headers["Content-Encoding"] ??
          "none",
      );
  };
  const onEnd = (e: { requestId: string; encodedDataLength: number }) => {
    requests++;
    bytes += e.encodedDataLength;
    if (kind.get(e.requestId)?.endsWith(".js")) scripts += e.encodedDataLength;
  };
  cdp.on("Network.responseReceived", onResponse);
  cdp.on("Network.loadingFinished", onEnd);
  const before = await metrics(cdp);
  await page.goto(ORIGIN + path, { waitUntil: "commit" });
  const wanted = path === "/" ? "roomLink" : "message";
  await page
    .waitForFunction(
      (key) =>
        key in (window as unknown as { __seen: Record<string, number> }).__seen,
      wanted,
      { timeout: 20_000 },
    )
    .catch(async (error) => {
      console.log(
        "not seen",
        path,
        String(error).slice(0, 100),
        await page.evaluate(() =>
          document.querySelector("#app")?.innerHTML.slice(0, 1500),
        ),
      );
    });
  const atSeen = await metrics(cdp);
  await page.waitForTimeout(CPU > 1 ? 2500 : 1200);
  const inPage = await page.evaluate(() => {
    const own = window as unknown as {
      __seen: Record<string, number>;
      __tasks: [number, number][];
    };
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      fcp: Math.round(paint?.startTime ?? -1),
      ...Object.fromEntries(
        Object.entries(own.__seen).map(([k, v]) => [k, Math.round(v)]),
      ),
      blocked: Math.round(
        own.__tasks.reduce((sum, [, ms]) => sum + Math.max(0, ms - 50), 0),
      ),
      tasks: own.__tasks.map(([at, ms]) => [Math.round(at), Math.round(ms)]),
      rows: document.querySelectorAll("[data-chat-message]").length,
      elements: document.querySelectorAll("*").length,
    };
  });
  cdp.off("Network.responseReceived", onResponse);
  cdp.off("Network.loadingFinished", onEnd);
  return {
    ...inPage,
    kB: Math.round(bytes / 1000),
    scriptkB: Math.round(scripts / 1000),
    requests,
    encodings: [...encodings].join(),
    untilSeen: less(atSeen, before),
    all: less(await metrics(cdp), before),
  };
}

try {
  const pages = { home: "/", room: `/b/${world.site}` };
  for (let round = -1; round < 7; round++)
    for (const [name, path] of Object.entries(profile.phone ? {} : pages))
      for (const { name: side, browser } of round % 2
        ? [...sides].reverse()
        : sides) {
        const one = await context(browser);
        for (const start of ["cold", "second"]) {
          const { page, cdp } = await newPage(one, false);
          const got = await load(page, cdp, path);
          if (round >= 0)
            say({ what: "start", side, name, start, round, ...got });
          await page.close();
        }
        await one.close();
      }
  if (profile.phone)
    for (let round = -1; round < 8; round++)
      // The first room opened from the phone's home: at once, and after the idle moment.
      for (const wait of [0, 4000])
        for (const { name: side, browser } of round % 2
          ? [...sides].reverse()
          : sides) {
          const one = await context(browser),
            { page } = await newPage(one, false);
          await page.goto(ORIGIN + "/", { waitUntil: "commit" });
          const row = page
            .locator(
              "main [data-inbox-row]:visible, [data-home-chat]:visible, main [data-room-id]:visible",
            )
            .first();
          const there = await row.waitFor({ timeout: 15_000 }).then(
            () => true,
            () => false,
          );
          if (!there) {
            console.log(
              "no row",
              page.url(),
              await page.evaluate(() => [
                innerWidth,
                document.body.innerText.slice(0, 600),
                [
                  ...new Set(
                    [...document.querySelectorAll("*")].flatMap((node) =>
                      node
                        .getAttributeNames()
                        .filter((n) => n.startsWith("data-")),
                    ),
                  ),
                ].join(" "),
              ]),
            );
            throw new Error("no row");
          }
          await page.waitForTimeout(wait);
          const seen = () =>
            page.evaluate(
              () =>
                (window as unknown as { __seen: Record<string, number> })
                  .__seen,
            );
          await row.tap();
          await page
            .waitForFunction(
              () =>
                "message" in
                (window as unknown as { __seen: Record<string, number> })
                  .__seen,
              undefined,
              { timeout: 15_000 },
            )
            .catch(() => console.log("open: no message", side, wait));
          const at = await seen();
          if (round >= 0)
            say({
              what: "open",
              side,
              name: `open-${wait}`,
              start: "cold",
              round,
              message: Math.round(at.message! - at.tap!),
              skeleton: Math.round((at.skeleton ?? NaN) - at.tap!),
              blank: at.blank ?? 0,
            });
          await one.close();
        }
} catch (error) {
  console.log(String(error));
  process.exitCode = 1;
} finally {
  await writeFile(
    join(out, `profile-${profile.name}.json`),
    JSON.stringify(results),
  );
  for (const { browser, server } of sides) {
    await browser.close();
    await server.stop();
  }
}
