// A read-only way from the prototype to the real content RPC (docs/content-rpc.md). It was tested only against a fake
// server (adapter.test.ts). Nothing here starts by itself: the run with a real account needs its own approval.
//
//   page JS ──(page key, no bearer)──> createPageHandler ──> createThreadSource ──> createReadOnlyFetch ──> /api/rpc
//
// - createReadOnlyFetch is the only code that has the bearer and the network. It takes three methods, and only for the
//   chosen rooms. Everything else stops there, before the network.
// - createThreadSource answers the core's two calls. The server has no version for a thread yet, so the versions are
//   made here, from events.since.
// - createPageHandler is what a page can reach. It knows the rooms by alias (c1, c2…), never the bearer or the upstream.
// - Success of events.since says who asks, not what they can read. Each list asks each chosen room too (checkRooms).
// Reports have only times, sizes, counts and codes.
import {
  CONTENT_MAX_BATCH,
  CONTENT_MAX_IDS,
  ContentErrorCode,
  ContentMethods,
  createContentRpcClient,
  type ContentError,
  type ContentResult,
} from "../../../shared/contentRpc";
import type { Message } from "../../../shared/room";
import {
  keyOf,
  type Answer,
  type Call,
  type Key,
  type ListRow,
} from "../core/types";

export const ALLOWED = [
  "messages.list",
  "messages.getMany",
  "events.since",
] as const;
type Allowed = (typeof ALLOWED)[number];
const isAllowed = (method: unknown): method is Allowed =>
  ALLOWED.some((m) => m === method);

/** The message never says what was asked: it can go to a log. */
export class Refused extends Error {
  constructor(readonly rule: "method" | "room" | "url" | "body" | "config") {
    super(`refused before the network: ${rule}`);
    this.name = "Refused";
  }
}
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;
export type Report = {
  requests: number;
  calls: Record<Allowed, number>;
  refused: number;
  failed: Record<string, number>;
  bytesDown: number;
  ms: number[];
};

export function createReadOnlyFetch(options: {
  /** https, or this machine. */
  origin: string;
  /** Asked for each request and never kept, returned or printed. */
  bearer: () => string;
  rooms: readonly string[];
  fetch: FetchLike;
  timeoutMs?: number;
  now?: () => number;
}) {
  const origin = new URL(options.origin);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (origin.protocol !== "https:" && !(local && origin.protocol === "http:"))
    throw new Refused("config");
  if (!options.rooms.length) throw new Refused("config");
  const target = `${origin.origin}/api/rpc`;
  const rooms = new Set(options.rooms);
  const now = options.now ?? (() => performance.now());
  const report: Report = {
    requests: 0,
    calls: { "messages.list": 0, "messages.getMany": 0, "events.since": 0 },
    refused: 0,
    failed: {},
    bytesDown: 0,
    ms: [],
  };
  const failed = (code: string) =>
    (report.failed[code] = (report.failed[code] ?? 0) + 1);

  /** The body is written again from what was checked, so nothing that was not checked can go. */
  function checked(url: string, init: RequestInit | undefined) {
    if (url !== target) throw new Refused("url");
    if (init?.method !== "POST" || typeof init.body !== "string")
      throw new Refused("body");
    let calls: unknown;
    try {
      calls = JSON.parse(init.body);
    } catch {
      throw new Refused("body");
    }
    if (
      !Array.isArray(calls) ||
      !calls.length ||
      calls.length > CONTENT_MAX_BATCH
    )
      throw new Refused("body");
    return calls.map((call: unknown) => {
      const { id, method, params } = (call ?? {}) as Record<string, unknown>;
      if (!isAllowed(method)) throw new Refused("method");
      // No id is a notification, and a notification has no answer: a read never needs one.
      if (typeof id !== "number") throw new Refused("body");
      const parsed = ContentMethods[method].params.safeParse(params);
      if (!parsed.success) throw new Refused("body");
      if ("room" in parsed.data && !rooms.has(parsed.data.room))
        throw new Refused("room");
      return { jsonrpc: "2.0", id, method, params: parsed.data };
    });
  }
  const guarded: FetchLike = async (url, init) => {
    let calls: ReturnType<typeof checked>;
    try {
      calls = checked(url, init);
    } catch (error) {
      report.refused++;
      throw error;
    }
    report.requests++;
    for (const { method } of calls) report.calls[method]++;
    const started = now();
    try {
      const response = await options.fetch(target, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.bearer()}`,
        },
        body: JSON.stringify(calls),
        cache: "no-store",
        credentials: "omit",
        // A redirect could take the bearer to another place.
        redirect: "error",
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
      const text = await response.text();
      report.bytesDown += new TextEncoder().encode(text).length;
      if (!response.ok) failed(`http ${response.status}`);
      // A new response: no header of the upstream goes on.
      return new Response(text, { status: response.status });
    } catch {
      failed("network");
      // The first error can have the URL in its text.
      throw new Error("network");
    } finally {
      report.ms.push(Math.round(now() - started));
    }
  };
  return {
    fetch: guarded,
    url: target,
    report: (): Report => structuredClone(report),
  };
}
export type ReadOnlyFetch = ReturnType<typeof createReadOnlyFetch>;

/** Why a call failed, for the screen: the sign-in ended, the room is not yours, or no answer. */
export type Failed = "network" | "credential" | "forbidden";
export function whyFailed(error: ContentError): Failed {
  if (error.code === ContentErrorCode.FORBIDDEN) return "forbidden";
  // 401: no such token, or an old one. 403: a token of another kind (a sandbox).
  return error.message === "http 401" || error.message === "http 403"
    ? "credential"
    : "network";
}
/** No message has it, so the answer is only "you are a member" (nothing found) or "forbidden". It is a read: it marks
 *  nothing as read, and does not join a room (src/contentRpc.ts: isMember, then the messages by id). */
const NO_MESSAGE = 2_147_483_647;
type Client = ReturnType<typeof createContentRpcClient>;
/** What each room says now, with events.since in the first request. */
export async function checkRooms(
  client: Client,
  rooms: readonly string[],
  since: number,
) {
  const mine = new Set<string>();
  let events: ContentResult<"events.since"> | null = null;
  const size = CONTENT_MAX_BATCH - 1;
  for (let i = 0; i < rooms.length; i += size) {
    const some = rooms.slice(i, i + size);
    const [log, ...answers] = await client.batch([
      { method: "events.since", params: { seq: since } },
      ...some.map((room) => ({
        method: "messages.getMany" as const,
        params: { room, ids: [NO_MESSAGE] },
      })),
    ]);
    if (!log!.ok) return { t: "fail" as const, reason: whyFailed(log!.error) };
    events ??= log!.result as ContentResult<"events.since">;
    for (const [j, answer] of answers.entries()) {
      if (answer.ok) mine.add(some[j]!);
      else {
        const reason = whyFailed(answer.error);
        if (reason !== "forbidden") return { t: "fail" as const, reason };
      }
    }
  }
  return { t: "ok" as const, mine, events: events! };
}

export type Link = { room: string; thread: string };
type Read = "ok" | "network" | "credential";
/** The most pages that one look for older messages reads. */
const SEARCH_PAGES = 10;
/** The core's server, over the content RPC, for the chosen threads. */
export function createThreadSource(
  upstream: ReadOnlyFetch,
  links: readonly Link[],
  /** The versions start here. A later start is higher, so a copy saved before a restart is read again. */
  base = Date.now(),
) {
  const client = createContentRpcClient(upstream.fetch, upstream.url);
  const names = [...new Set(links.map((l) => l.room))];
  const alias = new Map(names.map((room, i) => [room, `c${i + 1}`]));
  const real = new Map([...alias].map(([room, name]) => [name, room]));
  type Thread = Link & { row: ListRow };
  const threads = new Map<Key, Thread>();
  let seq = base;
  for (const link of [...links].reverse()) {
    const key = keyOf(alias.get(link.room)!, link.thread);
    if (threads.has(key)) continue;
    seq++;
    threads.set(key, {
      ...link,
      row: {
        key,
        seq,
        version: seq,
        activity: 0,
        unread: false,
        waiting: false,
        snippet: null,
      },
    });
  }
  /** The rooms that the server refused the last time. Each list asks again. */
  let denied = new Set<string>();
  /** Which thread a message is in, as far as it was seen here. */
  const threadOf = new Map<string, string>();
  let events: number | null = null,
    reading: Promise<Read> = Promise.resolve("ok");

  const moved = (thread: Thread) => {
    seq++;
    thread.row = { ...thread.row, seq, version: seq };
  };
  const ofRoom = (room: string) =>
    [...threads.values()].filter((t) => t.room === room);
  function learn(room: string, messages: readonly Message[]) {
    for (const m of messages) threadOf.set(`${room} ${m.id}`, m.thread);
  }
  function touch(room: string, thread: string, ts: number) {
    const found = threads.get(keyOf(alias.get(room)!, thread));
    if (!found) return;
    moved(found);
    found.row.activity = Math.max(found.row.activity, ts);
  }
  /** What changed since the last time. An event has the ids, not the thread: the messages say it. */
  async function readEvents(): Promise<Read> {
    const got = await checkRooms(client, names, events ?? 0);
    if (got.t === "fail")
      return got.reason === "credential" ? "credential" : "network";
    denied = new Set(names.filter((room) => !got.mine.has(room)));
    const result = got.events;
    if (events === null) {
      // The first read only says where the log is: every version is new here.
      events = result.seq;
      return "ok";
    }
    if (result.reset) {
      for (const t of threads.values()) moved(t);
      events = result.seq;
      return "ok";
    }
    const ids = new Map<string, Set<number>>();
    for (const event of result.events) {
      if (event.kind === "state" || !alias.has(event.book)) continue;
      const set = ids.get(event.book) ?? new Set();
      ids.set(event.book, set);
      for (const id of event.ids) set.add(id);
    }
    for (const [room, set] of ids) {
      if (denied.has(room)) continue;
      const all = [...set];
      const now = new Map<number, Message>();
      for (let i = 0; i < all.length; i += CONTENT_MAX_IDS) {
        const part = await client.call("messages.getMany", {
          room,
          ids: all.slice(i, i + CONTENT_MAX_IDS),
        });
        if (!part.ok) {
          const reason = whyFailed(part.error);
          if (reason !== "forbidden") return reason;
          denied.add(room);
          break;
        }
        for (const m of part.result.items) now.set(m.id, m);
      }
      if (denied.has(room)) continue;
      const last = new Map<string, number>();
      let unknown = false;
      for (const id of all) {
        const m = now.get(id);
        const before = threadOf.get(`${room} ${id}`);
        // An edit can move a message to another thread: both changed.
        if (before) last.set(before, last.get(before) ?? 0);
        if (m) last.set(m.thread, Math.max(last.get(m.thread) ?? 0, m.ts));
        if (!m && !before) unknown = true;
      }
      learn(room, [...now.values()]);
      if (unknown)
        for (const t of ofRoom(room))
          last.set(t.thread, last.get(t.thread) ?? 0);
      for (const [thread, ts] of last) touch(room, thread, ts);
    }
    // Only now: a read that failed in the middle is made again from the same place.
    events = result.seq;
    return "ok";
  }
  /** One after the other. A read on its way may have asked before the caller did, so it does not count for them. */
  const refresh = () => (reading = reading.then(readEvents, readEvents));

  async function page(t: Thread, cursor: string | undefined, limit: number) {
    const got = await client.call("messages.list", {
      room: t.room,
      thread: t.thread,
      limit: Math.min(limit, CONTENT_MAX_IDS),
      ...(cursor ? { cursor } : {}),
    });
    if (!got.ok) {
      const reason = whyFailed(got.error);
      if (reason === "forbidden") denied.add(t.room);
      return {
        t: "fail" as const,
        reason,
        lost: got.error.code === ContentErrorCode.BAD_CURSOR,
      };
    }
    const { items, nextCursor, hasMore } = got.result;
    learn(t.room, items);
    return {
      t: "ok" as const,
      items,
      more: hasMore,
      cursor: nextCursor ?? undefined,
    };
  }
  /** The messages before one. With the cursor of the window it is one page. Without it (the copy was cut), or when the
   *  message of reference is not in the thread any more, the pages are read down until one has older messages. It says
   *  "no more" only at the end of the thread: when it stops before, the answer is partial, with the place to go on. */
  async function older(t: Thread, call: Extract<Call, { t: "page" }>) {
    let cursor = call.cursor;
    for (let i = 0; i < SEARCH_PAGES; i++) {
      const got = await page(
        t,
        cursor,
        cursor && !i ? call.limit : CONTENT_MAX_IDS,
      );
      if (got.t === "fail") {
        // Not a cursor of this server any more: from the newest message.
        if (!got.lost || !cursor) return got;
        cursor = undefined;
        continue;
      }
      const messages = got.items.filter((m) => m.id < call.before);
      const end = !got.more || !got.cursor;
      if (messages.length || end)
        return { ...got, messages, more: !end, partial: false };
      cursor = got.cursor;
    }
    return {
      t: "ok" as const,
      messages: [],
      more: true,
      cursor,
      partial: true,
    };
  }
  return {
    /** For the local process only: the alias of a chosen room. */
    aliasOf: (room: string) => alias.get(room),
    async answer(call: Call): Promise<Answer<Message>> {
      if (call.t === "list") {
        const read = await refresh();
        if (read !== "ok") return { t: "fail", reason: read };
        const reset = call.after > 0 && (call.after < base || call.after > seq);
        const rows = [...threads.values()]
          .filter((t) => !denied.has(t.room))
          .map((t) => t.row)
          .filter(
            (r) =>
              (r.seq > call.after ||
                call.whole.some((room) => r.key.startsWith(`${room}/`))) &&
              (call.before === null || r.seq < call.before),
          )
          .sort((a, b) => b.seq - a.seq);
        const some = reset ? [] : rows.slice(0, call.limit);
        return {
          t: "list",
          rows: some,
          next: !reset && rows.length > some.length ? some.at(-1)!.seq : null,
          head: seq,
          rooms: names.filter((r) => !denied.has(r)).map((r) => alias.get(r)!),
          reset,
        };
      }
      const t = threads.get(call.key);
      if (!t) return { t: "fail", reason: "gone" };
      // A change between a read and the first look at the log would be lost.
      const read = events === null ? await refresh() : "ok";
      if (read !== "ok") return { t: "fail", reason: read };
      // The version from before the read: a change that comes meanwhile gives a higher one, and is read again.
      const { version } = t.row;
      if (call.t === "window") {
        const got = await page(t, undefined, call.limit);
        if (got.t === "fail") return { t: "fail", reason: got.reason };
        return {
          t: "window",
          key: call.key,
          version,
          since: call.since,
          kind: "whole",
          messages: got.items,
          more: got.more,
          ...(got.cursor ? { cursor: got.cursor } : {}),
          older: null,
        };
      }
      const got = await older(t, call);
      if (got.t === "fail") return { t: "fail", reason: got.reason };
      return {
        t: "page",
        key: call.key,
        version,
        before: call.before,
        messages: got.messages,
        more: got.more,
        ...(got.cursor && got.more ? { cursor: got.cursor } : {}),
        ...(got.partial ? { partial: true } : {}),
      };
    },
    isAlias: (name: string) => real.has(name),
  };
}
export type ThreadSource = ReturnType<typeof createThreadSource>;

const text = (status: number, body: string) =>
  new Response(body, { status, headers: { "cache-control": "no-store" } });
/** What the page can ask the local process. It has the person's messages, so the page needs a key made for this run
 *  and must come from this process's own address. */
export function createPageHandler(
  source: ThreadSource,
  upstream: ReadOnlyFetch,
  options: { host: string; pageKey: string },
) {
  if (options.pageKey.length < 32) throw new Refused("config");
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const origin = request.headers.get("origin");
    // Another site that points its name at this machine, or a page of another origin.
    if (
      (request.headers.get("host") ?? url.host) !== options.host ||
      (origin !== null && origin !== `http://${options.host}`)
    )
      return text(403, "origin");
    if (request.headers.get("x-page-key") !== options.pageKey)
      return text(401, "key");
    if (request.method === "GET" && url.pathname === "/report")
      return Response.json(upstream.report(), {
        headers: { "cache-control": "no-store" },
      });
    if (request.method !== "POST" || url.pathname !== "/call")
      return text(404, "no such call");
    const call = parseCall(await request.json().catch(() => null));
    if (!call) return text(400, "bad call");
    return Response.json(await source.answer(call), {
      headers: { "cache-control": "no-store" },
    });
  };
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
