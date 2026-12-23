// How long a phone's page waits before it moves, in real Chromium against the real local Worker (flag `native_back`):
// from the tap to the first frame of the slide, with the CPU 4x slower, and how many message rows are built by then.
// CI runs it after the application suite (scripts/application-ci.ts). The numbers are of a CI machine, not of a phone:
// compare two runs, do not read them as what a person sees. TEST_SLIDE_TRACE=1 also says where the time goes.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium, expect as baseExpect, type Page } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 30_000 });
const base = process.env.TEST_BASE_URL ?? "http://127.0.0.1:8797";
assert(
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base),
  "Use a loopback test Worker with DEV_EMAIL enabled",
);
const output = process.env.TEST_OUTPUT_DIR ?? "/tmp/deco-chat-phone-slide";
const traced = process.env.TEST_SLIDE_TRACE === "1";
const CPU = 4,
  PEER = "bruno-slide@example.test";
await mkdir(output, { recursive: true });

type Sample = {
  /** The browser's own start of the slide, from the tap (ms). Null: the page did not slide. */
  moves: number | null;
  /** The new page's DOM is done and the slide may start. */
  ready: number | null;
  /** The slide is over and the main thread is free again. */
  ends: number | null;
  /** The composer takes text (a page with a chat). */
  usable: number | null;
  /** Message rows in the DOM when the slide starts, and at the end. */
  rowsAtStart: number;
  rows: number;
  /** The computer's threads bar was built on this phone, also when it went away before a frame. */
  desktop: boolean;
  /** The page slid as a quick picture, and how far its rows moved when the page took its place (px). */
  preview: boolean;
  shift: number | null;
  longest: number;
  trace?: unknown;
};
declare global {
  interface Window {
    __slide: {
      tap: number;
      ready: number | null;
      moves: number | null;
      ends: number | null;
      usable: number | null;
      rowsAtStart: number;
      desktop: boolean;
      preview: boolean;
      shift: number | null;
      longest: number;
    };
  }
}

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const report: Record<string, unknown> = {
  status: "running",
  cpu: CPU,
  revision: process.env.TEST_APP_REVISION ?? null,
};
const samples: Record<string, Sample[]> = {};

const json = (page: Page, path: string, body: unknown) =>
  page.evaluate(
    async ([to, data]) => {
      for (let attempt = 0; ; attempt++) {
        const response = await fetch(to as string, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        });
        if (response.status !== 429 || attempt > 8) return response.json();
        await new Promise((done) => setTimeout(done, 8_000));
      }
    },
    [path, body] as const,
  );

/** What a trace's main thread did from the tap to the start of the slide. */
function explain(raw: Buffer, from: string, to: string) {
  type Event = {
    name: string;
    ph: string;
    ts: number;
    dur?: number;
    tid: number;
    pid: number;
    id?: string;
    args?: Record<string, any>;
  };
  const events = (JSON.parse(raw.toString()) as { traceEvents: Event[] })
    .traceEvents;
  const start = events.find((event) => event.name === from),
    end = events.find((event) => event.name === to);
  if (!start || !end) return null;
  const inside = events.filter(
    (event) =>
      event.tid === start.tid &&
      event.pid === start.pid &&
      event.ph === "X" &&
      event.ts >= start.ts &&
      event.ts < end.ts,
  );
  const sums: Record<string, number> = {};
  for (const event of inside)
    if (
      /^(Layout|UpdateLayoutTree|PrePaint|Paint|Layerize|Commit|FunctionCall|MajorGC|MinorGC|V8\.GC.*|EventDispatch|FireAnimationFrame|TimerFire|RunMicrotasks|IntersectionObserverController::computeIntersections|v8\.compile)$/.test(
        event.name,
      )
    )
      sums[event.name] =
        (sums[event.name] ?? 0) + Math.round((event.dur ?? 0) / 100) / 10;
  // The sampling profile: self and inclusive time of each function.
  type Node = { id: number; parent?: number; name: string };
  const nodes = new Map<number, Node>(),
    self = new Map<number, number>();
  let clock = 0;
  for (const event of events) {
    if (event.pid !== start.pid) continue;
    if (event.name === "Profile" && event.args?.data?.startTime)
      clock = event.args.data.startTime;
    if (event.name !== "ProfileChunk") continue;
    const data = event.args?.data ?? {},
      profile = data.cpuProfile ?? {};
    for (const node of profile.nodes ?? []) {
      const call = node.callFrame ?? {};
      nodes.set(node.id, {
        id: node.id,
        parent: node.parent,
        name: `${call.functionName || "(anonymous)"} ${String(call.url ?? "").replace(/^.*\/assets\//, "")}:${call.lineNumber ?? 0}`,
      });
    }
    (profile.samples ?? []).forEach((id: number, index: number) => {
      const delta = data.timeDeltas?.[index] ?? 0;
      clock += delta;
      if (clock >= start.ts && clock < end.ts)
        self.set(id, (self.get(id) ?? 0) + delta);
    });
  }
  const inclusive = new Map<string, number>(),
    own = new Map<string, number>();
  for (const [id, time] of self) {
    const seen = new Set<string>();
    own.set(
      nodes.get(id)?.name ?? "?",
      (own.get(nodes.get(id)?.name ?? "?") ?? 0) + time,
    );
    for (
      let node = nodes.get(id);
      node;
      node = node.parent === undefined ? undefined : nodes.get(node.parent)
    )
      if (!seen.has(node.name)) {
        seen.add(node.name);
        inclusive.set(node.name, (inclusive.get(node.name) ?? 0) + time);
      }
  }
  const top = (map: Map<string, number>, count: number) =>
    [...map]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([name, time]) => `${(time / 1000).toFixed(1)} ${name}`);
  return {
    ms: Math.round((end.ts - start.ts) / 1000),
    events: sums,
    self: top(own, 25),
    inclusive: top(inclusive, 110),
    // The frames on the screen while the page slides, from its start (ms).
    frames: events
      .filter(
        (event) =>
          event.name === "Display::DrawAndSwap" &&
          event.ph !== "E" &&
          event.ts >= end.ts &&
          event.ts < end.ts + 300_000,
      )
      .map((event) => Math.round((event.ts - end.ts) / 1000)),
  };
}

try {
  const context = await browser.newContext({
    locale: "pt-BR",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  context.setDefaultTimeout(30_000);
  await context.addCookies([{ name: "vb_lang", value: "pt", url: base }]);
  await context.addInitScript(() => {
    // Not the first run's welcome (web/features/welcome): the app's own lists.
    try {
      localStorage.setItem("vb:preview-welcome", "0");
      localStorage.setItem("vb:welcome-done", "1");
    } catch {
      /* about:blank has no storage. */
    }
    const start = document.startViewTransition?.bind(document);
    window.__slide = {
      tap: 0,
      ready: null,
      moves: null,
      ends: null,
      usable: null,
      rowsAtStart: 0,
      desktop: false,
      preview: false,
      shift: null,
      longest: 0,
    };
    const rows = () => document.querySelectorAll("[data-chat-row]").length;
    addEventListener(
      "click",
      (event) => {
        performance.mark("slide-tap");
        window.__slide = {
          tap: event.timeStamp,
          ready: null,
          moves: null,
          ends: null,
          usable: null,
          rowsAtStart: 0,
          desktop: false,
          preview: false,
          shift: null,
          longest: 0,
        };
      },
      { capture: true },
    );
    addEventListener(
      "popstate",
      (event) => {
        performance.mark("slide-tap");
        window.__slide = {
          tap: event.timeStamp,
          ready: null,
          moves: null,
          ends: null,
          usable: null,
          rowsAtStart: 0,
          desktop: false,
          preview: false,
          shift: null,
          longest: 0,
        };
      },
      { capture: true },
    );
    if (start)
      document.startViewTransition = (update) => {
        const transition = start(update as () => Promise<void>),
          mine = window.__slide;
        void transition.ready.then(
          () => {
            performance.mark("slide-ready");
            mine.ready = performance.now() - mine.tap;
            mine.rowsAtStart = rows();
            // The slide's own animations are made in this same turn; the browser stamps their start with the frame.
            queueMicrotask(() => {
              const slide = document
                .getAnimations()
                .filter((one) =>
                  (
                    one.effect as KeyframeEffect | null
                  )?.pseudoElement?.startsWith("::view-transition"),
                );
              void slide.at(-1)?.ready.then((one) => {
                mine.moves = Number(one.startTime) - mine.tap;
              });
            });
          },
          () => {},
        );
        void transition.finished.then(() => {
          mine.ends = performance.now() - mine.tap;
        });
        return transition;
      };
    const bar = (node: Node) =>
      node instanceof Element &&
      (node.matches("aside[data-room-sidebar]") ||
        !!node.querySelector("aside[data-room-sidebar]"));
    new MutationObserver((changes) => {
      if (
        window.__slide.tap &&
        changes.some((change) =>
          [...change.addedNodes, ...change.removedNodes].some(bar),
        )
      )
        window.__slide.desktop = true;
    }).observe(document, { childList: true, subtree: true });
    // The rows of the picture, then the same rows of the page, in the frame that has it.
    const places = (from: string) =>
      new Map(
        [...document.querySelectorAll<HTMLElement>(from)].map((row) => [
          row.dataset.chatRow!,
          row.getBoundingClientRect(),
        ]),
      );
    let picture: Map<string, DOMRect> | null = null;
    const compare = () => {
      const mine = window.__slide;
      if (document.querySelector("[data-page-preview]")) {
        mine.preview = true;
        picture = places("[data-page-preview] [data-chat-row]");
      } else if (picture) {
        const page = places("[data-room-chat] [data-chat-row]");
        let most = 0,
          same = 0;
        for (const [id, was] of picture) {
          const now = page.get(id);
          if (was.bottom < 80 || was.top > innerHeight - 160) continue;
          if (!now) most = Infinity;
          else {
            same++;
            most = Math.max(most, Math.abs(now.top - was.top));
          }
        }
        picture = null;
        mine.shift = same ? most : null;
      }
    };
    const watch = () => {
      compare();
      const mine = window.__slide,
        field = document.querySelector<HTMLElement>(
          "[data-room-chat] ~ * [data-composer] textarea, [data-composer] textarea, [data-composer] #input",
        );
      if (mine.tap && mine.ready !== null && mine.usable === null && field)
        mine.usable = performance.now() - mine.tap;
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.startTime + entry.duration > window.__slide.tap)
          window.__slide.longest = Math.max(
            window.__slide.longest,
            entry.duration,
          );
    }).observe({ type: "longtask" });
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  const me = await page.evaluate(
    async () => (await fetch("/api/me")).json() as Promise<any>,
  );
  assert(me.flags?.native_back, "The test person has the flag native_back");
  const other = await (
    await browser.newContext({ viewport: { width: 1200, height: 800 } })
  ).newPage();
  await other.goto(`${base}/api/dev/as?email=${encodeURIComponent(PEER)}`);

  // The room: a main chat with history, a read thread, and threads with unread messages of someone else.
  const room = (await json(page, "/api/books", { title: "Sala do slide" }))
    .id as string;
  await json(page, `/api/books/${room}/members`, { email: PEER });
  await json(other, `/api/books/${room}/invite`, { yes: true });
  const text = (index: number) =>
    [
      `curta ${index}`,
      `Uma mensagem um pouco mais longa para quebrar a linha no telefone, número ${index}.`,
      `**negrito** e \`código\` ${index}\n\n- um\n- dois`,
      `ok ${index}`,
    ][index % 4]!;
  const say = async (from: Page, thread: string, count: number) => {
    for (let index = 0; index < count; index++) {
      const answer = await json(from, `/api/books/${room}/post`, {
        thread,
        text: text(index),
      });
      assert(answer.ok, `Message refused: ${JSON.stringify(answer)}`);
    }
  };
  const thread = async (title: string) => {
    const id = crypto.randomUUID().slice(0, 8);
    const [answer] = await json(page, "/api/rpc", [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "room.command",
        params: { room, command: { t: "epic", id, title } },
      },
    ]);
    assert(!answer.error, `Thread refused: ${JSON.stringify(answer)}`);
    return id;
  };
  await say(page, "main", 40);
  const read = await thread("Thread lida");
  await say(page, read, 40);
  const unread: Record<number, string[]> = { 18: [], 40: [], 120: [] };
  for (const count of [18, 40, 120])
    for (const turn of [1, 2]) {
      const id = await thread(`Nao lidas ${count} ${turn}`);
      unread[count]!.push(id);
      await say(page, id, 8);
      await say(other, id, count);
    }

  const late = await thread("Chegou agora");
  await say(page, late, 8);

  const cdp = await context.newCDPSession(page);
  const settle = async () => {
    await page.waitForTimeout(1_200);
    await page.waitForFunction(() => !document.getAnimations().length || true);
  };
  async function measure(name: string, act: () => Promise<unknown>) {
    await settle();
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
    const tracing = traced && (samples[name]?.length ?? 0) === 0;
    if (tracing)
      await browser.startTracing(page, {
        categories: [
          "devtools.timeline",
          "blink.user_timing",
          "v8.execute",
          "disabled-by-default-v8.cpu_profiler",
          "viz",
          "cc",
        ],
      });
    await page.evaluate(() => {
      performance.clearMarks();
    });
    await act();
    await page.waitForTimeout(3_000);
    const trace = tracing ? await browser.stopTracing() : null;
    const got = await page.evaluate(() => ({
      ...window.__slide,
      rows: document.querySelectorAll("[data-chat-row]").length,
    }));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    const round = (value: number | null) =>
      value === null ? null : Math.round(value);
    const sample: Sample = {
      moves: round(got.moves),
      ready: round(got.ready),
      ends: round(got.ends),
      usable: round(got.usable),
      rowsAtStart: got.rowsAtStart,
      rows: got.rows,
      desktop: got.desktop,
      preview: got.preview,
      shift: got.shift === null ? null : Math.round(got.shift * 10) / 10,
      longest: Math.round(got.longest),
      ...(trace ? { trace: explain(trace, "slide-tap", "slide-ready") } : {}),
    };
    (samples[name] ??= []).push(sample);
    console.log(name, JSON.stringify({ ...sample, trace: undefined }));
  }
  const inPanel = (id: string) =>
    page.locator(`[data-room-threads-panel] [data-inbox-row="${id}"]`).first();
  const all = async () => {
    const tab = page
      .locator("[data-room-threads-panel]")
      .getByRole("tab", { name: "Todas" });
    if ((await tab.getAttribute("aria-selected")) !== "true") await tab.tap();
    await expect(inPanel(read)).toBeVisible();
  };
  const back = () => page.evaluate(() => history.back());
  const chat = () =>
    expect(page.locator("[data-composer]").first()).toBeVisible();
  const panel = () =>
    expect(page.locator("[data-room-threads-panel]")).toBeVisible();

  await page.goto(base);
  await page.locator("[data-phone-tab=rooms]").tap();
  const row = page
    .locator("[data-home-chat]")
    .filter({ hasText: "Sala do slide" })
    .first();
  await expect(row).toBeVisible();
  // The room and its threads are on this device before anything is measured.
  await row.tap();
  await panel();
  await all();
  await inPanel(read).tap();
  await chat();
  await settle();
  await back();
  await panel();
  await settle();
  await back();
  await expect(row).toBeVisible();

  for (let turn = 0; turn < 3; turn++) {
    await measure("rooms > room (threads list)", () => row.tap());
    await panel();
    await all();
    await measure("threads list > read thread", () => inPanel(read).tap());
    await chat();
    await measure("thread > threads list (back)", back);
    await panel();
    if (turn < 2)
      for (const count of [18, 40, 120]) {
        const id = unread[count]![turn]!;
        await inPanel(id).scrollIntoViewIfNeeded();
        await measure(`threads list > thread, ${count} unread`, () =>
          inPanel(id).tap(),
        );
        await chat();
        await page.screenshot({
          path: `${output}/unread-${count}-${turn}.png`,
        });
        await back();
        await panel();
      }
    await measure("room > rooms (back)", back);
    await expect(row).toBeVisible();
  }
  // From another page to a thread's chat: the whole room is built, not only its chat.
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
  }, `/b/${room}?t=${read}`);
  await chat();
  await page.goto(base);
  await page.locator("[data-phone-tab=threads]").tap();
  const inboxRow = page
    .locator("[data-home-layout=chats] [data-thread-inbox-row]")
    .first();
  if (await inboxRow.isVisible({ timeout: 5_000 }).catch(() => false))
    for (let turn = 0; turn < 3; turn++) {
      await measure("Inbox > thread", () => inboxRow.tap());
      await chat();
      await measure("thread > Inbox (back)", back);
      await expect(inboxRow).toBeVisible();
    }
  // A thread that got its messages after this phone last had the room: it opens at its first unread one.
  await page.goto(base);
  await say(other, late, 60);
  await page.waitForTimeout(4_000);
  const lateRow = page.locator(
    `[data-home-layout=chats] [data-thread-inbox-row="${room}/${late}"]`,
  );
  await page.locator("[data-phone-tab=threads]").tap();
  if (await lateRow.isVisible({ timeout: 10_000 }).catch(() => false)) {
    await measure("Inbox > thread, 60 unread", () => lateRow.tap());
    await chat();
    await page.screenshot({ path: `${output}/late.png` });
  } else await page.screenshot({ path: `${output}/late-missing.png` });
  assert.deepEqual(errors, []);
  assert.deepEqual(
    Object.keys(samples).filter((name) =>
      samples[name]!.some((one) => one.desktop),
    ),
    [],
    "A phone builds no computer threads bar",
  );
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.failure = error instanceof Error ? error.message : String(error);
  console.log(report.failure);
  process.exitCode = 1;
  for (const [index, context] of browser.contexts().entries())
    for (const page of context.pages())
      await page
        .screenshot({ path: `${output}/failure-${index}.png` })
        .catch(() => {});
} finally {
  const median = (values: (number | null)[]) => {
    const known = values
      .filter((value) => value !== null)
      .sort((a, b) => a - b);
    return known.length ? known[(known.length - 1) >> 1]! : null;
  };
  report.summary = Object.fromEntries(
    Object.entries(samples).map(([name, list]) => [
      name,
      {
        moves: median(list.map((one) => one.moves)),
        ready: median(list.map((one) => one.ready)),
        usable: median(list.map((one) => one.usable)),
        rowsAtStart: median(list.map((one) => one.rowsAtStart)),
        rows: median(list.map((one) => one.rows)),
        runs: list.length,
      },
    ]),
  );
  report.samples = samples;
  await writeFile(`${output}/results.json`, JSON.stringify(report, null, 2));
  await browser.close();
}
