// The live map of a company's deco.chat use (Gui, 2026-12-28): per room, messages, threads opened and done, tasks
// pending and done, people and agents, with a trend against the previous period. MCP tool `org_activity` (src/agent.ts)
// and the built-in app of every room (src/mcpconn.ts ORG_CONN_ID), view ui://deco-chat/org (mcp-app/).
//
// The company is the caller's verified email domain (src/orgDomains.ts orgDomain: the canonical domain when theirs is a
// verified alias). Its rooms: owned by one of its people or open to it (books.org), never a DM, a smart Inbox, a chat
// channel, a guide room or a Sala privada (that one is not even counted).
//
// Cost (D1 was overloaded on 2026-12-28, so no build reads the platform's messages): a request reads one snapshot row
// and the caller's memberships. The cron (src/index.ts scheduled, every 10 minutes) rebuilds the snapshot of each
// company that someone looked at in the last 7 days. Messages, threads and tasks come from each room's own Book
// (Book.orgStats, its own SQLite, not D1), only for rooms whose books.updated_at is inside the window (a room with no
// write since then has no message in it), at most MAX_STATE_CALLS. D1 per build: 5 queries bounded by the company's
// people, rooms and memberships. Threads done come from one `epic_status` pass per tick (events_name_ts), shared by
// every company of the tick. The window is 14 days (the 7-day view and its previous period); 60 only while someone
// asked for the 30-day view in the last 7 days. Only a company's first request (or first 30-day request) builds
// inline; a stale one is served and rebuilt in the background under a lease; a failed build is not tried again for
// FAIL_MS and never replaces a good snapshot.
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

export const ORG_ACTIVITY_SCHEMA = `CREATE TABLE IF NOT EXISTS org_activity (org TEXT PRIMARY KEY, data TEXT, built_at INTEGER, wanted_at INTEGER, wanted30_at INTEGER, lease INTEGER, failed_at INTEGER)`;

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
/** Book calls per build: the rooms written in the window, newest first. */
export const MAX_STATE_CALLS = 250;
/** The people ranking ("Quem mais escreveu"): the 10 who wrote most (Gui, 2026-12-31: "com o top 10"). */
export const TOP_WRITERS = 10;
const STATE_CONCURRENCY = 8;
const MAX_DONE_ROWS = 50_000;
const SHOWN_ROOMS = 200;
/** Writers kept per room for the people ranking (the busiest; bounds the snapshot to 250 rooms × 50). */
const MAX_ROOM_WRITERS = 50;
const MAX_ORGS_PER_TICK = 20;

type Db = D1Database;
/** One room's Book (Book.orgStats). msgs: per UTC day, author and agent 0/1, the count and the newest ts, from `from` on. */
export type RoomState = { open: number; done: number; tasksPending: number; tasksDone: number; opened: number[]; openedDays: { day: number; n: number }[]; msgs: { day: number; author: string; agent: number; n: number; last: number }[] };
/** undefined = it failed. */
export type StateReader = (roomId: string, since: number[], from: number) => Promise<RoomState | undefined>;
/** Threads done per room and UTC day: [room, day, count] from one `epic_status` pass. */
export type DoneRows = { book: string; day: number; n: number }[];

type Counts = { messages: number; prev: number; agentMessages: number; writers: number; opened: number; prevOpened: number; done: number; prevDone: number };
type StoredRoom = {
  id: string;
  title: string;
  open: boolean;
  members: number;
  agents: number;
  last: number | null;
  /** books.updated_at: a quiet room's last write. */
  upd: number | null;
  state: Omit<RoomState, "opened" | "openedDays" | "msgs"> | null;
  p: Partial<Record<Period, Counts>>;
  /** Messages per day over the window, oldest first; absent when none. */
  d?: number[];
  /** Pending tasks at each build, one point per UTC day, the last 31 days. */
  ph?: [number, number][];
  /** The company's people who wrote here: [index in Snapshot.people, messages in 7 days, in 30 days]. The people
   *  ranking sums them over the rooms the viewer sees, so a closed room's activity never shows tied to a person. */
  w?: [number, number, number][];
};
const SNAP_V = 4;
export type Snapshot = {
  v: typeof SNAP_V;
  org: string;
  builtAt: number;
  /** UTC day index (ms / DAY) of the build. */
  today: number;
  /** The periods built: 7 always, 30 while someone asks for it. */
  periods: Period[];
  rooms: StoredRoom[];
  /** 2 × the longest period, oldest first. */
  daily: { day: number; messages: number; agentMessages: number; done: number; opened: number }[];
  /** Open threads and pending tasks of the whole company at each build, one point per UTC day, the last 60 days. */
  hist: { day: number; open: number; pending: number }[];
  writers: Partial<Record<Period, number>>;
  /** The company's people who wrote in any of its rooms (rooms' `w` point here). */
  people: { email: string; name: string | null }[];
  coverage: { stateAsked: number; stateFailed: number; stateSkipped: number; quiet: number; doneRows: number };
};

const json = (v: unknown) => JSON.stringify(v);
const num = (v: unknown) => Number(v) || 0;
const windowDays = (periods: readonly Period[]) => 2 * Math.max(...periods);

/** The `epic_status` done events since `from` for every room: one pass per tick, shared by the companies it builds.
 *  Reads the platform's done events of the window through events_name_ts, never a message. */
export async function doneRows(db: Db, from: number): Promise<DoneRows> {
  return (
    await db
      .prepare(
        `SELECT json_extract(dims, '$.book') AS book, ts / ${DAY} AS day, count(*) AS n FROM events
          WHERE name = 'epic_status' AND ts >= ?1 AND json_extract(dims, '$.status') = 'done'
          GROUP BY book, day LIMIT ?2`,
      )
      .bind(from, MAX_DONE_ROWS)
      .all<{ book: string; day: number; n: number }>()
  ).results;
}

/** Builds one company's snapshot. Throws when D1 fails (the caller keeps the old one). */
export async function buildOrgSnapshot(
  db: Db,
  org: string,
  state: StateReader,
  now = Date.now(),
  o: { periods?: Period[]; done?: DoneRows; prev?: Snapshot | null } = {},
): Promise<Snapshot> {
  const periods: Period[] = o.periods?.includes(30) ? [7, 30] : [7];
  const today = Math.floor(now / DAY);
  const span = windowDays(periods);
  const from = (today - span + 1) * DAY;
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
        `SELECT id, title, owner, org, updated_at FROM books
          WHERE dm IS NULL AND deleted_at IS NULL AND archived_at IS NULL AND guide IS NULL AND coalesce(private, 0) = 0
            AND id IN (SELECT book_id FROM members WHERE email IN (SELECT value FROM json_each(?1)) UNION SELECT id FROM books WHERE org = ?2)
          ORDER BY updated_at DESC LIMIT ?3`,
      )
      .bind(json([...emails]), org, MAX_ROOMS)
      .all<{ id: string; title: string | null; owner: string | null; org: string | null; updated_at: number | null }>()
  ).results.filter((r) => !closedRoom(r.id) && (r.org === org || emails.has(String(r.owner).toLowerCase())));
  const ids = json(rooms.map((r) => r.id));
  const [members, agents, done] = await Promise.all([
    db.prepare(`SELECT book_id, count(*) AS n FROM members WHERE book_id IN (SELECT value FROM json_each(?1)) GROUP BY book_id`).bind(ids).all<{ book_id: string; n: number }>(),
    db
      .prepare(`SELECT book_id, count(*) AS n FROM room_agents WHERE book_id IN (SELECT value FROM json_each(?1)) AND removed_at IS NULL GROUP BY book_id`)
      .bind(ids)
      .all<{ book_id: string; n: number }>(),
    o.done ? Promise.resolve(o.done) : doneRows(db, from),
  ]);
  const count = (rows: { book_id: string; n: number }[]) => new Map(rows.map((r) => [r.book_id, num(r.n)]));
  const memberN = count(members.results), agentN = count(agents.results);

  // Messages, threads and tasks: each written room's Book. A room not written since `from` has no message there.
  const written = rooms.filter((r) => num(r.updated_at) >= from);
  const asked = written.slice(0, MAX_STATE_CALLS);
  const since = [today - 6, today - 13, today - 29, today - 59].map((d) => d * DAY);
  const states = new Map<string, RoomState | undefined>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(STATE_CONCURRENCY, asked.length) }, async () => {
      while (next < asked.length) {
        const id = asked[next++]!.id;
        states.set(id, await state(id, since, from).catch(() => undefined));
      }
    }),
  );

  const zero = (): Counts => ({ messages: 0, prev: 0, agentMessages: 0, writers: 0, opened: 0, prevOpened: 0, done: 0, prevDone: 0 });
  const daily = Array.from({ length: span }, (_, i) => ({ day: today - span + 1 + i, messages: 0, agentMessages: 0, done: 0, opened: 0 }));
  const orgWriters = new Map<Period, Set<string>>(periods.map((p) => [p, new Set()]));
  const personIdx = new Map(people.map((p, i) => [p.email.toLowerCase(), i]));
  const byRoom = new Map(rooms.map((r) => [r.id, { p: Object.fromEntries(periods.map((p) => [p, zero()])) as Partial<Record<Period, Counts>>, writers: new Map<Period, Set<string>>(periods.map((p) => [p, new Set()])), last: null as number | null, d: new Array<number>(span).fill(0), w: new Map<number, [number, number]>() }]));
  for (const [id, s] of states) {
    const r = byRoom.get(id)!;
    for (const { day: dayRaw, author, agent, n: nRaw, last } of s?.msgs ?? []) {
      const n = num(nRaw), ago = today - num(dayRaw);
      const d = daily[span - 1 - ago];
      if (d) (d.messages += n), agent && (d.agentMessages += n), (r.d[span - 1 - ago] += n);
      r.last = Math.max(r.last ?? 0, num(last));
      for (const p of periods) {
        const c = r.p[p]!;
        if (ago < p) {
          c.messages += n;
          if (agent) c.agentMessages += n;
          r.writers.get(p)!.add(author);
          orgWriters.get(p)!.add(author);
          const who = personIdx.get(author.toLowerCase());
          if (who !== undefined) {
            const k = r.w.get(who) ?? [0, 0];
            k[p === 7 ? 0 : 1] += n;
            r.w.set(who, k);
          }
        } else if (ago < 2 * p) c.prev += n;
      }
    }
  }
  for (const s of states.values())
    for (const o of s?.openedDays ?? []) {
      const d = daily[span - 1 - (today - num(o.day))];
      if (d) d.opened += num(o.n);
    }
  for (const e of done) {
    const r = byRoom.get(e.book);
    if (!r) continue;
    const n = num(e.n), ago = today - num(e.day);
    const d = daily[span - 1 - ago];
    if (d) d.done += n;
    for (const p of periods) {
      if (ago < p) r.p[p]!.done += n;
      else if (ago < 2 * p) r.p[p]!.prevDone += n;
    }
  }

  // Snapshot.people holds only those who wrote; `writer` maps a users index to its place there.
  const wrote: { email: string; name: string | null }[] = [];
  const slot = new Map<number, number>();
  const writer = (i: number) => slot.get(i) ?? (slot.set(i, wrote.length), wrote.push(people[i]), wrote.length - 1);
  const prevRoom = new Map((o.prev?.v === SNAP_V ? o.prev.rooms : []).map((r) => [r.id, r]));
  const stored: StoredRoom[] = rooms.map((room) => {
    const r = byRoom.get(room.id)!;
    const s = states.get(room.id);
    for (const p of periods) r.p[p]!.writers = r.writers.get(p)!.size;
    if (s) {
      const [o7, o14, o30, o60] = s.opened;
      Object.assign(r.p[7]!, { opened: num(o7), prevOpened: num(o14) - num(o7) });
      if (r.p[30]) Object.assign(r.p[30], { opened: num(o30), prevOpened: num(o60) - num(o30) });
    }
    return {
      id: room.id,
      title: room.title || "Sem título",
      open: room.org === org,
      members: memberN.get(room.id) ?? 0,
      agents: agentN.get(room.id) ?? 0,
      last: r.last,
      upd: room.updated_at ?? null,
      state: s ? { open: s.open, done: s.done, tasksPending: s.tasksPending, tasksDone: s.tasksDone } : null,
      p: r.p,
      ...(r.d.some(Boolean) ? { d: r.d } : {}),
      ...(r.w.size
        ? {
            w: [...r.w]
              .map(([i, [n7, n30]]): [number, number, number] => [writer(i), n7, n30])
              .sort((a, b) => Math.max(b[1], b[2]) - Math.max(a[1], a[2]))
              .slice(0, MAX_ROOM_WRITERS),
          }
        : {}),
      ...(() => {
        const ph = (prevRoom.get(room.id)?.ph ?? []).filter(([day]) => day > today - 31 && day < today);
        if (s) ph.push([today, s.tasksPending]);
        return ph.length ? { ph } : {};
      })(),
    };
  });
  const withState = stored.filter((r) => r.state);
  const hist = (o.prev?.v === SNAP_V ? o.prev.hist : []).filter((h) => h.day > today - 60 && h.day < today);
  if (withState.length)
    hist.push({ day: today, open: withState.reduce((a, r) => a + r.state!.open, 0), pending: withState.reduce((a, r) => a + r.state!.tasksPending, 0) });
  return {
    v: SNAP_V,
    org,
    builtAt: now,
    today,
    periods,
    rooms: stored,
    daily,
    hist,
    writers: Object.fromEntries(periods.map((p) => [p, orgWriters.get(p)!.size])),
    people: wrote.map((p) => ({ email: p.email, name: p.name })),
    coverage: {
      stateAsked: asked.length,
      stateFailed: [...states.values()].filter((s) => !s).length,
      stateSkipped: written.length - asked.length,
      quiet: rooms.length - written.length,
      doneRows: done.length,
    },
  };
}

const pct = (now: number, before: number) => (before ? Math.round(((now - before) / before) * 100) : null);
const dayIso = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** What one person sees: rooms they are in or that are open to the company by name; the others only in the totals and
 *  in one anonymous "closed rooms" line. Pure, so the access rules are tested without D1. `days` must be built. */
export function viewOf(s: Snapshot, mine: ReadonlySet<string>, days: Period, sort: Sort, origin: string) {
  const c = (r: StoredRoom) => r.p[days] ?? { messages: 0, prev: 0, agentMessages: 0, writers: 0, opened: 0, prevOpened: 0, done: 0, prevDone: 0 };
  const metric = (r: StoredRoom) =>
    sort === "threads" ? c(r).opened : sort === "done" ? c(r).done : sort === "pending" ? (r.state?.tasksPending ?? 0) : sort === "members" ? r.members : c(r).messages;
  const sum = (rooms: StoredRoom[], f: (r: StoredRoom) => number) => rooms.reduce((a, r) => a + f(r), 0);
  const totalsOf = (rooms: StoredRoom[]) => ({
    rooms: rooms.length,
    messages: sum(rooms, (r) => c(r).messages),
    threadsOpened: sum(rooms, (r) => c(r).opened),
    threadsDone: sum(rooms, (r) => c(r).done),
    tasksPending: sum(rooms, (r) => r.state?.tasksPending ?? 0),
    tasksDone: sum(rooms, (r) => r.state?.tasksDone ?? 0),
  });
  const visible = s.rooms.filter((r) => mine.has(r.id) || r.open);
  // Threads open at the end of each day, walked back from now: open(d - 1) = open(d) - opened(d) + done(d).
  const backlog: number[] = [];
  let open = sum(s.rooms, (r) => r.state?.open ?? 0);
  for (let i = s.daily.length - 1; i >= 0; i--) {
    backlog[i] = Math.max(open, 0);
    open += s.daily[i].done - s.daily[i].opened;
  }
  const pendingAt = new Map(s.hist.map((h) => [h.day, h.pending]));
  const byMessages = s.rooms.map((r) => c(r).messages).sort((a, b) => b - a);
  const pendingDelta = (r: StoredRoom) => {
    const then = r.ph?.find(([day]) => day >= s.today - days && day < s.today);
    return r.state && then ? r.state.tasksPending - then[1] : null;
  };
  const closed = s.rooms.filter((r) => !mine.has(r.id) && !r.open);
  const all = totalsOf(s.rooms);
  const prev = sum(s.rooms, (r) => c(r).prev);
  return {
    org: s.org,
    days,
    sort,
    builtAt: s.builtAt,
    totals: {
      ...all,
      activeRooms: s.rooms.filter((r) => c(r).messages > 0).length,
      prevMessages: prev,
      trend: pct(all.messages, prev),
      agentMessages: sum(s.rooms, (r) => c(r).agentMessages),
      people: s.writers[days] ?? 0,
      agents: sum(s.rooms, (r) => r.agents),
    },
    daily: s.daily.slice(-days).map((d, i, all) => ({
      day: dayIso(d.day),
      messages: d.messages,
      agentMessages: d.agentMessages,
      done: d.done,
      opened: d.opened,
      backlog: backlog[s.daily.length - all.length + i] ?? 0,
      pending: pendingAt.get(d.day) ?? null,
    })),
    /** Share of the period's messages in the 5 busiest rooms (all rooms, closed ones included; no names). */
    top5Share: all.messages ? Math.round((byMessages.slice(0, 5).reduce((a, n) => a + n, 0) / all.messages) * 100) : null,
    rooms: visible
      .sort((a, b) => metric(b) - metric(a) || c(b).messages - c(a).messages || (b.last ?? 0) - (a.last ?? 0))
      .slice(0, SHOWN_ROOMS)
      .map((r) => {
        const k = c(r);
        return {
          id: r.id,
          title: r.title,
          url: `${origin}/b/${r.id}`,
          member: mine.has(r.id),
          open: r.open,
          messages: k.messages,
          agentMessages: k.agentMessages,
          trend: pct(k.messages, k.prev),
          threadsOpened: k.opened,
          threadsDone: k.done,
          openThreads: r.state?.open ?? null,
          tasksPending: r.state?.tasksPending ?? null,
          tasksDone: r.state?.tasksDone ?? null,
          members: r.members,
          agents: r.agents,
          writers: k.writers,
          last: r.last,
          /** Messages per day of the period, oldest first (null: none). */
          spark: r.d ? r.d.slice(-days) : null,
          delta: k.messages - k.prev,
          pendingDelta: pendingDelta(r),
          idleDays: (r.last ?? r.upd) ? Math.floor((s.builtAt - (r.last ?? r.upd)!) / DAY) : null,
        };
      }),
    closed: totalsOf(closed),
    // Only the rooms this viewer sees: a closed room's messages stay in the totals, never on a person.
    people: (() => {
      const n = new Map<number, number>();
      for (const r of visible) for (const [i, n7, n30] of r.w ?? []) n.set(i, (n.get(i) ?? 0) + (days === 7 ? n7 : n30));
      return [...n]
        .filter(([i, k]) => k > 0 && s.people[i])
        .sort((a, b) => b[1] - a[1])
        .slice(0, TOP_WRITERS)
        .map(([i, k]) => ({ name: s.people[i].name || s.people[i].email.split("@")[0], email: s.people[i].email, messages: k }));
    })(),
    coverage: { ...s.coverage, noState: s.rooms.filter((r) => !r.state).length },
  };
}
export type OrgActivity = ReturnType<typeof viewOf>;

export class OrgRefused extends Error {}

type Row = { data: string | null; built_at: number | null; wanted_at: number | null; wanted30_at: number | null; lease: number | null; failed_at: number | null };
const ROW_SQL = `SELECT data, built_at, wanted_at, wanted30_at, lease, failed_at FROM org_activity WHERE org = ?`;

/** Rebuilds under a lease (one build per company at a time). False when another build holds it or one failed lately. */
async function rebuild(db: Db, org: string, state: StateReader, now: number, periods: Period[], done?: DoneRows) {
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
    const old = await db.prepare(`SELECT data FROM org_activity WHERE org = ?`).bind(org).first<{ data: string | null }>();
    const prev = old?.data ? (JSON.parse(old.data) as Snapshot) : null;
    const s = await buildOrgSnapshot(db, org, state, now, { periods, done, prev });
    await db.prepare(`UPDATE org_activity SET data = ?, built_at = ?, lease = NULL, failed_at = NULL WHERE org = ?`).bind(json(s), now, org).run();
    return true;
  } catch (e) {
    console.error("org_activity build", { org, error: e instanceof Error ? e.message : String(e) });
    await db.prepare(`UPDATE org_activity SET lease = NULL, failed_at = ? WHERE org = ?`).bind(now, org).run();
    return false;
  }
}
const periodsOf = (row: Pick<Row, "wanted30_at"> | null, now: number): Period[] => ((row?.wanted30_at ?? 0) >= now - WANTED_MS ? [7, 30] : [7]);

/** The cron's part: every company someone looked at in the last 7 days, when its snapshot is older than FRESH_MS. One
 *  `epic_status` pass for all of them. */
export async function refreshOrgSnapshots(db: Db, state: StateReader, now = Date.now()) {
  const due = (
    await db
      .prepare(`SELECT org, wanted30_at FROM org_activity WHERE wanted_at >= ? AND coalesce(built_at, 0) < ? LIMIT ${MAX_ORGS_PER_TICK}`)
      .bind(now - WANTED_MS, now - FRESH_MS)
      .all<{ org: string; wanted30_at: number | null }>()
  ).results;
  if (!due.length) return { due: 0, built: 0 };
  const span = Math.max(...due.map((d) => windowDays(periodsOf(d, now))));
  let done: DoneRows | undefined;
  try {
    done = await doneRows(db, (Math.floor(now / DAY) - span + 1) * DAY);
  } catch (e) {
    console.error("org_activity done pass", String(e));
    return { due: due.length, built: 0 };
  }
  let built = 0;
  for (const d of due) if (await rebuild(db, d.org, state, now, periodsOf(d, now), done)) built++;
  return { due: due.length, built };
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
  let row = await db.prepare(ROW_SQL).bind(org).first<Row>();
  // Marks the company (and the 30-day view) as looked at, at most once an hour, so the cron keeps it fresh.
  const mark30 = days === 30 && (row?.wanted30_at ?? 0) < now - 3_600_000;
  if (!row || (row.wanted_at ?? 0) < now - 3_600_000 || mark30)
    await db
      .prepare(`INSERT INTO org_activity (org, wanted_at, wanted30_at) VALUES (?1, ?2, ?3) ON CONFLICT (org) DO UPDATE SET wanted_at = ?2, wanted30_at = coalesce(?3, wanted30_at)`)
      .bind(org, now, days === 30 ? now : null)
      .run();
  let s = row?.data ? (JSON.parse(row.data) as Snapshot) : null;
  if (!s || s.v !== SNAP_V || !s.periods.includes(days)) {
    // First look at this company, or at its 30-day view: the only builds on a request.
    await rebuild(db, org, o.state, now, days === 30 ? [7, 30] : periodsOf(row, now));
    row = await db.prepare(ROW_SQL).bind(org).first<Row>();
    s = row?.data ? (JSON.parse(row.data) as Snapshot) : null;
    if (!s || s.v !== SNAP_V || !s.periods.includes(days)) throw new Error("the activity map is being built or failed to build: try again in a minute");
  } else if ((row?.built_at ?? 0) < now - STALE_MS) o.waitUntil(rebuild(db, org, o.state, now, periodsOf(row, now)));
  const mine = new Set(
    (await db.prepare(`SELECT book_id FROM members WHERE email = ?`).bind(email).all<{ book_id: string }>()).results.map((r) => r.book_id),
  );
  return viewOf(s, mine, days, sort, o.origin);
}
