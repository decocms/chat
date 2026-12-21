import "server-only";
// Broadcasts ("Comunicados", shared/broadcast.ts): one message from a person to many. Each recipient gets their own
// thread in the DM with the sender, with one task they own (Book.broadcastDeliver), so a reply is private and "done"
// is per person. D1 keeps the index that the sender reads: one `broadcasts` row and one `broadcast_recipients` row
// per person. The DM rooms write each person's state back to it (read, replied, done).
//
// - Who: anyone, but only to people they can DM without a request (src/dm.ts canDm). The list is resolved here and
//   frozen when it is sent: a person who joins the domain or the room later gets nothing.
// - Delivery: in batches, from the alarm of the sender's smart Inbox (Book.broadcastFanout), which also holds the
//   broadcast's own thread. No new binding.
// - Caps: BROADCAST_MAX_PEOPLE people, BROADCAST_DAY_MAX broadcasts in 24 hours, one nudge in 24 hours.
import type { Env } from "./index";
import {
  BROADCAST_BATCH,
  BROADCAST_DAY_MAX,
  BROADCAST_DAY_MS,
  BROADCAST_MAX_PEOPLE,
  BROADCAST_NUDGE_MS,
  broadcastStatus,
  broadcastWaitRef,
  BROADCAST_TRACK_NAMES,
  nudgeNextAt,
  type BroadcastCounts,
  type BroadcastExcluded,
  type BroadcastMode,
  type BroadcastTrack,
} from "../shared/broadcast";
import type {
  BroadcastAudience,
  BroadcastCreateBody,
  BroadcastPreviewResult,
  BroadcastRecipient,
  BroadcastResult,
  BroadcastSummary,
} from "../shared/schemas";
import { closedRoom, corporateDomain, MUTUAL } from "../shared/dm";
import { orgDomain, orgDomainsOf, USER_DOMAIN } from "./orgDomains";
import { openDmWith } from "./dm";
import { bookStub } from "./rooms";
import { poke } from "./person";
import { messageLang } from "./lang";
import { findSecret } from "./secrets";

export const BROADCAST_SCHEMA = [
  // One row per broadcast. audience: the request as sent (JSON). tracker_book / tracker_thread: the sender's smart
  // Inbox and the broadcast's thread there. sent_at: every recipient was tried. nudged_at: the last "Lembrar pendentes".
  `CREATE TABLE IF NOT EXISTS broadcasts (id TEXT PRIMARY KEY, sender TEXT NOT NULL, client_id TEXT, title TEXT NOT NULL,
    body TEXT NOT NULL, mode TEXT NOT NULL, due TEXT, audience TEXT, tracker_book TEXT, tracker_thread TEXT,
    total INTEGER NOT NULL, created_at INTEGER NOT NULL, sent_at INTEGER, closed_at INTEGER, nudged_at INTEGER)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS broadcasts_client ON broadcasts (sender, client_id)`,
  `CREATE INDEX IF NOT EXISTS broadcasts_sender ON broadcasts (sender, created_at)`,
  `CREATE INDEX IF NOT EXISTS broadcasts_tracker ON broadcasts (tracker_book, sent_at)`,
  // One row per broadcast and person. state: queued | sent | failed (error: out_of_reach | delivery). book_id, thread,
  // task_id, msg_id: their thread in the DM, once delivered. dm_quiet = 1: the DM had nothing but broadcast lines when
  // it was delivered, so /api/me hides it from the sender until somebody writes there. nudge_q = 1: a reminder waits
  // for the alarm. last_reply: the recipient's newest line in the thread (flat, 200 characters).
  `CREATE TABLE IF NOT EXISTS broadcast_recipients (broadcast_id TEXT NOT NULL, email TEXT NOT NULL, state TEXT NOT NULL,
    error TEXT, attempts INTEGER DEFAULT 0, book_id TEXT, thread TEXT, task_id TEXT, msg_id INTEGER, sent_at INTEGER,
    read_at INTEGER, replied_at INTEGER, last_reply TEXT, done_at INTEGER, nudged_at INTEGER, nudge_q INTEGER,
    dm_quiet INTEGER, PRIMARY KEY (broadcast_id, email))`,
  `CREATE INDEX IF NOT EXISTS broadcast_recipients_book ON broadcast_recipients (book_id)`,
  `CREATE INDEX IF NOT EXISTS broadcast_recipients_nudge ON broadcast_recipients (broadcast_id) WHERE nudge_q = 1`,
];

/** /api/me's DM rows (src/services.ts meFor): a DM that has only the broadcast lines of `m.email` (the sender) and no
 *  line of anyone else yet is not in the sender's list. The recipient sees it as any DM. */
export const QUIET_BROADCAST_DM_SQL = `EXISTS (SELECT 1 FROM broadcast_recipients q JOIN broadcasts c ON c.id = q.broadcast_id
  WHERE q.book_id = b.id AND q.dm_quiet = 1 AND c.sender = m.email)`;

/** An email as sign-in accepts it (src/auth.ts EMAIL_RE). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Candidates read for a domain rule: past this, the list is over the cap anyway. */
const CANDIDATE_MAX = 5000;

type Person = { email: string; name: string | null; avatar: number | null };
export type ResolvedAudience = {
  recipients: (Person & { via: string[] })[];
  excluded: (Person & { reason: BroadcastExcluded })[];
};
export type AudienceError = {
  error: "bad_domain" | "bad_room";
  items: string[];
};

const clean = (emails: readonly string[] | undefined) =>
  [...new Set((emails ?? []).map((e) => e.trim().toLowerCase()))].filter((e) =>
    EMAIL_RE.test(e),
  );

/** Of `emails` (each with an account), whom `me` can DM without a request: the same rule as canDm (src/dm.ts), for
 *  many people in two reads. A colleague (same company domain), a connection, or someone they share a room with. */
export async function reachable(
  db: D1Database,
  me: string,
  emails: readonly string[],
): Promise<Set<string>> {
  const canonical = await orgDomain(db, me);
  const own = new Set(canonical ? await orgDomainsOf(db, canonical) : []);
  const out = new Set<string>();
  const rest: string[] = [];
  for (const e of emails) {
    if (e === me) out.add(e);
    else {
      const d = corporateDomain(e);
      if (d && own.has(d)) out.add(e);
      else rest.push(e);
    }
  }
  for (let i = 0; i < rest.length; i += 500) {
    const rows = await db
      .prepare(
        `SELECT value AS e FROM json_each(?2) v
         WHERE EXISTS (SELECT 1 FROM friends f WHERE f.a = ?1 AND f.b = v.value AND ${MUTUAL})
            OR EXISTS (SELECT 1 FROM members x JOIN members y ON y.book_id = x.book_id JOIN books k ON k.id = x.book_id AND k.dm IS NULL
                        WHERE x.email = ?1 AND y.email = v.value)`,
      )
      .bind(me, JSON.stringify(rest.slice(i, i + 500)))
      .all<{ e: string }>();
    for (const r of rows.results) out.add(r.e);
  }
  return out;
}

/** The sender's own company domains (the canonical one and its verified aliases): the only domains an audience may
 *  name (resolveAudience). None on a free provider. */
export async function ownDomains(db: D1Database, sender: string) {
  const canonical = await orgDomain(db, sender.toLowerCase());
  return canonical ? orgDomainsOf(db, canonical) : [];
}

/** The most people one search returns (GET /api/broadcasts/people). */
export const PEOPLE_SEARCH_MAX = 20;

/** The create screen's search: people with an account whom `sender` can DM without a request (the rule of
 *  `reachable`: a colleague on one of their company domains, a connection, or someone they share a room with) and
 *  whose name, handle or email has every word of `q`. It reads D1, so it goes past the 200 people of /api/me. Never
 *  the sender, never a bot (`.invalid`). Two characters at least. */
export async function searchPeople(
  db: D1Database,
  sender: string,
  q: string,
  limit = PEOPLE_SEARCH_MAX,
): Promise<Person[]> {
  const me = sender.toLowerCase();
  const words = q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((w) => w.slice(0, 60));
  if (words.join("").length < 2) return [];
  const domains = await ownDomains(db, me);
  const rows = await db
    .prepare(
      `SELECT u.email, u.name, u.avatar FROM users u
       WHERE u.email != ?1 AND u.email NOT LIKE '%.invalid'
         AND NOT EXISTS (SELECT 1 FROM json_each(?2) w
                         WHERE instr(lower(coalesce(u.name, '') || ' ' || coalesce(u.handle, '') || ' ' || u.email), w.value) = 0)
         AND (EXISTS (SELECT 1 FROM json_each(?3) d WHERE u.email LIKE '%@' || d.value)
              OR EXISTS (SELECT 1 FROM friends f WHERE f.a = ?1 AND f.b = u.email AND ${MUTUAL})
              OR EXISTS (SELECT 1 FROM members x JOIN members y ON y.book_id = x.book_id JOIN books k ON k.id = x.book_id AND k.dm IS NULL
                         WHERE x.email = ?1 AND y.email = u.email))
       ORDER BY lower(coalesce(u.name, u.email)) LIMIT ?4`,
    )
    .bind(me, JSON.stringify(words), JSON.stringify(domains), limit)
    .all<Person>();
  return rows.results.map((r) => ({
    email: r.email.toLowerCase(),
    name: r.name ?? null,
    avatar: r.avatar ?? null,
  }));
}

/** The people of an audience, and who is left out and why. A domain must be one of the sender's own company domains
 *  (never a free provider, never another company's), and a room one they are a member of (not a DM, a smart Inbox or
 *  a chat channel). Everyone must pass the DM rule: no message request goes out as a broadcast. */
export async function resolveAudience(
  db: D1Database,
  sender: string,
  audience: BroadcastAudience,
): Promise<ResolvedAudience | AudienceError> {
  const me = sender.toLowerCase();
  const via = new Map<string, Set<string>>();
  const add = (email: string, why: string) => {
    const e = email.toLowerCase();
    const set = via.get(e) ?? new Set();
    set.add(why);
    via.set(e, set);
  };
  for (const e of clean(audience.people)) add(e, "manual");
  const domains = [
    ...new Set(
      (audience.domains ?? []).map((d) =>
        d.trim().toLowerCase().replace(/^@/, ""),
      ),
    ),
  ].filter(Boolean);
  if (domains.length) {
    const canonical = await orgDomain(db, me);
    const own = canonical ? await orgDomainsOf(db, canonical) : [];
    const bad = domains.filter((d) => !own.includes(d));
    if (bad.length) return { error: "bad_domain", items: bad };
    const rows = await db
      .prepare(
        `SELECT u.email, d.value AS domain FROM users u, json_each(?1) d WHERE ${USER_DOMAIN("u.email")} = d.value LIMIT ?2`,
      )
      .bind(JSON.stringify(domains), CANDIDATE_MAX)
      .all<{ email: string; domain: string }>();
    for (const r of rows.results) add(r.email, `domain:${r.domain}`);
  }
  const rooms = [...new Set(audience.rooms ?? [])];
  if (rooms.length) {
    const mine = new Set(
      (
        await db
          .prepare(
            `SELECT b.id FROM books b JOIN members m ON m.book_id = b.id AND m.email = ?1
             WHERE b.id IN (SELECT value FROM json_each(?2)) AND b.dm IS NULL AND b.deleted_at IS NULL`,
          )
          .bind(me, JSON.stringify(rooms))
          .all<{ id: string }>()
      ).results.map((r) => r.id),
    );
    const bad = rooms.filter((id) => closedRoom(id) || !mine.has(id));
    if (bad.length) return { error: "bad_room", items: bad };
    const rows = await db
      .prepare(
        `SELECT book_id, email FROM members WHERE book_id IN (SELECT value FROM json_each(?1)) LIMIT ?2`,
      )
      .bind(JSON.stringify(rooms), CANDIDATE_MAX)
      .all<{ book_id: string; email: string }>();
    for (const r of rows.results) add(r.email, `room:${r.book_id}`);
  }
  const emails = [...via.keys()];
  const removed = new Set(clean(audience.exclude));
  const people = new Map<string, Person>();
  for (let i = 0; i < emails.length; i += 500) {
    const rows = await db
      .prepare(
        `SELECT email, name, avatar FROM users WHERE email IN (SELECT value FROM json_each(?1))`,
      )
      .bind(JSON.stringify(emails.slice(i, i + 500)))
      .all<Person>();
    for (const r of rows.results)
      people.set(r.email.toLowerCase(), {
        email: r.email.toLowerCase(),
        name: r.name ?? null,
        avatar: r.avatar ?? null,
      });
  }
  const reasonOf = (e: string): BroadcastExcluded | null =>
    e === me
      ? "self"
      : e.endsWith(".invalid")
        ? "bot"
        : removed.has(e)
          ? "removed"
          : !people.has(e)
            ? "no_account"
            : null;
  const first = new Map(emails.map((e) => [e, reasonOf(e)]));
  const reach = await reachable(
    db,
    me,
    emails.filter((e) => !first.get(e)),
  );
  const out: ResolvedAudience = { recipients: [], excluded: [] };
  for (const e of emails) {
    const reason = first.get(e) ?? (reach.has(e) ? null : "out_of_reach");
    const p = people.get(e) ?? { email: e, name: null, avatar: null };
    if (reason) out.excluded.push({ ...p, reason });
    else out.recipients.push({ ...p, via: [...via.get(e)!] });
  }
  const byName = (a: Person, b: Person) =>
    (a.name ?? a.email).localeCompare(b.name ?? b.email);
  out.recipients.sort(byName);
  out.excluded.sort(byName);
  return out;
}

/** POST /api/broadcasts/preview: the resolved list, as the create screen shows it before the send. */
export function previewOf(r: ResolvedAudience): BroadcastPreviewResult {
  const excluded_count: Record<string, number> = {};
  for (const x of r.excluded)
    excluded_count[x.reason] = (excluded_count[x.reason] ?? 0) + 1;
  return {
    count: r.recipients.length,
    max: BROADCAST_MAX_PEOPLE,
    over: r.recipients.length > BROADCAST_MAX_PEOPLE,
    recipients: r.recipients.slice(0, 500),
    excluded: r.excluded
      .slice(0, 200)
      .map(({ email, name, reason }) => ({ email, name, reason })),
    excluded_count,
  };
}

export type CreateError =
  | AudienceError
  | { error: "empty" | "over" | "daily" | "secret"; items?: string[] };

/** The new broadcast's id: "bc" + 16 hex. */
const newId = () =>
  "bc" +
  [...crypto.getRandomValues(new Uint8Array(8))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");

/** POST /api/broadcasts. A retry with the same client_id gets the first broadcast (`repeat`), and nothing is sent
 *  twice. Writes the rows (each person `queued`) and starts the delivery in the sender's smart Inbox (`tracker`). */
export async function createBroadcast(
  env: Pick<Env, "DB">,
  sender: string,
  input: BroadcastCreateBody,
  ports: {
    /** The sender's smart Inbox (made on the first open). */
    tracker(): Promise<string>;
    /** Makes the broadcast's thread there and wakes its alarm. */
    kick(
      trackerId: string,
      b: { id: string; title: string; total: number },
    ): Promise<void>;
  },
  now = Date.now(),
): Promise<{ id: string; total: number; repeat: boolean } | CreateError> {
  const db = env.DB;
  const me = sender.toLowerCase();
  const repeat = () =>
    db
      .prepare(
        `SELECT id, title, total, tracker_book, sent_at, closed_at FROM broadcasts WHERE sender = ? AND client_id = ?`,
      )
      .bind(me, input.client_id)
      .first<{
        id: string;
        title: string;
        total: number;
        tracker_book: string | null;
        sent_at: number | null;
        closed_at: number | null;
      }>();
  const known = await repeat();
  if (known) {
    // The first try wrote the rows but may have failed to start the delivery: start it again (it is idempotent).
    if (known.tracker_book && !known.sent_at && !known.closed_at)
      await ports.kick(known.tracker_book, known);
    return { id: known.id, total: known.total, repeat: true };
  }
  const title = input.title.trim(),
    body = input.body.trim();
  if (!title || !body) return { error: "empty" };
  if (findSecret(`${title}\n${body}`)) return { error: "secret" };
  const today = await db
    .prepare(
      `SELECT count(*) AS n FROM broadcasts WHERE sender = ? AND created_at > ?`,
    )
    .bind(me, now - BROADCAST_DAY_MS)
    .first<{ n: number }>();
  if (Number(today?.n ?? 0) >= BROADCAST_DAY_MAX) return { error: "daily" };
  const resolved = await resolveAudience(db, me, input.audience);
  if ("error" in resolved) return resolved;
  const emails = resolved.recipients.map((r) => r.email);
  if (!emails.length) return { error: "empty" };
  if (emails.length > BROADCAST_MAX_PEOPLE) return { error: "over" };
  const trackerId = await ports.tracker();
  const id = newId();
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO broadcasts (id, sender, client_id, title, body, mode, due, audience, tracker_book, total, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        me,
        input.client_id,
        title,
        body,
        input.mode,
        input.due ?? null,
        JSON.stringify(input.audience),
        trackerId,
        emails.length,
        now,
      ),
    // Only when the row above went in: a retry that raced this one wrote its own, and this one adds nobody.
    db
      .prepare(
        `INSERT OR IGNORE INTO broadcast_recipients (broadcast_id, email, state)
         SELECT ?1, value, 'queued' FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM broadcasts WHERE id = ?1)`,
      )
      .bind(id, JSON.stringify(emails)),
  ]);
  const mine = await repeat();
  if (mine && mine.id !== id)
    return { id: mine.id, total: mine.total, repeat: true };
  await ports.kick(trackerId, { id, title, total: emails.length });
  return { id, total: emails.length, repeat: false };
}

type BroadcastRow = {
  id: string;
  title: string;
  body: string;
  mode: BroadcastMode;
  due: string | null;
  total: number;
  created_at: number;
  sent_at: number | null;
  closed_at: number | null;
  nudged_at: number | null;
  tracker_book: string | null;
  tracker_thread: string | null;
};
const COUNTS_SQL = `sum(r.state = 'queued') AS queued, sum(r.state = 'failed') AS failed,
  sum(r.state = 'sent' AND r.done_at IS NULL) AS pending, sum(r.state = 'sent' AND r.done_at IS NOT NULL) AS done,
  sum(r.read_at IS NOT NULL) AS read, sum(r.replied_at IS NOT NULL) AS replied, sum(r.state = 'dismissed') AS dismissed`;
type Counts = Record<keyof BroadcastCounts, number | null>;
const summary = (b: BroadcastRow & Counts, now: number): BroadcastSummary => ({
  id: b.id,
  title: b.title,
  mode: b.mode === "ack" ? "ack" : "done",
  due: b.due,
  total: b.total,
  created_at: b.created_at,
  sent_at: b.sent_at,
  closed_at: b.closed_at,
  nudged_at: b.nudged_at,
  nudge_next_at: nudgeNextAt(b.nudged_at, now),
  tracker:
    b.tracker_book && b.tracker_thread
      ? { book_id: b.tracker_book, thread: b.tracker_thread }
      : null,
  counts: {
    queued: Number(b.queued ?? 0),
    failed: Number(b.failed ?? 0),
    pending: Number(b.pending ?? 0),
    done: Number(b.done ?? 0),
    read: Number(b.read ?? 0),
    replied: Number(b.replied ?? 0),
    dismissed: Number(b.dismissed ?? 0),
  },
});

/** GET /api/broadcasts: the 50 newest broadcasts you sent, with their counts. One D1 read. */
export async function listBroadcasts(
  db: D1Database,
  sender: string,
  now = Date.now(),
): Promise<BroadcastSummary[]> {
  const rows = await db
    .prepare(
      `SELECT b.*, ${COUNTS_SQL} FROM broadcasts b LEFT JOIN broadcast_recipients r ON r.broadcast_id = b.id
       WHERE b.sender = ? GROUP BY b.id ORDER BY b.created_at DESC LIMIT 50`,
    )
    .bind(sender.toLowerCase())
    .all<BroadcastRow & Counts>();
  return rows.results.map((b) => summary(b, now));
}

/** GET /api/broadcasts/:id: one of your broadcasts with each person's state; null when it is not yours. */
export async function broadcastDetail(
  db: D1Database,
  sender: string,
  id: string,
  now = Date.now(),
): Promise<BroadcastResult | null> {
  const b = await db
    .prepare(
      `SELECT b.*, ${COUNTS_SQL} FROM broadcasts b LEFT JOIN broadcast_recipients r ON r.broadcast_id = b.id
       WHERE b.id = ? AND b.sender = ? GROUP BY b.id`,
    )
    .bind(id, sender.toLowerCase())
    .first<BroadcastRow & Counts>();
  if (!b) return null;
  const rows = await db
    .prepare(
      // raw-text: last_reply is flattened when the DM room writes it (Book.broadcastSaw)
      `SELECT r.email, u.name, u.avatar, r.state, r.error, r.book_id, r.thread, r.read_at, r.replied_at, r.last_reply,
         r.done_at, r.nudged_at
       FROM broadcast_recipients r LEFT JOIN users u ON u.email = r.email WHERE r.broadcast_id = ?
       ORDER BY coalesce(u.name, r.email)`,
    )
    .bind(id)
    .all<Omit<BroadcastRecipient, "status"> & { state: string }>();
  return {
    broadcast: summary(b, now),
    body: b.body,
    recipients: rows.results.map(({ state, ...r }) => ({
      ...r,
      name: r.name ?? null,
      avatar: r.avatar ?? null,
      status: broadcastStatus({ state, done_at: r.done_at }, !!b.closed_at),
    })),
  };
}

/** POST /api/broadcasts/:id/nudge ("Lembrar pendentes"): each delivered person who is not done gets a line in their
 *  thread that @mentions them, at most once in BROADCAST_NUDGE_MS per broadcast. The lines go from the sender's smart
 *  Inbox's alarm, as the delivery. Nothing pending: nothing happens, and the 24 hours do not start. */
export async function nudgeBroadcast(
  env: Pick<Env, "DB">,
  sender: string,
  id: string,
  kick: (trackerId: string) => Promise<void>,
  now = Date.now(),
): Promise<
  | { nudged: number; next_at: number | null }
  | { error: "not_found" | "closed" | "too_soon"; next_at?: number }
> {
  const db = env.DB;
  const b = await db
    .prepare(
      `SELECT closed_at, nudged_at, tracker_book FROM broadcasts WHERE id = ? AND sender = ?`,
    )
    .bind(id, sender.toLowerCase())
    .first<{
      closed_at: number | null;
      nudged_at: number | null;
      tracker_book: string | null;
    }>();
  if (!b) return { error: "not_found" };
  if (b.closed_at) return { error: "closed" };
  const next = nudgeNextAt(b.nudged_at, now);
  if (next) return { error: "too_soon", next_at: next };
  const pending = await db
    .prepare(
      `SELECT count(*) AS n FROM broadcast_recipients WHERE broadcast_id = ? AND state = 'sent' AND done_at IS NULL`,
    )
    .bind(id)
    .first<{ n: number }>();
  const n = Number(pending?.n ?? 0);
  if (!n) return { nudged: 0, next_at: null };
  // The one gate: two clicks at once take it once.
  const took = await db
    .prepare(
      `UPDATE broadcasts SET nudged_at = ?1 WHERE id = ?2 AND closed_at IS NULL AND (nudged_at IS NULL OR nudged_at <= ?3)`,
    )
    .bind(now, id, now - BROADCAST_NUDGE_MS)
    .run();
  if (!took.meta.changes)
    return { error: "too_soon", next_at: now + BROADCAST_NUDGE_MS };
  await db
    .prepare(
      `UPDATE broadcast_recipients SET nudge_q = 1 WHERE broadcast_id = ? AND state = 'sent' AND done_at IS NULL`,
    )
    .bind(id)
    .run();
  if (b.tracker_book) await kick(b.tracker_book);
  return { nudged: n, next_at: now + BROADCAST_NUDGE_MS };
}

/** POST /api/broadcasts/:id/close ("Encerrar"): nobody new gets it, nobody is reminded, and the pending people lose
 *  its wait (c). The threads stay. The DM rooms never write the wait again (their insert checks closed_at). */
export async function closeBroadcast(
  env: Env,
  sender: string,
  id: string,
  now = Date.now(),
): Promise<"ok" | "not_found" | "closed"> {
  const db = env.DB;
  const r = await db
    .prepare(
      `UPDATE broadcasts SET closed_at = ? WHERE id = ? AND sender = ? AND closed_at IS NULL`,
    )
    .bind(now, id, sender.toLowerCase())
    .run();
  if (!r.meta.changes) {
    const known = await db
      .prepare(`SELECT 1 AS x FROM broadcasts WHERE id = ? AND sender = ?`)
      .bind(id, sender.toLowerCase())
      .first();
    return known ? "closed" : "not_found";
  }
  const rows = (
    await db
      .prepare(
        `SELECT email, book_id, task_id FROM broadcast_recipients
         WHERE broadcast_id = ? AND task_id IS NOT NULL AND done_at IS NULL`,
      )
      .bind(id)
      .all<{ email: string; book_id: string; task_id: string }>()
  ).results;
  if (rows.length) {
    await db.batch(
      rows.map((x) =>
        db
          .prepare(
            `DELETE FROM waits WHERE book_id = ? AND ref = ? AND email = ?`,
          )
          .bind(x.book_id, broadcastWaitRef(x.task_id), x.email),
      ),
    );
    await poke(
      env,
      rows.map((x) => x.email),
      { t: "me" },
    );
  }
  await db
    .prepare(
      `UPDATE broadcast_recipients SET nudge_q = NULL WHERE broadcast_id = ? AND nudge_q = 1`,
    )
    .bind(id)
    .run();
  return "ok";
}

/** POST /api/broadcasts/:id/dismiss ("Dispensar"): one person leaves the count. A delivered person loses the wait (c)
 *  and gets no reminder; the DM room never writes the wait again (its insert reads the state). A queued person gets
 *  nothing. Their thread stays. `undo` brings them back: delivered, their room writes the wait again (`rewait`);
 *  queued, the delivery goes on (`kick`). Not on a closed broadcast. */
export async function dismissRecipient(
  env: Env,
  sender: string,
  id: string,
  email: string,
  undo: boolean,
  ports: {
    /** The DM room writes its broadcast waits again (Book.broadcastRewait). */
    rewait(bookId: string): Promise<void>;
    /** The sender's smart Inbox delivers what is queued (Book.broadcastWake). */
    kick(trackerId: string): Promise<void>;
  },
): Promise<"ok" | "not_found" | "closed" | "no_person"> {
  const db = env.DB;
  const who = email.trim().toLowerCase();
  const b = await db
    .prepare(
      `SELECT closed_at, tracker_book FROM broadcasts WHERE id = ? AND sender = ?`,
    )
    .bind(id, sender.toLowerCase())
    .first<{ closed_at: number | null; tracker_book: string | null }>();
  if (!b) return "not_found";
  if (b.closed_at) return "closed";
  const row = await db
    .prepare(
      `SELECT state, book_id, task_id FROM broadcast_recipients WHERE broadcast_id = ? AND email = ?`,
    )
    .bind(id, who)
    .first<{ state: string; book_id: string | null; task_id: string | null }>();
  if (!row) return "no_person";
  if (!undo) {
    const r = await db
      .prepare(
        `UPDATE broadcast_recipients SET state = 'dismissed', nudge_q = NULL
         WHERE broadcast_id = ? AND email = ? AND state IN ('queued', 'sent')`,
      )
      .bind(id, who)
      .run();
    if (!r.meta.changes) return row.state === "dismissed" ? "ok" : "no_person";
    if (row.book_id && row.task_id) {
      await db
        .prepare(
          `DELETE FROM waits WHERE book_id = ? AND ref = ? AND email = ?`,
        )
        .bind(row.book_id, broadcastWaitRef(row.task_id), who)
        .run();
      await poke(env, [who], { t: "me" });
    }
    return "ok";
  }
  const r = await db
    .prepare(
      `UPDATE broadcast_recipients SET state = CASE WHEN book_id IS NOT NULL THEN 'sent' ELSE 'queued' END
       WHERE broadcast_id = ? AND email = ? AND state = 'dismissed'`,
    )
    .bind(id, who)
    .run();
  if (!r.meta.changes) return "ok"; // not dismissed: nothing to bring back
  if (row.book_id) await ports.rewait(row.book_id);
  else if (b.tracker_book) {
    // Still to deliver: the delivery reads only broadcasts not marked as sent.
    await db
      .prepare(`UPDATE broadcasts SET sent_at = NULL WHERE id = ?`)
      .bind(id)
      .run();
    await ports.kick(b.tracker_book);
  }
  return "ok";
}

/** The tracking card's state of one broadcast (shared/broadcast.ts BroadcastTrack), from D1: its counts and its first
 *  pending people by name. null: no such broadcast. */
export async function broadcastTrack(
  db: D1Database,
  id: string,
  rev: number,
): Promise<BroadcastTrack | null> {
  const b = await db
    .prepare(
      `SELECT b.*, ${COUNTS_SQL} FROM broadcasts b LEFT JOIN broadcast_recipients r ON r.broadcast_id = b.id
       WHERE b.id = ? GROUP BY b.id`,
    )
    .bind(id)
    .first<BroadcastRow & Counts>();
  if (!b) return null;
  const pending = (
    await db
      .prepare(
        `SELECT r.email, u.name, u.avatar FROM broadcast_recipients r LEFT JOIN users u ON u.email = r.email
         WHERE r.broadcast_id = ? AND r.state = 'sent' AND r.done_at IS NULL
         ORDER BY coalesce(u.name, r.email) LIMIT ?`,
      )
      .bind(id, BROADCAST_TRACK_NAMES)
      .all<{ email: string; name: string | null; avatar: number | null }>()
  ).results;
  const s = summary(b, Date.now());
  return {
    v: 1,
    id: s.id,
    title: s.title,
    mode: s.mode,
    due: s.due,
    total: s.total,
    created_at: s.created_at,
    sent_at: s.sent_at,
    closed_at: s.closed_at,
    nudged_at: s.nudged_at,
    counts: s.counts,
    pending: pending.map((p) => ({
      email: p.email,
      name: p.name ?? null,
      avatar: p.avatar ?? null,
    })),
    rev,
  };
}

/** Something about a broadcast changed in D1 (a nudge, a close, a dismiss): its sender's smart Inbox changes the
 *  tracking card (Book.broadcastTouched). Never fails. */
export async function touchTracker(env: Env, id: string) {
  try {
    const b = await env.DB.prepare(
      `SELECT tracker_book FROM broadcasts WHERE id = ?`,
    )
      .bind(id)
      .first<{ tracker_book: string | null }>();
    if (b?.tracker_book)
      await bookStub(env, b.tracker_book).broadcastTouched(b.tracker_book, [
        id,
      ]);
  } catch (e) {
    console.error("broadcast touch", String(e));
  }
}

/** What the DM room needs to deliver one person's thread (Book.broadcastDeliver). */
export type BroadcastDelivery = {
  id: string;
  sender: string;
  recipient: string;
  title: string;
  body: string;
  mode: BroadcastMode;
  due: string | null;
  total: number;
  tracker: string;
  /** The line is in English (src/lang.ts messageLang: the recipient's picked language, else the sender's, else pt). */
  en: boolean;
};

/** One run of the delivery, from the alarm of the sender's smart Inbox (Book.broadcastFanout): up to BROADCAST_BATCH
 *  people of its open broadcasts, then up to BROADCAST_BATCH reminders. Each person is one call to their DM room,
 *  which is idempotent per broadcast. A person the sender can no longer DM fails (out_of_reach); a room that fails 3
 *  times fails (delivery). True when more waits. */
export async function broadcastFanout(
  env: Env,
  trackerId: string,
  now = Date.now(),
  /** The broadcasts this run delivered or reminded: their tracking cards change. */
  touched: (ids: string[]) => void = () => {},
): Promise<boolean> {
  const db = env.DB;
  const sends = (
    await db
      .prepare(
        `SELECT r.broadcast_id, r.email, coalesce(r.attempts, 0) AS attempts, b.sender, b.title, b.body, b.mode, b.due,
           b.total, u.lang, u.lang_set, s.lang AS sender_lang, s.lang_set AS sender_lang_set
         FROM broadcasts b JOIN broadcast_recipients r ON r.broadcast_id = b.id LEFT JOIN users u ON u.email = r.email
           LEFT JOIN users s ON s.email = b.sender
         WHERE b.tracker_book = ?1 AND b.sent_at IS NULL AND b.closed_at IS NULL AND r.state = 'queued'
         ORDER BY b.created_at, r.email LIMIT ?2`,
      )
      .bind(trackerId, BROADCAST_BATCH)
      .all<{
        broadcast_id: string;
        email: string;
        attempts: number;
        sender: string;
        title: string;
        body: string;
        mode: BroadcastMode;
        due: string | null;
        total: number;
        lang: string | null;
        lang_set: number | null;
        sender_lang: string | null;
        sender_lang_set: number | null;
      }>()
  ).results;
  await Promise.all(
    sends.map(async (r) => {
      const fail = (error: string, final: boolean) =>
        db
          .prepare(
            `UPDATE broadcast_recipients SET attempts = coalesce(attempts, 0) + 1, error = ?,
               state = CASE WHEN ? THEN 'failed' ELSE state END
             WHERE broadcast_id = ? AND email = ? AND state = 'queued'`,
          )
          .bind(error, final ? 1 : 0, r.broadcast_id, r.email)
          .run();
      try {
        const dm = await openDmWith(env, r.sender, r.email);
        if (!dm) return void (await fail("out_of_reach", true));
        await bookStub(env, dm).broadcastDeliver(dm, {
          id: r.broadcast_id,
          sender: r.sender,
          recipient: r.email,
          title: r.title,
          body: r.body,
          mode: r.mode,
          due: r.due,
          total: r.total,
          tracker: trackerId,
          en:
            messageLang(r, {
              lang: r.sender_lang,
              lang_set: r.sender_lang_set,
            }) === "en",
        });
      } catch (e) {
        console.error("broadcast delivery", String(e));
        await fail("delivery", r.attempts + 1 >= 3).catch(() => {});
      }
    }),
  );
  await db
    .prepare(
      `UPDATE broadcasts SET sent_at = ?1 WHERE tracker_book = ?2 AND sent_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM broadcast_recipients r WHERE r.broadcast_id = broadcasts.id AND r.state = 'queued')`,
    )
    .bind(now, trackerId)
    .run();
  const nudges = (
    await db
      .prepare(
        `SELECT r.broadcast_id, r.email, r.book_id FROM broadcasts b JOIN broadcast_recipients r ON r.broadcast_id = b.id
         WHERE b.tracker_book = ?1 AND b.closed_at IS NULL AND r.nudge_q = 1 AND r.book_id IS NOT NULL LIMIT ?2`,
      )
      .bind(trackerId, BROADCAST_BATCH)
      .all<{ broadcast_id: string; email: string; book_id: string }>()
  ).results;
  await Promise.all(
    nudges.map(async (r) => {
      try {
        await bookStub(env, r.book_id).broadcastNudge(
          r.book_id,
          r.broadcast_id,
        );
      } catch (e) {
        console.error("broadcast nudge", String(e));
      }
      // One try: a reminder that failed is not worth a second line later.
      await db
        .prepare(
          `UPDATE broadcast_recipients SET nudge_q = NULL, nudged_at = ? WHERE broadcast_id = ? AND email = ?`,
        )
        .bind(now, r.broadcast_id, r.email)
        .run();
    }),
  );
  const ids = [...new Set([...sends, ...nudges].map((r) => r.broadcast_id))];
  if (ids.length) touched(ids);
  return sends.length === BROADCAST_BATCH || nudges.length === BROADCAST_BATCH;
}
