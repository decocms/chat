import type { ClientClock } from "../../lib/client/clock";
import {
  RUM_REPORT_ERRORS,
  RUM_BOOT_ROOM_MAX_MS,
  RUM_ROUTES,
  RUM_REPORT_UNCLEAN,
  RUM_SESSION_ERRORS,
  RUM_VITALS_SAMPLE,
  RumDevice,
  errorSource,
  normalizeErrorMessage,
  routeKind,
  sampleQuantile,
  type RumError,
  type RumReportBody,
  type RumUnclean,
  type RumValue,
  type RumNavKind,
  type RumNavSource,
  NAV_MAX_MS,
  RUM_REPORT_NAVS,
  RUM_BUCKETS,
  TYPE_LAT_BOUNDS,
  FRAME_BOUNDS,
  JANK_MS,
  bucketOf,
  type RumHist,
} from "../../../shared/rum";
/**
 * Browser RUM, the part without the DOM (browser.ts wires it to the page). shared/rum.ts has the wire format.
 *
 * - Each page writes its device class, route kind, last heap sample, heartbeat time and `clean` flag to localStorage.
 *   The marker is clean while the page is hidden or gone (pagehide, visibilitychange hidden). Another page reports an
 *   unclean marker after DEAD_MS without a heartbeat. A stopped or temporarily stalled page can leave this signal.
 *   The observer sweeps on a heartbeat when its own previous beat is recent, so a machine waking from sleep gives
 *   the other pages time to beat again.
 * - A page reports once soon after it starts (it counts the session, with the boot marks), then when it is hidden
 *   (navigator.sendBeacon), and SOON_MS after a late room boot, a new error or a dead page it found. What a report
 *   carries counts as sent when it leaves. A failed POST puts it back, so a hide during a POST does not send it twice.
 * - Each value (LCP, INP, CLS, heap, boot) goes once; the counters (errors, long tasks) go as what is new. Heap goes
 *   at pagehide, or at a hide after HEAP_MIN_SAMPLES heartbeats (a phone seldom fires pagehide).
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
  /** Read once: a resize does not move the page to another class. */
  device(): RumDevice;
  /** The page is hidden at its start (a background tab). */
  hidden: boolean;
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
  /** A switch of room, thread or DM started; `navMeasured`: it painted its messages in `ms`. */
  navStarted(): void;
  navMeasured(
    kind: RumNavKind,
    src: RumNavSource,
    ms: number,
    more?: { idb?: number; render?: number; rows?: number },
  ): void;
  /** The thread that opened has a full screen of messages, `ms` after the input. */
  navFilled(src: RumNavSource, ms: number): void;
  /** Typing in the composer: a keystroke took `ms` to be on screen. */
  keystroke(ms: number): void;
  /** Typing in the composer: a frame took `ms`. */
  frame(ms: number): void;
  /** A room drawn from the local replica got the server's first answer; `fresh`: no new message in it. */
  synced(kind: "room" | "dm", fresh: boolean): void;
  /** An input event (pointerdown, keydown): only counted. */
  input(): void;
  /** A heap sample and a fresh heartbeat; dead pages of the device are looked for. */
  beat(): void;
  /** The page is hidden (`final`: it goes away, pagehide): its marker is clean, the report goes by beacon. */
  hide(final?: boolean): void;
  /** The page is visible again (also back from the back/forward cache). */
  show(): void;
  flush(): Promise<void>;
};
type Marker = {
  at: number;
  route: RumUnclean["route"];
  heap?: number;
  clean: boolean;
  dev?: RumDevice;
};
export const RUM_KEY = "vb:rum:pages";
export const BEAT_MS = 20_000;
/** A marker this old without `clean` is a dead page (a frozen visible tab still beats at least once a minute). */
export const DEAD_MS = 120_000;
/** The first report, and the delay after a new error or dead page. */
export const START_MS = 15_000;
export const SOON_MS = 10_000;
const MAX_MARKERS = 10;
/** Heap samples kept for the p95 (the last two hours of heartbeats); the max covers the whole page. */
const MAX_HEAP_SAMPLES = 360;
/** A hide sends the heap values only after this many samples (5 minutes of life); pagehide sends them at once. */
const HEAP_MIN_SAMPLES = 15;
/** Error texts that say nothing about the app. */
const IGNORED = /^(ResizeObserver loop|Script error\.?$)/;

export function createRum(env: RumEnvironment): Rum {
  const page = Math.floor(env.random() * 2 ** 48).toString(36);
  const sampled = env.random() < RUM_VITALS_SAMPLE;
  const dev = env.device();
  let started = false,
    hidden = env.hidden,
    lastBeat: number | undefined,
    errorsSeen = 0,
    lt = { n: 0, ms: 0 },
    timer: unknown,
    flushing = false,
    heapMax = 0;
  const heap: number[] = [];
  const values = new Map<RumValue, { v: number; sent: boolean }>();
  const errors = new Map<string, RumError>();
  const unclean: RumUnclean[] = [];
  let navs: NonNullable<RumReportBody["navs"]> = [];
  let syncs: NonNullable<RumReportBody["syncs"]> = [];
  let fills: NonNullable<RumReportBody["fills"]> = [];
  // Typing histograms (bucket counts and sum), what is not sent yet.
  const emptyHist = () => ({
    b: new Array<number>(RUM_BUCKETS).fill(0),
    sum: 0,
  });
  const typing = { lat: emptyHist(), frame: emptyHist() };
  /** Typing time in frames over JANK_MS, ms. */
  let typingSlow = 0;
  const histOut = (h: { b: number[]; sum: number }): RumHist | undefined =>
    h.b.some((c) => c > 0)
      ? { b: [...h.b], sum: Math.min(86_400_000, Math.round(h.sum)) }
      : undefined;
  const histMove = (
    h: { b: number[]; sum: number },
    d: RumHist | undefined,
    sign: 1 | -1,
  ) => {
    if (!d) return;
    d.b.forEach((c, i) => {
      h.b[i] = Math.min(1_000_000, Math.max(0, (h.b[i] ?? 0) + sign * c));
    });
    h.sum = Math.max(0, h.sum + sign * d.sum);
  };
  const histAdd = (
    h: { b: number[]; sum: number },
    bounds: readonly number[],
    v: number,
  ) => {
    const i = bucketOf(bounds, v);
    h.b[i] = Math.min(1_000_000, h.b[i]! + 1);
    h.sum += v;
  };
  let counts = { navs: 0, inputs: 0 };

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
  /** Writes this page's marker; `sweep`: takes the dead pages out (each one is reported by the page that finds it). */
  function mark(sweep = false) {
    const markers = read(),
      now = env.now();
    for (const [id, m] of Object.entries(markers)) {
      if (id === page) continue;
      if (!m || typeof m.at !== "number" || m.clean) delete markers[id];
      else if (sweep && now - m.at > DEAD_MS) {
        delete markers[id];
        if (unclean.length < RUM_REPORT_UNCLEAN) {
          const origin = RumDevice.safeParse(m.dev);
          unclean.push({
            // Another build wrote it: only known values go (the server refuses a report with others).
            route: RUM_ROUTES.includes(m.route) ? m.route : "other",
            ...(typeof m.heap === "number" && m.heap >= 0 && m.heap <= 65_536
              ? { heap: m.heap }
              : {}),
            ...(origin.success ? { dev: origin.data } : {}),
          });
        }
      }
    }
    const last = heap[heap.length - 1];
    markers[page] = {
      at: now,
      route: routeKind(env.path()),
      ...(last !== undefined ? { heap: last } : {}),
      clean: hidden,
      dev,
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
  function heapValues(final: boolean) {
    if (!heap.length || values.has("heap_p95")) return;
    if (!final && heap.length < HEAP_MIN_SAMPLES) return;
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
      dev,
      ...(!started ? { start: true, sampled } : {}),
      ...(Object.keys(vals).length ? { values: vals } : {}),
      ...(lt.n ? { lt: { n: lt.n, ms: Math.round(lt.ms) } } : {}),
      ...(errs.length ? { errors: errs } : {}),
      ...(dead.length ? { unclean: dead } : {}),
      ...(navs.length ? { navs: navs.slice(0, RUM_REPORT_NAVS) } : {}),
      ...(syncs.length ? { syncs: syncs.slice(0, RUM_REPORT_NAVS) } : {}),
      ...(fills.length ? { fills: fills.slice(0, RUM_REPORT_NAVS) } : {}),
      ...(() => {
        const lat = histOut(typing.lat),
          frame = histOut(typing.frame);
        return lat || frame
          ? {
              typing: {
                ...(lat ? { lat } : {}),
                ...(frame
                  ? {
                      frame,
                      slow: Math.min(86_400_000, Math.round(typingSlow)),
                    }
                  : {}),
              },
            }
          : {};
      })(),
      ...(counts.navs || counts.inputs
        ? {
            counts: {
              ...(counts.navs ? { navs: counts.navs } : {}),
              ...(counts.inputs ? { inputs: counts.inputs } : {}),
            },
          }
        : {}),
    };
    return b.start ||
      b.values ||
      b.lt ||
      b.errors ||
      b.unclean ||
      b.navs ||
      b.syncs ||
      b.fills
      ? b
      : // Counters and typing alone wait for something else to go (a hide sends them).
        (b.counts || b.typing) && hidden
        ? b
        : null;
  }
  /** `b` leaves: what it carries is sent. */
  function take(b: RumReportBody) {
    if (b.start) started = true;
    for (const k of Object.keys(b.values ?? {}) as RumValue[]) {
      const x = values.get(k);
      if (x) x.sent = true;
    }
    if (b.lt)
      lt = { n: Math.max(0, lt.n - b.lt.n), ms: Math.max(0, lt.ms - b.lt.ms) };
    for (const e of b.errors ?? []) {
      const key = errorKey(e),
        now = errors.get(key);
      if (!now) continue;
      if (now.n <= e.n) errors.delete(key);
      else errors.set(key, { ...now, n: now.n - e.n });
    }
    unclean.splice(0, b.unclean?.length ?? 0);
    navs.splice(0, b.navs?.length ?? 0);
    syncs.splice(0, b.syncs?.length ?? 0);
    fills.splice(0, b.fills?.length ?? 0);
    histMove(typing.lat, b.typing?.lat, -1);
    histMove(typing.frame, b.typing?.frame, -1);
    typingSlow = Math.max(0, typingSlow - (b.typing?.slow ?? 0));
    counts = {
      navs: Math.max(0, counts.navs - (b.counts?.navs ?? 0)),
      inputs: Math.max(0, counts.inputs - (b.counts?.inputs ?? 0)),
    };
  }
  /** `b` did not arrive: what it carried is not sent again. */
  function putBack(b: RumReportBody) {
    if (b.start) started = false;
    for (const k of Object.keys(b.values ?? {}) as RumValue[]) {
      const x = values.get(k);
      if (x) x.sent = false;
    }
    if (b.lt) lt = { n: lt.n + b.lt.n, ms: lt.ms + b.lt.ms };
    for (const e of b.errors ?? []) {
      const key = errorKey(e),
        now = errors.get(key);
      errors.set(key, now ? { ...now, n: Math.min(10_000, now.n + e.n) } : e);
    }
    unclean.unshift(...(b.unclean ?? []));
    unclean.splice(RUM_REPORT_UNCLEAN);
    navs = [...(b.navs ?? []), ...navs].slice(0, RUM_REPORT_NAVS);
    syncs = [...(b.syncs ?? []), ...syncs].slice(0, RUM_REPORT_NAVS);
    fills = [...(b.fills ?? []), ...fills].slice(0, RUM_REPORT_NAVS);
    histMove(typing.lat, b.typing?.lat, 1);
    histMove(typing.frame, b.typing?.frame, 1);
    typingSlow += b.typing?.slow ?? 0;
    counts = {
      navs: counts.navs + (b.counts?.navs ?? 0),
      inputs: counts.inputs + (b.counts?.inputs ?? 0),
    };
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
      const rounded = Math.round(v);
      if (name === "boot_room" && rounded > RUM_BOOT_ROOM_MAX_MS) return;
      values.set(name, { v: rounded, sent: false });
      // A POST in flight schedules its own follow-up on success.
      if (name === "boot_room" && started && !flushing && !hidden)
        soon(SOON_MS);
    },
    longTask(ms) {
      lt.n++;
      lt.ms += ms;
    },
    navStarted() {
      counts.navs = Math.min(100_000, counts.navs + 1);
    },
    navMeasured(kind, src, ms, more = {}) {
      if (!Number.isFinite(ms) || ms < 0 || ms > NAV_MAX_MS) return;
      if (navs.length >= RUM_REPORT_NAVS) return;
      const ok = (v: number | undefined, max: number) =>
        v !== undefined && Number.isFinite(v) && v >= 0 && v <= max;
      navs.push({
        kind,
        src,
        ms: Math.round(ms),
        ...(ok(more.idb, NAV_MAX_MS) ? { idb: Math.round(more.idb!) } : {}),
        ...(ok(more.render, ms) ? { render: Math.round(more.render!) } : {}),
        ...(ok(more.rows, 100_000) ? { rows: Math.round(more.rows!) } : {}),
      });
      // A full batch goes soon; else it rides the next report.
      if (navs.length >= RUM_REPORT_NAVS) soon(SOON_MS);
    },
    navFilled(src, ms) {
      if (Number.isFinite(ms) && ms >= 0 && ms <= NAV_MAX_MS)
        if (fills.length < RUM_REPORT_NAVS)
          fills.push({ src, ms: Math.round(ms) });
    },
    synced(kind, fresh) {
      if (syncs.length < RUM_REPORT_NAVS) syncs.push({ kind, fresh });
    },
    keystroke(ms) {
      // Over 10 s is not typing (a sleep the page did not see as a hide).
      if (Number.isFinite(ms) && ms >= 0 && ms <= 10_000)
        histAdd(typing.lat, TYPE_LAT_BOUNDS, ms);
    },
    frame(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || ms > 1_000) return;
      histAdd(typing.frame, FRAME_BOUNDS, ms);
      if (ms > JANK_MS) typingSlow += ms;
    },
    input() {
      counts.inputs = Math.min(1_000_000, counts.inputs + 1);
    },
    beat() {
      const mb = env.heapMb();
      if (mb !== undefined && Number.isFinite(mb)) {
        const v = Math.round(mb);
        heap.push(v);
        if (heap.length > MAX_HEAP_SAMPLES) heap.shift();
        heapMax = Math.max(heapMax, v);
      }
      const now = env.now();
      // A late own heartbeat: the machine slept, so the other pages' markers are old for the same reason.
      mark(lastBeat !== undefined && now - lastBeat <= DEAD_MS);
      lastBeat = now;
    },
    hide(final = false) {
      hidden = true;
      mark();
      heapValues(final);
      const b = body();
      if (!b) return;
      take(b);
      let queued = false;
      try {
        queued = env.beacon(b);
      } catch {}
      if (!queued) putBack(b);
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
      take(b);
      let ok = false;
      try {
        ok = await env.post(b);
      } catch {}
      flushing = false;
      // A failed POST waits for the next error or hide (the beacon); what came meanwhile goes soon.
      if (!ok) putBack(b);
      else if (body()) soon(SOON_MS);
    },
  };
  // The first marker; dead pages are looked for at the next heartbeat.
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
