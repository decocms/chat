import { client } from "../../lib/client/api";
import { clientClock } from "../../lib/client/clock";
import {
  RUM_BODY_MAX,
  deviceClass,
  routeKind,
  type RumReportBody,
  type RumValue,
} from "../../../shared/rum";
import { coverage, createNavTracker, type NavTracker } from "./nav";
import { createTypingMeter } from "./typing";
import { createRum, stackFrame, BEAT_MS, type Rum } from "./collector";
/**
 * The page's side of browser RUM (collector.ts has the rules): window errors and unhandled rejections, the heartbeat
 * with a heap sample, the boot marks, and in a sampled page the Web Vitals (LCP, INP, CLS, long tasks) from
 * PerformanceObserver. Reports go to POST /api/metrics/rum (a beacon when the page is hidden).
 */
let rum: Rum | undefined;
let boot: { route: string; path: string; hiddenEarly: boolean } | undefined;
const marked = new Set<string>();
let tracker: NavTracker | undefined;

/** The room session opened `roomId` (web/features/root-room/session.ts): `local` = the room is in memory already. */
export function roomOpened(roomId: string, local: boolean) {
  try {
    tracker?.opened(roomId, local);
  } catch {}
}
/** The IndexedDB read of an opening room took `ms`; `drawn`: its saved room was drawn (before the server's answer). */
export function roomRead(roomId: string, ms: number, drawn: boolean) {
  try {
    tracker?.read(roomId, ms, drawn);
  } catch {}
}
/** The server's first answer for an opening room; `newMessages`: what it added to the drawn local room (null when
 *  nothing local was drawn). */
export function roomSynced(roomId: string, newMessages: number | null) {
  try {
    tracker?.answered(roomId, newMessages);
  } catch {}
}
/** With the flag `thread_prefetch`: the thread about to open had its messages read before (`hit`), or not. */
export function threadPrefetched(roomId: string, thread: string, hit: boolean) {
  try {
    tracker?.prefetched(roomId, thread, hit);
  } catch {}
}
/** The share of your rooms and DMs saved in IndexedDB (web/features/room-cache/store.ts keep). The first one counts. */
export function roomsCovered(
  wanted: readonly string[],
  saved: ReadonlySet<string>,
) {
  try {
    const c = coverage(wanted, saved);
    if (c.room !== undefined) rum?.value("cov_room", c.room);
    if (c.dm !== undefined) rum?.value("cov_dm", c.dm);
  } catch {}
}
/** The message list of room `roomId` and `thread` rendered (Chat.svelte, after each change of its rows). */
export function chatRendered(
  roomId: string,
  thread: string,
  rows: number,
  live: boolean,
) {
  try {
    tracker?.rendered(roomId, thread, rows, live);
  } catch {}
}
/** The message list of `roomId` and `thread` is about to draw (Chat.svelte, a pre-effect: before its DOM changes). */
export function chatData(roomId: string, thread: string, hasRows: boolean) {
  try {
    tracker?.data(roomId, thread, hasRows);
  } catch {}
}
/** The chat of `roomId` and `thread` left the screen (Chat.svelte destroyed). */
export function chatGone(roomId: string, thread: string) {
  try {
    tracker?.gone(roomId, thread);
  } catch {}
}

/** Starts RUM once for the document. Never throws: RUM must not break the app. */
export function startRum(win: Window & typeof globalThis = window) {
  if (rum) return;
  try {
    rum = install(win);
  } catch {}
}

/** A boot mark: "app" (the app's first frame) or "room" (the first messages of the room the page opened on). Only the
 *  first of each counts, and only when the page was visible from its start. */
export function markBoot(name: "app" | "room") {
  try {
    if (!rum || !boot || boot.hiddenEarly || marked.has(name)) return;
    marked.add(name);
    if (
      name === "room" &&
      (boot.route !== "room" || location.pathname !== boot.path)
    )
      return;
    const m = performance.mark(`vb:${name}`);
    rum.value(name === "app" ? "boot_app" : "boot_room", m.startTime);
  } catch {}
}

/** Drop optional origin classes from reports above the UTF-8 body cap. */
export function fitRumReport(body: RumReportBody): RumReportBody {
  const { unclean } = body;
  if (!unclean?.some((exit) => exit.dev)) return body;
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength <= RUM_BODY_MAX)
    return body;
  return { ...body, unclean: unclean.map(({ dev: _, ...exit }) => exit) };
}

function install(win: Window & typeof globalThis): Rum {
  const doc = win.document;
  const api = client(win.location.origin);
  let storage: Storage | null = null;
  try {
    storage = win.localStorage;
  } catch {}
  const r = createRum({
    now: () => Date.now(),
    random: Math.random,
    clock: clientClock,
    storage,
    path: () => win.location.pathname,
    pageUrl: () => win.location.origin + win.location.pathname,
    device: () =>
      deviceClass(win.navigator.userAgent, {
        width: win.innerWidth,
        touchMac: win.navigator.maxTouchPoints > 1,
      }),
    hidden: doc.visibilityState === "hidden",
    heapMb: () => {
      const m: unknown = Reflect.get(win.performance, "memory");
      const used =
        m && typeof m === "object" ? Reflect.get(m, "usedJSHeapSize") : null;
      return typeof used === "number" ? used / 1048576 : undefined;
    },
    async post(body) {
      const res = await api.api.metrics.rum.$post({ json: fitRumReport(body) });
      return res.ok;
    },
    beacon: (body) =>
      typeof win.navigator.sendBeacon === "function" &&
      // text/plain: a JSON Blob type is not CORS-safelisted, and some browsers refuse it in a beacon.
      win.navigator.sendBeacon(
        api.api.metrics.rum.$url().toString(),
        JSON.stringify(fitRumReport(body)),
      ),
  });
  boot = {
    route: routeKind(win.location.pathname),
    path: win.location.pathname,
    hiddenEarly: doc.visibilityState === "hidden",
  };
  // The listeners never throw (an error here would come back to them).
  win.addEventListener("error", (event) => {
    try {
      // A failed <img> or <script> load reaches here only in the capture phase: this listener sees script errors.
      const error: unknown = event.error;
      const frame =
        event.filename || !(error instanceof Error)
          ? null
          : stackFrame(error.stack);
      r.error(
        "error",
        event.message,
        event.filename || frame?.file,
        event.lineno || frame?.line,
      );
    } catch {}
  });
  win.addEventListener("unhandledrejection", (event) => {
    try {
      const reason: unknown = event.reason;
      // Only an Error's own text: a rejected string or object can carry anything (a message being sent).
      if (reason instanceof Error) {
        const frame = stackFrame(reason.stack);
        r.error(
          "rejection",
          `${reason.name}: ${reason.message}`,
          frame?.file,
          frame?.line,
        );
      } else
        r.error(
          "rejection",
          `non-Error rejection (${reason === null ? "null" : typeof reason})`,
        );
    } catch {}
  });
  // When the page was first hidden (ms since navigation start): LCP after it is not a load the person saw.
  let firstHidden = doc.visibilityState === "hidden" ? 0 : Infinity;
  const vitals = r.sampled ? observeVitals(win, r, () => firstHidden) : null;
  // Input events: counted, and the last one is the start of a switch it asks for. Capture, passive: no cost to the app.
  tracker = createNavTracker({
    // The page's first chat is boot_room's when the page opened on a room; else it is a switch (Home → a room).
    skipFirst: routeKind(win.location.pathname) === "room",
    now: () => win.performance.now(),
    // rAF runs before the paint; the task after it runs once the frame is on screen.
    afterPaint: (fn) => win.requestAnimationFrame(() => win.setTimeout(fn, 0)),
    started: () => r.navStarted(),
    measured: (kind, src, ms, more) => r.navMeasured(kind, src, ms, more),
    filled: (src, ms) => r.navFilled(src, ms),
    synced: (kind, fresh) => r.synced(kind, fresh),
  });
  const nav = tracker;
  const opts = { capture: true, passive: true } as const;
  // Typing in a composer (ChatField's field carries data-rum-composer): latency and frames, never the text.
  const typing = createTypingMeter({
    now: () => win.performance.now(),
    frame: (fn) => win.requestAnimationFrame(fn),
    afterPaint: (fn) => win.requestAnimationFrame(() => win.setTimeout(fn, 0)),
    visible: () => doc.visibilityState === "visible",
    keystroke: (ms) => r.keystroke(ms),
    frameTook: (ms) => r.frame(ms),
  });
  win.addEventListener(
    "input",
    (event) => {
      try {
        const target = event.target as HTMLElement | null;
        if (target?.dataset?.rumComposer !== undefined)
          typing.input(event.timeStamp);
      } catch {}
    },
    opts,
  );
  // The press, not the click: the click comes when the finger lifts, 50–150 ms later.
  win.addEventListener(
    "pointerdown",
    (event) => {
      r.input();
      nav.intent(event.timeStamp);
    },
    opts,
  );
  win.addEventListener(
    "keydown",
    (event) => {
      r.input();
      // Typing in a field asks for no switch; Enter and Escape can (send, close).
      const target = event.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if (!typing || event.key === "Enter" || event.key === "Escape")
        nav.intent(event.timeStamp);
      else nav.typing();
    },
    opts,
  );
  win.addEventListener(
    "popstate",
    (event) => nav.intent(event.timeStamp),
    opts,
  );
  const hide = (final: boolean) => {
    // A switch that the page did not paint while visible is no measure; nor is a keystroke or a frame.
    nav.hidden();
    typing.hidden();
    if (boot) boot.hiddenEarly = true;
    firstHidden = Math.min(firstHidden, win.performance.now());
    vitals?.settle();
    r.hide(final);
  };
  win.addEventListener("pagehide", () => hide(true));
  win.addEventListener("pageshow", (event) => {
    if (event.persisted) r.show();
  });
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "hidden") hide(false);
    else r.show();
  });
  const beat = () => {
    r.beat();
    clientClock.schedule(beat, BEAT_MS);
  };
  clientClock.schedule(beat, BEAT_MS);
  return r;
}

type EventTiming = PerformanceEntry & { interactionId?: number };
type LayoutShift = PerformanceEntry & {
  value: number;
  hadRecentInput: boolean;
};
/** Minimal Web Vitals (no dependency): the same entries the web-vitals library reads, without its edge cases
 *  (prerender, back/forward cache restores). `settle` gives the values at the first hide; later ones are not sent. */
function observeVitals(
  win: Window & typeof globalThis,
  r: Rum,
  firstHidden: () => number,
) {
  const supported = win.PerformanceObserver?.supportedEntryTypes ?? [];
  const observe = (
    type: string,
    onEntries: (entries: PerformanceEntry[]) => void,
    extra: Record<string, unknown> = {},
  ) => {
    if (!supported.includes(type)) return;
    try {
      new win.PerformanceObserver((list) =>
        onEntries(list.getEntries()),
      ).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {}
  };
  let lcp: number | undefined,
    lcpDone = false,
    cls = 0,
    windowCls = 0,
    windowStart = 0,
    windowLast = 0;
  const interactions = new Map<number, number>();
  observe("largest-contentful-paint", (entries) => {
    for (const e of entries)
      if (!lcpDone && e.startTime < firstHidden()) lcp = e.startTime;
  });
  // LCP stops at the first input, as in Chrome.
  const stopLcp = () => {
    lcpDone = true;
  };
  win.addEventListener("pointerdown", stopLcp, { once: true, capture: true });
  win.addEventListener("keydown", stopLcp, { once: true, capture: true });
  // CLS: the largest session window (shifts less than 1 s apart, at most 5 s long), without shifts after input.
  observe("layout-shift", (entries) => {
    for (const e of entries as LayoutShift[]) {
      if (e.hadRecentInput) continue;
      if (
        windowCls &&
        e.startTime - windowLast < 1000 &&
        e.startTime - windowStart < 5000
      )
        windowCls += e.value;
      else {
        windowCls = e.value;
        windowStart = e.startTime;
      }
      windowLast = e.startTime;
      cls = Math.max(cls, windowCls);
    }
  });
  // INP: the slowest interaction, or about the 98th percentile when there are 50 or more. 16 ms is the lowest
  // threshold the browser takes; a page whose interactions are all faster sends no INP (a small upward skew).
  observe(
    "event",
    (entries) => {
      for (const e of entries as EventTiming[]) {
        if (!e.interactionId) continue;
        interactions.set(
          e.interactionId,
          Math.max(interactions.get(e.interactionId) ?? 0, e.duration),
        );
        // Keep it small: only the slowest ones matter.
        if (interactions.size > 200) {
          const fastest = [...interactions].sort((a, b) => a[1] - b[1])[0];
          if (fastest) interactions.delete(fastest[0]);
        }
      }
    },
    { durationThreshold: 16 },
  );
  observe("longtask", (entries) => {
    for (const e of entries) r.longTask(e.duration);
  });
  const set = (name: RumValue, v: number | undefined) => {
    if (v !== undefined) r.value(name, v);
  };
  return {
    settle() {
      set("lcp", lcp);
      if (supported.includes("layout-shift")) set("cls", cls * 1000);
      if (interactions.size) {
        const slow = [...interactions.values()].sort((a, b) => b - a);
        set(
          "inp",
          slow[Math.min(slow.length - 1, Math.floor(slow.length / 50))],
        );
      }
    },
  };
}
