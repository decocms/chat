// What a page can ask the local process. It has the person's messages, so the page needs a key made for this run and
// must come from this process's own address. The rooms and threads have the names of labels.ts; the bearer and the upstream are not
// here. Each mode has its own upstream and its own source, so one does not help the other and each one is counted.
import type { Call } from "../core/types";
import {
  Refused,
  type ReadOnlyFetch,
  type Report,
  type ThreadSource,
} from "./read-only";
import type { Mode, PageConfig } from "./page-types";
import type { TodayCall, TodaySource } from "./today-reads";

const SAFE = {
  "cache-control": "no-store",
  "content-security-policy":
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "cross-origin-resource-policy": "same-origin",
};
const text = (status: number, body: string, type = "text/plain") =>
  new Response(body, {
    status,
    headers: { ...SAFE, "content-type": `${type}; charset=utf-8` },
  });
const json = (value: unknown) => Response.json(value, { headers: SAFE });

export function createPageHandler(options: {
  host: string;
  pageKey: string;
  novo: { source: ThreadSource; upstream: ReadOnlyFetch };
  hoje: { source: TodaySource; upstream: ReadOnlyFetch };
  config: PageConfig;
  /** The page itself: no data in it, so no key for it. */
  assets?: Record<string, { type: string; body: string }>;
}) {
  if (options.pageKey.length < 32) throw new Refused("config");
  const key = new TextEncoder().encode(options.pageKey);
  const isKey = (given: string | null) => {
    const other = new TextEncoder().encode(given ?? "");
    let wrong = other.length ^ key.length;
    for (let i = 0; i < key.length; i++) wrong |= key[i]! ^ (other[i] ?? 0);
    return wrong === 0;
  };
  // A browser refuses it, with an error, from an address that is not a secure context (serve.ts --lan).
  const isolated = /^(127\.0\.0\.1|localhost)(:|$)/.test(options.host);
  return async (request: Request): Promise<Response> => {
    const response = await answer(request);
    if (isolated)
      response.headers.set("cross-origin-opener-policy", "same-origin");
    return response;
  };
  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    // Another site that points its name at this machine, or a page of another origin.
    if (
      (request.headers.get("host") ?? url.host) !== options.host ||
      (origin !== null && origin !== `http://${options.host}`)
    )
      return text(403, "origin");
    const asset =
      request.method === "GET" &&
      options.assets &&
      Object.hasOwn(options.assets, url.pathname)
        ? options.assets[url.pathname]
        : undefined;
    if (asset) return text(200, asset.body, asset.type);
    // Each browser asks for it, with no key, and logs an error for a no.
    if (request.method === "GET" && url.pathname === "/favicon.ico")
      return new Response(null, { status: 204, headers: SAFE });
    if (!isKey(request.headers.get("x-page-key"))) return text(401, "key");
    if (request.method === "GET" && url.pathname === "/report")
      return json({
        hoje: options.hoje.upstream.report(),
        novo: options.novo.upstream.report(),
      } satisfies Record<Mode, Report>);
    if (request.method === "GET" && url.pathname === "/config")
      return json(options.config);
    if (request.method !== "POST") return text(404, "no such call");
    const body: unknown = await request.json().catch(() => null);
    if (url.pathname === "/novo") {
      const call = parseCall(body);
      return call
        ? json(await options.novo.source.answer(call))
        : text(400, "bad call");
    }
    if (url.pathname === "/hoje") {
      const call = parseToday(body);
      return call
        ? json(await options.hoje.source(call))
        : text(400, "bad call");
    }
    return text(404, "no such call");
  }
}
const whole = (v: unknown): v is number =>
  Number.isSafeInteger(v) && (v as number) >= 0;
function parseCall(body: unknown): Call | null {
  const c = (body ?? {}) as Record<string, unknown>;
  if (!whole(c.limit) || c.limit < 1 || c.limit > 200) return null;
  const { limit } = c;
  if (c.t === "list")
    return whole(c.after) &&
      (c.before === null || whole(c.before)) &&
      Array.isArray(c.whole) &&
      c.whole.every((r) => typeof r === "string")
      ? { t: "list", after: c.after, before: c.before, whole: c.whole, limit }
      : null;
  if (typeof c.key !== "string") return null;
  if (c.t === "window")
    return whole(c.since)
      ? { t: "window", key: c.key, since: c.since, limit }
      : null;
  if (c.t === "page")
    return whole(c.before) &&
      (c.cursor === undefined ||
        (typeof c.cursor === "string" && c.cursor.length <= 200))
      ? {
          t: "page",
          key: c.key,
          before: c.before,
          ...(c.cursor ? { cursor: c.cursor } : {}),
          limit,
        }
      : null;
  return null;
}

function parseToday(body: unknown): TodayCall | null {
  const c = (body ?? {}) as Record<string, unknown>;
  if (c.t === "changes")
    return c.since === null || whole(c.since)
      ? { t: "changes", since: c.since }
      : null;
  if (c.t === "ids")
    return typeof c.room === "string" &&
      Array.isArray(c.ids) &&
      c.ids.length > 0 &&
      c.ids.length <= 1000 &&
      c.ids.every((id) => whole(id) && id > 0)
      ? { t: "ids", room: c.room, ids: c.ids as number[] }
      : null;
  if (typeof c.key !== "string") return null;
  if (c.t === "room") return { t: "room", key: c.key };
  if (c.t === "older")
    return whole(c.before) &&
      (c.cursor === undefined ||
        (typeof c.cursor === "string" && c.cursor.length <= 200))
      ? {
          t: "older",
          key: c.key,
          before: c.before,
          ...(c.cursor ? { cursor: c.cursor } : {}),
        }
      : null;
  return null;
}
