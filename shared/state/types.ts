// The state module's shapes (web/features/state/): the server's copies as they came, and the facts every view reads
// from them. Pure, no Svelte: the native apps can port it with facts.ts and select.ts.
import type { Room } from "../room";
import type { InboxThread, MeResult } from "../schemas";

export type MeBook = MeResult["books"][number];
export type MeWait = MeResult["waits"][number];

/** The server's copies on this device. The module never edits them: what you did a moment ago is an intent over them. */
export type Server = {
  /** The signed-in account (`me.email`), or null before the first /api/me answer. */
  account: string | null;
  /** /api/me as read. */
  me: MeResult | null;
  /** The Inbox's threads (/api/inbox/threads), every page merged by `${room}/${thread}`. */
  threads: ReadonlyMap<string, InboxThread>;
  /** The open room (root-room session). */
  room: Room | null;
  /** Your DM contacts who have the app open, by email (the person socket's presence). */
  online: Readonly<Record<string, boolean>>;
};

/** One conversation: a room's main ("main", also a DM's) or one of its threads. */
export type Conversation = {
  room: string;
  thread: string;
  /** Unread for you (the `u` wait): the red number. */
  red: number;
  /** An `m` wait there (the @ badge). */
  mention: boolean;
  /** New messages, for you or not. */
  bold: boolean;
  /** Your read point (a main's `read_id`). 0 when no copy has it. */
  readId: number;
  lastId: number;
  /** The newest activity (ms), for the order. */
  at: number;
  /** What waits on you there. */
  asks: MeWait[];
  done: boolean;
  dismissed: boolean;
  /** A list can show it: a room's main, an Inbox thread, a thread of the open room, or a wait that asks you something.
   *  False when only the counts or a `u` wait know it (a thread whose Inbox page is not loaded yet). */
  listed: boolean;
};

export type RoomFacts = MeBook;

export type Facts = {
  rooms: ReadonlyMap<string, RoomFacts>;
  /** By `${room}/${thread}`. */
  conversations: ReadonlyMap<string, Conversation>;
};

/** Where a selector looks. "all" is the three tabs of the phone's bar summed: the smart Inbox's main is in none, nor a
 *  thread that the Inbox does not list (done, dismissed, the smart Inbox's own). `rooms` is a closed rail folder as
 *  drawn (its rooms, moved a moment ago or not). */
export type Scope =
  | "all"
  | "threads"
  | "rooms"
  | "dms"
  | { room: string; thread?: string }
  | { rooms: readonly string[] }
  | { folder: string };

/** One change that you made, drawn over the server's copies until a copy shows it (web/features/state/index.ts act). */
export type Intent = {
  /** One intent for one fact: a newer one with the same key replaces the older one. */
  key: string;
  /** What the screen shows at once. */
  apply(facts: Facts): Facts;
  /** The server's copy shows it. */
  confirmed(server: Server): boolean;
  /** None for a server push (an alert). */
  send?(): unknown;
};
