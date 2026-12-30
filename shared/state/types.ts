// The state module's shapes (web/features/state/): the server's copies as they came, and the facts every view reads
// from them. Pure, no Svelte: the native apps can port it with facts.ts and select.ts.
import type { Room } from "../room";
import type { InboxThread, MeFolder, MeResult } from "../schemas";

export type MeBook = MeResult["books"][number];
export type { MeFolder };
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
  /** The threads that the server said it dismissed for you (a `thread.dismiss` answer), by `${room}/${thread}`: its
   *  `dismiss_revision`. A thread is dismissed until a page has it followed again (`follow_revision` newer). */
  dismissed: ReadonlyMap<string, number>;
};

/** One conversation: a room's main ("main", also a DM's) or one of its threads. */
export type Conversation = {
  room: string;
  thread: string;
  /** Unread for you (the `u` wait): the red number. */
  red: number;
  /** An `m` wait there (the @ badge). */
  mention: boolean;
  /** A main's new messages, for you or not (a room's row). A thread's bold is select.ts `threadBold`. */
  bold: boolean;
  /** Your read point: a main's `read_id`; a thread's from the Inbox's page (`read_id`) or the open room's unread. 0 when
   *  no copy has it. */
  readId: number;
  /** The newest message (a thread: the page's last line, or the open room's newest). */
  lastId: number;
  /** The newest activity (ms), for the order. */
  at: number;
  /** What waits on you there. */
  asks: MeWait[];
  done: boolean;
  dismissed: boolean;
  /** A thread's head, as every list of threads draws it (its title, its last line, why it is for you, its time): an
   *  Inbox page's (every page of every list merged by key, `Server.threads`), with the open room's newer title,
   *  last line, state and task count over it. A thread that only a wait that asks you something knows has one made from that wait. Null
   *  for a main, and for a thread that no page and no such wait has. */
  head: InboxThread | null;
};

export type RoomFacts = MeBook;

export type Facts = {
  rooms: ReadonlyMap<string, RoomFacts>;
  /** Your rail's folders (/api/me `folders`). */
  folders: MeFolder[];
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
