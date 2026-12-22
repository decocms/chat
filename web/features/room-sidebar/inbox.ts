// The room sidebar as an in-room inbox: one row per thread (thread = epic), with the
// chips "Pra você" / "Todas". Pure: it reads the room the app already has (epics, loaded messages, receipts,
// unread ids) and the waits on you (with the optimistic overlay), nothing from the server of its own.
import type { Epic, EpicStatus, Message, Room } from "../../../shared/room";
import { agentVia } from "../../lib/components/agent";
import type { AvatarSubject } from "../../lib/components/avatar";
import { conversationOrder } from "../../../shared/state/select";
import { epicStatus } from "./model";
import {
  forYou,
  mentionedIn,
  mentionsMe,
  mine,
  myAgents,
  threadReasons,
} from "../../../shared/threadForYou";
import type { BadgeWait, StateBadgeInput } from "../waits/badge";
import { plainWaitText } from "../home/model";

/** The room sidebar's chips. There is no "Done" chip (Gimenes, 2026-12-18): a done thread stays in "Todas", muted. */
export type InboxFilter = "you" | "all";
export type InboxRow = {
  epic: Epic;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Why it is "for you": I wrote, I was mentioned, my agent wrote or reacted, my agent waits on me. */
  forYou: boolean;
  dismissed?: boolean;
  need: boolean;
  mentioned: boolean;
  unread: number;
  last: Pick<
    Message,
    "author" | "text" | "kind" | "agent_name" | "via" | "agent_kind"
  > | null;
  /** The message behind the visible preview, for a dismiss command and newer arrivals. */
  lastId?: number;
  /** Who made the thread (the row's avatar, stable): its first message's author, an agent when an agent posted it. */
  creator: {
    author: string | null;
    agent: Pick<Message, "agent_kind" | "via"> | null;
  };
  /** Last interaction: the newest of its last loaded message, its `last` (the server's), your send that the room has not
   *  echoed yet, and when it was made. */
  at: number;
  progress: { done: number; total: number };
  /** Messages the thread has that the app has not loaded (0 when one is loaded): the preview says how many. */
  unloaded: number;
  /** Why it is for you (empty: it isn't), in this order. */
  why: InboxReason[];
};
/** The stable face of the thread. The person also appears in the corner of an agent's tile in the room. */
export function inboxCreatorAvatar(
  author: string | null,
  originAgent: Parameters<typeof agentVia>[0] | null,
  avatarVersion: (email: string) => number | null | undefined,
) {
  const person = {
    kind: "person",
    email: author,
    version: author ? avatarVersion(author) : undefined,
  } satisfies AvatarSubject;
  const agent =
    author && originAgent
      ? ({ kind: "agent", via: agentVia(originAgent) } satisfies AvatarSubject)
      : null;
  return { person, agent };
}

export type InboxReason = "need" | "mentioned" | "wrote" | "agent";
type RoomPart = Pick<Room, "me" | "epics" | "messages"> &
  Partial<
    Pick<
      Room,
      | "unread"
      | "forYou"
      | "dismissedThreads"
      | "receipts"
      | "handles"
      | "uids"
      | "origins"
      | "counts"
      | "at"
      | "rev"
    >
  >;
/** The room's threads are not here yet (a room shown before its first state): the list is a skeleton, never empty. */
export const inboxLoading = (room: RoomPart) =>
  !room.epics.length &&
  !room.messages.length &&
  room.at == null &&
  room.rev == null;

const isAgent = (message: Pick<Message, "kind" | "author">) =>
  message.kind === "agent" || message.author === "ai";
// The For-you rule is shared with the server's u<thread> wait (shared/threadForYou.ts).
export { forYou, mentionsMe, mine, myAgents };

/** Tasks done / total; no tasks = the bar is full. */
export function inboxProgress(epic: Pick<Epic, "tasks">) {
  const total = epic.tasks.length;
  const done = epic.tasks.filter(
    (task) => task.done || task.status === "done",
  ).length;
  return { done, total };
}

/**
 * A thread row's task count at the end of its preview line ("3/7"), in place of the progress bar (Pamela, 2026-12-17:
 * as the desktop app, chat-desktop `row_count`). None without tasks. `complete`: every task is done on a thread that
 * is still open, drawn in the success green. A done thread keeps its count muted: it has nothing left to mark.
 */
export function inboxTaskCount(
  progress: InboxRow["progress"],
  threadDone: boolean,
): { text: string; complete: boolean } | null {
  const { done, total } = progress;
  if (!total) return null;
  return {
    text: `${done}/${total}`,
    complete: done >= total && !threadDone,
  };
}
/** The rows of one room, kept between draws (InboxList makes one per room and drops it on a room switch): a thread
 *  whose inputs did not change keeps its row object, so a room update rebuilds only the threads it touched. The
 *  replica keeps unchanged messages and epics as the same objects (shared/replica/reduce.ts). */
export type InboxCache = Map<string, { key: unknown[]; row: InboxRow }>;
export const inboxCache = (): InboxCache => new Map();
const sameKey = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length &&
  a.every((value, index) => Object.is(value, b[index]));
// A message with its mentions as the server reads them, made once per message object (and per reader).
const mentionLines = new WeakMap<
  Message,
  { who: string; line: Message & { mentions: string[] } }
>();
function withMentions(
  message: Message,
  me: string,
  handle?: string,
  uid?: string,
) {
  const who = `${me}\u0000${handle ?? ""}\u0000${uid ?? ""}`;
  const known = mentionLines.get(message);
  if (known?.who === who) return known.line;
  const line = {
    ...message,
    mentions: mentionedIn(message, me, handle, uid) ? [me] : [],
  };
  mentionLines.set(message, { who, line });
  return line;
}

/** Every thread's row. `waiting(id)` = something waits on me there (the waits store with its optimistic overlay).
 *  `sending` = when I last sent in each thread, from the sends the room has not echoed yet (composer/drafts.ts).
 *  `cache` (inboxCache): reuse the rows of the threads that did not change since the last call. */
export function inboxRows(
  room: RoomPart,
  waiting: (thread: string) => boolean,
  sending?: ReadonlyMap<string, number>,
  cache?: InboxCache,
  /** Your read point in the room (the state module's `readPoint`); the room's own receipt when not given. */
  readPoint?: number,
): InboxRow[] {
  const me = room.me,
    handle = room.handles?.[me],
    uid = room.uids?.[me];
  const read =
    readPoint ??
    room.receipts?.find((r) => r.email === me && r.person && !r.agent)?.read ??
    room.receipts?.find((r) => r.email === me && !r.agent)?.read ??
    0;
  const unreadIds = new Set(room.unread ?? []);
  const dismissedIds = new Set(room.dismissedThreads ?? []);
  const byThread = new Map<string, Message[]>();
  for (const message of room.messages) {
    const list = byThread.get(message.thread);
    if (list) list.push(message);
    else byThread.set(message.thread, [message]);
  }
  let byId: Map<number, Message> | undefined;
  const message = (id: number) =>
    (byId ??= new Map(room.messages.map((m) => [m.id, m]))).get(id);
  const rows = room.epics.map((epic) => {
    const all = byThread.get(epic.id) ?? [];
    const origin =
      epic.from_msg == null
        ? undefined
        : (message(epic.from_msg) ??
          room.origins?.find((m) => m.id === epic.from_msg));
    const dismissed = dismissedIds.has(epic.id);
    const isUnread = !dismissed && unreadIds.has(epic.id);
    // Everything the row reads. The read line counts only for an unread thread (a new receipt would change every row).
    const key = [
      epic,
      origin,
      isUnread,
      isUnread ? read : -1,
      waiting(epic.id),
      sending?.get(epic.id),
      room.forYou?.[epic.id],
      room.counts?.[epic.id],
      dismissed,
      me,
      handle,
      uid,
      ...all,
    ];
    const known = cache?.get(epic.id);
    if (known && sameKey(known.key, key)) return known.row;
    const row = threadRow(
      epic,
      all,
      origin,
      dismissed,
      isUnread,
      read,
      key[4] as boolean,
    );
    cache?.set(epic.id, { key, row });
    return row;
  });
  if (cache && cache.size > rows.length) {
    const ids = new Set(room.epics.map((epic) => epic.id));
    for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id);
  }
  return rows;

  function threadRow(
    epic: Epic,
    all: Message[],
    origin: Message | undefined,
    dismissed: boolean,
    isUnread: boolean,
    read: number,
    need: boolean,
  ): InboxRow {
    const messages = all.filter((m) => !m.deleted);
    // The message the thread started from (mostly in main) is its first line: a mention or a line of yours there
    // makes the thread for you (Gimenes #9477), as the server reads it (Book.forYouThreads).
    const lines =
      origin && origin.thread !== epic.id && !origin.deleted
        ? [origin, ...messages]
        : messages;
    // Who it mentions, as the server reads it (refs.people, src/book.ts unreadWaits); an older message has no refs.
    const loaded = threadReasons(
      lines.map((line) => withMentions(line, me, handle, uid)),
      me,
    );
    // The room open read every message of the thread (Book.forYouThreads): the app holds only the newest few of a
    // thread it has not opened, so an older mention or line of yours is only there.
    const told = room.forYou?.[epic.id] ?? [];
    const wrote = loaded.wrote || told.includes("wrote"),
      mentioned = loaded.mentioned || told.includes("mentioned"),
      agentWrote = loaded.agentWrote || told.includes("agent");
    let unread = 0;
    for (const message of messages)
      if (message.author !== me && message.id > read && isUnread) unread++;
    if (!unread && isUnread) unread = 1;
    const status = epicStatus(epic) as InboxRow["status"];
    const done = !!epic.done || status === "done";
    // A mention I already read no longer shows its @ (it stays "for you").
    const mentionedNow = mentioned && isUnread;
    const last = messages[messages.length - 1] ?? null;
    const first = origin ?? messages[0];
    const creator = {
      author: epic.owner ?? first?.author ?? null,
      agent: first && isAgent(first) ? first : null,
    };
    return {
      epic,
      status,
      done,
      need,
      mentioned: mentionedNow,
      unread,
      last,
      lastId: last?.id,
      creator,
      // The newest one: the loaded messages can be an older window than the server's `last` (a copy from IndexedDB).
      at: Math.max(
        last?.ts ?? 0,
        epic.last ?? 0,
        epic.created ?? 0,
        sending?.get(epic.id) ?? 0,
      ),
      progress: inboxProgress(epic),
      forYou:
        !dismissed && forYou({ done, wrote, mentioned, agentWrote, need }),
      ...(dismissed ? { dismissed } : {}),
      why: (
        [
          need && "need",
          mentioned && "mentioned",
          wrote && "wrote",
          agentWrote && "agent",
        ] as const
      ).filter((x): x is InboxReason => !!x),
      // Its messages are not loaded (a done thread, or one the room open did not send): the row shows what the epic
      // has and how many replies, never a skeleton that waits for a fetch that may never come.
      unloaded: last ? 0 : (room.counts?.[epic.id] ?? 0),
    };
  }
}
/** You follow a thread (its card's "N novas", ThreadCards): it is open, you did not dismiss it, and you made it, you
 *  wrote there, your agent wrote there or you were mentioned there (its first line too). The For-you rule of
 *  `inboxRows` without the waits, from the lines the app has and the room's `forYou`. */
export function followsThread(room: RoomPart, epic: Epic) {
  if (
    epicStatus(epic) === "done" ||
    epic.done ||
    room.dismissedThreads?.includes(epic.id)
  )
    return false;
  const me = room.me;
  if (epic.owner === me || room.forYou?.[epic.id]?.length) return true;
  const handle = room.handles?.[me],
    uid = room.uids?.[me];
  const origin =
    epic.from_msg == null
      ? undefined
      : (room.messages.find((m) => m.id === epic.from_msg) ??
        room.origins?.find((m) => m.id === epic.from_msg));
  const lines = room.messages.filter((m) => m.thread === epic.id && !m.deleted);
  if (origin && origin.thread !== epic.id && !origin.deleted)
    lines.unshift(origin);
  const reasons = threadReasons(
    lines.map((line) => withMentions(line, me, handle, uid)),
    me,
  );
  return reasons.wrote || reasons.agentWrote || reasons.mentioned;
}
/** Reconcile a paged membership list with the fast room replica. */
export type ScopedForYou = {
  ids: ReadonlySet<string>;
  complete: boolean;
  previewLimit: number;
  replicaChanged?: () => void;
  retry?: () => void;
  loading: boolean;
  more?: () => void;
  paging: boolean;
  /** The threads of the room dismissed as drawn (the state module's facts: a dismissal a moment ago too). */
  dismissed?: ReadonlySet<string>;
  dismiss?: (
    thread: string,
    seenId: number,
    at: number,
    say: (text: string) => void,
  ) => boolean;
};
export function scopedForYou(
  row: InboxRow,
  scope: ScopedForYou,
  preview: ReadonlySet<string>,
): boolean {
  const id = row.epic.id;
  if (scope.dismissed?.has(id)) return false;
  return (
    !row.done &&
    !row.dismissed &&
    (scope.ids.has(id) || row.need || preview.has(id))
  );
}

/** The room can draw its recent followed threads while D1 catches up. This list has no cursor. */
export function scopedForYouPreview(
  rows: readonly InboxRow[],
  scope: ScopedForYou,
): Set<string> {
  const preview = new Set<string>();
  if (scope.complete) return preview;
  for (const row of rows) {
    if (row.forYou && !row.need && !row.done && !row.dismissed)
      preview.add(row.epic.id);
    if (preview.size >= scope.previewLimit) break;
  }
  return preview;
}

export function inboxView(rows: InboxRow[], filter: InboxFilter) {
  const counts = {
    you: rows.filter((row) => row.forYou).length,
    all: rows.length,
    done: rows.filter((row) => row.done).length,
  };
  const pass = (row: InboxRow) => (filter === "all" ? true : row.forYou);
  return { counts, rows: rows.filter(pass).sort(conversationOrder) };
}

/** The open thread's row and the place it was drawn at when it opened (`heldRow`). */
export type HeldRow = { id: string; index: number } | null;

/** The open thread keeps its place in the list (Gui, thread 000df478: a clicked thread never leaves the list): the
 *  place it had in the list as last drawn when it opened, kept while it stays open. Nothing open (or the main): none. */
export function heldPlace(
  held: HeldRow,
  open: string,
  drawn: readonly { epic: { id: string } }[],
): HeldRow {
  if (!open || open === "main") return null;
  if (held?.id === open) return held;
  const index = drawn.findIndex((row) => row.epic.id === open);
  return index < 0 ? null : { id: open, index };
}

/** The chip's rows with the open one at its held place, also when the chip or "Não lidas" would leave it out now
 *  (reading it, it no longer waits on you nor is unread). `all` is every row of the room. */
export function heldRow<T extends { epic: { id: string } }>(
  rows: T[],
  all: readonly T[],
  held: HeldRow,
): T[] {
  const row = held && all.find((one) => one.epic.id === held.id);
  if (!held || !row) return rows;
  const out = rows.filter((one) => one.epic.id !== held.id);
  out.splice(Math.min(held.index, out.length), 0, row);
  return out;
}

/** A thread row's "when", the same in every list of threads (the Inbox, the phone's Threads tab, a room's threads, a
 *  pinned room's list) and a room's times: `nowWord` ("agora"), 5 min, 3 h, 4 d. */
export function rowAgo(ts: number, now: number, nowWord: string) {
  const minutes = Math.round((now - ts) / 60000);
  return minutes < 1
    ? nowWord
    : minutes < 60
      ? `${minutes} min`
      : minutes < 1440
        ? `${Math.round(minutes / 60)} h`
        : `${Math.round(minutes / 1440)} d`;
}

/** A short "when" for a row: agora, 5 min, 3 h, ontem, 4 d. */
export function shortAgo(ts: number, now: number, en = false) {
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const min = Math.max(0, Math.round((now - ms) / 60000));
  if (min < 1) return en ? "now" : "agora";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  if (min < 2880) return en ? "yesterday" : "ontem";
  return `${Math.round(min / 1440)} d`;
}
/** A DM's row (DmNav): who wrote last and its one badge, from the room's summary in /api/me. Bold is its row's
 *  `unread` (shared/state/select.ts `roomRows`), not any wait. */
export function dmInbox(
  room: {
    last_by?: string | null;
    last_by_name?: string | null;
    last_text?: string | null;
    last_agent?: number | null;
    last_agent_name?: string | null;
  },
  me: string,
  here: { count: number; waits: readonly BadgeWait[] },
  unread: number | "dot" | null,
  /** A group conversation: another person's line names them (a DM's other person is implied). */
  group = false,
) {
  // One plain line, as the home's lastLine: a broadcast's first line starts with "**Comunicado: …**".
  const text = plainWaitText(room.last_text ?? "");
  const by = room.last_by ?? "";
  const who: InboxPreviewWho = !text
    ? null
    : room.last_agent
      ? { kind: "agent", name: room.last_agent_name || "agent" }
      : by === "ai"
        ? { kind: "agent", name: "chat" }
        : by === me
          ? { kind: "you" }
          : group
            ? { kind: "person", name: room.last_by_name || by }
            : // A DM's other person is implied: their line is the text alone.
              null;
  // Its one StateBadge (waits/badge.ts): what waits on you in it, else its unread.
  const badge: StateBadgeInput = {
    waits: here.waits,
    count: here.count,
    unread,
  };
  return { preview: text ? { text, who } : null, badge };
}
export type InboxPreviewWho =
  | { kind: "you" }
  | { kind: "agent"; name: string; via?: string | null }
  | { kind: "person"; name: string }
  | null;

/** The list as drawn while rows leave: the current rows, with each leaving row kept at the place it had. */
export function withLeaving<T extends { epic: { id: string } }>(
  rows: readonly T[],
  leaving: ReadonlyMap<string, { row: T; index: number }>,
) {
  const out = rows.filter((row) => !leaving.has(row.epic.id));
  for (const { row, index } of [...leaving.values()].sort(
    (a, b) => a.index - b.index,
  ))
    out.splice(Math.min(index, out.length), 0, row);
  return out;
}
/** What changed between two draws of the same filter: the ids that came in and the ones that went out. */
export function inboxDiff(before: readonly string[], after: readonly string[]) {
  const was = new Set(before),
    now = new Set(after);
  return {
    entered: after.filter((id) => !was.has(id)),
    left: before.filter((id) => !now.has(id)),
  };
}

/** "For you" is worked out from the messages the app has loaded, and opening a thread can load or drop other threads'
 *  messages: a thread that was for you stays for you in this room (until it is done), so selecting a row never makes
 *  others leave and come back. `kept` holds the ids seen as for you; it is updated in place. */
export function keepForYou<
  T extends {
    epic: { id: string };
    forYou: boolean;
    done: boolean;
    dismissed?: boolean;
  },
>(rows: readonly T[], kept: Set<string>): T[] {
  return rows.map((row) => {
    if (row.done || row.dismissed) {
      kept.delete(row.epic.id);
      return row;
    }
    if (row.forYou) {
      kept.add(row.epic.id);
      return row;
    }
    if (!kept.has(row.epic.id)) return row;
    // The same copy for the same row: an unchanged thread stays the same object (inboxRows' cache).
    let copy = keptCopies.get(row) as T | undefined;
    if (!copy) keptCopies.set(row, (copy = { ...row, forYou: true }));
    return copy;
  });
}
const keptCopies = new WeakMap<object, object>();

export type WaitKind =
  "question" | "review" | "agent" | "thread" | "answer" | "broadcast";
/** What a wait on you is, from its ref (MeWait.ref): m an ask, t a task in review, a/b your agent waiting, e your open
 *  thread, r an answer to your ask, c a broadcast to mark done. Each kind once. */
export function waitKinds(waits: readonly { ref: string }[]): WaitKind[] {
  const kind: Record<string, WaitKind> = {
    m: "question",
    t: "review",
    a: "agent",
    b: "agent",
    e: "thread",
    r: "answer",
    c: "broadcast",
  };
  return [
    ...new Set(waits.map((w) => kind[w.ref[0] ?? ""]).filter((k) => !!k)),
  ] as WaitKind[];
}
/** The thread's next open task: the first not done, in its order. */
export const nextTask = (epic: Pick<Epic, "tasks">) =>
  epic.tasks.find((task) => !task.done && task.status !== "done") ?? null;

/** The chips (Pamela, 2026-12-16; Gimenes, 2026-12-18, without "Done"): "Pra você" and "Todas", always, in this
 *  order, with no count. An empty chip shows its empty state (InboxList), so the bar never changes its shape from room
 *  to room. */
export const INBOX_CHIPS: readonly InboxFilter[] = ["you", "all"];
export const inboxChips = (): readonly InboxFilter[] => INBOX_CHIPS;
/** The chip a room opens on: the chip you last picked, but "Todas" when "Pra você" has nothing (Pamela, 2026-12-16).
 *  There is no per-room memory of the chip: the last pick follows you from room to room, as before. */
export const inboxLanding = (
  picked: InboxFilter,
  counts: { you: number },
): InboxFilter => (picked === "you" && !counts.you ? "all" : picked);

/** One face of the open-threads pill: a person, an agent (by its person and its name) or a bot. */
export type InboxFace = {
  key: string;
  author: string;
  kind: "person" | "agent" | "vibe" | "bot";
  message: Pick<Message, "agent_kind" | "via"> | null;
};
const faceOf = (
  message: Pick<Message, "author" | "kind" | "agent_kind" | "via"> &
    Partial<Pick<Message, "agent_name">>,
  bot: (m: { agent_kind?: string | null }) => boolean,
): InboxFace => {
  if (message.author === "ai")
    return { key: "ai", author: "ai", kind: "vibe", message: null };
  if (bot(message))
    return {
      key: `bot|${message.author}`,
      author: message.author,
      kind: "bot",
      message,
    };
  if (message.kind === "agent")
    return {
      key: `agent|${message.author}|${message.agent_name ?? ""}`,
      author: message.author,
      kind: "agent",
      message,
    };
  return {
    key: `person|${message.author}`,
    author: message.author,
    kind: "person",
    message: null,
  };
};
/** The empty "Pra você" pill (Pamela, 2026-12-16): how many threads of the room are open (not done; the rows "Todas"
 *  shows above "Done"), and the last `max` distinct people and agents who posted in them, newest first. It reads only
 *  the messages the app has loaded; a thread with none loaded counts with its creator (its row's avatar). */
export function openThreads(
  rows: readonly Pick<InboxRow, "epic" | "done" | "at" | "creator">[],
  messages: readonly Pick<
    Message,
    | "id"
    | "thread"
    | "author"
    | "ts"
    | "kind"
    | "agent_kind"
    | "via"
    | "agent_name"
    | "deleted"
  >[],
  bot: (m: { agent_kind?: string | null }) => boolean = () => false,
  max = 3,
): { count: number; faces: InboxFace[] } {
  const open = rows.filter((row) => !row.done);
  const ids = new Set(open.map((row) => row.epic.id));
  const posts = messages
    .filter((m) => ids.has(m.thread) && !m.deleted && m.author)
    .sort((a, b) => b.ts - a.ts || b.id - a.id);
  const faces = new Map<string, InboxFace>();
  const add = (face: InboxFace) => {
    if (faces.size < max && !faces.has(face.key)) faces.set(face.key, face);
  };
  for (const m of posts) add(faceOf(m, bot));
  if (faces.size < max) {
    const loaded = new Set(posts.map((m) => m.thread));
    for (const row of [...open].sort((a, b) => b.at - a.at))
      if (!loaded.has(row.epic.id) && row.creator.author)
        add(
          faceOf(
            {
              author: row.creator.author,
              kind: row.creator.agent ? "agent" : null,
              agent_kind: row.creator.agent?.agent_kind,
              via: row.creator.agent?.via,
            },
            bot,
          ),
        );
  }
  return { count: open.length, faces: [...faces.values()] };
}
/** The search's words in a line, marked (accents and case ignored, like roomSearch's matchesQuery). */
export function markParts(value: string, query: string) {
  const fold = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = fold(query)
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!words.length) return [{ text: value, hit: false }];
  // Fold keeps one char per char only when no accent: map folded positions back through the per-char fold.
  const folded = [...value].map((c) => fold(c));
  const flat = folded.join("");
  const hit = new Array<boolean>(flat.length).fill(false);
  for (const word of words)
    for (let i = flat.indexOf(word); i >= 0; i = flat.indexOf(word, i + 1))
      hit.fill(true, i, i + word.length);
  const parts: { text: string; hit: boolean }[] = [];
  let at = 0;
  [...value].forEach((char, index) => {
    const on = folded[index]!.length > 0 && hit[at]!;
    at += folded[index]!.length;
    const last = parts[parts.length - 1];
    if (last && last.hit === on) last.text += char;
    else parts.push({ text: char, hit: on });
  });
  return parts;
}

/** How many rows of the list a digit opens: 1 to 8. A browser keeps 9 for its last tab. */
export const DIGIT_ROWS = 8;
/**
 * The row (0 to 7) that a key press opens, or null. ⌘1 to ⌘8 on a Mac and Ctrl+1 to Ctrl+8 elsewhere. On a Mac ⌃1 to ⌃8
 * work too: a browser tab keeps ⌘ with a digit for its own tabs and the page never gets it. The physical key counts,
 * so a layout that needs Shift for its digits still works.
 */
export function digitRow(
  event: Pick<
    KeyboardEvent,
    "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
  mac: boolean,
): number | null {
  if (event.altKey || event.shiftKey) return null;
  if (mac ? event.metaKey === event.ctrlKey : !event.ctrlKey || event.metaKey)
    return null;
  const digit = /^Digit([1-8])$/.exec(event.code);
  return digit ? Number(digit[1]) - 1 : null;
}

/** A thread row's height before one is measured: py-2.5 around a 20px title, an 18px preview and the 2px bar (4px
 *  margin), with gap-0.5 between them (InboxRow). A phone row is 72px (py-3); InboxList measures the drawn row. */
export const INBOX_ROW_HEIGHT = 68;
/** Rows drawn past each edge of the visible part, so a scroll shows drawn rows before the window moves. */
export const INBOX_OVERSCAN = 8;
/** Rows drawn when the list has no visible part (a closed phone drawer, no layout): the first ones. */
export const INBOX_HIDDEN_ROWS = 30;
/** A focused row or the row whose menu is open stays drawn while it is at most this many rows away. */
export const INBOX_KEEP_REACH = 60;

/**
 * The rows the list draws (InboxList): from `first` to `last` (not included), out of `count` rows of `rowHeight` px.
 * `offset` is how far the visible part starts below the list's top, `viewport` its height (0 or less: nothing shows).
 * `keep` are indexes that stay drawn when near (focus, an open menu). `before` and `after` are the heights of the rows
 * that are not drawn.
 */
export function inboxWindow({
  count,
  rowHeight,
  offset,
  viewport,
  overscan = INBOX_OVERSCAN,
  keep = [],
}: {
  count: number;
  rowHeight: number;
  offset: number;
  viewport: number;
  overscan?: number;
  keep?: readonly number[];
}) {
  const h = rowHeight > 0 ? rowHeight : INBOX_ROW_HEIGHT;
  let first = 0,
    last = Math.min(count, INBOX_HIDDEN_ROWS);
  if (viewport > 0) {
    first = Math.min(
      count,
      Math.max(0, Math.floor(Math.max(0, offset) / h) - overscan),
    );
    last = Math.min(
      count,
      Math.max(first, Math.ceil((offset + viewport) / h) + overscan),
    );
  }
  for (const index of keep) {
    if (index < 0 || index >= count) continue;
    if (index < first && first - index <= INBOX_KEEP_REACH) first = index;
    if (index >= last && index - last < INBOX_KEEP_REACH) last = index + 1;
  }
  return { first, last, before: first * h, after: (count - last) * h };
}

/** How far to scroll so row `index` shows: 0 when it is already whole in view, else to the middle of the visible
 *  part (a sidebar that gets shorter just after, as its foot comes in, still shows it). Negative is up. */
export function inboxReveal({
  index,
  rowHeight,
  offset,
  viewport,
}: {
  index: number;
  rowHeight: number;
  offset: number;
  viewport: number;
}) {
  if (index < 0 || viewport <= 0) return 0;
  const h = rowHeight > 0 ? rowHeight : INBOX_ROW_HEIGHT;
  const top = index * h,
    bottom = top + h;
  if (top >= offset && bottom <= offset + viewport) return 0;
  return Math.round(top - offset - Math.max(0, viewport - h) / 2);
}
