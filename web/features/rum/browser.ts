import { client } from "../../lib/client/api";
import { clientClock } from "../../lib/client/clock";
import { deviceClass, routeKind, type RumValue } from "../../../shared/rum";
import { createRum, stackFrame, BEAT_MS, type Rum } from "./collector";
/**
 * The page's side of browser RUM (collector.ts has the rules): window errors and unhandled rejections, the heartbeat
 * with a heap sample, the boot marks, and in a sampled page the Web Vitals (LCP, INP, CLS, long tasks) from
 * PerformanceObserver. Reports go to POST /api/metrics/rum (a beacon when the page is hidden).
 */
let rum: Rum | undefined;
let boot: { route: string; path: string; hiddenEarly: boolean } | undefined;
const marked = new Set<string>();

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

function install(win: Window & typeof globalThis): Rum {
  const doc = win.document;
  const api = client(win.location.origin);
  const standalone = () => {
    try {
      return (
        win.matchMedia("(display-mode: standalone)").matches ||
        Reflect.get(win.navigator, "standalone") === true
      );
    } catch {
      return false;
    }
  };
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
        standalone: standalone(),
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
      const res = await api.api.metrics.rum.$post({ json: body });
      return res.ok;
    },
    beacon: (body) =>
      typeof win.navigator.sendBeacon === "function" &&
      // text/plain: a JSON Blob type is not CORS-safelisted, and some browsers refuse it in a beacon.
      win.navigator.sendBeacon(
        api.api.metrics.rum.$url().toString(),
        JSON.stringify(body),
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
  const hide = (final: boolean) => {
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
