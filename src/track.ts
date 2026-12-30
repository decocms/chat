import { record } from "../shared/validation";
import { productWrites, type Write } from "./productData";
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

type Bound = { run(): Promise<unknown> };
/** The part of D1 that track() uses. Code that holds a narrower D1 type (its tests run without the Workers types, e.g.
 *  src/switchSettle.ts) passes that one. */
export type TrackDb = { prepare(sql: string): { bind(...values: unknown[]): Bound }; batch?(statements: Bound[]): Promise<unknown> };

/** The event and its product rows (src/productData.ts) in one transaction, so they never disagree. Before the
 *  migration made the tables (the first seconds of a deploy), only the event. */
async function insert(db: TrackDb, event: Write, also: Write[]) {
  const bound = ({ sql, binds }: Write) => db.prepare(sql).bind(...binds);
  if (!also.length || !db.batch) {
    for (const w of [event, ...also]) await bound(w).run();
    return;
  }
  try {
    await db.batch([event, ...also].map(bound));
  } catch (error) {
    if (!/no such table/i.test(String(error))) throw error;
    await bound(event).run();
  }
}

// --- OTel stats-lake emit (fans-counter) ---
// Reads OTEL_ENDPOINT and OTEL_AUTH_TOKEN from the env that track() already receives,
// so it works in Worker fetch, Durable Objects and scheduled — no module-scoped state.
// Only the events fans-counter needs are emitted; free-text dims are dropped.

const OTEL_EVENTS = new Set([
  "message", "login", "signup", "ai_run", "agent_call",
  "book_created", "file_uploaded", "invite_sent",
]);

type OtelEnv = { OTEL_ENDPOINT?: string; OTEL_AUTH_TOKEN?: string; DECO_ENV_NAME?: string };

/** A copy of the event to the collector. Never rejects; it can take 3 s. */
export function emitOtelLog(env: OtelEnv, name: string, user: string | null | undefined): Promise<void> {
  if (!env.OTEL_ENDPOINT || !env.OTEL_AUTH_TOKEN) return Promise.resolve();
  if (!OTEL_EVENTS.has(name) || !user) return Promise.resolve();
  const now = Date.now();
  const body = {
    resourceLogs: [{
      resource: {
        attributes: [
          { key: "service.name", value: { stringValue: "decochat" } },
          { key: "deployment.environment", value: { stringValue: env.DECO_ENV_NAME ?? "production" } },
        ],
      },
      scopeLogs: [{
        logRecords: [{
          timeUnixNano: String(now * 1_000_000),
          body: { stringValue: name },
          attributes: [
            { key: "decochat.event_name", value: { stringValue: name } },
            { key: "decochat.user_email", value: { stringValue: user } },
          ],
          severityText: "INFO",
          severityNumber: 9,
        }],
      }],
    }],
  };
  return fetch(`${env.OTEL_ENDPOINT}/v1/logs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.OTEL_AUTH_TOKEN}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  }).then(
    (r) => { if (!r.ok) console.error("otel emit", r.status); r.body?.cancel(); },
    () => {},
  );
}

export async function track(env: { DB: TrackDb } & Partial<OtelEnv>, name: string, opts: TrackOpts = {}): Promise<void> {
  try {
    const dims = opts.dims ? Object.fromEntries(Object.entries(opts.dims).filter(([, v]) => v !== undefined)) : null;
    const ts = Date.now();
    await insert(
      env.DB,
      {
        sql: `INSERT INTO events (name, path, visitor, country, user, dims, ts) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        binds: [name, opts.path ?? null, opts.visitor ?? null, opts.country ?? null, opts.user ?? null, dims ? fitDims(dims) : null, ts],
      },
      productWrites(name, opts.user, dims ?? {}, ts),
    );
    await emitOtelLog(env, name, opts.user);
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
