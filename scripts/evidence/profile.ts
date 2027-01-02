// Throw-away: where the time goes on one build. Clean rounds give the times; traced rounds (with CPU samples) the causes.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { BrowserContext, CDPSession, Page } from "@playwright/test";
import { launchBrowser, openContext, PROFILES, requireBuild } from "./driver";
import { NOW, type World } from "./seed";
import { ORIGIN, startServer } from "./server";

const { values } = parseArgs({
  options: {
    head: { type: "string" },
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

const server = await startServer({ build, state }),
  browser = await launchBrowser(server.port);
await server.clock(NOW);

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
      ["roomLink", '[data-home-chat], [data-room-id], #app a[href*="/b/"]'],
      ["composer", "[data-composer] textarea"],
      ["message", "[data-chat-message]"],
    ] as const)
      if (!(name in seen) && shown(selector)) seen[name] = performance.now();
    if (!("message" in seen) && performance.now() < 30_000)
      requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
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
async function context() {
  const made = await openContext(browser, profile, "ana");
  made.setDefaultTimeout(60_000);
  await made.addInitScript(init, { offset: NOW - Date.now() });
  return made;
}
async function traced(page: Page, name: string, run: () => Promise<void>) {
  await browser.startTracing(page, { categories: CATEGORIES });
  await run();
  await writeFile(
    join(out, `trace-${profile.name}-${name}.json`),
    await browser.stopTracing(),
  );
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
  await page.waitForTimeout(CPU > 1 ? 5000 : 2500);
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
  // 1. Cold start (nothing cached) and the next start (HTTP cache, code cache, the saved account).
  const pages = { home: "/", room: `/b/${world.site}` };
  for (let round = -1; round < 6; round++)
    for (const net of [false, true])
      for (const [name, path] of Object.entries(pages)) {
        const one = await context();
        for (const start of ["cold", "warm", "warm2"] as const) {
          if (start === "warm2" && net) continue;
          const { page, cdp } = await newPage(one, net);
          const got = await load(page, cdp, path);
          if (round >= 0)
            say({ what: "start", name, start, net, round, ...got });
          await page.close();
        }
        await one.close();
      }
  for (const [name, path] of Object.entries(pages))
    for (let round = 0; round < 2; round++) {
      const one = await context();
      for (const start of ["cold", "warm", "warm2"] as const) {
        const { page, cdp } = await newPage(one, false);
        await traced(page, `start-${name}-${start}-${round}`, async () => {
          const got = await load(page, cdp, path);
          say({ what: "traced start", name, start, round, ...got });
        });
        await page.close();
      }
      await one.close();
    }

  // 2. Actions in an open page.
  const one = await context(),
    { page, cdp } = await newPage(one, false);
  await load(page, cdp, `/b/${world.site}`);
  /** From the press to the frame that shows it. */
  const go = (path: string, text: string) =>
    page.evaluate(
      ({ path, text }) =>
        new Promise<number>((done, fail) => {
          const link = document.createElement("a");
          link.href = path;
          link.dataset.nav = "";
          document.body.append(link);
          const from = performance.now();
          link.click();
          link.remove();
          const look = () => {
            const wanted = text
              ? [...document.querySelectorAll("[data-chat-message]")].some(
                  (row) =>
                    row.textContent?.includes(text) &&
                    row.getBoundingClientRect().height > 0,
                )
              : [
                  ...document.querySelectorAll(
                    '[data-home-chat], [data-room-id], #app a[href*="/b/"]',
                  ),
                ].some((row) => row.getBoundingClientRect().height > 0) &&
                !document.querySelector("[data-chat-message]");
            if (wanted)
              requestAnimationFrame(() => done(performance.now() - from));
            else if (performance.now() - from > 20_000)
              fail(new Error(`never seen: ${path} ${text}`));
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }),
      { path, text },
    );
  const room = `/b/${world.site}`;
  const steps: [string, () => Promise<number>][] = [
    [
      "open a thread",
      () =>
        go(`${room}?t=${world.threads.prices}`, "O preço anual está certo?"),
    ],
    ["thread to room", () => go(room, "Votei. Quem falta?")],
    ["room to home", () => go("/", "")],
    ["open a room", () => go(room, "Votei. Quem falta?")],
  ];
  const round = async (number: number | string) => {
    for (const [name, run] of steps) {
      const before = await metrics(cdp);
      let wait = -1;
      try {
        wait = await run();
      } catch (error) {
        console.log(name, String(error).slice(0, 300));
      }
      const atSeen = await metrics(cdp);
      await page.waitForTimeout(CPU > 1 ? 1500 : 800);
      say({
        what: "action",
        name,
        round: number,
        wait: Math.round(wait),
        untilSeen: less(atSeen, before),
        all: less(await metrics(cdp), before),
      });
    }
  };
  for (let n = 0; n < 14; n++) await round(n);
  const idle = await metrics(cdp);
  await page.waitForTimeout(6000);
  say({ what: "idle 6 s", all: less(await metrics(cdp), idle) });
  // A letter: 40 of them, one each 150 ms, in an empty field and then after it has text.
  const letters = async (name: string) => {
    const box = page.locator("[data-composer] textarea:visible").first();
    await box.focus();
    for (const part of ["empty", "with text"]) {
      await page.evaluate(() => {
        (window as unknown as { __events: unknown[] }).__events.length = 0;
      });
      const before = await metrics(cdp);
      await page.keyboard.type("quarenta letras para medir o campo agora", {
        delay: 150,
      });
      await page.waitForTimeout(300);
      const all = less(await metrics(cdp), before);
      say({
        what: "40 letters",
        name,
        part,
        all,
        events: await page.evaluate(() =>
          (
            window as unknown as {
              __events: [string, number, number, number][];
            }
          ).__events.map(([kind, ms, work]) => [kind, ms, Math.round(work)]),
        ),
      });
    }
    await box.fill("");
    await page.waitForTimeout(500);
  };
  await letters("clean 1");
  await letters("clean 2");
  await letters("clean 3");
  await traced(page, "actions", async () => {
    for (let n = 0; n < 4; n++) {
      await page.evaluate((n) => performance.mark(`round-${n}`), n);
      await round(`traced ${n}`);
    }
  });
  await traced(page, "letters", () => letters("traced"));
  await one.close();
} catch (error) {
  console.log(String(error));
  process.exitCode = 1;
} finally {
  await writeFile(
    join(out, `profile-${profile.name}.json`),
    JSON.stringify(results),
  );
  await browser.close();
  await server.stop();
}
if (profile.phone)
  await cp(join(build, "dist/assets"), join(out, "assets"), {
    recursive: true,
  });
