import type { ClientClock } from "../../lib/client/clock";
import {
  RUM_REPORT_ERRORS,
  RUM_ROUTES,
  RUM_REPORT_UNCLEAN,
  RUM_SESSION_ERRORS,
  RUM_VITALS_SAMPLE,
  errorSource,
  normalizeErrorMessage,
  routeKind,
  sampleQuantile,
  type RumDevice,
  type RumError,
  type RumReportBody,
  type RumUnclean,
  type RumValue,
} from "../../../shared/rum";
/**
 * Browser RUM, the part without the DOM (browser.ts wires it to the page). shared/rum.ts has the wire format.
 *
 * - Each page writes a marker in localStorage (KEY): its route kind, last heap sample and heartbeat time, and `clean`
 *   while the page is hidden or gone (pagehide, visibilitychange hidden). A marker that is not clean and has no
 *   heartbeat for DEAD_MS is a page that died (a crash, an OOM, a kill): the next page on this device reports it once.
 *   Pages in other tabs have fresh heartbeats, so they stay.
 * - A page reports once soon after it starts (it counts the session, with the boot marks), then when it is hidden
 *   (navigator.sendBeacon), and RUN_SOON_MS after a new error or a dead page it found.
 * - Each value (LCP, INP, CLS, heap, boot) goes once; the counters (errors, long tasks) go as what is new.
 */
type Store = Pick<Storage, "getItem" | "setItem">;
export type RumEnvironment = {
  now(): number;
  random(): number;
  clock: ClientClock;
  storage: Store | null;
  /** The page's path now, and its URL without query (for errors in the page itself). */
  path(): string;
  pageUrl(): string;
  device(): RumDevice;
  /** performance.memory.usedJSHeapSize in MB (Chrome), else undefined. */
  heapMb(): number | undefined;
  /** true = the browser queued it. */
  beacon(body: RumReportBody): boolean;
  /** true = the server took it. */
  post(body: RumReportBody): Promise<boolean>;
};
export type Rum = {
  /** This page watches Web Vitals (RUM_VITALS_SAMPLE). */
  readonly sampled: boolean;
  error(
    kind: RumError["kind"],
    message: unknown,
    file?: string,
    line?: number,
  ): void;
  /** A value of this page session; only the first one of each name counts. */
  value(name: RumValue, v: number): void;
  longTask(ms: number): void;
  /** A heap sample and a fresh heartbeat; dead pages of the device are looked for. */
  beat(): void;
  /** The page is hidden or goes away: its marker is clean, the report goes by beacon. */
  hide(): void;
  /** The page is visible again (also back from the back/forward cache). */
  show(): void;
  flush(): Promise<void>;
};
type Marker = {
  at: number;
  route: RumUnclean["route"];
  heap?: number;
  clean: boolean;
};
export const RUM_KEY = "vb:rum:pages";
export const BEAT_MS = 20_000;
/** A marker this old without `clean` is a dead page (a frozen visible tab still beats at least once a minute). */
export const DEAD_MS = 120_000;
/** The first report, and the delay after a new error or dead page. */
export const START_MS = 15_000;
export const SOON_MS = 10_000;
const MAX_MARKERS = 10;
/** Heap samples kept (two hours of heartbeats); the max covers the whole page. */
const MAX_HEAP_SAMPLES = 360;
/** Heap values wait for this many samples (40 s of life), else the first hide sends a heap at boot. */
const HEAP_MIN_SAMPLES = 3;
/** Error texts that say nothing about the app. */
const IGNORED = /^(ResizeObserver loop|Script error\.?$)/;

export function createRum(env: RumEnvironment): Rum {
  const page = Math.floor(env.random() * 2 ** 48).toString(36);
  const sampled = env.random() < RUM_VITALS_SAMPLE;
  let started = false,
    hidden = false,
    errorsSeen = 0,
    lt = { n: 0, ms: 0 },
    timer: unknown,
    flushing = false,
    heapMax = 0;
  const heap: number[] = [];
  const values = new Map<RumValue, { v: number; sent: boolean }>();
  const errors = new Map<string, RumError>();
  const unclean: RumUnclean[] = [];

  function read(): Record<string, Marker> {
    try {
      const raw: unknown = JSON.parse(env.storage?.getItem(RUM_KEY) || "{}");
      return raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, Marker>)
        : {};
    } catch {
      return {};
    }
  }
  /** Writes this page's marker and takes the dead pages out (each one is reported by the page that finds it). */
  function mark() {
    const markers = read(),
      now = env.now();
    for (const [id, m] of Object.entries(markers)) {
      if (id === page) continue;
      if (typeof m?.at !== "number" || m.clean) delete markers[id];
      else if (now - m.at > DEAD_MS) {
        delete markers[id];
        if (unclean.length < RUM_REPORT_UNCLEAN)
          unclean.push({
            // Another build wrote it: only known values go (the server refuses a report with others).
            route: RUM_ROUTES.includes(m.route) ? m.route : "other",
            ...(typeof m.heap === "number" && m.heap >= 0 && m.heap <= 65_536
              ? { heap: m.heap }
              : {}),
          });
      }
    }
    const last = heap[heap.length - 1];
    markers[page] = {
      at: now,
      route: routeKind(env.path()),
      ...(last !== undefined ? { heap: last } : {}),
      clean: hidden,
    };
    const ids = Object.keys(markers);
    if (ids.length > MAX_MARKERS)
      for (const id of ids
        .filter((id) => id !== page)
        .sort((a, b) => markers[a]!.at - markers[b]!.at)
        .slice(0, ids.length - MAX_MARKERS))
        delete markers[id];
    try {
      env.storage?.setItem(RUM_KEY, JSON.stringify(markers));
    } catch {}
    if (unclean.length) soon(SOON_MS);
  }
  function soon(ms: number) {
    if (timer !== undefined) return;
    timer = env.clock.schedule(() => {
      timer = undefined;
      void rum.flush();
    }, ms);
  }
  function heapValues() {
    if (heap.length < HEAP_MIN_SAMPLES || values.has("heap_p95")) return;
    const p95 = sampleQuantile(heap, 0.95);
    if (p95 !== undefined) values.set("heap_p95", { v: p95, sent: false });
    values.set("heap_max", { v: heapMax, sent: false });
  }
  /** What is not sent yet; null when there is nothing. */
  function body(): RumReportBody | null {
    const vals = Object.fromEntries(
      [...values].filter(([, x]) => !x.sent).map(([k, x]) => [k, x.v]),
    );
    const errs = [...errors.values()].slice(0, RUM_REPORT_ERRORS);
    const dead = unclean.slice(0, RUM_REPORT_UNCLEAN);
    const b: RumReportBody = {
      dev: env.device(),
      ...(!started ? { start: true, sampled } : {}),
      ...(Object.keys(vals).length ? { values: vals } : {}),
      ...(lt.n ? { lt: { n: lt.n, ms: Math.round(lt.ms) } } : {}),
      ...(errs.length ? { errors: errs } : {}),
      ...(dead.length ? { unclean: dead } : {}),
    };
    return b.start || b.values || b.lt || b.errors || b.unclean ? b : null;
  }
  /** The server (or the beacon) took `b`: what it carried is sent. */
  function taken(b: RumReportBody) {
    if (b.start) started = true;
    for (const k of Object.keys(b.values ?? {}) as RumValue[]) {
      const x = values.get(k);
      if (x) x.sent = true;
    }
    if (b.lt) {
      lt = { n: lt.n - b.lt.n, ms: Math.max(0, lt.ms - b.lt.ms) };
    }
    for (const e of b.errors ?? []) {
      const key = errorKey(e),
        now = errors.get(key);
      if (!now) continue;
      if (now.n <= e.n) errors.delete(key);
      else errors.set(key, { ...now, n: now.n - e.n });
    }
    unclean.splice(0, b.unclean?.length ?? 0);
  }
  const rum: Rum = {
    sampled,
    error(kind, message, file, line) {
      try {
        if (errorsSeen >= RUM_SESSION_ERRORS) return;
        const msg = normalizeErrorMessage(message);
        const src = errorSource(file, env.pageUrl());
        if (src === "ext" || IGNORED.test(msg)) return;
        errorsSeen++;
        const e: RumError = {
          kind,
          msg,
          src,
          line: Math.max(0, Math.min(10_000_000, Math.floor(line ?? 0) || 0)),
          n: 1,
        };
        const key = errorKey(e),
          prior = errors.get(key);
        if (prior) prior.n = Math.min(10_000, prior.n + 1);
        else errors.set(key, e);
        soon(SOON_MS);
      } catch {}
    },
    value(name, v) {
      if (values.has(name) || !Number.isFinite(v) || v < 0) return;
      values.set(name, { v: Math.round(v), sent: false });
    },
    longTask(ms) {
      lt.n++;
      lt.ms += ms;
    },
    beat() {
      const mb = env.heapMb();
      if (mb !== undefined && Number.isFinite(mb)) {
        const v = Math.round(mb);
        heap.push(v);
        if (heap.length > MAX_HEAP_SAMPLES) heap.shift();
        heapMax = Math.max(heapMax, v);
      }
      mark();
    },
    hide() {
      hidden = true;
      mark();
      heapValues();
      const b = body();
      if (!b) return;
      let queued = false;
      try {
        queued = env.beacon(b);
      } catch {}
      if (queued) taken(b);
    },
    show() {
      hidden = false;
      mark();
    },
    async flush() {
      if (flushing) return;
      const b = body();
      if (!b) return;
      flushing = true;
      let ok = false;
      try {
        ok = await env.post(b);
      } catch {}
      flushing = false;
      if (ok) taken(b);
    },
  };
  rum.beat();
  soon(START_MS);
  return rum;
}
const errorKey = (e: RumError) => `${e.kind}|${e.msg}|${e.src}|${e.line}`;

/** The first frame's script and line of a stack (Chrome "at f (url:1:2)", Safari/Firefox "f@url:1:2"). */
export function stackFrame(
  stack: unknown,
): { file: string; line: number } | null {
  if (typeof stack !== "string") return null;
  const m = /((?:https?|blob|[a-z-]+-extension):\/\/[^\s()]+?):(\d+):\d+/.exec(
    stack,
  );
  return m ? { file: m[1]!, line: Number(m[2]) } : null;
}
