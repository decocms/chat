// The live map of a company's deco.chat use (Gui, 2026-12-28): per room, messages, threads opened and done, tasks
// pending and done, people and agents, with a trend against the previous period. MCP tool `org_activity` (src/agent.ts)
// and the built-in app of every room (src/mcpconn.ts ORG_CONN_ID), view ui://deco-chat/org (mcp-app/).
//
// The company is the caller's verified email domain (src/orgDomains.ts orgDomain: the canonical domain when theirs is a
// verified alias). Its rooms: owned by one of its people or open to it (books.org), never a DM, a smart Inbox, a chat
// channel, a guide room or a Sala privada (that one is not even counted).
//
// Cost (docs/agents_deliberate_decisions.md): a request reads one snapshot row and the caller's memberships. The cron
// (src/index.ts scheduled, every 10 minutes) rebuilds the snapshot of each company that someone looked at in the last
// 7 days. Worst case for one build: 7 D1 queries (the events one reads every message and thread-done event of the last
// 60 days through events_name_ts) and at most MAX_STATE_CALLS Book calls (8 at a time). Only a company's very first
// request builds inline; a stale one is served and rebuilt in the background under a lease; a failed build is not
// tried again for FAIL_MS and never replaces a good snapshot.
import { closedRoom } from "../shared/dm";
import { orgDomain, orgDomainsOf, USER_DOMAIN } from "./orgDomains";

export const PERIODS = [7, 30] as const;
export type Period = (typeof PERIODS)[number];
export const SORTS = ["movement", "threads", "done", "pending", "members"] as const;
export type Sort = (typeof SORTS)[number];
export const ORG_APP_URI = "ui://deco-chat/org";
export const ORG_APP_RESOURCE = {
  uri: ORG_APP_URI,
  name: "Atividade da empresa",
  description: "Company activity: rooms by messages, threads, done, pending and members.",
  mimeType: "text/html;profile=mcp-app",
};
export const ORG_TOOL = {
  name: "org_activity",
  title: "Atividade da empresa",
  description:
    "The live map of your human's company in deco.chat (the company of their email domain, e.g. deco.cx): per room, messages, threads opened and done, tasks pending and done, people and agents, last activity and the trend against the previous period; the company's totals, messages per day and the people who wrote most. days 7 (default) or 30; sort movement (messages, default), threads, done, pending or members. Rooms your human is not in and that are not open to the company count only in the totals and in `closed`, without a name; a Sala privada never counts. Refreshed every 10 minutes (builtAt). It opens as an MCP app (ui://deco-chat/org) in clients that show them.",
  inputSchema: {
    type: "object",
    properties: {
      days: { type: "number", enum: [7, 30] },
      sort: { type: "string", enum: [...SORTS] },
    } as Record<string, unknown>,
  },
  annotations: { readOnlyHint: true },
  _meta: { ui: { resourceUri: ORG_APP_URI } },
};
export const ORG_ACTIVITY_SCHEMA = `CREATE TABLE IF NOT EXISTS org_activity (org TEXT PRIMARY KEY, data TEXT, built_at INTEGER, wanted_at INTEGER, lease INTEGER, failed_at INTEGER)`;

const DAY = 86_400_000;
/** The cron's cadence: a snapshot younger than this is not rebuilt. */
const FRESH_MS = 9 * 60_000;
/** Older than this, the cron missed it: the request rebuilds in the background. */
const STALE_MS = 25 * 60_000;
const FAIL_MS = 5 * 60_000;
const LEASE_MS = 2 * 60_000;
const WANTED_MS = 7 * DAY;
const MAX_PEOPLE = 2000;
const MAX_ROOMS = 1000;
/** Book calls per build (threads and tasks live in each room's Durable Object). The busiest rooms first. */
export const MAX_STATE_CALLS = 150;
const STATE_CONCURRENCY = 8;
const MAX_EVENT_ROWS = 100_000;
const SHOWN_ROOMS = 200;

type Db = D1Database;
export type RoomState = { open: number; done: number; tasksPending: number; tasksDone: number; opened: number[] };
/** One room's Book (Book.orgStats); undefined = it failed. */
export type StateReader = (roomId: string, since: number[]) => Promise<RoomState | undefined>;

type Counts = { messages: number; prev: number; agentMessages: number; writers: number; opened: number; prevOpened: number; done: number; prevDone: number };
type StoredRoom = {
  id: string;
  title: string;
  open: boolean;
  members: number;
  agents: number;
  last: number | null;
  state: Omit<RoomState, "opened"> | null;
  p: Record<Period, Counts>;
};
export type Snapshot = {
  v: 1;
  org: string;
  builtAt: number;
  /** UTC day index (ms / DAY) of the build. */
  today: number;
  rooms: StoredRoom[];
  /** 60 days, oldest first. */
  daily: { day: number; messages: number; agentMessages: number; done: number }[];
  writers: Record<Period, number>;
  people: { email: string; name: string | null; p: Record<Period, number> }[];
  coverage: { stateAsked: number; stateFailed: number; stateSkipped: number; eventRows: number; truncated: boolean };
};

const json = (v: unknown) => JSON.stringify(v);
const num = (v: unknown) => Number(v) || 0;

/** Builds one company's snapshot. Throws when D1 fails (the caller keeps the old one). */
export async function buildOrgSnapshot(db: Db, org: string, state: StateReader, now = Date.now()): Promise<Snapshot> {
  const today = Math.floor(now / DAY);
  const domains = await orgDomainsOf(db, org);
  const people = (
    await db
      .prepare(`SELECT email, name FROM users WHERE ${USER_DOMAIN("email")} IN (SELECT value FROM json_each(?1)) LIMIT ?2`)
      .bind(json(domains), MAX_PEOPLE)
      .all<{ email: string; name: string | null }>()
  ).results;
  const emails = new Set(people.map((p) => p.email.toLowerCase()));
  // Rooms with one of its people as a member (members_email), or open to it (books_org); the owner decides below.
  const rooms = (
    await db
      .prepare(
        `SELECT id, title, owner, org FROM books
          WHERE dm IS NULL AND deleted_at IS NULL AND archived_at IS NULL AND guide IS NULL AND coalesce(private, 0) = 0
            AND id IN (SELECT book_id FROM members WHERE email IN (SELECT value FROM json_each(?1)) UNION SELECT id FROM books WHERE org = ?2)
          ORDER BY updated_at DESC LIMIT ?3`,
      )
      .bind(json([...emails]), org, MAX_ROOMS)
      .all<{ id: string; title: string | null; owner: string | null; org: string | null }>()
  ).results.filter((r) => !closedRoom(r.id) && (r.org === org || emails.has(String(r.owner).toLowerCase())));
  const ids = json(rooms.map((r) => r.id));
  const [members, agents, events] = await Promise.all([
    db.prepare(`SELECT book_id, count(*) AS n FROM members WHERE book_id IN (SELECT value FROM json_each(?1)) GROUP BY book_id`).bind(ids).all<{ book_id: string; n: number }>(),
    db
      .prepare(`SELECT book_id, count(*) AS n FROM room_agents WHERE book_id IN (SELECT value FROM json_each(?1)) AND removed_at IS NULL GROUP BY book_id`)
      .bind(ids)
      .all<{ book_id: string; n: number }>(),
    db
      .prepare(
        `SELECT json_extract(dims, '$.book') AS book, ts / ${DAY} AS day, user, name, coalesce(json_extract(dims, '$.agent'), 0) AS agent,
                count(*) AS n, max(ts) AS last
           FROM events
          WHERE name IN ('message', 'epic_status') AND ts >= ?1
            AND (name = 'message' OR json_extract(dims, '$.status') = 'done')
            AND json_extract(dims, '$.book') IN (SELECT value FROM json_each(?2))
          GROUP BY book, day, user, name, agent LIMIT ?3`,
      )
      .bind((today - 59) * DAY, ids, MAX_EVENT_ROWS)
      .all<{ book: string; day: number; user: string | null; name: string; agent: number; n: number; last: number }>(),
  ]);
  const count = (rows: { book_id: string; n: number }[]) => new Map(rows.map((r) => [r.book_id, num(r.n)]));
  const memberN = count(members.results), agentN = count(agents.results);

  const zero = (): Counts => ({ messages: 0, prev: 0, agentMessages: 0, writers: 0, opened: 0, prevOpened: 0, done: 0, prevDone: 0 });
  const byRoom = new Map(rooms.map((r) => [r.id, { p: { 7: zero(), 30: zero() } as Record<Period, Counts>, writers: { 7: new Set<string>(), 30: new Set<string>() }, last: null as number | null }]));
  const daily = Array.from({ length: 60 }, (_, i) => ({ day: today - 59 + i, messages: 0, agentMessages: 0, done: 0 }));
  const orgWriters = { 7: new Set<string>(), 30: new Set<string>() };
  const personN = new Map<string, Record<Period, number>>();
  for (const e of events.results) {
    const r = byRoom.get(e.book);
    if (!r) continue;
    const n = num(e.n), ago = today - num(e.day), message = e.name === "message";
    const d = daily[59 - ago];
    if (d) message ? ((d.messages += n), e.agent && (d.agentMessages += n)) : (d.done += n);
    if (message) r.last = Math.max(r.last ?? 0, num(e.last));
    for (const p of PERIODS) {
      const c = r.p[p];
      if (ago < p) {
        if (!message) c.done += n;
        else {
          c.messages += n;
          if (e.agent) c.agentMessages += n;
          if (e.user) {
            r.writers[p].add(e.user);
            orgWriters[p].add(e.user);
            if (emails.has(e.user.toLowerCase())) {
              const k = personN.get(e.user) ?? { 7: 0, 30: 0 };
              k[p] += n;
              personN.set(e.user, k);
            }
          }
        }
      } else if (ago < 2 * p) message ? (c.prev += n) : (c.prevDone += n);
    }
  }

  // Threads and tasks: the busiest rooms (most messages in 60 days), at most MAX_STATE_CALLS.
  const since = [today - 6, today - 13, today - 29, today - 59].map((d) => d * DAY);
  const busy = rooms
    .map((r) => ({ id: r.id, n: byRoom.get(r.id)!.p[30].messages + byRoom.get(r.id)!.p[30].prev }))
    .sort((a, b) => b.n - a.n)
    .slice(0, MAX_STATE_CALLS);
  const states = new Map<string, RoomState | undefined>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(STATE_CONCURRENCY, busy.length) }, async () => {
      while (next < busy.length) {
        const id = busy[next++]!.id;
        states.set(id, await state(id, since).catch(() => undefined));
      }
    }),
  );

  const stored: StoredRoom[] = rooms.map((room) => {
    const r = byRoom.get(room.id)!;
    const s = states.get(room.id);
    for (const p of PERIODS) r.p[p].writers = r.writers[p].size;
    if (s) {
      const [o7, o14, o30, o60] = s.opened;
      Object.assign(r.p[7], { opened: num(o7), prevOpened: num(o14) - num(o7) });
      Object.assign(r.p[30], { opened: num(o30), prevOpened: num(o60) - num(o30) });
    }
    return {
      id: room.id,
      title: room.title || "Sem título",
      open: room.org === org,
      members: memberN.get(room.id) ?? 0,
      agents: agentN.get(room.id) ?? 0,
      last: r.last,
      state: s ? { open: s.open, done: s.done, tasksPending: s.tasksPending, tasksDone: s.tasksDone } : null,
      p: r.p,
    };
  });
  const failed = [...states.values()].filter((s) => !s).length;
  return {
    v: 1,
    org,
    builtAt: now,
    today,
    rooms: stored,
    daily,
    writers: { 7: orgWriters[7].size, 30: orgWriters[30].size },
    people: people
      .filter((p) => personN.has(p.email))
      .map((p) => ({ email: p.email, name: p.name, p: personN.get(p.email)! }))
      .sort((a, b) => b.p[30] - a.p[30])
      .slice(0, 50),
    coverage: { stateAsked: busy.length, stateFailed: failed, stateSkipped: rooms.length - busy.length, eventRows: events.results.length, truncated: events.results.length >= MAX_EVENT_ROWS },
  };
}

const pct = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);
const dayIso = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** What one person sees: rooms they are in or that are open to the company by name; the others only in the totals and
 *  in one anonymous "closed rooms" line. Pure, so the access rules are tested without D1. */
export function viewOf(s: Snapshot, mine: ReadonlySet<string>, days: Period, sort: Sort, origin: string) {
  const metric = (r: StoredRoom) =>
    sort === "threads" ? r.p[days].opened : sort === "done" ? r.p[days].done : sort === "pending" ? (r.state?.tasksPending ?? 0) : sort === "members" ? r.members : r.p[days].messages;
  const sum = (rooms: StoredRoom[], f: (r: StoredRoom) => number) => rooms.reduce((a, r) => a + f(r), 0);
  const totalsOf = (rooms: StoredRoom[]) => ({
    rooms: rooms.length,
    messages: sum(rooms, (r) => r.p[days].messages),
    threadsOpened: sum(rooms, (r) => r.p[days].opened),
    threadsDone: sum(rooms, (r) => r.p[days].done),
    tasksPending: sum(rooms, (r) => r.state?.tasksPending ?? 0),
    tasksDone: sum(rooms, (r) => r.state?.tasksDone ?? 0),
  });
  const visible = s.rooms.filter((r) => mine.has(r.id) || r.open);
  const closed = s.rooms.filter((r) => !mine.has(r.id) && !r.open);
  const all = totalsOf(s.rooms);
  const prev = sum(s.rooms, (r) => r.p[days].prev);
  return {
    org: s.org,
    days,
    sort,
    builtAt: s.builtAt,
    totals: {
      ...all,
      activeRooms: s.rooms.filter((r) => r.p[days].messages > 0).length,
      prevMessages: prev,
      trend: pct(all.messages, prev),
      agentMessages: sum(s.rooms, (r) => r.p[days].agentMessages),
      people: s.writers[days],
      agents: sum(s.rooms, (r) => r.agents),
    },
    daily: s.daily.slice(-days).map((d) => ({ day: dayIso(d.day), messages: d.messages, agentMessages: d.agentMessages, done: d.done })),
    rooms: visible
      .sort((a, b) => metric(b) - metric(a) || b.p[days].messages - a.p[days].messages || (b.last ?? 0) - (a.last ?? 0))
      .slice(0, SHOWN_ROOMS)
      .map((r) => {
        const c = r.p[days];
        return {
          id: r.id,
          title: r.title,
          url: `${origin}/b/${r.id}`,
          member: mine.has(r.id),
          open: r.open,
          messages: c.messages,
          agentMessages: c.agentMessages,
          trend: pct(c.messages, c.prev),
          threadsOpened: c.opened,
          threadsDone: c.done,
          openThreads: r.state?.open ?? null,
          tasksPending: r.state?.tasksPending ?? null,
          tasksDone: r.state?.tasksDone ?? null,
          members: r.members,
          agents: r.agents,
          writers: c.writers,
          last: r.last,
        };
      }),
    closed: totalsOf(closed),
    people: s.people
      .filter((p) => p.p[days] > 0)
      .sort((a, b) => b.p[days] - a.p[days])
      .slice(0, 10)
      .map((p) => ({ name: p.name || p.email.split("@")[0], email: p.email, messages: p.p[days] })),
    coverage: { ...s.coverage, noState: s.rooms.filter((r) => !r.state).length },
  };
}
export type OrgActivity = ReturnType<typeof viewOf>;

export class OrgRefused extends Error {}

type Row = { data: string | null; built_at: number | null; wanted_at: number | null; lease: number | null; failed_at: number | null };

/** Rebuilds under a lease (one build per company at a time). False when another build holds it or one failed lately. */
async function rebuild(db: Db, org: string, state: StateReader, now = Date.now()) {
  const got = await db
    .prepare(
      `INSERT INTO org_activity (org, lease) VALUES (?1, ?2)
       ON CONFLICT (org) DO UPDATE SET lease = ?2
        WHERE coalesce(lease, 0) < ?3 AND coalesce(failed_at, 0) < ?4`,
    )
    .bind(org, now, now - LEASE_MS, now - FAIL_MS)
    .run();
  if (!got.meta.changes) return false;
  try {
    const s = await buildOrgSnapshot(db, org, state, now);
    await db.prepare(`UPDATE org_activity SET data = ?, built_at = ?, lease = NULL, failed_at = NULL WHERE org = ?`).bind(json(s), now, org).run();
    return true;
  } catch (e) {
    console.error("org_activity build", { org, error: e instanceof Error ? e.message : String(e) });
    await db.prepare(`UPDATE org_activity SET lease = NULL, failed_at = ? WHERE org = ?`).bind(now, org).run();
    return false;
  }
}

/** The cron's part: every company someone looked at in the last 7 days, when its snapshot is older than FRESH_MS. */
export async function refreshOrgSnapshots(db: Db, state: StateReader, now = Date.now()) {
  const due = await db
    .prepare(`SELECT org FROM org_activity WHERE wanted_at >= ? AND coalesce(built_at, 0) < ? LIMIT 20`)
    .bind(now - WANTED_MS, now - FRESH_MS)
    .all<{ org: string }>();
  let built = 0;
  for (const { org } of due.results) if (await rebuild(db, org, state, now)) built++;
  return { due: due.results.length, built };
}

/** The tool: the caller's company, from their verified email. Throws OrgRefused for an email on a free provider. */
export async function orgActivity(
  db: Db,
  email: string,
  args: { days?: unknown; sort?: unknown },
  o: { state: StateReader; origin: string; waitUntil(p: Promise<unknown>): void; now?: number },
): Promise<OrgActivity> {
  const now = o.now ?? Date.now();
  const org = await orgDomain(db, email);
  if (!org) throw new OrgRefused("org_activity is for people with a company email (not a free provider like gmail.com)");
  const days: Period = Number(args.days) === 30 ? 30 : 7;
  const sort: Sort = SORTS.includes(args.sort as Sort) ? (args.sort as Sort) : "movement";
  let row = await db.prepare(`SELECT data, built_at, wanted_at, lease, failed_at FROM org_activity WHERE org = ?`).bind(org).first<Row>();
  // Marks the company as looked at (at most once an hour), so the cron keeps it fresh.
  if (!row || (row.wanted_at ?? 0) < now - 3_600_000)
    await db.prepare(`INSERT INTO org_activity (org, wanted_at) VALUES (?1, ?2) ON CONFLICT (org) DO UPDATE SET wanted_at = ?2`).bind(org, now).run();
  if (!row?.data) {
    // First look at this company: the only build on a request.
    await rebuild(db, org, o.state, now);
    row = await db.prepare(`SELECT data, built_at, wanted_at, lease, failed_at FROM org_activity WHERE org = ?`).bind(org).first<Row>();
    if (!row?.data) throw new Error("the activity map is being built or failed to build: try again in a minute");
  } else if ((row.built_at ?? 0) < now - STALE_MS) o.waitUntil(rebuild(db, org, o.state, now));
  const s = JSON.parse(row.data) as Snapshot;
  const mine = new Set(
    (await db.prepare(`SELECT book_id FROM members WHERE email = ?`).bind(email).all<{ book_id: string }>()).results.map((r) => r.book_id),
  );
  return viewOf(s, mine, days, sort, o.origin);
}
