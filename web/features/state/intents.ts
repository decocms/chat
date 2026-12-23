// The writes of the state module: one function for each action, so that a view never writes `apply` itself. Each
// intent says what the screen shows at once (`apply`) and when a server copy shows it (`confirmed`). The caller adds
// `send`; `act` (index.ts) draws, sends and settles it. Every optimistic change of account facts is one of them: a
// view keeps no draw of its own.
import {
  blank,
  conversationKey,
  countsOf,
  facts as factsOf,
  threadNeedsYou,
} from "../../../shared/state/facts";
import { isUnreadWait } from "../../../shared/threadForYou";
import type {
  Conversation,
  Facts,
  Intent,
  MeBook,
  MeFolder,
  MeWait,
  Server,
} from "../../../shared/state/types";

/** The facts with the conversations that `pick` selects changed by `change`. Same object when nothing matches. */
function edit(
  facts: Facts,
  pick: (one: Conversation) => boolean,
  change: (one: Conversation) => Conversation,
): Facts {
  let next: Map<string, Conversation> | null = null;
  for (const [key, one] of facts.conversations)
    if (pick(one))
      (next ??= new Map(facts.conversations)).set(key, change(one));
  return next ? { ...facts, conversations: next } : facts;
}

/** One conversation changed, made when no copy has it yet (an alert before /api/me). */
function editOne(
  facts: Facts,
  room: string,
  thread: string,
  change: (one: Conversation) => Conversation,
): Facts {
  const key = conversationKey(room, thread);
  const conversations = new Map(facts.conversations);
  conversations.set(
    key,
    change(facts.conversations.get(key) ?? blank(room, thread)),
  );
  return { ...facts, conversations };
}

const serverOne = (server: Server, room: string, thread: string) =>
  factsOf(server).conversations.get(conversationKey(room, thread));

const book = (server: Server, room: string) =>
  server.me?.books.find((value) => value.id === room);

/** You read (room, thread) on screen (the room session, only when the page is seen: docs/architecture.md, "The
 *  state module"): its red number and bold go, and so do its mentions and asks of you (m), as the Book's readThread
 *  takes them (Gimenes, df22340d msg 4051: a mention is read as the unread is). `upto` is the room's newest message that you saw: the room's read point
 *  (its main's `readId`, /api/me `read_id`, human_reads) moves to it, as the Book's markRead does for every thread.
 *  0: the read point stays (a look from the Inbox reads the thread, not the room). */
export function read(room: string, thread: string, upto: number): Intent {
  return {
    key: `read:${room}/${thread}`,
    apply: (facts) => {
      let out = editOne(facts, room, thread, (one) => ({
        ...one,
        red: 0,
        bold: false,
        // A thread is plain at once in every list (select.ts threadBold); a main keeps its read point below.
        readId:
          thread === "main" ? one.readId : Math.max(one.readId, one.lastId),
        mention: false,
        asks: one.asks.filter(
          (wait) => !isUnreadWait(wait) && !wait.ref.startsWith("m"),
        ),
      }));
      const main = out.conversations.get(conversationKey(room, "main"));
      if (main && upto > main.readId)
        out = editOne(out, room, "main", (one) => ({
          ...one,
          readId: upto,
          bold: one.red > 0 || one.lastId > upto,
        }));
      return out;
    },
    confirmed: (server) =>
      threadNeedsYou(countsOf(server.me), room, thread) === 0 &&
      !server.me?.waits.some(
        (wait) =>
          wait.book_id === room &&
          wait.thread === thread &&
          wait.ref.startsWith("m"),
      ) &&
      (book(server, room)?.read_id ?? upto) >= upto &&
      (thread === "main" || threadRead(server, room, thread)),
  };
}

/** The server's copy has the thread read: no newer message than your read point (the Inbox's page, or the open room). */
const threadRead = (server: Server, room: string, thread: string) => {
  const one = serverOne(server, room, thread);
  return !one || one.lastId <= one.readId;
};

/** "Marcar como não lida" (a thread's menu; a room's menu: "main"): the conversation is unread for you again, as the
 *  Book's markThreadUnread makes it (its u wait): its red number and bold in every list, until you open it. */
export function unread(room: string, thread: string): Intent {
  return {
    key: `unread:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) => ({
        ...one,
        red: Math.max(one.red, 1),
        bold: true,
      })),
    confirmed: (server) =>
      threadNeedsYou(countsOf(server.me), room, thread) > 0 ||
      !!server.me?.waits.some(
        (wait) =>
          wait.book_id === room && wait.thread === thread && isUnreadWait(wait),
      ),
  };
}

/** "Marcar como lida" on a room: every conversation of the room is read, its `u` and `m` asks go. */
export function readRoom(room: string): Intent {
  return {
    key: `readRoom:${room}`,
    apply: (facts) =>
      edit(
        facts,
        (one) => one.room === room,
        (one) => ({
          ...one,
          red: 0,
          bold: false,
          mention: false,
          readId: Math.max(one.readId, one.lastId),
          asks: one.asks.filter(
            (wait) => !isUnreadWait(wait) && !wait.ref.startsWith("m"),
          ),
        }),
      ),
    confirmed: (server) =>
      Object.values(countsOf(server.me)[room] ?? {}).every((n) => !n) &&
      !server.me?.waits.some(
        (wait) => wait.book_id === room && /^[mu]/.test(wait.ref),
      ),
  };
}

/** The newest activity of (room, thread) a moment ago: its row is at `at` in every list (the thread's head, the
 *  room's `updated_at` for the room and DM lists), until the server's copies have newer activity than `since` (what
 *  they had when it happened). */
function activity(
  kind: "sent" | "arrived",
  room: string,
  thread: string,
  at: number,
  since: Since,
): Intent {
  return {
    key: `${kind}:${room}/${thread}`,
    apply: (facts) => {
      let out = editOne(facts, room, thread, (one) =>
        one.at >= at && (!one.head || one.head.ts >= at)
          ? one
          : {
              ...one,
              at: Math.max(one.at, at),
              head: one.head
                ? { ...one.head, ts: Math.max(one.head.ts, at) }
                : null,
            },
      );
      const was = out.rooms.get(room);
      if (was && (was.updated_at ?? 0) < at) {
        const rooms = new Map(out.rooms);
        rooms.set(room, { ...was, updated_at: at });
        out = { ...out, rooms };
        if (thread !== "main")
          out = editOne(out, room, "main", (one) =>
            one.at >= at ? one : { ...one, at },
          );
      }
      return out;
    },
    confirmed: (server) =>
      (serverOne(server, room, thread)?.at ?? 0) > since.thread &&
      (book(server, room)?.updated_at ?? Infinity) > since.room,
  };
}

/** What the server's copies had for a conversation when something happened there: its newest activity, and its
 *  room's `updated_at`. */
export type Since = { thread: number; room: number };
export function since(server: Server, room: string, thread: string): Since {
  return {
    thread: serverOne(server, room, thread)?.at ?? 0,
    room: book(server, room)?.updated_at ?? 0,
  };
}

/** An alert: (room, thread) has news now, the newest activity. Its red number is the waits overlay's guess
 *  (waits/optimistic.ts `arrive`), which a /api/me read after the next "me" poke settles. */
export const arrived = (
  room: string,
  thread: string,
  at: number,
  after: Since,
) => activity("arrived", room, thread, at, after);

/** You sent a message in (room, thread): it is the newest activity. No red number: it is yours. */
export const sent = (room: string, thread: string, at: number, after: Since) =>
  activity("sent", room, thread, at, after);

/** What waits on you and matches goes (an answer, an approval, a done thread). */
export function resolve(key: string, match: (wait: MeWait) => boolean): Intent {
  return {
    key: `resolve:${key}`,
    apply: (facts) =>
      edit(
        facts,
        (one) => one.asks.some(match),
        (one) => {
          const asks = one.asks.filter((wait) => !match(wait));
          return {
            ...one,
            asks,
            mention: asks.some((wait) => wait.ref.startsWith("m")),
            red: one.asks.some((wait) => match(wait) && isUnreadWait(wait))
              ? 0
              : one.red,
          };
        },
      ),
    confirmed: (server) => !server.me?.waits.some(match),
  };
}

/** You dismissed the thread's notifications (ThreadMenu): out of every list at once, unless something came after what
 *  you saw then (a line newer than `seenId` or than `at`, or a mention after it). The server's answer (its
 *  `dismiss_revision`, `Server.dismissed`) or a read that has it dismissed confirms it. */
export function dismiss(
  room: string,
  thread: string,
  seenId: number,
  at: number,
): Intent {
  return {
    key: `dismiss:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) =>
        one.dismissed ||
        (one.head?.ts ?? one.at) > at ||
        (one.head?.last?.id ?? 0) > seenId ||
        one.asks.some((wait) => {
          const id = Number(/^m(\d+)$/.exec(wait.ref)?.[1]);
          return Number.isSafeInteger(id) && id > seenId;
        })
          ? one
          : { ...one, dismissed: true },
      ),
    confirmed: (server) =>
      serverOne(server, room, thread)?.dismissed ??
      server.dismissed.has(conversationKey(room, thread)),
  };
}

/** You marked the thread done. */
export function done(room: string, thread: string): Intent {
  return {
    key: `done:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) => ({ ...one, done: true })),
    confirmed: (server) => !!serverOne(server, room, thread)?.done,
  };
}

type RoomPatch = Partial<Pick<MeBook, "title" | "folder" | "favorite_at">>;

/** A field of the room, as /api/me lists it: its title, its folder, its star. */
function roomField(kind: string, room: string, patch: RoomPatch): Intent {
  return {
    key: `${kind}:${room}`,
    apply: (facts) => {
      const was = facts.rooms.get(room);
      if (!was) return facts;
      const rooms = new Map(facts.rooms);
      rooms.set(room, { ...was, ...patch });
      return { ...facts, rooms };
    },
    confirmed: (server) => {
      const now = book(server, room);
      return (
        !now ||
        Object.entries(patch).every(
          ([field, value]) =>
            (now[field as keyof RoomPatch] ?? null) === (value ?? null),
        )
      );
    },
  };
}

/** Star (`at`, ms) or unstar (null) the room: it joins or leaves your Favoritos. A star is confirmed by any star. */
export function star(room: string, at: number | null): Intent {
  const intent = roomField("star", room, { favorite_at: at });
  return {
    ...intent,
    confirmed: (server) => {
      const now = book(server, room);
      return !now || !!now.favorite_at === (at !== null);
    },
  };
}
export const rename = (room: string, title: string) =>
  roomField("rename", room, { title });
export const folder = (room: string, value: string | null) =>
  roomField("folder", room, { folder: value });

/** Your rail in a new shape (a drop, a new folder, a room out of one), as POST /api/rail saves it
 *  (src/railFolders.ts saveRail): each item one position in turn, a folder's rooms right after it; a folder that has no
 *  room any more is gone, a new one is made. */
export function rail(
  shape: readonly (
    { room: string } | { folder: string; rooms: readonly string[] }
  )[],
  /** The server's copy shows the shape (rooms/session.ts `rail`). */
  shows: (server: Server) => boolean,
): Intent {
  return {
    key: "rail",
    apply: (facts) => {
      const place = new Map<
        string,
        { position: number; rail_folder: string | null }
      >();
      const folders = new Map(facts.folders.map((value) => [value.id, value]));
      const kept: MeFolder[] = [];
      let position = 0;
      for (const item of shape) {
        if ("room" in item) {
          place.set(item.room, { position: position++, rail_folder: null });
          continue;
        }
        if (!item.rooms.length) continue;
        kept.push({
          ...(folders.get(item.folder) ?? {
            id: item.folder,
            name: null,
            tint: null,
          }),
          position: position++,
        });
        for (const id of item.rooms)
          place.set(id, { position: position++, rail_folder: item.folder });
      }
      const rooms = new Map(facts.rooms);
      for (const [id, value] of place) {
        const was = rooms.get(id);
        if (
          was &&
          (was.position !== value.position ||
            was.rail_folder !== value.rail_folder)
        )
          rooms.set(id, { ...was, ...value });
      }
      const names = new Set(kept.map((value) => value.id));
      for (const [id, was] of rooms)
        if (!place.has(id) && was.rail_folder && !names.has(was.rail_folder))
          rooms.set(id, { ...was, rail_folder: null });
      return { ...facts, rooms, folders: kept };
    },
    confirmed: shows,
  };
}
