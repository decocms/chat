// How long a phone's page waits before it moves, in real Chromium against the real local Worker:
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
  /** What only one of the two had. */
  missing: string[];
  longest: number;
  /** The API calls from the tap on: the room, the list that is read again, the reads of what you see. */
  requests: string[];
  trace?: unknown;
};
declare global {
  interface Window {
    __computerBar: boolean;
    /** Where the unread line was, each time it moved: ms, px from the chat's top, scrollTop, the chat's slide, rows. */
    __line: (string | number)[][];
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
      missing: string[];
      longest: number;
    };
  }
}

let step = "start";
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
  const phone = {
    locale: "pt-BR",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  };
  const context = await browser.newContext(phone);
  context.setDefaultTimeout(30_000);
  await context.addCookies([{ name: "vb_lang", value: "pt", url: base }]);
  const watch = () => {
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
      missing: [],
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
          missing: [],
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
          missing: [],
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
              void slide.at(-1)?.ready.then(
                (one) => {
                  mine.moves = Number(one.startTime) - mine.tap;
                  // A touch ended the slide before its first frame.
                },
                () => {},
              );
            });
          },
          () => {},
        );
        void transition.finished.then(() => {
          mine.ends = performance.now() - mine.tap;
        });
        return transition;
      };
    // The same from the page's start, for a page that no tap opened.
    window.__computerBar = false;
    const bar = (node: Node) =>
      node instanceof Element &&
      (node.matches("aside[data-room-sidebar]") ||
        !!node.querySelector("aside[data-room-sidebar]"));
    new MutationObserver((changes) => {
      if (
        !changes.some((change) =>
          [...change.addedNodes, ...change.removedNodes].some(bar),
        )
      )
        return;
      window.__computerBar = true;
      if (window.__slide.tap) window.__slide.desktop = true;
    }).observe(document, { childList: true, subtree: true });
    // The parts of the picture, then the same parts of the page, in the frame that has it.
    const places = (from: string) =>
      new Map(
        [
          ...document.querySelectorAll<HTMLElement>(
            [
              "[data-chat-row]",
              "[data-inbox-row]",
              "[data-list-pill]",
              "[data-phone-title]",
              "[data-composer-slot] [data-slot-row]",
              "[data-chat-box-skeleton], [data-room-composer] [data-composer-field]",
            ]
              .flatMap((one) => one.split(", "))
              .map((one) => `${from} ${one}`)
              .join(),
          ),
        ]
          .filter((part) => part.checkVisibility({ visibilityProperty: true }))
          .map((part) => [
            part.dataset.chatRow ??
              part.dataset.inboxRow ??
              part.dataset.listPill ??
              (part.dataset.phoneTitle !== undefined
                ? "title"
                : part.dataset.slotRow !== undefined
                  ? "wait"
                  : "composer"),
            part.getBoundingClientRect(),
          ]),
      );
    const line = (from: string) =>
      document
        .querySelector(`${from} [data-unread-divider]`)
        ?.getBoundingClientRect().top ?? null;
    let picture: Map<string, DOMRect> | null = null,
      pictureLine: number | null = null;
    const compare = () => {
      const mine = window.__slide;
      if (document.querySelector("[data-page-preview]")) {
        mine.preview = true;
        picture = places("[data-page-preview]");
        pictureLine = line("[data-page-preview]");
      } else if (picture) {
        const page = places("[data-room-root]"),
          under = Math.max(
            0,
            ...[...document.querySelectorAll("[data-room-chat]")].map(
              (chat) => chat.getBoundingClientRect().top,
            ),
          );
        let most = 0,
          same = 0;
        for (const [id, was] of picture) {
          const now = page.get(id);
          // A row under the top bar is not in view.
          if (/^\d+$/.test(id) && was.bottom <= under) continue;
          if (was.top > innerHeight) continue;
          if (!now)
            mine.missing.push(
              `${id} at ${Math.round(was.top)}-${Math.round(was.bottom)}`,
            );
          else {
            same++;
            most = Math.max(most, Math.abs(now.top - was.top));
          }
        }
        // The unread line, on both or on none.
        const now = line("[data-room-chat]");
        if ((now === null) !== (pictureLine === null))
          mine.missing.push("unread line");
        else if (now !== null)
          most = Math.max(most, Math.abs(now - pictureLine!));
        picture = null;
        mine.shift = same ? most : null;
      }
    };
    window.__line = [];
    const track = () => {
      const chat = document.querySelector<HTMLElement>("[data-room-chat]");
      if (!chat) return;
      const mark = chat.querySelector("[data-unread-divider]"),
        timeline = chat.firstElementChild,
        now = [
          mark
            ? Math.round(
                mark.getBoundingClientRect().top -
                  chat.getBoundingClientRect().top,
              )
            : "none",
          Math.round(chat.scrollTop),
          timeline ? getComputedStyle(timeline).transform : "none",
          chat.querySelectorAll("[data-chat-row]").length,
          chat.scrollHeight,
        ];
      if (window.__line.at(-1)?.slice(1).join() !== now.join())
        window.__line.push([
          Math.round(performance.now() - window.__slide.tap),
          ...now,
        ]);
    };
    for (const name of ["pointerdown", "wheel", "keydown"])
      addEventListener(
        name,
        (event) =>
          window.__line.push([
            Math.round(event.timeStamp - window.__slide.tap),
            name,
          ]),
        { capture: true },
      );
    const frame = () => {
      compare();
      track();
      const mine = window.__slide,
        field = document.querySelector<HTMLElement>(
          "[data-room-chat] ~ * [data-composer] textarea, [data-composer] textarea, [data-composer] #input",
        );
      if (mine.tap && mine.ready !== null && mine.usable === null && field)
        mine.usable = performance.now() - mine.tap;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.startTime + entry.duration > window.__slide.tap)
          window.__slide.longest = Math.max(
            window.__slide.longest,
            entry.duration,
          );
    }).observe({ type: "longtask" });
  };
  await context.addInitScript(watch);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) =>
    errors.push(`${step}: ${error.stack || error.message}`),
  );
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (!pathname.startsWith("/api/") || pathname.startsWith("/api/metrics/"))
      return;
    const methods =
      pathname === "/api/rpc"
        ? [...(request.postData() ?? "").matchAll(/"method":"([\w.]+)"/g)].map(
            (match) => match[1],
          )
        : [];
    requests.push([request.method(), pathname, ...methods].join(" "));
  });
  await page.goto(`${base}/api/dev/as?email=ana-slide@example.test`);
  const me = await page.evaluate(
    async () => (await fetch("/api/me")).json() as Promise<any>,
  );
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

  const asked = await thread("Com pedido");
  await say(page, asked, 30);
  const late = [await thread("Chegou agora 1"), await thread("Chegou agora 2")];
  for (const id of late) await say(page, id, 8);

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
    requests.length = 0;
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
      missing: got.missing,
      shift: got.shift === null ? null : Math.round(got.shift * 10) / 10,
      longest: Math.round(got.longest),
      requests: [...requests],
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
  const account = /\/api\/me(\?|$)/;
  /** The thread is at its first unread message: the line says how many, and is near the top of the chat. */
  const atLine = async (on: Page, name: string, count: number) => {
    const line = on.locator("[data-room-chat] [data-unread-divider]");
    await expect(line).toHaveAttribute("data-unread-count", String(count));
    await expect
      .poll(
        () =>
          line.evaluate((node) =>
            Math.round(
              node.getBoundingClientRect().top -
                node.closest("[data-room-chat]")!.getBoundingClientRect().top,
            ),
          ),
        { message: `${name}: the unread line is near the top of the chat` },
      )
      .toBe(48);
  };
  // Threads that got their messages after this phone last had the room: each opens at its first unread one, with the
  // picture and without it (a draft: its composer can be taller).
  for (const [name, id, draft] of [
    ["Inbox > thread, 60 unread", late[0]!, false],
    ["Inbox > thread, 60 unread, draft", late[1]!, true],
  ] as const) {
    step = name;
    await page.goto(base);
    await page.locator("[data-phone-tab=threads]").tap();
    await say(other, id, 60);
    if (draft)
      await page.evaluate(
        ([key]) =>
          localStorage.setItem(
            `vb:draft:${key}`,
            JSON.stringify({ text: "rascunho", at: Date.now() }),
          ),
        [JSON.stringify([me.email, room, id])],
      );
    await page.waitForTimeout(4_000);
    const row = page.locator(
      `[data-home-layout=chats] [data-thread-inbox-row="${room}/${id}"]`,
    );
    await expect(row).toBeVisible();
    await measure(name, () => row.tap());
    await chat();
    // The messages came while this phone had the app open, so its copy of the room has them.
    // Each place that the line had, to read when it is not where it must be.
    console.log(
      `unread line, ${name}`,
      JSON.stringify(await page.evaluate(() => window.__line)),
    );
    await atLine(page, name, 60);
    await page.screenshot({
      path: `${output}/late${draft ? "-draft" : ""}.png`,
    });
    assert.equal(samples[name]![0]!.preview, !draft);
  }
  // What waits for you in the thread: a mention goes as the thread opens, an agent of yours that
  // stopped and a task in review are the row of the composer's slot. The picture is as the page in each.
  const asks = async (name: string, rows: number) => {
    step = name;
    await page.goto(`${base}/b/${room}?threads=1`);
    await panel();
    await all();
    await settle();
    await measure(name, () => inPanel(asked).tap());
    await expect(
      page.locator("[data-room-root] [data-composer-slot]"),
    ).toHaveCount(rows);
    assert(samples[name]![0]!.preview, `${name}: it slides as its picture`);
  };
  await json(other, `/api/books/${room}/post`, {
    thread: asked,
    text: `@${me.email.split("@")[0]} pode ver?`,
  });
  await asks("threads list > thread, a mention", 0);
  let waiting = { ref: "b1", text: "O agent parou", about: "" };
  await page.route(account, async (route) => {
    // The whole answer, not "not modified".
    const { "if-none-match": _, ...headers } = route.request().headers(),
      response = await route.fetch({ headers }),
      value = await response.json();
    value.waits = [
      ...value.waits,
      {
        ...waiting,
        book_id: room,
        room: "Sala do slide",
        thread: asked,
        topic: null,
        author_name: null,
        author: me.email,
        ts: Date.now(),
      },
    ];
    await route.fulfill({ response, json: value });
  });
  await asks("threads list > thread, an agent is stuck", 1);
  waiting = {
    ref: "t1",
    text: "Publicar a versão nova",
    about: JSON.stringify({ agent: "claude", msg: 1 }),
  };
  await asks("threads list > thread, a task in review", 1);
  await page.unroute(account);
  // The home stays built under another page. For a person with no agent it asks for them every 15 seconds, only on
  // screen. Not in a room: there the room asks too.
  step = "the home under another page asks for no agents";
  await page.evaluate(() => {
    history.pushState(null, "", "/archived");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
  });
  await expect(page.locator("[data-home-kept]")).toHaveCount(1);
  await expect(page.locator("[data-room-root]")).toHaveCount(0);
  await page.waitForTimeout(2_000);
  requests.length = 0;
  await page.waitForTimeout(17_000);
  assert.deepEqual(
    requests.filter((request) => request === "GET /api/agents"),
    [],
  );
  // The start of the app on a phone that has nothing saved, while /api/me is on its way: no computer layout, and the
  // home that draws first is the home that stays.
  step = "a start before /api/me answers";
  for (const path of ["/", `/b/${room}?threads=1`]) {
    const fresh = await browser.newContext({
      ...phone,
      storageState: await context.storageState(),
    });
    fresh.setDefaultTimeout(30_000);
    await fresh.addInitScript(watch);
    const early = await fresh.newPage();
    early.on("pageerror", (error) =>
      errors.push(`${step}: ${error.stack || error.message}`),
    );
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await early.route(account, async (route) => {
      await held;
      await route.continue();
    });
    await early.goto(`${base}${path}`);
    // HomePanel's own box (AppShell): what is in it changes when the account comes, and the box stays.
    if (path === "/")
      await early
        .locator("div.contents:has(> [data-home-layout])")
        .evaluate((node) => (node.id = "first-home"));
    else await early.waitForTimeout(2_000);
    answer();
    if (path === "/")
      await expect(early.locator("#first-home [data-home-bar]")).toBeVisible();
    else await expect(early.locator("[data-room-threads-panel]")).toBeVisible();
    assert.equal(
      await early.evaluate(
        () =>
          window.__computerBar || !!document.querySelector("[data-rail-item]"),
      ),
      false,
      `${path}: a phone starts as a phone`,
    );
    await fresh.close();
  }
  step = "tap in a slide";
  // A tap on the composer while the page slides goes to the composer of the thread, not to its picture.
  await page.goto(`${base}/b/${room}?threads=1`);
  await panel();
  await all();
  await settle();
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await inPanel(read).tap();
  await page.waitForFunction(() => window.__slide.ready !== null);
  await page.touchscreen.tap(150, 746);
  await expect
    .poll(() =>
      page.evaluate(
        () => !!document.activeElement?.closest("[data-room-composer]"),
      ),
    )
    .toBe(true);
  assert.equal(await page.locator("[data-page-preview]").count(), 0);
  step = "Back in a slide";
  // Back as soon as the address changes: the list is on screen again and no picture stays.
  await back();
  await panel();
  await settle();
  await inPanel(read).tap();
  await page.waitForFunction(() => location.search.startsWith("?t="));
  await back();
  await panel();
  await page.waitForTimeout(1_500);
  assert.equal(await page.locator("[data-page-preview]").count(), 0);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  step = "the two held still";
  // The picture and the page that takes its place, held still to look at.
  await page.evaluate(() => {
    document.startViewTransition = ((update: () => Promise<void>) => {
      const never = new Promise<void>(() => {});
      void update();
      return { ready: never, finished: never, skipTransition() {} };
    }) as unknown as typeof document.startViewTransition;
  });
  const pair = async (name: string) => {
    await expect(page.locator("[data-page-preview]")).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${output}/${name}-picture.png` });
    await page.evaluate(() =>
      document.dispatchEvent(new PointerEvent("pointerdown")),
    );
    await expect(page.locator("[data-page-preview]")).toHaveCount(0);
    await page.waitForTimeout(1_000);
    await page.screenshot({ path: `${output}/${name}-page.png` });
  };
  await inPanel(read).tap();
  await pair("thread");
  await page.evaluate(() => history.back());
  await page.waitForTimeout(500);
  await page.evaluate(() =>
    document.dispatchEvent(new PointerEvent("pointerdown")),
  );
  await panel();
  await page.goto(base);
  await page.locator("[data-phone-tab=rooms]").tap();
  await expect(row).toBeVisible();
  await page.waitForTimeout(4_000);
  await page.evaluate(() => {
    document.startViewTransition = ((update: () => Promise<void>) => {
      const never = new Promise<void>(() => {});
      void update();
      return { ready: never, finished: never, skipTransition() {} };
    }) as unknown as typeof document.startViewTransition;
  });
  await row.tap();
  await pair("threads-list");
  // Last: its threads would push the others out of the list's first page.
  // The room is open on its main chat, so it has only the newest 5 messages of a thread. The thread opens from them, and
  // its older unread messages come later, over the ones on screen, which do not move. Nobody of Ana is in the room while Bruno writes: a message that comes to an open
  // room is read (Book.readOnPost).
  await page.goto(base);
  const readId = () =>
    page.evaluate(
      async (id) =>
        (
          (await (await fetch("/api/me")).json()) as {
            books: { id: string; read_id: number }[];
          }
        ).books.find((book) => book.id === id)!.read_id,
      room,
    );
  for (const width of [390, 1440])
    for (const colorScheme of ["light", "dark"] as const) {
      const name = `late-unread-${colorScheme}-${width}`;
      step = name;
      const id = await thread(`Chegou depois ${colorScheme} ${width}`);
      await say(page, id, 8);
      await page.waitForTimeout(1_500);
      const read = await readId();
      await say(other, id, 30);
      await page.waitForTimeout(1_500);
      assert.equal(await readId(), read, `${name}: the messages are unread`);
      const view = await browser.newContext({
        ...(width === 390
          ? phone
          : { locale: "pt-BR", viewport: { width, height: 900 } }),
        colorScheme,
        storageState: await context.storageState(),
      });
      const opened = await view.newPage();
      opened.on("pageerror", (error) =>
        errors.push(`${name}: ${error.stack || error.message}`),
      );
      // From the home, with the account loaded.
      const loaded = opened.waitForResponse(
        (response) => account.test(response.url()) && response.ok(),
      );
      await opened.goto(base);
      await loaded;
      await opened.waitForTimeout(1_200);
      const visit = (to: string) =>
        opened.evaluate((to) => {
          history.pushState(null, "", to);
          dispatchEvent(new PopStateEvent("popstate", { state: null }));
        }, `/b/${room}${to}`);
      const go = (to: string) => visit(`?t=${to}`);
      await visit("");
      await expect(
        opened.locator("[data-room-chat] [data-chat-row]").first(),
      ).toBeVisible();
      await opened.waitForTimeout(1_200);
      await go(id);
      const line = opened.locator("[data-room-chat] [data-unread-divider]"),
        last = () =>
          opened
            .locator("[data-room-chat] [data-chat-row]")
            .last()
            .evaluate((node) => {
              const chat = node.closest("[data-room-chat]")!;
              return {
                id: (node as HTMLElement).dataset.chatRow,
                foot: Math.round(
                  node.getBoundingClientRect().bottom -
                    chat.getBoundingClientRect().top,
                ),
              };
            });
      await expect(line).toHaveCount(1);
      const first = await last();
      await expect(line).toHaveAttribute("data-unread-count", "30");
      await opened.waitForTimeout(1_500);
      assert.deepEqual(await last(), first, `${name}: nothing moved`);
      await opened.screenshot({ path: `${output}/${name}.png` });
      if (colorScheme === "light") {
        const chat = opened.locator("[data-room-chat]"),
          rows = chat.locator("[data-chat-row]"),
          atEnd = async (what: string) => {
            await opened.waitForTimeout(1_500);
            await expect(chat.locator("[data-unread-divider]")).toHaveCount(0);
            assert(
              await chat.evaluate(
                (node) =>
                  node.scrollHeight - node.scrollTop - node.clientHeight < 2,
              ),
              `${name}: ${what} is at its end`,
            );
          };
        // A read thread of 128 messages: at its end, also when its older messages have come.
        step = `${name}: a read thread`;
        const long = unread[120]![1]!;
        await go(long);
        await atEnd("a read thread");
        // Older rows come over the reader, who does not move.
        step = `${name}: older rows`;
        const before = await rows.count(),
          foot = (id: string) =>
            chat.evaluate(
              (node, id) =>
                node
                  .querySelector(`[data-chat-row="${id}"]`)!
                  .getBoundingClientRect().bottom -
                node.getBoundingClientRect().top,
              id,
            );
        // The foot of a row: the first row loses its author's name when a row of the same author comes over it.
        const { link, at } = await chat.evaluate((node) => {
          node.scrollTop = 100;
          const top = node.getBoundingClientRect().top,
            row = [
              ...node.querySelectorAll<HTMLElement>("[data-chat-row]"),
            ].find((one) => one.getBoundingClientRect().top > top + 40)!;
          return {
            link: row.dataset.chatRow!,
            at: row.getBoundingClientRect().bottom - top,
          };
        });
        await expect.poll(() => rows.count()).toBeGreaterThan(before);
        await opened.waitForTimeout(500);
        const by = (await foot(link)) - at;
        assert(
          Math.abs(by) < 2,
          `${name}: older rows moved the reader by ${by} px`,
        );
        // Back to the first thread: it is read now.
        step = `${name}: Back`;
        await opened.goBack();
        await expect(opened).toHaveURL(new RegExp(`t=${id}`));
        await atEnd("a thread after Back");
        // A link to a message goes to the message, not to the end.
        step = `${name}: a link to a message`;
        await opened.goto(`${base}/b/${room}?t=${long}#m${link}`);
        await expect(chat.locator(`#m${link}`)).toBeInViewport();
        await opened.waitForTimeout(1_500);
        await expect(chat.locator(`#m${link}`)).toBeInViewport();
      }
      // Leaves the room, so it does not read the next thread's messages.
      await opened.goto(base);
      await opened.waitForTimeout(1_000);
      await view.close();
    }
  assert.deepEqual(errors, []);
  for (const [name, list] of Object.entries(samples))
    for (const [index, one] of list.entries())
      assert(
        !one.preview ||
          // The room's first open: this phone has 5 of the thread's 8 messages, and the others can come in the middle.
          (name === "Inbox > thread" && index === 0) ||
          ((one.shift ?? 0) <= 1 && !one.missing.length),
        `The page is not as its picture: ${name}, ${one.shift} px, ${one.missing}`,
      );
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
  report.failure = `${step}: ${error instanceof Error ? error.message : String(error)}`;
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
