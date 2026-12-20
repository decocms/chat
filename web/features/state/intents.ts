// The writes of the state module: one function for each action, so that a view never writes `apply` itself. Each
// intent says what the screen shows at once (`apply`) and when a server copy shows it (`confirmed`). The caller adds
// `send`; `act` (index.ts) draws, sends and settles it. No view uses them yet: the later pull requests move the
// optimistic layers here one by one.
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
      (book(server, room)?.read_id ?? upto) >= upto,
  };
}

/** "Marcar como lido": every conversation of the room is read, its `u` and `m` asks go. */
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

/** An alert: (room, thread) is unread for you now, and the newest activity. */
export function arrived(room: string, thread: string, at = Date.now()): Intent {
  return {
    key: `arrived:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) => ({
        ...one,
        red: Math.max(one.red, 1),
        bold: true,
        at: Math.max(one.at, at),
      })),
    confirmed: (server) => (serverOne(server, room, thread)?.red ?? 0) > 0,
  };
}

/** You sent a message in (room, thread): it is the newest activity. No red number: it is yours. */
export function sent(room: string, thread: string, at = Date.now()): Intent {
  return {
    key: `sent:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) => ({
        ...one,
        at: Math.max(one.at, at),
      })),
    confirmed: (server) => (serverOne(server, room, thread)?.at ?? 0) >= at,
  };
}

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

/** You hid the thread from your lists. */
export function dismiss(room: string, thread: string): Intent {
  return {
    key: `dismiss:${room}/${thread}`,
    apply: (facts) =>
      editOne(facts, room, thread, (one) => ({ ...one, dismissed: true })),
    confirmed: (server) => {
      const one = serverOne(server, room, thread);
      return !one?.listed || one.dismissed;
    },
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

type RoomPatch = Partial<
  Pick<MeBook, "title" | "folder" | "favorite_at" | "rail_folder" | "position">
>;

/** A field of the room, as /api/me lists it: its title, its folder, its star, its place on the rail. */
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
        !!now &&
        Object.entries(patch).every(
          ([field, value]) =>
            (now[field as keyof RoomPatch] ?? null) === (value ?? null),
        )
      );
    },
  };
}

/** Star (`at`, ms) or unstar (null) the room. */
export const star = (room: string, at: number | null) =>
  roomField("star", room, { favorite_at: at });
export const rename = (room: string, title: string) =>
  roomField("rename", room, { title });
export const folder = (room: string, value: string | null) =>
  roomField("folder", room, { folder: value });
/** The room's place on your rail: its folder there and its position. */
export const rail = (
  room: string,
  place: Pick<RoomPatch, "rail_folder" | "position">,
) => roomField("rail", room, place);
