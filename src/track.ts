import { record } from "../shared/validation";
// First-party analytics: the Worker is the collector, events are D1 rows
// (same pattern as holocard). track() never breaks a request: errors are logged.
// Every new surface ships with at least one track() call.
// No import of ./index: the switches and the hub's reports (src/switchSettle.ts, src/agentPresence.ts) import this, and
// their tests type-check without the Worker's Env.

type Dims = Record<string, string | number | boolean | undefined>;

export interface TrackOpts {
  user?: string | null;
  path?: string;
  visitor?: string;
  country?: string;
  dims?: Dims;
}

/** dims as JSON in ≤512 chars, always valid: the longest string is shortened (by code point) until it fits.
 *  Slicing the JSON itself left rows SQLite's json_extract refuses ("malformed JSON"), e.g. report_issue's 500-char `what`. */
export function fitDims(dims: Record<string, unknown>, max = 512) {
  const d = { ...dims };
  let s = JSON.stringify(d);
  while (s.length > max) {
    const k = Object.keys(d).filter((x) => typeof d[x] === "string").sort((a, b) => String(d[b]).length - String(d[a]).length)[0];
    if (!k) return null;
    const cps = Array.from(String(d[k]));
    d[k] = cps.slice(0, Math.max(0, cps.length - Math.max(2, Math.floor((s.length - max) / 2)))).join("") + "…"; // ≥ half the excess: an emoji is 2 chars of JSON
    if (cps.length <= 1) delete d[k];
    s = JSON.stringify(d);
  }
  return s;
}

/** The part of D1 that track() uses. Code that holds a narrower D1 type (its tests run without the Workers types, e.g.
 *  src/switchSettle.ts) passes that one. */
export type TrackDb = { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } } };

// --- OTel stats-lake emit (fans-counter) ---
// Module-scoped per-request context: set once at the top of the fetch handler via setOtelContext(),
// read by track() to fire an OTLP log. No changes to the 60+ track() call sites.
let _waitUntil: ((p: Promise<unknown>) => void) | null = null;
let _otelEndpoint: string | null = null;
let _otelToken: string | null = null;

/** Call once per request in the main fetch handler. DOs don't need this (I/O survives naturally). */
export function setOtelContext(
  waitUntil: (p: Promise<unknown>) => void,
  endpoint?: string,
  token?: string,
) {
  _waitUntil = waitUntil;
  _otelEndpoint = endpoint ?? null;
  _otelToken = token ?? null;
}

function emitOtelLog(name: string, opts: TrackOpts): void {
  if (!_otelEndpoint || !_otelToken || !_waitUntil) return;
  const now = Date.now();
  const attrs: Array<{ key: string; value: { stringValue: string } }> = [
    { key: "event_name", value: { stringValue: name } },
  ];
  if (opts.user) attrs.push({ key: "user_email", value: { stringValue: opts.user } });
  if (opts.path) attrs.push({ key: "path", value: { stringValue: opts.path } });
  if (opts.country) attrs.push({ key: "country", value: { stringValue: opts.country } });
  if (opts.dims) {
    for (const [k, v] of Object.entries(opts.dims)) {
      if (v !== undefined) attrs.push({ key: `dims.${k}`, value: { stringValue: String(v) } });
    }
  }
  const body = {
    resourceLogs: [{
      resource: {
        attributes: [
          { key: "service.name", value: { stringValue: "decochat" } },
          { key: "deployment.environment", value: { stringValue: "production" } },
        ],
      },
      scopeLogs: [{
        logRecords: [{
          timeUnixNano: String(now * 1_000_000),
          body: { stringValue: name },
          attributes: attrs,
          severityText: "INFO",
        }],
      }],
    }],
  };
  const p = fetch(`${_otelEndpoint}/v1/logs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${_otelToken}`,
    },
    body: JSON.stringify(body),
  }).then(
    (r) => { if (!r.ok) console.error("otel emit", r.status); r.body?.cancel(); },
    () => {},
  );
  _waitUntil(p);
}

export async function track(env: { DB: TrackDb }, name: string, opts: TrackOpts = {}): Promise<void> {
  try {
    const dims = opts.dims ? Object.fromEntries(Object.entries(opts.dims).filter(([, v]) => v !== undefined)) : null;
    await env.DB.prepare(`INSERT INTO events (name, path, visitor, country, user, dims, ts) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(
        name,
        opts.path ?? null,
        opts.visitor ?? null,
        opts.country ?? null,
        opts.user ?? null,
        dims ? fitDims(dims) : null,
        Date.now(),
      )
      .run();
    emitOtelLog(name, opts);
  } catch (error) {
    console.error("track failed", { name, error: String(error) });
  }
}

/** Cookieless daily visitor id: hash of secret + UTC day + ip + ua. Rotates daily, never follows a person across days. */
export async function visitorHash(env: { SESSION_SECRET: string }, request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "";
  const ua = request.headers.get("user-agent") ?? "";
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${env.SESSION_SECRET}:${day}:${ip}:${ua}`));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** IP reduced to a network range: enough to spot a scanner, never a person. */
const ipRange = (ip: string) =>
  !ip ? undefined : ip.includes(":") ? `${ip.split(":").slice(0, 3).join(":")}::/48` : `${ip.split(".").slice(0, 3).join(".")}.0/24`;

/** Request-level context for a page view: visitor, country and the dims the traffic screen slices by. */
export async function requestContext(env: { SESSION_SECRET: string }, request: Request, response?: Response): Promise<TrackOpts> {
  const raw:unknown=Reflect.get(request,"cf");
  const cf=record(raw)?raw:{};
  const asn=cf.asn;
  const url = new URL(request.url);
  return {
    path: url.pathname.startsWith("/b/") ? "/b/:id" : url.pathname,
    visitor: await visitorHash(env, request),
    country: typeof cf.country === "string" ? cf.country : undefined,
    dims: {
      ref: request.headers.get("referer")?.slice(0, 200) || undefined,
      ua: request.headers.get("user-agent")?.slice(0, 200) || undefined,
      asn: (typeof asn === "string" || (typeof asn === "number" && Number.isFinite(asn))) && asn ? String(asn) : undefined,
      asOrg: typeof cf.asOrganization === "string" ? cf.asOrganization : undefined,
      colo: typeof cf.colo === "string" ? cf.colo : undefined,
      ip: ipRange(request.headers.get("cf-connecting-ip") ?? ""),
      utm: url.searchParams.get("utm_source") || undefined,
      status: response?.status,
    },
  };
}
