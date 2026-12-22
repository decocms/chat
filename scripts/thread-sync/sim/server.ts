// The reference server of the tests and the benchmark, in memory. It has what the production server does not have yet:
// a version for each thread and person.
//
// The version that a person sees is `public changes + changes private to them`. A private message for Ana changes
// Ana's version only: Bia's version, her list order, her notices and her next version number stay as they were, so
// nothing tells her that something happened, or when.
import {
  keyOf,
  roomOf,
  type Answer,
  type Call,
  type Key,
  type ListRow,
  type Notice,
} from "../core/types";

export type Msg = {
  id: number;
  ts: number;
  author: string;
  text: string;
  edited?: number;
  reactions?: Record<string, string[]>;
  /** Only this person sees it. */
  private_to?: string;
};
export type Change =
  | { t: "post"; key: Key; author: string; text: string; to?: string }
  | { t: "edit"; key: Key; id: number; text: string }
  | { t: "react"; key: Key; id: number; by: string }
  | { t: "delete"; key: Key; id: number };
type Seen = {
  version: number;
  seq: number;
  activity: number;
  unread: boolean;
  waiting: boolean;
  /** Every change that this person can see: the version it made, and the message. */
  log: { version: number; id: number; removed: boolean }[];
};
type Thread = {
  key: Key;
  messages: Msg[];
  removed: boolean;
  seen: Map<string, Seen>;
};

export type ServerOptions = {
  people: readonly string[];
  /** thread: one version for each thread. room: every change of the room moves all its threads (what the Book has
   *  today: one `rev` for the room, src/bookChanges.ts). */
  versions?: "thread" | "room";
  /** false: always whole windows. */
  deltas?: boolean;
};
export function createServer(options: ServerOptions) {
  const { people } = options;
  const versions = options.versions ?? "thread";
  const threads = new Map<Key, Thread>();
  const byRoom = new Map<string, Thread[]>();
  const members = new Map<string, Set<string>>();
  const seqs = new Map(people.map((p) => [p, 0]));
  const forgotten = new Map(people.map((p) => [p, 0]));
  /** With one version for the room: this person's counter for it. */
  const roomVersions = new Map<string, number>();
  let ids = 0,
    notify: (person: string, notice: Notice) => void = () => {};
  const cost = { versionWrites: 0, messageWrites: 0, rowsRead: 0 };

  const roomCount = (room: string, person: string) =>
    roomVersions.get(`${room}|${person}`) ?? 0;
  const versionOf = (thread: Thread, person: string) =>
    versions === "thread"
      ? thread.seen.get(person)!.version
      : roomCount(roomOf(thread.key), person);
  const visible = (m: Msg, person: string) =>
    !m.private_to || m.private_to === person;
  const canRead = (room: string, person: string) =>
    members.get(room)?.has(person) ?? false;
  function nextSeq(person: string) {
    const seq = seqs.get(person)! + 1;
    seqs.set(person, seq);
    return seq;
  }
  function lastOf(thread: Thread, person: string) {
    for (let i = thread.messages.length - 1; i >= 0; i--)
      if (visible(thread.messages[i]!, person)) return thread.messages[i]!;
    return null;
  }
  function rowOf(thread: Thread, person: string): ListRow {
    const seen = thread.seen.get(person)!;
    if (thread.removed)
      return {
        key: thread.key,
        seq: seen.seq,
        version: 0,
        activity: seen.activity,
        unread: false,
        waiting: false,
        snippet: null,
        removed: true,
      };
    const last = lastOf(thread, person);
    return {
      key: thread.key,
      seq: seen.seq,
      version: versionOf(thread, person),
      activity: seen.activity,
      unread: seen.unread,
      waiting: seen.waiting,
      snippet: last && { id: last.id, text: last.text.slice(0, 120) },
    };
  }
  function tell(thread: Thread, person: string) {
    if (canRead(roomOf(thread.key), person))
      notify(person, { t: "row", row: rowOf(thread, person) });
  }
  /** A content change that these people see. */
  function changed(
    thread: Thread,
    who: readonly string[],
    m: Msg,
    how: { removed?: boolean; ts?: number },
  ) {
    cost.messageWrites++;
    for (const person of who) {
      const seen = thread.seen.get(person)!;
      const room = roomOf(thread.key);
      seen.version++;
      if (versions === "room") {
        roomVersions.set(`${room}|${person}`, roomCount(room, person) + 1);
        for (const other of byRoom.get(room) ?? []) {
          const theirs = other.seen.get(person)!;
          theirs.seq = nextSeq(person);
        }
      } else seen.seq = nextSeq(person);
      if (how.ts) {
        seen.activity = how.ts;
        if (m.author !== person) seen.unread = true;
      }
      seen.log.push({
        version: versionOf(thread, person),
        id: m.id,
        removed: !!how.removed,
      });
      tell(thread, person);
    }
    // One counter for the public changes of the thread, or one for each person with private rows.
    cost.versionWrites++;
  }
  function makeThread(room: string, thread: string, at = 0) {
    const key = keyOf(room, thread);
    const made: Thread = {
      key,
      messages: [],
      removed: false,
      seen: new Map(
        people.map((p) => [
          p,
          {
            version: 1,
            seq: nextSeq(p),
            activity: at,
            unread: false,
            waiting: false,
            log: [],
          },
        ]),
      ),
    };
    threads.set(key, made);
    byRoom.set(room, [...(byRoom.get(room) ?? []), made]);
    for (const p of people) {
      if (!roomCount(room, p)) roomVersions.set(`${room}|${p}`, 1);
      tell(made, p);
    }
    return key;
  }
  const server = {
    cost,
    threads: threads as ReadonlyMap<Key, Thread>,
    members: members as ReadonlyMap<string, ReadonlySet<string>>,
    onNotice(fn: typeof notify) {
      notify = fn;
    },
    makeThread,
    /** Messages from before the test starts: no version, seq or notice for each one. */
    seed(key: Key, messages: Omit<Msg, "id">[], state?: Partial<Seen>) {
      const thread = threads.get(key)!;
      for (const m of messages) thread.messages.push({ ...m, id: ++ids });
      for (const seen of thread.seen.values()) {
        seen.activity = messages.at(-1)?.ts ?? seen.activity;
        Object.assign(seen, state);
      }
    },
    change(change: Change, ts = 0): number | null {
      const thread = threads.get(change.key);
      if (!thread || thread.removed) return null;
      if (change.t === "post") {
        const m: Msg = {
          id: ++ids,
          ts,
          author: change.author,
          text: change.text,
          ...(change.to ? { private_to: change.to } : {}),
        };
        thread.messages.push(m);
        changed(thread, change.to ? [change.to] : people, m, {
          ts: ts || m.id,
        });
        return m.id;
      }
      const at = thread.messages.findIndex((m) => m.id === change.id);
      const old = thread.messages[at];
      if (!old) return null;
      const who = old.private_to ? [old.private_to] : people;
      if (change.t === "delete") {
        thread.messages.splice(at, 1);
        changed(thread, who, old, { removed: true });
      } else {
        const next =
          change.t === "edit"
            ? { ...old, text: change.text, edited: (old.edited ?? 0) + 1 }
            : { ...old, reactions: toggled(old.reactions, change.by) };
        thread.messages[at] = next;
        changed(thread, who, next, {});
      }
      return old.id;
    },
    /** The room changed, but no message did (a task, a file). Only a version for the room moves. */
    roomChange(room: string) {
      if (versions !== "room") return;
      for (const p of people) {
        roomVersions.set(`${room}|${p}`, roomCount(room, p) + 1);
        for (const t of byRoom.get(room) ?? []) t.seen.get(p)!.seq = nextSeq(p);
        const first = byRoom.get(room)?.[0];
        if (first) tell(first, p);
      }
    },
    /** A personal fact of one person: the row moves, the content does not. */
    mark(
      key: Key,
      person: string,
      facts: { unread?: boolean; waiting?: boolean },
    ) {
      const thread = threads.get(key);
      if (!thread || thread.removed) return;
      const seen = thread.seen.get(person)!;
      Object.assign(seen, facts);
      seen.seq = nextSeq(person);
      tell(thread, person);
    },
    removeThread(key: Key) {
      const thread = threads.get(key);
      if (!thread || thread.removed) return;
      thread.removed = true;
      thread.messages = [];
      for (const p of people) {
        thread.seen.get(p)!.seq = nextSeq(p);
        tell(thread, p);
      }
    },
    allow(room: string, person: string) {
      const set = members.get(room) ?? new Set<string>();
      members.set(room, set);
      if (set.has(person)) return;
      set.add(person);
      // The rows of the room are new for this person.
      for (const thread of byRoom.get(room) ?? [])
        thread.seen.get(person)!.seq = nextSeq(person);
      notify(person, { t: "access", room, allowed: true });
    },
    deny(room: string, person: string) {
      if (!members.get(room)?.delete(person)) return;
      notify(person, { t: "access", room, allowed: false });
    },
    /** The server forgets the removed threads: an old cursor cannot be answered any more. */
    compact() {
      for (const p of people) forgotten.set(p, seqs.get(p)!);
      for (const [key, thread] of threads)
        if (thread.removed) {
          threads.delete(key);
          byRoom.set(
            roomOf(key),
            byRoom.get(roomOf(key))!.filter((t) => t !== thread),
          );
        }
    },
    /** What this person can read now, for the final comparison. */
    truth(person: string) {
      const rows = new Map<Key, ListRow>();
      for (const thread of threads.values())
        if (canRead(roomOf(thread.key), person))
          rows.set(thread.key, rowOf(thread, person));
      const rooms = [...members]
        .filter(([, set]) => set.has(person))
        .map(([room]) => room);
      return { rows, rooms, seq: seqs.get(person)! };
    },
    messages: (key: Key, person: string) =>
      (threads.get(key)?.messages ?? []).filter((m) => visible(m, person)),
    versionFor: (key: Key, person: string) =>
      versionOf(threads.get(key)!, person),
    answer(person: string, call: Call): Answer<Msg> {
      if (call.t === "list") {
        const after = call.after;
        const reset =
          after > seqs.get(person)! ||
          (after > 0 && after < forgotten.get(person)!);
        const whole = new Set(call.whole);
        const found: { thread: Thread; seq: number }[] = [];
        const rooms: string[] = [];
        for (const [room, set] of members) {
          if (!set.has(person)) continue;
          rooms.push(room);
          if (reset) continue;
          for (const thread of byRoom.get(room) ?? []) {
            const { seq } = thread.seen.get(person)!;
            if (
              (seq > after || whole.has(room)) &&
              (call.before === null || seq < call.before)
            )
              found.push({ thread, seq });
          }
        }
        found.sort((a, b) => b.seq - a.seq);
        const page = found.slice(0, call.limit);
        cost.rowsRead += page.length + rooms.length;
        return {
          t: "list",
          rows: page.map(({ thread }) => rowOf(thread, person)),
          next: found.length > page.length ? page.at(-1)!.seq : null,
          head: seqs.get(person)!,
          rooms,
          reset,
        };
      }
      const room = roomOf(call.key);
      if (!canRead(room, person)) return { t: "fail", reason: "forbidden" };
      const thread = threads.get(call.key);
      if (!thread || thread.removed) return { t: "fail", reason: "gone" };
      const mine = server.messages(call.key, person);
      const version = versionOf(thread, person);
      if (call.t === "page") {
        const below = mine.filter((m) => m.id < call.before);
        const messages = below.slice(-call.limit);
        cost.rowsRead += messages.length + 1;
        return {
          t: "page",
          key: call.key,
          version,
          before: call.before,
          messages,
          more: below.length > messages.length,
        };
      }
      const since = call.since;
      const base = { t: "window" as const, key: call.key, version, since };
      const log = since
        ? thread.seen.get(person)!.log.filter((c) => c.version > since)
        : [];
      const touched = new Set(log.map((c) => c.id));
      const removed = new Set(log.filter((c) => c.removed).map((c) => c.id));
      if (
        (options.deltas ?? true) &&
        since > 0 &&
        since <= version &&
        !removed.size &&
        touched.size < call.limit
      ) {
        const changed = mine.filter((m) => touched.has(m.id));
        cost.rowsRead += changed.length + 1;
        return { ...base, kind: "delta", changed };
      }
      const messages = mine.slice(-call.limit);
      const first = messages[0]?.id ?? 0;
      const older = {
        changed: mine.filter((m) => m.id < first && touched.has(m.id)),
        removed: [...removed].filter((id) => id < first),
      };
      cost.rowsRead += messages.length + older.changed.length + 1;
      return {
        ...base,
        kind: "whole",
        messages,
        more: mine.length > messages.length,
        older: since > 0 && since <= version ? older : null,
      };
    },
  };
  return server;
}
export type Server = ReturnType<typeof createServer>;
function toggled(all: Msg["reactions"], by: string) {
  const now = all?.["+1"] ?? [];
  return {
    "+1": now.includes(by) ? now.filter((x) => x !== by) : [...now, by],
  };
}
