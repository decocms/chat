import "server-only";
// The Inbox's threads (GET /api/inbox/threads): every thread that is "for you" in the room's sense
// (shared/threadForYou.ts threadReasons, the room sidebar's "Pra você"), across your rooms. D1 `for_you` is a projection
// that each room (Book) writes: one row per thread and person, with the thread's head (title, who opened it, the last
// line, progress) copied in, so the Inbox is one indexed D1 read and no room wakes up. The Book keeps a mirror of what
// it wrote (for_you_people, for_you_heads), so only a change goes to D1.
import { threadReasons, type ThreadLine } from "../shared/threadForYou";
import type { InboxThread, InboxThreadReason } from "../shared/schemas";

export const FOR_YOU_SCHEMA = [
  // One row per thread and person it is for. why: JSON array of reasons (wrote | mentioned | agent | need), only grows.
  // done: 0 open, 1 done, 2 killed (hidden). ts: the thread's last interaction (ms). The head columns are the same in
  // every row of a thread; last_text is flattened and cut like waits.text, from a public line only. read_id: the person's
  // read point in the thread (the room's thread_reads, its "*" start counted), so the Inbox draws a thread bold when
  // last_id is past it (shared/state/select.ts threadBold). The room writes it when it matters there: when the row is
  // made, and when the Inbox would draw the thread wrong without a newer one (Book.forYouFlush). It may lag behind a
  // read that changes no bold; it is never ahead. NULL: not known yet (a row from before it), drawn as read.
  `CREATE TABLE IF NOT EXISTS for_you (book_id TEXT, thread TEXT, email TEXT, why TEXT, topic TEXT, creator TEXT,
    creator_agent INTEGER, creator_via TEXT, last_id INTEGER, last_author TEXT, last_kind TEXT, last_name TEXT,
    last_via TEXT, last_text TEXT, ts INTEGER, -- raw-text: a column, flattened where written (Book.forYouHead)
    done INTEGER, status TEXT, tasks_done INTEGER, tasks_total INTEGER, read_id INTEGER,
    PRIMARY KEY (book_id, thread, email))`,
  `CREATE INDEX IF NOT EXISTS for_you_email ON for_you (email, done, ts)`,
  `CREATE INDEX IF NOT EXISTS for_you_room_page ON for_you (email, book_id, done, ts DESC, thread DESC)`,
  `CREATE TABLE IF NOT EXISTS thread_dismissals (book_id TEXT, thread TEXT, email TEXT, marker INTEGER,
    dismissed INTEGER, revision INTEGER, PRIMARY KEY (book_id, thread, email))`,
];

const FOLLOW_JOIN_SQL = (
  alias: "f" | "w",
) => `LEFT JOIN thread_dismissals follow
    ON follow.book_id = ${alias}.book_id AND follow.thread = ${alias}.thread AND follow.email = ${alias}.email`;
const FOLLOWING_SQL = "coalesce(follow.dismissed, 0) = 0";
const FOLLOW_REVISION_SQL =
  "coalesce(follow.revision, follow.marker) AS follow_revision";

/** The reasons in their one order, so a set compares as a string. */
export const REASONS: readonly InboxThreadReason[] = [
  "need",
  "mentioned",
  "wrote",
  "agent",
];
export const whyText = (why: Iterable<InboxThreadReason>) => {
  const set = new Set(why);
  return JSON.stringify(REASONS.filter((r) => set.has(r)));
};
export const whyOf = (text: string | null | undefined): InboxThreadReason[] => {
  try {
    const list = JSON.parse(text ?? "[]") as unknown;
    return Array.isArray(list) ? REASONS.filter((r) => list.includes(r)) : [];
  } catch {
    return [];
  }
};

/** The head of a thread, as every for_you row of it carries it. */
export type ForYouHead = {
  topic: string;
  creator: string | null;
  creator_agent: number;
  creator_via: string | null;
  last_id: number | null;
  last_author: string | null;
  last_kind: string | null;
  last_name: string | null;
  last_via: string | null;
  last_text: string | null; // raw-text: flattened where the head is made (Book.forYouHead)
  ts: number;
  done: number;
  status: string;
  tasks_done: number;
  tasks_total: number;
};
export const HEAD_COLUMNS = [
  "topic",
  "creator",
  "creator_agent",
  "creator_via",
  "last_id",
  "last_author",
  "last_kind",
  "last_name",
  "last_via",
  "last_text", // raw-text: a column name
  "ts",
  "done",
  "status",
  "tasks_done",
  "tasks_total",
] as const satisfies readonly (keyof ForYouHead)[];
const headValues = (head: ForYouHead) => HEAD_COLUMNS.map((c) => head[c]);

/** The D1 statements of one thread's change: the head of every row it has (when the head changed), then the people
 *  that are new or have a new reason (with the head, and their read point: `read`, null when the room has none). The
 *  UPDATE runs first, so a new row is written once. A row's read point never goes back. */
export function forYouStatements(
  db: D1Database,
  bookId: string,
  thread: string,
  head: ForYouHead,
  opts: {
    headChanged: boolean;
    people: { email: string; why: string; read: number | null }[];
  },
) {
  const out: D1PreparedStatement[] = [];
  const values = headValues(head);
  if (opts.headChanged)
    out.push(
      db
        .prepare(
          `UPDATE for_you SET ${HEAD_COLUMNS.map((c, i) => `${c} = ?${i + 3}`).join(", ")}
           WHERE book_id = ?1 AND thread = ?2 AND EXISTS (
             SELECT 1 FROM members m WHERE m.book_id = ?1 AND m.email = for_you.email
           )`,
        )
        .bind(bookId, thread, ...values),
    );
  if (opts.people.length)
    out.push(
      db
        .prepare(
          // raw-text: last_text is flattened where the head is made (Book.forYouHead)
          `INSERT INTO for_you (book_id, thread, email, why, read_id, ${HEAD_COLUMNS.join(", ")})
           SELECT ?1, ?2, m.email, json_extract(j.value, '$.why'), json_extract(j.value, '$.read'),
             ${HEAD_COLUMNS.map((_, i) => `?${i + 4}`).join(", ")}
           FROM json_each(?3) j
           CROSS JOIN members m ON m.book_id = ?1 AND m.email = json_extract(j.value, '$.email')
           WHERE true
           ON CONFLICT (book_id, thread, email) DO UPDATE SET why = excluded.why,
             read_id = CASE WHEN excluded.read_id IS NULL THEN for_you.read_id
               ELSE max(coalesce(for_you.read_id, 0), excluded.read_id) END,
             ${HEAD_COLUMNS.map((c) => `${c} = excluded.${c}`).join(", ")}
           RETURNING email`,
        )
        .bind(bookId, thread, JSON.stringify(opts.people), ...values),
    );
  return out;
}

/** A person's read point in a thread moved past what their row has (Book.forYouReads): one row by its key, never back.
 *  Nothing changes when the row is gone or already has it (meta.changes 0). */
export const forYouReadStatement = (
  db: D1Database,
  bookId: string,
  thread: string,
  email: string,
  read: number,
) =>
  db
    .prepare(
      `UPDATE for_you SET read_id = ?4 WHERE book_id = ?1 AND thread = ?2 AND email = ?3 AND coalesce(read_id, 0) < ?4`,
    )
    .bind(bookId, thread, email, read);

/** One line of a thread as the scan reads it: the for-you rule's fields, who it is private to, and the people it
 *  names (refs, or `mentioned(email)` for a line stored without refs). */
export type ScanLine = ThreadLine & {
  private_to: string | null;
  people: readonly string[] | null;
};
/** Who a thread is for, and why, from all its lines (its origin first): the room's rule (threadReasons) for each
 *  candidate. A private line counts only for the person it is private to, as the room shows it (VISIBLE_SQL). */
export function scanReasons(
  lines: readonly ScanLine[],
  candidates: Iterable<string>,
  mentioned: (line: ScanLine, email: string) => boolean,
) {
  const out = new Map<string, InboxThreadReason[]>();
  for (const email of candidates) {
    const why = threadReasons(
      lines
        .filter((l) => !l.private_to || l.private_to === email)
        .map((l) => ({
          ...l,
          mentions: (l.people ? l.people.includes(email) : mentioned(l, email))
            ? [email]
            : [],
        })),
      email,
    );
    const reasons: InboxThreadReason[] = [
      ...(why.mentioned ? (["mentioned"] as const) : []),
      ...(why.wrote ? (["wrote"] as const) : []),
      ...(why.agentWrote ? (["agent"] as const) : []),
    ];
    if (reasons.length) out.set(email, reasons);
  }
  return out;
}

/** The read: the open threads (done = 0) or the done ones (1), newest first, in rooms you did not archive and that
 *  nobody archived for everyone (books.archived_at). */
export const FOR_YOU_READ_SQL = `SELECT f.*, b.title AS room, u.name AS last_author_name, ${FOLLOW_REVISION_SQL} FROM for_you f
  JOIN members m ON m.book_id = f.book_id AND m.email = f.email
  JOIN books b ON b.id = f.book_id
  LEFT JOIN users u ON u.email = f.last_author
  ${FOLLOW_JOIN_SQL("f")}
  WHERE f.email = ?1 AND f.done = ?2 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL AND ${FOLLOWING_SQL}
  ORDER BY f.ts DESC LIMIT ?3`;
export const FOR_YOU_OPEN_MAX = 200,
  FOR_YOU_DONE_MAX = 20;
/** The version of the TEMPORARY fill (users.for_you_v, src/rooms.ts inboxThreads). */
export const FOR_YOU_VERSION = 1;

export type ForYouRow = ForYouHead & {
  book_id: string;
  thread: string;
  email: string;
  why: string | null;
  room: string | null;
  last_author_name?: string | null;
  follow_revision?: number | null;
  read_id?: number | null;
};
/** A D1 row as the API sends it. */
export const inboxThread = (row: ForYouRow): InboxThread => ({
  book_id: row.book_id,
  room: row.room ?? "",
  thread: row.thread,
  title: row.topic ?? "",
  why: whyOf(row.why),
  ...(row.follow_revision != null
    ? { follow_revision: row.follow_revision }
    : {}),
  ...(row.read_id != null ? { read_id: row.read_id } : {}),
  creator: row.creator,
  creator_agent: row.creator_agent ? { via: row.creator_via } : null,
  last:
    row.last_id != null
      ? {
          id: row.last_id,
          author: row.last_author ?? "",
          author_name: row.last_author_name ?? null,
          kind: row.last_kind,
          name: row.last_name,
          via: row.last_via,
          text: row.last_text ?? "", // raw-text: flattened when written (Book.forYouHead)
        }
      : null,
  ts: row.ts ?? 0,
  done: row.done === 1,
  status: row.status ?? "todo",
  tasks: { done: row.tasks_done ?? 0, total: row.tasks_total ?? 0 },
});

/** The part of a head that the board decides (title, done, status, progress, last interaction): compared on every
 *  board change (Book.forYouEpics) without reading any line. "gone": killed or deleted. */
export function forYouEpicSig(
  x:
    | Pick<
        ForYouHead,
        "topic" | "done" | "status" | "tasks_done" | "tasks_total" | "ts"
      >
    | {
        title: string;
        done: boolean;
        status: string;
        tasks: readonly { status: string }[];
        last: number;
      },
) {
  if ("topic" in x)
    return x.done === 2
      ? "gone"
      : JSON.stringify([
          x.topic,
          x.done,
          x.status,
          x.tasks_done,
          x.tasks_total,
          x.ts,
        ]);
  return JSON.stringify([
    x.title,
    x.done ? 1 : 0,
    x.status,
    x.tasks.filter((t) => t.status === "done").length,
    x.tasks.length,
    x.last,
  ]);
}

/** What waits on a person in a thread (u unread for you, t a task in review, a/b your agent asks, e a thread you own,
 *  c a broadcast to mark done)
 *  that has no for_you row yet: a room that wrote no row for it (a wait older than the projection, in a room the fill
 *  did not reach and the person has not opened since). The Inbox shows it from the wait's own data and the room
 *  writes its row (Book.forYouNeed), so no thread counts in the Inbox number without a row (Gimenes: "the numbers
 *  don't match"). Never main: main and DMs are the rail's and the DM rows'. An agent's question older than 15
 *  minutes is gone, as in waitsFor. */
const gapsSql = (
  room = false,
) => `SELECT w.book_id, b.title AS room, w.ref, w.thread, w.topic, w.author,
    u.name AS author_name, w.text, w.ts, w.last_id, ${FOLLOW_REVISION_SQL} -- raw-text: waits.text, flattened when written
  FROM waits w JOIN members m ON m.book_id = w.book_id AND m.email = w.email JOIN books b ON b.id = w.book_id
  LEFT JOIN users u ON u.email = w.author
  ${FOLLOW_JOIN_SQL("w")}
  WHERE w.email = ?1 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL AND w.thread IS NOT NULL AND w.thread != 'main'
    AND (w.ref LIKE 'u%' OR w.ref LIKE 't%' OR w.ref LIKE 'a%' OR w.ref LIKE 'b%' OR w.ref LIKE 'e%' OR w.ref LIKE 'c%')
    AND NOT (w.ref LIKE 'a%' AND w.ts < ?2)
    ${room ? "AND w.book_id = ?3" : ""}
    AND ${FOLLOWING_SQL}
    AND NOT EXISTS (SELECT 1 FROM for_you f WHERE f.book_id = w.book_id AND f.thread = w.thread AND f.email = w.email)
  ORDER BY w.ts DESC LIMIT 100`;
export const FOR_YOU_GAPS_SQL = gapsSql();
export const FOR_YOU_ROOM_GAPS_SQL = gapsSql(true);
export type ForYouGap = {
  book_id: string;
  room: string | null;
  ref: string;
  thread: string;
  topic: string | null;
  author: string | null;
  author_name: string | null;
  text: string | null; // raw-text: waits.text, flattened when written
  ts: number | null;
  last_id: number | null;
  follow_revision?: number | null;
};
/** One row per thread from its waits (the newest first): its title and, from a message wait (u, a, b), who said
 *  what. A task in review (t), a thread you own (e) or a broadcast (c) carry no message: no preview. */
export function gapThreads(gaps: readonly ForYouGap[]): InboxThread[] {
  const out = new Map<string, InboxThread>();
  for (const g of gaps) {
    const key = `${g.book_id}/${g.thread}`;
    const said = /^[uab]/.test(g.ref) && !!g.author;
    const known = out.get(key);
    if (known) {
      if (!known.title && g.topic) known.title = g.topic;
      if (!known.last && said)
        known.last = {
          id: g.last_id ?? 0,
          author: g.author!,
          author_name: g.author_name,
          kind: g.author === "ai" ? "agent" : null,
          name: null,
          via: null,
          text: g.text ?? "", // raw-text: flattened when the wait was written
        };
      continue;
    }
    out.set(key, {
      book_id: g.book_id,
      room: g.room ?? "",
      thread: g.thread,
      title: g.topic ?? "",
      why: ["need"],
      ...(g.follow_revision != null
        ? { follow_revision: g.follow_revision }
        : {}),
      creator: null,
      creator_agent: null,
      last: said
        ? {
            id: g.last_id ?? 0,
            author: g.author!,
            author_name: g.author_name,
            kind: g.author === "ai" ? "agent" : null,
            name: null,
            via: null,
            text: g.text ?? "", // raw-text: flattened when the wait was written
          }
        : null,
      ts: g.ts ?? 0,
      done: false,
      status: "todo",
      tasks: { done: 0, total: 0 },
    });
  }
  return [...out.values()];
}

/** The web's Inbox in pages (GET /api/inbox/threads?limit=10&cursor=…, Gimenes: "load about 10 and scroll for
 *  more"): open threads only (no done section), newest first, keyset on (ts, book_id, thread) so a page never skips
 *  or repeats a row while new ones arrive on top. */
const pageSql = (
  room = false,
) => `SELECT f.*, b.title AS room, u.name AS last_author_name, ${FOLLOW_REVISION_SQL} FROM for_you f
  JOIN members m ON m.book_id = f.book_id AND m.email = f.email
  JOIN books b ON b.id = f.book_id
  LEFT JOIN users u ON u.email = f.last_author
  ${FOLLOW_JOIN_SQL("f")}
  WHERE f.email = ?1 AND f.done = 0 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL AND ${FOLLOWING_SQL}
    ${room ? "AND f.book_id = ?6" : ""}
    AND (?2 IS NULL OR f.ts < ?2 OR (f.ts = ?2 AND (f.book_id < ?3 OR (f.book_id = ?3 AND f.thread < ?4))))
  ORDER BY f.ts DESC, f.book_id DESC, f.thread DESC LIMIT ?5`;
export const FOR_YOU_PAGE_SQL = pageSql();
export const FOR_YOU_ROOM_PAGE_SQL = pageSql(true);
/** The open threads where something waits on the person (their red number, or a task, a question, a thread of
 *  theirs, a broadcast to mark done): on the first page whatever their age, so every row with a badge is in the list from the start and the
 *  Inbox number always has its rows.
 *  The person's waits are read once (IN with a list subquery), not once per open row: a JOIN on waits read all the
 *  person's waits (waits_email) for each open row and needed DISTINCT, ~160k rows per call in production
 *  (scripts/for-you-waiting.test.ts). */
const waitingSql = (
  room = false,
) => `SELECT f.*, b.title AS room, u.name AS last_author_name, ${FOLLOW_REVISION_SQL} FROM for_you f
  JOIN members m ON m.book_id = f.book_id AND m.email = f.email
  JOIN books b ON b.id = f.book_id
  LEFT JOIN users u ON u.email = f.last_author
  ${FOLLOW_JOIN_SQL("f")}
  WHERE f.email = ?1 AND f.done = 0 AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.deleted_at IS NULL AND ${FOLLOWING_SQL}
    ${room ? "AND f.book_id = ?2" : ""}
    AND (f.book_id, f.thread) IN (SELECT w.book_id, w.thread FROM waits w WHERE w.email = ?1
      AND (w.ref LIKE 'u%' OR w.ref LIKE 't%' OR w.ref LIKE 'a%' OR w.ref LIKE 'b%' OR w.ref LIKE 'c%'))
  ORDER BY f.ts DESC LIMIT 100`;
export const FOR_YOU_WAITING_SQL = waitingSql();
export const FOR_YOU_ROOM_WAITING_SQL = waitingSql(true);
export const FOR_YOU_PAGE_MAX = 50;
/** A page's position: the last row's (ts, book_id, thread), opaque to clients. */
export type ForYouCursor = { ts: number; book: string; thread: string };
export const encodeCursor = (c: ForYouCursor) =>
  btoa(JSON.stringify([c.ts, c.book, c.thread]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export function decodeCursor(text: string | undefined): ForYouCursor | null {
  if (!text || text.length > 200) return null;
  try {
    const value: unknown = JSON.parse(
      atob(text.replace(/-/g, "+").replace(/_/g, "/")),
    );
    if (
      Array.isArray(value) &&
      typeof value[0] === "number" &&
      Number.isFinite(value[0]) &&
      typeof value[1] === "string" &&
      typeof value[2] === "string"
    )
      return { ts: value[0], book: value[1], thread: value[2] };
  } catch {}
  return null;
}
