// The facts of the state module (web/features/state/): the counts below, and `facts(server)`, every conversation's red
// number, bold, read point, order time and asks from the server's copies.
//
// "Precisa de você": the one number the tray, a room's tile, a folder and a thread show, from the waits (D1 `waits`,
// MeWait). Browser-safe. Notification = unread (Gimenes, 04/12): it counts the conversations unread for you (u, one
// per conversation: shared/threadForYou.ts, written by the room, src/book.ts pingUnread), 1 each. What waits on you to
// act (t, a, b, e) is in "Pra fazer", and a mention (m) still goes to MCP `pending` and the e-mail, not to the number.
// A room = the sum of its threads; the tray = the sum of the rooms. A conversation unread but not for you is bold
// (a thread: select.ts threadBold, from its `lastId` and `readId` below).
// The server sends the same numbers for every wait, with no cap (src/rooms.ts waitCountsFor, NEEDS_YOU_SQL).
import { epicStatus } from "../epicStatus";
import { isSmartInboxId } from "../dm";
import type { InboxThread, MeResult } from "../schemas";
import { isUnreadWait } from "../threadForYou";
import { urgentThreadWait } from "../threadWait";
import type { Room } from "../room";
import type { Conversation, Facts, MeBook, MeWait, Server } from "./types";

export type NeedsYouWait = {
  book_id: string;
  thread: string;
  ref: string;
  text: string;
  author: string;
};
/** How many actions waits on you, per room, per thread: {room: {thread: n}}. Threads with 0 are left out. */
export type NeedsYouCounts = Record<string, Record<string, number>>;

/** The waits of one conversation as one number: 1 when it is unread for you (a u wait), else 0. */
export function needsYou(waits: readonly Pick<NeedsYouWait, "ref">[]) {
  return waits.some(isUnreadWait) ? 1 : 0;
}

/** needsYou for every thread of every room, from a list of waits. */
export function needsYouCounts(waits: readonly NeedsYouWait[]): NeedsYouCounts {
  const groups = new Map<string, Map<string, NeedsYouWait[]>>();
  for (const wait of waits) {
    const room = groups.get(wait.book_id) ?? new Map<string, NeedsYouWait[]>();
    groups.set(wait.book_id, room);
    room.set(wait.thread, [...(room.get(wait.thread) ?? []), wait]);
  }
  const out: NeedsYouCounts = {};
  for (const [room, threads] of groups)
    for (const [thread, list] of threads) {
      const n = needsYou(list);
      if (n) (out[room] ??= {})[thread] = n;
    }
  return out;
}

/** "Precisa de você" per room, per thread: /api/me's counts; a copy from before them is counted from its waits. The
 *  facts' `red` (below), and so every red number on screen (select.ts `badge`), come from them. */
export const countsOf = (
  me: Pick<MeResult, "waits" | "counts"> | null | undefined,
): NeedsYouCounts => me?.counts ?? needsYouCounts(me?.waits ?? []);

/** A room's number: its threads summed (the room rows' unread until they read `roomRows`). */
export const roomNeedsYou = (counts: NeedsYouCounts, room: string) =>
  Object.values(counts[room] ?? {}).reduce((sum, n) => sum + n, 0);

/** A thread's number. */
export const threadNeedsYou = (
  counts: NeedsYouCounts,
  room: string,
  thread: string,
) => counts[room]?.[thread] ?? 0;

/** The counts as drawn: the server's numbers less what the app hid a moment ago (waits/optimistic.ts). `before` is the
 *  waits list the counts came with, `after` the same list without the hidden waits; each thread drops by what its
 *  listed waits drop by, never below 0. */
export function withoutHidden(
  counts: NeedsYouCounts,
  before: readonly NeedsYouWait[],
  after: readonly NeedsYouWait[],
): NeedsYouCounts {
  if (before.length === after.length) return counts;
  const was = needsYouCounts(before),
    now = needsYouCounts(after);
  const out: NeedsYouCounts = {};
  for (const [room, threads] of Object.entries(counts))
    for (const [thread, n] of Object.entries(threads)) {
      const left =
        n -
        (threadNeedsYou(was, room, thread) - threadNeedsYou(now, room, thread));
      if (left > 0) (out[room] ??= {})[thread] = left;
    }
  return out;
}

/** Your own DM ("Você"): a DM with you alone in it. */
export const ownDm = (book: Pick<MeBook, "dm" | "members">) =>
  !!book.dm &&
  new Set((book.members ?? "").split(",").filter(Boolean)).size <= 1;

export const conversationKey = (room: string, thread: string) =>
  `${room}/${thread}`;

/** A conversation that no copy has yet. */
export const blank = (room: string, thread: string): Conversation => ({
  room,
  thread,
  red: 0,
  mention: false,
  bold: false,
  readId: 0,
  lastId: 0,
  at: 0,
  asks: [],
  done: false,
  dismissed: false,
  head: null,
});

/** The wait asks you something (the Inbox's "Esperam por você"): your agent is blocked (b) or asks (a), someone asks
 *  you (m), your task is in review (t), a broadcast to mark (c), or your open thread is ready to close or stood still
 *  (an urgent e). An unread (u) one only says that there is something new. */
export const asksYou = (wait: Pick<MeWait, "ref" | "text" | "author">) =>
  /^[abmtc]/.test(wait.ref) || urgentThreadWait(wait);

/** The head of a thread that no Inbox page has yet, from its waits (as src/forYou.ts gapThreads): everything that
 *  asks you something is on the list from the start. Its title is the waits' topic, its last line the ask's. */
function waitHead(waits: readonly MeWait[]): InboxThread {
  const first = waits[0]!;
  const said = waits.find((wait) => /^[mu]/.test(wait.ref));
  const id = Number(/^m(\d+)$/.exec(said?.ref ?? "")?.[1]);
  return {
    book_id: first.book_id,
    room: first.room,
    thread: first.thread,
    title: waits.find((wait) => wait.topic)?.topic ?? "",
    why: ["need"],
    creator: null,
    creator_agent: null,
    last: said
      ? {
          id: Number.isSafeInteger(id) && id > 0 ? id : 0,
          author: said.author,
          author_name: said.author_name,
          kind: null,
          name: null,
          via: null,
          text: said.text, // raw-text: waits.text, flattened when written
        }
      : null,
    ts: Math.max(...waits.map((wait) => wait.ts)),
    done: false,
    status: "todo",
    tasks: { done: 0, total: 0 },
  };
}

const built = new WeakMap<Server, Facts>();

/** The facts of the server's copies, with one precedence rule (docs/architecture.md, "One state module"):
 *  - `red`, `mention` and `asks` come from /api/me (`counts`, `waits`) for every room;
 *  - the open room is newer for its own threads: their `bold`, `lastId`, `at` and `done` come from `Room`;
 *  - every other conversation comes from /api/me and the Inbox's threads.
 *  The same `server` object gives the same `facts` object. */
export function facts(server: Server): Facts {
  const known = built.get(server);
  if (known) return known;
  const rooms = new Map(server.me?.books.map((book) => [book.id, book]));
  // The open room is newer for its own title, folder and summary (a rename shows in its room first).
  const opened = server.room && rooms.get(server.room.id),
    meta = server.room?.book;
  if (server.room && opened && meta) {
    const patch: Partial<MeBook> = {};
    if (meta.title !== undefined && meta.title !== opened.title)
      patch.title = meta.title;
    if (meta.folder !== undefined && meta.folder !== opened.folder)
      patch.folder = meta.folder;
    if (meta.summary !== undefined && meta.summary !== opened.summary)
      patch.summary = meta.summary;
    if (Object.keys(patch).length)
      rooms.set(server.room.id, { ...opened, ...patch });
  }
  const conversations = new Map<string, Conversation>();
  const at = (room: string, thread: string) => {
    const key = conversationKey(room, thread);
    let one = conversations.get(key);
    if (!one) conversations.set(key, (one = blank(room, thread)));
    return one;
  };
  for (const book of rooms.values()) {
    const main = at(book.id, "main");
    main.readId = book.read_id;
    main.lastId = Math.max(book.last_human_id, book.last_agent_id);
    // Your own DM ("Você"): only your agents write there, so only their news (a done post, a reply to your message:
    // books.last_news_id) is new for you, not every routine line of theirs.
    main.bold = ownDm(book)
      ? (book.last_news_id ?? 0) > book.read_id
      : main.lastId > book.read_id;
    main.at = book.updated_at ?? 0;
  }
  for (const thread of server.threads.values()) {
    const one = at(thread.book_id, thread.thread);
    one.lastId = thread.last?.id ?? 0;
    // Your read point (the page's read_id). A page without one (a row from before it) and your own last line are read.
    one.readId =
      thread.read_id === undefined ||
      (thread.last?.author === server.account && !thread.last?.kind)
        ? one.lastId
        : thread.read_id;
    one.at = thread.ts;
    one.done =
      thread.done ||
      epicStatus({
        status: thread.status as Parameters<typeof epicStatus>[0]["status"],
        done: thread.done,
      }) === "done";
    one.head = thread;
    const revision = server.dismissed.get(
      conversationKey(thread.book_id, thread.thread),
    );
    if (revision !== undefined && (thread.follow_revision ?? 0) <= revision)
      one.dismissed = true;
  }

  for (const wait of server.me?.waits ?? []) {
    const one = at(wait.book_id, wait.thread);
    one.asks.push(wait);
    if (wait.ref.startsWith("m")) one.mention = true;
    if (wait.thread_dismissed) one.dismissed = true;
    // A thread that no page has yet is as new as its newest wait; a main keeps its room's time.
    if (!one.head && one.thread !== "main") one.at = Math.max(one.at, wait.ts);
  }
  // A wait that asks you something lists its thread before the Inbox's pages have it; an unread (u) one alone does not.
  for (const one of conversations.values())
    if (
      !one.head &&
      one.thread !== "main" &&
      !isSmartInboxId(one.room) &&
      one.asks.some(asksYou)
    )
      one.head = waitHead(one.asks);
  // A dismissal of a thread that no page has: dismissed.
  for (const key of server.dismissed.keys()) {
    const one = conversations.get(key);
    if (one && !server.threads.has(key)) one.dismissed = true;
  }
  for (const [room, threads] of Object.entries(countsOf(server.me)))
    for (const [thread, n] of Object.entries(threads)) {
      const one = at(room, thread);
      one.red = n;
      if (n > 0) one.bold = true;
    }
  const open = server.room;
  if (open) {
    const unread = new Set(open.unread ?? []),
      dismissed = new Set(open.dismissedThreads ?? []);
    const newest = new Map<string, { id: number; ts: number }>();
    // Each thread's newest line, as the room sidebar's row previews it (room-sidebar/inbox.ts inboxRows).
    const lastLine = new Map<string, Room["messages"][number]>();
    for (const message of open.messages) {
      const was = newest.get(message.thread);
      newest.set(message.thread, {
        id: Math.max(was?.id ?? 0, message.id),
        ts: Math.max(was?.ts ?? 0, message.ts),
      });
      if (
        !message.deleted &&
        message.id > (lastLine.get(message.thread)?.id ?? 0)
      )
        lastLine.set(message.thread, message);
    }
    const own = (thread: string) => {
      const one = at(open.id, thread);
      one.bold = unread.has(thread) || one.red > 0;
      one.lastId = Math.max(one.lastId, newest.get(thread)?.id ?? 0);
      // A thread's read point: the room is newer than the page, and its unread says whether you saw its newest line
      // (it knows your own lines, a quiet one, a private one). A main keeps the room's read_id.
      if (thread !== "main")
        one.readId = unread.has(thread)
          ? Math.min(one.readId, one.lastId - 1)
          : Math.max(one.readId, one.lastId);
      if (dismissed.has(thread)) one.dismissed = true;
      return one;
    };
    // As the room sidebar's rows (room-sidebar/inbox.ts): the newest of its loaded messages, `last` and `created`.
    for (const epic of open.epics) {
      const one = own(epic.id);
      one.at = Math.max(
        newest.get(epic.id)?.ts ?? 0,
        epic.last ?? 0,
        epic.created ?? 0,
      );
      one.done = epicStatus(epic) === "done";
      // Its head: the room's title, state and task count (so "3/7" changes at once in the Inbox beside the thread, as in
      // the room), and its newest line when the room has a newer one than the page (the page is a
      // projection the room writes later).
      const head = one.head;
      if (!head) continue;
      const line = lastLine.get(epic.id);
      const newer = !!line && line.id > (head.last?.id ?? 0);
      one.head = {
        ...head,
        title: epic.title,
        done: !!epic.done,
        status: epic.status ?? head.status,
        tasks: {
          done: epic.tasks.filter((task) => task.done || task.status === "done")
            .length,
          total: epic.tasks.length,
        },
        ts: (one.at = Math.max(head.ts, one.at)),
        last:
          newer && line
            ? {
                id: line.id,
                author: line.author,
                author_name: open.names?.[line.author] ?? null,
                kind: line.kind ?? null,
                name: line.agent_name ?? null,
                via: line.via ?? null,
                text: line.text, // raw-text: as the room sidebar's preview
              }
            : head.last,
      };
    }
    for (const thread of unread) own(thread);
  }
  const out: Facts = {
    rooms,
    folders: server.me?.folders ?? [],
    conversations,
  };
  built.set(server, out);
  return out;
}
