// Channel bots, the way out (src/channelBot.ts is the way in): after a line is stored, each channel bot of the room that
// the line is for gets a signed POST at the URL its record holds. A failed one is tried again on the Durable Object's
// alarm (see "Retries" below).
//
// Who it is for: a bot is called by a mention (the link to its agent, or its plain `@name`) or by a reply to one of its
// lines. Who it comes from: a person, or an agent that has a machine. Never a bot (channel or webhook), @vibe, a call
// line, a reminder, a private line, a line for one person, a DM. So two bots cannot talk to each other, and a bot never
// calls itself; the loop guard of the way in (its lines wake no agent, whoever they name) closes the other half.
//
// What leaves: the id of the line, its text as the room shows it (mentions flattened), the room, the thread, the
// sender's display name (never an email). The text is untrusted data for the receiver, as for any agent.
//
// How it leaves (the receiver checks all three headers):
//   X-Deco-Timestamp    unix seconds; the receiver refuses one older than its window (5 minutes advised)
//   X-Deco-Signature    v1=<hex HMAC-SHA256 of "v1:<timestamp>:<body>" with the bot's signing secret>
//   X-Deco-Delivery-Id  the event id, one per event: the receiver drops one it has seen
// 2xx within 3 seconds is the ack; anything else (a redirect too) is a failure.
//
// Retries: a network error, a DNS failure, a 408, 425, 429 or 5xx is tried again after 10 s, 1 min and 10 min (4 attempts
// in all). Every attempt carries the same X-Deco-Delivery-Id and body, and a new timestamp and signature (signed with the
// bot's current secret, so a rotated secret is used at once). Any other answer (a 4xx, a redirect, a refused URL) is final.
// The waiting events are rows of the room's own storage (`bot_q`: the body is the public line already in the room,
// kept only until the last attempt); the alarm of the Book wakes them (`retryDue`).
//
// Auto-pause: each failed attempt adds one to the bot's count in this room (`bot_fail`), a 2xx resets it. At PAUSE_AFTER
// in a row the seat is switched off (`on_ = 0`, `off_reason = 'channel_failing'`): no more events, the waiting retries
// are dropped, so a dead URL costs a bounded number of calls and no storm. The management API shows `paused`; a resume or
// a test that gets a 2xx switches it on again.
//
// SSRF: https, port 443, a public name (checkBotUrl); the name is resolved at each delivery (DNS over HTTPS) and every
// address must be public; no redirect is followed; the answer's body is not read. Ceiling: the Worker's fetch resolves
// the name again by itself, so a name that changes between the two (rebinding) is not pinned; the platform does not
// route to private networks, and this check is the second line, not the only one.
import { mentionLinks } from "../shared/inline/mention";
import {
  channelBotEmail,
  channelBotId,
  CHANNEL_KIND,
} from "../shared/channelBot";
import { checkBotUrl, getBot, type BotRec } from "./channelBot";
import { LIVE_SEAT } from "./liveSeat";
import { unseal } from "./sandbox";
import { track } from "./track";
import type { Env } from "./index";

const TIMEOUT_MS = 3000;
/** The wait before attempt 2, 3 and 4. */
export const RETRY_DELAYS_MS = [10_000, 60_000, 600_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;
/** Failed attempts in a row (in one room) that pause the bot there. */
export const PAUSE_AFTER = 8;
/** A retry that is running is hidden from the alarm for this long (a crash in the middle is tried again after it). */
const LEASE_MS = 60_000;
export const PAUSE_REASON = "channel_failing";
const hex = (u: ArrayBuffer) =>
  [...new Uint8Array(u)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** `v1=<hex>`: the signature of one delivery. */
export async function signEvent(
  secret: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return `v1=${hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v1:${timestamp}:${body}`)))}`;
}
/** What a receiver does: the reference for the docs and the tests. false for a wrong signature or a timestamp outside
 *  the window (replay). */
export async function verifyEvent(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  nowMs = Date.now(),
  windowMs = 5 * 60_000,
): Promise<boolean> {
  const t = Number(timestamp);
  if (!Number.isFinite(t) || Math.abs(nowMs - t * 1000) > windowMs)
    return false;
  const want = await signEvent(secret, timestamp, body);
  return want.length === signature.length && want === signature;
}

/** An address that is not a public one: loopback, private, link-local, shared (CGNAT), documentation, multicast,
 *  reserved, unspecified; and an IPv6 that carries one of those (mapped, NAT64, 6to4). */
export function isPrivateIp(ip: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    if ([a, b, c, Number(v4[4])].some((n) => n > 255)) return true;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c <= 2) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) ||
      a >= 224
    );
  }
  const groups = expandV6(ip);
  if (!groups) return true; // not an address we can read: refuse
  const [g0, g1] = groups;
  const embedded = (hi: number, lo: number) =>
    isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  if (
    groups.slice(0, 5).every((g) => g === 0) &&
    (groups[5] === 0xffff || groups[5] === 0)
  )
    return embedded(groups[6]!, groups[7]!); // ::ffff:a.b.c.d, ::a.b.c.d, :: and ::1
  if (g0 === 0x64 && g1 === 0xff9b) return embedded(groups[6]!, groups[7]!); // NAT64
  if (g0 === 0x2002) return embedded(g1!, groups[2]!); // 6to4
  return (
    (g0! & 0xfe00) === 0xfc00 || // fc00::/7
    (g0! & 0xffc0) === 0xfe80 || // fe80::/10
    (g0! & 0xffc0) === 0xfec0 || // fec0::/10 (site-local, deprecated)
    (g0! & 0xff00) === 0xff00 || // multicast
    (g0 === 0x2001 && g1 === 0xdb8) // documentation
  );
}
function expandV6(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s)?.[1];
  if (tail) {
    const p = tail.split(".").map(Number);
    if (p.length !== 4 || p.some((n) => n > 255)) return null;
    s =
      s.slice(0, -tail.length) +
      ((p[0]! << 8) | p[1]!).toString(16) +
      ":" +
      ((p[2]! << 8) | p[3]!).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const side = (x: string) => (x ? x.split(":") : []);
  const head = side(halves[0]!),
    rest = halves.length === 2 ? side(halves[1]!) : [];
  const fill = halves.length === 2 ? 8 - head.length - rest.length : 0;
  if (fill < (halves.length === 2 ? 1 : 0)) return null;
  const all = [...head, ...Array<string>(fill).fill("0"), ...rest];
  if (all.length !== 8 || !all.every((g) => /^[0-9a-f]{1,4}$/.test(g)))
    return null;
  return all.map((g) => parseInt(g, 16));
}

/** The addresses of a name, by DNS over HTTPS (A and AAAA). Empty on any failure: the caller refuses. */
export async function resolveHost(
  host: string,
  doFetch: Fetch = (u, i) => fetch(u, i),
): Promise<string[]> {
  const ask = async (type: "A" | "AAAA") => {
    const r = await doFetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
      {
        headers: { accept: "application/dns-json" },
        redirect: "manual",
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!r.ok) throw Error("dns");
    const j = (await r.json()) as { Answer?: { type: number; data: string }[] };
    return (j.Answer ?? [])
      .filter((a) => a.type === (type === "A" ? 1 : 28))
      .map((a) => a.data);
  };
  try {
    return (await Promise.all([ask("A"), ask("AAAA")])).flat();
  } catch {
    return [];
  }
}

/** The part of `fetch` this file uses. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Deps = {
  fetch: Fetch;
  resolve: (host: string) => Promise<string[]>;
  now: () => number;
  id: () => string;
};
const real: Deps = {
  fetch: (...a) => fetch(...a),
  resolve: (h) => resolveHost(h),
  now: Date.now,
  id: () => crypto.randomUUID(),
};

/** One signed POST. ok only on 2xx. Never throws; `why` names the first check that refused. */
export async function deliver(
  rec: Pick<BotRec, "url">,
  secret: string,
  eventId: string,
  body: string,
  deps: Deps = real,
): Promise<{ ok: boolean; status?: number; why?: string }> {
  const checked = checkBotUrl(rec.url);
  if ("error" in checked) return { ok: false, why: "url" };
  const host = new URL(checked.url).hostname;
  const addrs = await deps.resolve(host);
  if (!addrs.length) return { ok: false, why: "dns" };
  if (addrs.some(isPrivateIp)) return { ok: false, why: "private" };
  const ts = String(Math.floor(deps.now() / 1000));
  try {
    const res = await deps.fetch(checked.url, {
      method: "POST",
      redirect: "manual", // a redirect is a failure, never followed
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        "content-type": "application/json",
        "user-agent": "deco-chat-channel/1",
        "x-deco-timestamp": ts,
        "x-deco-signature": await signEvent(secret, ts, body),
        "x-deco-delivery-id": eventId,
      },
      body,
    });
    void res.body?.cancel().catch(() => {});
    return res.status >= 200 && res.status < 300
      ? { ok: true, status: res.status }
      : { ok: false, status: res.status, why: "status" };
  } catch {
    return { ok: false, why: "network" };
  }
}

/** The Book's own storage: `sql` is its SqlStorage, `wakeAt` its alarm (keeps the earliest). */
export type Retry = {
  sql: {
    exec(q: string, ...p: (string | number | null)[]): { toArray(): any[] };
  };
  wakeAt(at: number): Promise<void>;
};
export const RETRY_TABLES = `
  CREATE TABLE IF NOT EXISTS bot_q (event_id TEXT PRIMARY KEY, bot TEXT NOT NULL, agent_id TEXT NOT NULL, body TEXT NOT NULL, attempt INTEGER NOT NULL, due INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS bot_fail (bot TEXT PRIMARY KEY, n INTEGER NOT NULL);`;

const retryable = (r: { why?: string; status?: number }) =>
  r.why === "network" ||
  r.why === "dns" ||
  (r.why === "status" &&
    !!r.status &&
    (r.status === 408 ||
      r.status === 425 ||
      r.status === 429 ||
      r.status >= 500));

/** The seat of `bot` in `room` is switched off: no more events from this room until a resume. */
async function pause(env: Env, room: string, bot: string, now: number) {
  await env.DB.prepare(
    `UPDATE room_agents SET on_ = 0, off_reason = ?1, off_at = ?2 WHERE book_id = ?3 AND email = ?4 AND kind = '${CHANNEL_KIND}' AND on_ = 1 AND ${LIVE_SEAT()}`,
  )
    .bind(PAUSE_REASON, now, room, channelBotEmail(bot))
    .run();
  await track(env, "channel_bot_paused", { dims: { book: room } }).catch(
    () => {},
  );
}

/** After attempt number `attempt` of one event: count it, queue the next attempt, or pause the bot. */
async function settle(
  env: Env,
  room: string,
  q: Retry,
  bot: string,
  agentId: string,
  eventId: string,
  body: string,
  attempt: number,
  r: { ok: boolean; why?: string; status?: number },
  now: number,
) {
  if (r.ok) {
    q.sql.exec(`DELETE FROM bot_fail WHERE bot = ?`, bot);
    q.sql.exec(`DELETE FROM bot_q WHERE event_id = ?`, eventId);
    return;
  }
  q.sql.exec(
    `INSERT INTO bot_fail (bot, n) VALUES (?, 1) ON CONFLICT (bot) DO UPDATE SET n = n + 1`,
    bot,
  );
  const n = Number(
    q.sql.exec(`SELECT n FROM bot_fail WHERE bot = ?`, bot).toArray()[0]?.n ??
      0,
  );
  if (n >= PAUSE_AFTER) {
    q.sql.exec(`DELETE FROM bot_q WHERE bot = ?`, bot);
    await pause(env, room, bot, now);
    return;
  }
  if (retryable(r) && attempt < MAX_ATTEMPTS) {
    const due = now + RETRY_DELAYS_MS[attempt - 1]!;
    q.sql.exec(
      `INSERT INTO bot_q (event_id, bot, agent_id, body, attempt, due) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (event_id) DO UPDATE SET attempt = excluded.attempt, due = excluded.due`,
      eventId,
      bot,
      agentId,
      body,
      attempt + 1,
      due,
    );
    await q.wakeAt(due);
  } else q.sql.exec(`DELETE FROM bot_q WHERE event_id = ?`, eventId);
}

/** The Book's alarm: send the events whose wait is over. Never throws. */
export async function retryDue(
  env: Env,
  room: string,
  q: Retry,
  deps: Deps = real,
): Promise<void> {
  try {
    const now = deps.now();
    const rows = q.sql
      .exec(
        `SELECT event_id, bot, agent_id, body, attempt FROM bot_q WHERE due <= ? ORDER BY due LIMIT 20`,
        now,
      )
      .toArray() as {
      event_id: string;
      bot: string;
      agent_id: string;
      body: string;
      attempt: number;
    }[];
    for (const row of rows) {
      q.sql.exec(
        `UPDATE bot_q SET due = ? WHERE event_id = ?`,
        now + LEASE_MS,
        row.event_id,
      );
      try {
        const live = await env.DB.prepare(
          `SELECT 1 AS x FROM room_agents ra WHERE ra.kind = '${CHANNEL_KIND}' AND ra.book_id = ? AND ra.email = ? AND ra.on_ = 1 AND ${LIVE_SEAT("ra")}`,
        )
          .bind(room, channelBotEmail(row.bot))
          .first();
        const rec = live ? await getBot(env, row.bot) : null;
        if (!rec) {
          // Uninstalled or paused meanwhile: nothing more goes out.
          q.sql.exec(`DELETE FROM bot_q WHERE event_id = ?`, row.event_id);
          continue;
        }
        // Same key as the first attempt: over it, the row waits out its lease and comes back.
        if (
          !(await env.AGENT_LIMIT.limit({ key: `botout:${row.bot}` })).success
        )
          continue;
        const r = await deliver(
          rec,
          await unseal(env, rec.sig_enc, rec.sig_iv),
          row.event_id,
          row.body,
          deps,
        );
        if (!r.ok)
          console.error(
            "channel retry",
            row.bot,
            row.attempt,
            r.why,
            r.status ?? "",
          );
        await settle(
          env,
          room,
          q,
          row.bot,
          row.agent_id,
          row.event_id,
          row.body,
          row.attempt,
          r,
          deps.now(),
        );
        await track(env, "channel_event", {
          dims: {
            book: room,
            ok: r.ok,
            why: r.why,
            status: r.status,
            attempt: row.attempt,
          },
        }).catch(() => {});
      } catch (e) {
        // Cannot be sent at all (the secret does not open): drop it, never loop.
        console.error("channel retry", row.bot, String(e));
        q.sql.exec(`DELETE FROM bot_q WHERE event_id = ?`, row.event_id);
      }
    }
    const next = q.sql.exec(`SELECT min(due) AS d FROM bot_q`).toArray()[0]?.d;
    if (typeof next === "number") await q.wakeAt(next);
  } catch (e) {
    console.error("channel retries", String(e));
  }
}

/** The line as the Book hands it over: `text` is already flat (mentions as `@tags`). */
export type OutLine = {
  id: number;
  thread: string;
  author: string;
  kind: string | null;
  tag: string | null;
  text: string;
  ts: number;
  reply_to: number | null;
  agent_id: string | null;
  agent_name: string | null;
  /** The agent ids the line names: its mention links, and its plain @tags read by the room's one rule
   *  (shared/refs/resolve.ts resolveTag, linkText). And the author of the line it replies to. */
  linked: string[];
  /** More ids for `linked`: the plain @tags the stored text still has, read by linkText. Called only when the room has
   *  a channel bot that `linked` and `reply_author` do not call yet (it reads D1). */
  named?: () => Promise<string[]>;
  reply_author: string | null;
};

const SKIP_KINDS = new Set([CHANNEL_KIND, "webhook"]);
/** Ids of the agents a stored text links to. */
export const linkedAgents = (text: string, origin?: string) =>
  mentionLinks(text, origin)
    .filter((l) => l.kind === "agent")
    .map((l) => l.id);

/** Send `line` to each channel bot of the room that it is for. Never throws. The caller checked the room is no DM and
 *  the line is public (not private, not for one person, not quiet). */
export async function channelEvents(
  env: Env,
  room: string,
  line: OutLine,
  deps: Deps = real,
  q?: Retry,
): Promise<{ bot: string; ok: boolean; why?: string }[]> {
  try {
    if (line.tag && line.tag !== "done") return [];
    if (
      line.author === "ai" ||
      channelBotId(line.author) ||
      line.author.endsWith("@webhook.invalid")
    )
      return [];
    const { results: seats } = await env.DB.prepare(
      `SELECT ra.agent_id, ra.name, ra.email FROM room_agents ra WHERE ra.kind = '${CHANNEL_KIND}' AND ra.book_id = ? AND ra.on_ = 1 AND ${LIVE_SEAT("ra")}`, // a paused bot (on_ = 0) gets nothing
    )
      .bind(room)
      .all<{ agent_id: string; name: string; email: string }>();
    const bots = seats.filter(
      (seat) => channelBotId(seat.email) && seat.email !== line.author,
    );
    // Only what the room's resolver says names the bot (Viktor, 2026-12-17): never a regex over the flat text, which
    // also matched `@dex` when the person @dex was picked and sent their line out to the bot's URL.
    let linked = line.linked;
    const callsNow = (seat: (typeof seats)[number]) =>
      linked.includes(seat.agent_id) || line.reply_author === seat.email;
    if (line.named && bots.some((seat) => !callsNow(seat)))
      linked = [...linked, ...(await line.named().catch(() => []))];
    const called = bots.filter(callsNow);
    if (!called.length) return [];
    let from: { kind: "person" | "agent"; name: string };
    if (line.kind === null) {
      const u = await env.DB.prepare(`SELECT name FROM users WHERE email = ?`)
        .bind(line.author)
        .first<{ name: string | null }>();
      from = { kind: "person", name: u?.name?.trim() || "member" };
    } else if (line.kind === "agent" && line.agent_id) {
      // Only an agent that has a machine (a person's own Claude), never a bot or a seat nobody runs.
      const a = await env.DB.prepare(
        `SELECT machine_id AS machine, kind FROM agents WHERE id = ?`,
      )
        .bind(line.agent_id)
        .first<{ machine: string | null; kind: string | null }>();
      if (!a?.machine || (a.kind && SKIP_KINDS.has(a.kind))) return [];
      from = { kind: "agent", name: line.agent_name ?? "agent" };
    } else return [];
    const out: { bot: string; ok: boolean; why?: string }[] = [];
    await Promise.all(
      called.map(async (seat) => {
        const bot = channelBotId(seat.email)!;
        const rec = await getBot(env, bot);
        if (!rec) return;
        // Its own key, so a busy room cannot starve the bot's answers (the key `bot:<id>` of the way in).
        if (!(await env.AGENT_LIMIT.limit({ key: `botout:${bot}` })).success)
          return void out.push({ bot, ok: false, why: "limit" });
        const eventId = deps.id();
        const body = JSON.stringify({
          event_id: eventId,
          type: "message",
          room,
          thread: line.thread,
          agent_id: seat.agent_id,
          message: {
            id: line.id,
            text: line.text, // raw-text: already flat
            ts: line.ts,
            reply_to: line.reply_to,
            from,
          },
        });
        const r = await deliver(
          rec,
          await unseal(env, rec.sig_enc, rec.sig_iv),
          eventId,
          body,
          deps,
        );
        out.push({ bot, ok: r.ok, why: r.why });
        // Ids and a status only: never the URL, the body or a secret.
        if (!r.ok) console.error("channel event", bot, r.why, r.status ?? "");
        if (q)
          await settle(
            env,
            room,
            q,
            bot,
            seat.agent_id,
            eventId,
            body,
            1,
            r,
            deps.now(),
          ).catch((e) => console.error("channel settle", String(e)));
        await track(env, "channel_event", {
          dims: {
            book: room,
            ok: r.ok,
            why: r.why,
            status: r.status,
            attempt: 1,
          },
        }).catch(() => {});
      }),
    );
    return out;
  } catch (e) {
    console.error("channel events", String(e));
    return [];
  }
}
