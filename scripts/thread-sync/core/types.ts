// The thread sync prototype: shared types of the pure core. No network, UI, timers or database here.
// Three facts drive it: a thread is the only thing that is downloaded (a room's conversation is its thread "main"),
// each thread has a version (the one saved here and the one the server has), and a priority says which goes first.
// A fourth one guards every write: the access (account session, and one epoch for each room you can read).

/** `<room>/<thread>`: two rooms can both have a thread "main". */
export type Key = string;
export const keyOf = (room: string, thread: string): Key => `${room}/${thread}`;
export const roomOf = (key: Key) => key.slice(0, key.indexOf("/"));

export type Item = { id: number };
export type Snippet = { id: number; text: string } | null;

/** One line of the thread list, as one person sees it. The socket's live notice has the same shape. */
export type ListRow = {
  key: Key;
  /** The person's own change counter: a row with a higher seq is newer. */
  seq: number;
  /** The version of the content that this person can see. A change that they cannot see does not move it. */
  version: number;
  activity: number;
  unread: boolean;
  waiting: boolean;
  snippet: Snippet;
  /** The thread does not exist any more. */
  removed?: boolean;
};

export type Notice =
  { t: "row"; row: ListRow } | { t: "access"; room: string; allowed: boolean };

/** The two calls (and scroll-back, which is the second one with a cursor). */
export type Call =
  | {
      t: "list";
      /** Only rows changed after this seq. 0 = all of them. */
      after: number;
      /** The page starts below this seq (rows come newest first). */
      before: number | null;
      /** Rooms to list whole, whatever `after` says (their rows are not here yet). */
      whole: string[];
      limit: number;
    }
  | { t: "window"; key: Key; since: number; limit: number }
  | {
      t: "page";
      key: Key;
      before: number;
      /** What the server gave with the oldest message, as it gave it. */
      cursor?: string;
      limit: number;
    };

export type ListAnswer = {
  t: "list";
  rows: ListRow[];
  next: number | null;
  head: number;
  /** Every room this person can read now. */
  rooms: string[];
  /** The server cannot answer from `after`: list everything again. */
  reset: boolean;
};
export type WindowAnswer<M> = {
  t: "window";
  key: Key;
  version: number;
  since: number;
} & (
  | {
      /** The newest messages, whole. */
      kind: "whole";
      messages: M[];
      more: boolean;
      /** The server's place under the first message, for the next page. Opaque. */
      cursor?: string;
      /** What changed after `since` below the first message. null = the server does not know. */
      older: { changed: M[]; removed: number[] } | null;
    }
  | {
      /** Only what changed after `since`; nothing was removed. */
      kind: "delta";
      changed: M[];
    }
);
export type PageAnswer<M> = {
  t: "page";
  key: Key;
  version: number;
  before: number;
  messages: M[];
  more: boolean;
  cursor?: string;
  /** The search stopped before it found the place: no messages is not the end. `cursor` is where to go on. */
  partial?: boolean;
};
export type Failure = {
  t: "fail";
  /** forbidden: you cannot read the room. gone: no such thread. credential: the server does not know who asks (the
   *  sign-in ended or was revoked): nothing can be confirmed until a new one. */
  reason: "network" | "forbidden" | "gone" | "credential";
};
export type Answer<M> = ListAnswer | WindowAnswer<M> | PageAnswer<M> | Failure;

/** What is saved for one thread: one contiguous run of messages that ends at the newest one of `version`. */
export type SavedWindow<M> = {
  version: number;
  messages: M[];
  more: boolean;
  cursor?: string;
  bytes: number;
};
/** The access record. It is read and checked in the same transaction as each write. */
export type Access = {
  account: string | null;
  /** One more for each sign-in of another account and each sign-out. */
  session: number;
  /** Room → the epoch of this access. A room that comes back gets a new one. */
  rooms: Record<string, number>;
  /** One more for each change of `rooms`. A list asked before a change cannot be applied after it. */
  rev: number;
  /** One more for each list that was written, also when `rooms` did not change. */
  lists: number;
  /** The list is complete up to this seq. */
  cursor: number;
  /** Rooms whose rows were not listed whole yet. */
  partial: string[];
  /** The bytes of all the saved windows. */
  bytes: number;
};
export type Grant = { session: number; epoch: number };

export type TxOp<M> =
  | { op: "boot"; account: string }
  | { op: "load"; session: number }
  | { op: "wipe"; session: number }
  | { op: "read"; session: number; key: Key }
  | {
      op: "window";
      key: Key;
      grant: Grant;
      answer: WindowAnswer<M>;
      /** The row as this tab knows it (a notice is not saved by itself). null: only a link named this thread. */
      row: ListRow | null;
    }
  | { op: "page"; key: Key; grant: Grant; answer: PageAnswer<M> }
  | {
      op: "list";
      session: number;
      rev: number;
      rooms: string[];
      rows: ListRow[];
      /** The first page of a list of everything: over an empty copy, a new room needs no mark. */
      covers: boolean;
      /** whole: the rooms that were read from the start. A saved row of theirs that is not in `seen` goes. */
      end: {
        cursor: number;
        whole: string[];
        seen: ReadonlySet<Key>;
      } | null;
    }
  /** epoch null: whatever access the store has now. */
  | { op: "revoke"; session: number; room: string; epoch: number | null }
  | { op: "remove"; key: Key; grant: Grant; seq: number }
  | { op: "evict"; session: number; keys: Key[] };

export type TxResult<M> = {
  access: Access;
  /** denied: the access changed since the request. Nothing was written. */
  /** old: the saved copy is as new. gone: the thread was removed. unlisted: the saved list does not
   *  have the thread. */
  status: "ok" | "denied" | "old" | "gone" | "unlisted";
  window?: SavedWindow<M> | null;
  rows?: ListRow[];
  index?: { key: Key; version: number; bytes: number }[];
};

export type View<M> = {
  key: Key | null;
  /** loading: nothing confirmed for this thread yet. ready: `messages` is the thread at `version` (empty = really
   *  empty). unavailable: no access, or no such thread. offline: the server did not answer, and nothing can be shown
   *  without it. credential: the sign-in ended. */
  status:
    "none" | "loading" | "ready" | "unavailable" | "offline" | "credential";
  version: number;
  messages: readonly M[];
  more: boolean;
  cursor?: string;
  /** The last look for older messages did not find its place yet: ask again. */
  partial?: boolean;
};

export type Lane = "demand" | "background" | "list";
export type PeerNote =
  | { t: "saved"; session: number; key: Key; version: number; bytes: number }
  | { t: "gone"; session: number; key: Key }
  | { t: "access" };

export type Input<M> =
  /** The server confirmed who this is. */
  | { t: "login"; account: string }
  | { t: "logout" }
  /** This tab does (or does not do) the background work for all tabs. */
  | { t: "leader"; on: boolean }
  | { t: "open"; key: Key }
  | { t: "close" }
  | { t: "older" }
  /** The tab woke up, or the socket came back: check the access and list again. */
  | { t: "resume" }
  | { t: "notice"; notice: Notice }
  /** bytes: what the request cost on the network, also when it was aborted (then the answer is a failure). */
  | { t: "answer"; id: number; lane: Lane; answer: Answer<M>; bytes: number }
  /** result null: the transaction was aborted and wrote nothing. */
  | { t: "tx"; id: number; result: TxResult<M> | null }
  | { t: "timer"; id: number }
  | { t: "peer"; note: PeerNote };

export type Effect<M> =
  | { t: "http"; id: number; lane: Lane; call: Call }
  | { t: "abort"; id: number }
  | { t: "tx"; id: number; op: TxOp<M> }
  | { t: "timer"; id: number; ms: number }
  | { t: "peer"; note: PeerNote }
  | { t: "view"; view: View<M> };

export type Config<M> = {
  /** Messages in a window. */
  window: number;
  /** A saved thread keeps at most this many messages. */
  keep: number;
  listPage: number;
  /** false: nothing is downloaded before it is opened. */
  background: boolean;
  /** What the background does while an open waits for the network. */
  whileOpening: "continue" | "pause" | "abort";
  /** An open whose window is already coming in the background: wait for it, or ask again on its own lane. */
  sameWindow: "join" | "own";
  /** Ask a second time when an open has no answer after this time. 0 = never. */
  hedgeMs: number;
  /** Stop a download that nobody waits for when you leave its thread. */
  abortOnLeave: boolean;
  /** The device: bytes of saved windows. */
  storageBytes: number;
  /** null: a saved thread shows at once, and a lost room goes when the list or a notice says so. A number: a saved
   *  thread shows only after the server confirmed the room since the sign-in, the last wake-up and the last reset, and
   *  at most this many ms before the open. */
  confirmMs: number | null;
  /** An open of a room that this device does not know yet asks for its messages at once. false: after the list says
   *  that you can read the room. */
  beforeList: boolean;
  /** The session: bytes that the background may download. */
  trafficBytes: number;
  retryMs: number;
  retryMaxMs: number;
  size(messages: readonly M[]): number;
  snippet(message: M): string;
};
