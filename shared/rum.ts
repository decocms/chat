// Browser RUM (real-user monitoring): what the app's page sees of itself (web/features/rum/), sent with
// POST /api/metrics/rum and rolled up on arrival (src/rum.ts) into D1 `rum_rollup` (one row per hour, metric and
// device class, with fixed histogram buckets) and `rum_errors` (one row per error fingerprint). No session ids, no
// emails, no URLs, no message text: the device class, coarse numbers, and normalized error messages.
// Browser-safe, no I/O: the schemas, the buckets, the quantiles and the error normalization.
import * as z from "zod/mini";

/** Share of page sessions that watch Web Vitals (PerformanceObserver: LCP, INP, CLS, long tasks). Errors, unclean
 *  exits, boot marks and heap (one read per heartbeat, which the unclean-exit marker needs anyway) are 100%. */
export const RUM_VITALS_SAMPLE = 0.2;
/** The most errors one report carries, and the most one page sends in its life. */
export const RUM_REPORT_ERRORS = 20;
export const RUM_SESSION_ERRORS = 100;
/** The most unclean exits of earlier pages one report carries. */
export const RUM_REPORT_UNCLEAN = 5;
/** New error fingerprints a UTC day may add to `rum_errors` (more still count in the rollup). */
export const RUM_NEW_ERRORS_PER_DAY = 200;
/** Days of RUM rows the cron keeps. */
export const RUM_KEEP_DAYS = 30;
export const RUM_BODY_MAX = 16 * 1024;
/** The longest normalized error message (UTF-16 units, as zod and JSON count). */
export const RUM_MSG_MAX = 160;

export const RUM_OS = ["ios", "android", "desktop"] as const;
export const RUM_BROWSERS = [
  "chrome",
  "safari",
  "firefox",
  "edge",
  "samsung",
  "other",
] as const;
/** Viewport width: s < 640 px, m < 901 px (the app's mobile breakpoint), l otherwise. */
export const RUM_VIEWPORTS = ["s", "m", "l"] as const;
export const RUM_ROUTES = ["home", "room", "profile", "other"] as const;
export type RumRoute = (typeof RUM_ROUTES)[number];

export const RumDevice = z.object({
  os: z.enum(RUM_OS),
  br: z.enum(RUM_BROWSERS),
  // Accept reports and saved exit markers from older web clients.
  app: z.pipe(
    z.enum(["web", "pwa"]),
    z.transform(() => "web" as const),
  ),
  vw: z.enum(RUM_VIEWPORTS),
});
export type RumDevice = z.infer<typeof RumDevice>;
/** The rollup's device key: "ios/safari/web/s". */
export const deviceKey = (d: RumDevice) => `${d.os}/${d.br}/${d.app}/${d.vw}`;

// Histogram upper bounds (15 bounds + one overflow bucket = 16 columns b0…b15 in `rum_rollup`).
const MS_BOUNDS = [
  50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 8000,
  15000,
];
const HEAP_BOUNDS = [
  25, 50, 75, 100, 150, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000,
];
/** CLS × 1000 (0.1 = 100). */
const CLS_BOUNDS = [
  10, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2500,
];
/** A share in percent (IndexedDB coverage). */
const PCT_BOUNDS = [0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 98, 99, 100];
export const RUM_BUCKETS = 16;
/** The measured values (one per page session, at most): their unit and histogram bounds. */
export const RUM_VALUES = {
  /** Largest Contentful Paint, ms. */
  lcp: MS_BOUNDS,
  /** Interaction to Next Paint (approximate: the worst interaction, or the 98th percentile past 50), ms. */
  inp: MS_BOUNDS,
  /** Cumulative Layout Shift × 1000. */
  cls: CLS_BOUNDS,
  /** Navigation start → the app's first frame (performance.mark "vb:app"), ms. */
  boot_app: MS_BOUNDS,
  /** Navigation start → the first messages of the room the page opened on ("vb:room"), ms. */
  boot_room: MS_BOUNDS,
  /** The page's JS heap (performance.memory, Chrome only), p95 and max of its samples, MB. */
  heap_p95: HEAP_BOUNDS,
  heap_max: HEAP_BOUNDS,
  /** Share of your rooms (cov_room) and DMs (cov_dm) saved in IndexedDB when the page starts, %. Threads are not
   *  counted: that needs each room's body. */
  cov_room: PCT_BOUNDS,
  cov_dm: PCT_BOUNDS,
} as const;
export type RumValue = keyof typeof RUM_VALUES;

/** Navigation: a switch of room, thread or DM, from the person's click, key or back (or the switch itself when no
 *  input came in NAV_INTENT_MS) to the first paint of its messages. 100% of pages: it is a few timestamps. */
export const RUM_NAV_KINDS = ["room", "thread", "dm"] as const;
/** Where the painted messages came from. The local replica is IndexedDB, or the open room in memory.
 *  - idb_full: from the local replica, before the server's answer (a thread: it had messages when it opened).
 *  - idb_partial_plus_network: the room was local, but the view waited for the server (a thread: empty when it
 *    opened, its messages came from the server).
 *  - network_only: no local replica of the room.
 *  - prefetch_hit, prefetch_miss: this app does not send them. An open tab with an older app can (the thread prefetch,
 *    a trial that is gone), and a source that is not here would refuse its whole report. Remove from 2027-01-15. */
export const RUM_NAV_SOURCES = [
  "idb_full",
  "idb_partial_plus_network",
  "network_only",
  "prefetch_hit",
  "prefetch_miss",
] as const;
export type RumNavKind = (typeof RUM_NAV_KINDS)[number];
export type RumNavSource = (typeof RUM_NAV_SOURCES)[number];
export const NAV_BOUNDS = [
  16, 33, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2500, 5000, 10000,
];
/** A switch that takes longer is not a measure (a hidden tab, a sleep): it is dropped. */
export const NAV_MAX_MS = 30_000;
export const NAV_INTENT_MS = 5_000;
export const RUM_REPORT_NAVS = 30;
/** The rollup metric of a navigation: "nav:room:cache". */
export const navMetric = (kind: RumNavKind, src: RumNavSource) =>
  `nav:${kind}:${src}`;
/** A thread's screen is full with this many messages: a room keeps the newest five of each thread, so the first paint
 *  of a thread is often only those, and the rest comes from the server. */
export const NAV_FILL_ROWS = 15;
/** The rollup metric of a thread's fill: the input → a full screen of messages, ms. A shorter thread has none. */
export const fillMetric = (src: RumNavSource) => `nav_fill:${src}`;
/** Typing: a keystroke's latency (input event → the next frame on screen), ms. */
export const TYPE_LAT_BOUNDS = [
  8, 16, 24, 33, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 2000, 5000,
];
/** Typing: a frame's duration while the composer is being typed in, ms. Over JANK_MS is a janky frame. */
export const FRAME_BOUNDS = [
  8, 12, 17, 20, 25, 33, 42, 50, 67, 83, 100, 150, 200, 300, 500,
];
export const JANK_MS = 50;
/** The messages drawn at a switch's paint. */
export const ROWS_BOUNDS = [
  5, 10, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 2000,
];
/** The histogram bounds of a rollup metric (or its family: "nav", "unclean"); null for a counter. */
export function boundsOf(metric: string): readonly number[] | null {
  if (metric in RUM_VALUES) return RUM_VALUES[metric as RumValue];
  const family = metric.split(":")[0];
  if (
    family === "nav" ||
    family === "nav_fill" ||
    family === "render" ||
    metric === "idb_read"
  )
    return NAV_BOUNDS;
  if (metric === "type_lat") return TYPE_LAT_BOUNDS;
  if (metric === "type_jank") return FRAME_BOUNDS;
  if (family === "nav_rows") return ROWS_BOUNDS;
  if (metric === "unclean" || metric.startsWith("unclean:"))
    return RUM_VALUES.heap_max;
  return null;
}
const value = (max: number) => z.number().check(z.minimum(0), z.maximum(max));
export const RUM_BOOT_ROOM_MAX_MS = 600_000;
export const RumValues = z.object({
  lcp: z.optional(value(600_000)),
  inp: z.optional(value(600_000)),
  cls: z.optional(value(100_000)),
  boot_app: z.optional(value(600_000)),
  boot_room: z.optional(value(RUM_BOOT_ROOM_MAX_MS)),
  heap_p95: z.optional(value(65_536)),
  heap_max: z.optional(value(65_536)),
  cov_room: z.optional(value(100)),
  cov_dm: z.optional(value(100)),
});
export type RumValues = z.infer<typeof RumValues>;

export const RumError = z.object({
  /** error = window.onerror; rejection = an unhandled promise rejection. */
  kind: z.enum(["error", "rejection"]),
  /** normalizeErrorMessage's output. */
  msg: z.string().check(z.maxLength(RUM_MSG_MAX)),
  /** The script's file name (no path, no query, no build hash), "inline" or "". */
  src: z.string().check(z.maxLength(80)),
  line: z.int().check(z.minimum(0), z.maximum(10_000_000)),
  /** How many times this page saw it since its last report. */
  n: z.int().check(z.minimum(1), z.maximum(10_000)),
});
export type RumError = z.infer<typeof RumError>;
export const RumUnclean = z.object({
  /** The route kind the dead page was on, and its last heap sample (MB), if the browser has one. */
  route: z.enum(RUM_ROUTES),
  heap: z.optional(value(65_536)),
  /** The class of the page whose marker stopped. Legacy markers omit it. */
  dev: z.optional(RumDevice),
});
export type RumUnclean = z.infer<typeof RumUnclean>;

/** A histogram made in the page: the count of each bucket (RUM_BUCKETS) and the sum of the values. */
const Hist = z.object({
  b: z
    .array(z.int().check(z.minimum(0), z.maximum(1_000_000)))
    .check(z.maxLength(16)),
  sum: value(86_400_000),
});
export type RumHist = z.infer<typeof Hist>;

/** POST /api/metrics/rum (also the body of the page's beacon). Each value goes once per page session; the counters
 *  (errors, long tasks) are what is new since the page's last report. */
export const RumReportBody = z.object({
  dev: RumDevice,
  /** The first report of this page session: it counts one session. */
  start: z.optional(z.boolean()),
  /** This session watches Web Vitals (RUM_VITALS_SAMPLE). Counted on `start`. */
  sampled: z.optional(z.boolean()),
  values: z.optional(RumValues),
  /** Long tasks since the last report: how many, and their total duration (ms). */
  lt: z.optional(
    z.object({
      n: z.int().check(z.minimum(0), z.maximum(100_000)),
      ms: value(86_400_000),
    }),
  ),
  errors: z.optional(z.array(RumError).check(z.maxLength(RUM_REPORT_ERRORS))),
  /** Earlier pages on this device that ended without pagehide or a hidden page (a crash, an OOM, a kill). */
  unclean: z.optional(
    z.array(RumUnclean).check(z.maxLength(RUM_REPORT_UNCLEAN)),
  ),
  /** Navigations measured since the last report (kind, source, ms). */
  navs: z.optional(
    z
      .array(
        z.object({
          kind: z.enum(RUM_NAV_KINDS),
          src: z.enum(RUM_NAV_SOURCES),
          ms: value(NAV_MAX_MS),
          /** The IndexedDB read of the room for this view, ms (a room not in memory). */
          idb: z.optional(value(NAV_MAX_MS)),
          /** Render: the view had its messages (from IndexedDB, memory or the server) → their paint, ms. The rest of
           *  `ms` is the wait for the data. */
          render: z.optional(value(NAV_MAX_MS)),
          /** Messages drawn at the paint. */
          rows: z.optional(z.int().check(z.minimum(0), z.maximum(100_000))),
        }),
      )
      .check(z.maxLength(RUM_REPORT_NAVS)),
  ),
  /** Threads that filled the screen since the last report (NAV_FILL_ROWS messages): source and ms. */
  fills: z.optional(
    z
      .array(z.object({ src: z.enum(RUM_NAV_SOURCES), ms: value(NAV_MAX_MS) }))
      .check(z.maxLength(RUM_REPORT_NAVS)),
  ),
  /** Rooms opened from the local replica, when the server's first answer came: `fresh` = it brought no new
   *  message (the replica was up to date). */
  syncs: z.optional(
    z
      .array(z.object({ kind: z.enum(["room", "dm"]), fresh: z.boolean() }))
      .check(z.maxLength(RUM_REPORT_NAVS)),
  ),
  /** Typing in the composer since the last report, as histograms (bucket counts by TYPE_LAT_BOUNDS and
   *  FRAME_BOUNDS, and the sum in ms). Never any text. */
  typing: z.optional(
    z.object({
      lat: z.optional(Hist),
      frame: z.optional(Hist),
      /** Of the frames' time, the ms in frames over JANK_MS. */
      slow: z.optional(value(86_400_000)),
    }),
  ),
  /** Since the last report: switches started (measured or not) and input events (pointerdown, keydown). */
  counts: z.optional(
    z.object({
      navs: z.optional(z.int().check(z.minimum(0), z.maximum(100_000))),
      inputs: z.optional(z.int().check(z.minimum(0), z.maximum(1_000_000))),
    }),
  ),
});
export type RumReportBody = z.infer<typeof RumReportBody>;

/** The histogram bucket of a value (0 … RUM_BUCKETS - 1). */
export function bucketOf(bounds: readonly number[], v: number) {
  const i = bounds.findIndex((b) => v <= b);
  return i < 0 ? bounds.length : i;
}

/** A quantile from histogram counts, linear inside its bucket; `over`: it is past the last bound (the value is that
 *  bound). null without counts. */
export function histQuantile(
  bounds: readonly number[],
  counts: readonly number[],
  q: number,
): { v: number; over: boolean } | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  const rank = Math.max(1, Math.ceil(q * total));
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    const c = counts[i] ?? 0;
    if (seen + c >= rank) {
      if (i >= bounds.length)
        return { v: bounds[bounds.length - 1] ?? 0, over: true };
      const lo = i === 0 ? 0 : bounds[i - 1]!,
        hi = bounds[i]!;
      return {
        v: Math.round(lo + ((hi - lo) * (rank - seen)) / c),
        over: false,
      };
    }
    seen += c;
  }
  return null;
}

const EMAIL = /[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi;
const URL_RE =
  /\b(?:https?|wss?|blob|data|chrome-extension|moz-extension|safari-web-extension):(?:\/\/)?[^\s"'<>()]+/gi;
/** An app path with an id or a handle in it: "/b/f94aedb83899/…", "/u/ana". */
const PATH = /(^|[\s(:'"`])\/[\w.~%@-]+(?:\/[\w.~%@-]*)+/g;
const QUOTED = /(["'`])((?:(?!\1).)*?)\1/g;
/** A quoted name that says what failed (a property, a method, a type), not data: an identifier, 40 characters at most. */
const NAME = /^[A-Za-z_$][\w$.]{0,39}$/;
/** Errors that quote their input (JSON.parse, a selector): every quote goes, also a single word of a message. */
const QUOTES_INPUT = /JSON|selector|token|identifier|character/i;
/** Hex ids, and mixed letter-and-digit tokens of 10+ characters (base62 ids, nanoids, keys). */
const IDISH =
  /\b(?:(?=[0-9a-f_-]*\d)[0-9a-f_-]{8,}|(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{10,})\b/gi;
const LONG_NUM = /\d{4,}/g;
/** An error message without personal data or ids: emails, URLs, app paths, ids and long numbers become
 *  placeholders; quoted text becomes "…" unless it is a short name (all quotes go when the error quotes its input);
 *  whitespace collapses; at most RUM_MSG_MAX UTF-16 units (no half emoji). */
export function normalizeErrorMessage(raw: unknown) {
  const text = typeof raw === "string" ? raw : String(raw ?? "");
  const all = QUOTES_INPUT.test(text);
  const out = text
    .slice(0, 2000)
    .replace(URL_RE, "<url>")
    .replace(EMAIL, "<email>")
    .replace(PATH, "$1<path>")
    .replace(QUOTED, (m, q: string, inner: string) =>
      !all && NAME.test(inner) ? m : `${q}…${q}`,
    )
    .replace(IDISH, "<id>")
    .replace(LONG_NUM, "<n>")
    .replace(/\s+/g, " ")
    .trim();
  let cut = out.slice(0, RUM_MSG_MAX);
  // A cut between the two halves of an emoji leaves a lone high surrogate.
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut;
}
/** A script's file name for an error: no origin, path, query or fragment, and the build hash out of a Vite chunk
 *  ("index-B3x9_kQa.js" → "index.js"). "" when none, "inline" for the page itself, "ext" for an extension, "blob"
 *  for a blob or data script, "other" for a name that is not a plain file name. The server runs it again. */
export function errorSource(file: unknown, pageUrl = "") {
  if (typeof file !== "string" || !file) return "";
  if (/^(chrome|moz|safari-web)-extension:/.test(file)) return "ext";
  if (/^(blob|data):/.test(file)) return "blob";
  const path = file.split(/[?#]/)[0]!;
  if (pageUrl && path === pageUrl.split(/[?#]/)[0]) return "inline";
  const base = (path.slice(path.lastIndexOf("/") + 1) || "inline").replace(
    /-[A-Za-z0-9_-]{8}(?=\.m?js$)/,
    "",
  );
  return /^[\w.-]{1,80}$/.test(base) &&
    !new RegExp(IDISH.source, "i").test(base.replace(/\.m?js$/, ""))
    ? base
    : "other";
}
/** The route kind of a path: "/" home, "/b/…" a room, "/u/…" a profile. */
export function routeKind(path: string): RumRoute {
  if (path === "/" || path === "") return "home";
  if (path.startsWith("/b/")) return "room";
  if (path.startsWith("/u/")) return "profile";
  return "other";
}
/** The coarse device class from the user agent (the agent string itself is not sent). */
export function deviceClass(
  ua: string,
  opts: { width: number; touchMac?: boolean },
): RumDevice {
  const ios = /iP(hone|ad|od)/.test(ua) || (!!opts.touchMac && /Mac/.test(ua));
  const os = ios ? "ios" : /Android/.test(ua) ? "android" : "desktop";
  const br = /SamsungBrowser/.test(ua)
    ? "samsung"
    : /Edg(e|A|iOS)?\//.test(ua)
      ? "edge"
      : /Firefox\/|FxiOS/.test(ua)
        ? "firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "chrome"
          : /Safari\//.test(ua) && /Version\//.test(ua)
            ? "safari"
            : ios
              ? "safari" // an iOS in-app web view: WebKit
              : "other";
  return {
    os,
    br,
    app: "web",
    vw: opts.width < 640 ? "s" : opts.width < 901 ? "m" : "l",
  };
}
/** Nearest-rank quantile of samples (any order); undefined without samples. */
export function sampleQuantile(values: readonly number[], q: number) {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  ];
}
