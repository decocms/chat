// "hoje": what the app of today does with the room that you open, over the three read methods.
//
// From the app: memory has only the open room; a switch reads the room saved in IndexedDB (at most 300 ms before the
// request goes) and draws it; the answer replaces it; a thread with fewer than 60 messages reads a page of 100; a
// saved room keeps 400 messages for 7 days, and is written one second after a change; a notice reads its messages by
// id, for the open room and for the saved ones; a failed read waits 1 s, 2 s, 4 s… up to 30 s.
// Not from the app: a saved room shows only after the server confirmed it (the same rule as in "novo"), because the
// data is real. The app shows it at once. What else is missing is in adapter/today-reads.ts.
import type { Message } from "../../../shared/room";
import { roomOf, type Key } from "../core/types";
import type { TodayAnswer, TodayCall } from "../adapter/today-reads";
import { WINDOW, type Ask, type Client, type Draw } from "./mode";
import { dbName, openDb } from "./store";

const KEEP = 400,
  KEEP_MS = 7 * 86_400_000,
  SAVE_MS = 1000,
  READ_MS = 300;
type Thread = { messages: Message[]; more: boolean; cursor?: string };
type Room = { threads: Map<Key, Thread>; at: number };

export async function createToday(options: {
  ask: Ask;
  draw: Draw;
  replica: string;
  confirmMs: number;
  /** Only the tests change it. */
  saveMs?: number;
}): Promise<Client> {
  const db = await openDb(dbName("hoje", options.replica), ["rooms"]);
  let open: Key | null = null,
    room: Room | null = null,
    generation = 0,
    since: number | null = null,
    closed = false,
    saving: { name: string; room: Room } | null = null,
    saveTimer: ReturnType<typeof setTimeout> | undefined,
    busy = 0,
    fails = 0,
    trouble: "offline" | "credential" | null = null,
    unavailable = false,
    checked = false;
  const filled = new Set<Key>();
  /** Room → when the server last said that you can read it. */
  const confirmed = new Map<string, number>();
  let confirmFrom = 0;

  const ask = async (call: TodayCall): Promise<TodayAnswer> => {
    busy++;
    try {
      return (await options.ask("/hoje", call)) as TodayAnswer;
    } catch {
      return { t: "fail", reason: "network" };
    } finally {
      busy--;
    }
  };
  const isConfirmed = (name: string) =>
    (confirmed.get(name) ?? -1) >= confirmFrom;
  function paint() {
    if (!open || closed) return;
    const blank = (
      status: "loading" | "offline" | "credential" | "unavailable",
    ) => options.draw({ key: open, status, messages: [], more: false });
    if (trouble === "credential") return blank("credential");
    if (unavailable) return blank("unavailable");
    const thread = room?.threads.get(open);
    if (!thread || !isConfirmed(roomOf(open)))
      return blank(trouble ?? "loading");
    options.draw({
      key: open,
      status: "ready",
      messages: thread.messages,
      more: thread.more,
    });
  }

  // ---- the saved rooms ----
  function read(name: string) {
    return new Promise<Room | null>((resolve) => {
      if (saving?.name === name) return resolve(saving.room);
      const request = db
        .transaction("rooms")
        .objectStore("rooms")
        .get(name) as IDBRequest<Room | undefined>;
      request.onsuccess = () => {
        const saved = request.result;
        resolve(saved && saved.at > Date.now() - KEEP_MS ? saved : null);
      };
      request.onerror = () => resolve(null);
    });
  }
  function write(change: (rooms: IDBObjectStore) => void) {
    try {
      const tx = db.transaction("rooms", "readwrite");
      busy++;
      tx.oncomplete = tx.onabort = () => void busy--;
      change(tx.objectStore("rooms"));
    } catch {
      // The database is closed: a copy is only a copy.
    }
  }
  function flush() {
    clearTimeout(saveTimer);
    const what = saving;
    saving = null;
    if (what) write((rooms) => rooms.put(cut(what.room), what.name));
  }
  function save(name: string, what: Room) {
    if (saving && saving.name !== name) flush();
    saving = { name, room: what };
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, options.saveMs ?? SAVE_MS);
  }
  function drop(name: string) {
    if (saving?.name === name) saving = null;
    confirmed.delete(name);
    write((rooms) => rooms.delete(name));
  }
  /** The newest 400 messages of the room. A thread that lost some has more on the server, at an unknown place. */
  function cut(what: Room): Room {
    const all = [...what.threads.values()].flatMap((t) =>
      t.messages.map((m) => m.id),
    );
    if (all.length <= KEEP) return what;
    const from = all.sort((a, b) => b - a)[KEEP - 1]!;
    return {
      ...what,
      threads: new Map(
        [...what.threads].map(([key, t]) => {
          const messages = t.messages.filter((m) => m.id >= from);
          return [
            key,
            messages.length === t.messages.length
              ? t
              : { messages, more: true },
          ];
        }),
      ),
    };
  }

  // ---- the network ----
  function failed(
    reason: "network" | "credential" | "forbidden",
    name: string,
    again: () => void,
  ) {
    if (reason === "forbidden") {
      drop(name);
      if (open && roomOf(open) === name) {
        room = null;
        unavailable = true;
      }
    } else if (reason === "credential") trouble = "credential";
    else {
      trouble = "offline";
      const ticket = generation;
      setTimeout(
        () => {
          if (ticket === generation && !closed) again();
        },
        Math.min(30_000, 1000 * 2 ** fails++),
      );
    }
    paint();
  }
  function merge(target: Thread, messages: readonly Message[]) {
    const byId = new Map(target.messages.map((m) => [m.id, m]));
    for (const m of messages) byId.set(m.id, m);
    target.messages = [...byId.values()].sort((a, b) => a.id - b.id);
  }
  async function readRoom(key: Key) {
    const ticket = generation,
      asked = performance.now();
    const got = await ask({ t: "room", key });
    if (ticket !== generation || closed) return;
    const name = roomOf(key);
    if (got.t === "fail")
      return failed(got.reason, name, () => void readRoom(key));
    if (got.t !== "room") return;
    fails = 0;
    trouble = null;
    confirmed.set(name, asked);
    const threads = new Map<Key, Thread>(room?.threads);
    for (const [k, part] of Object.entries(got.threads)) {
      const old = threads.get(k);
      const first = part.messages[0]?.id ?? 0;
      // The older messages stay when the new window touches them.
      if (
        old &&
        part.more &&
        old.messages.some((m) => m.id >= first) &&
        old.messages[0]!.id < first
      )
        threads.set(k, {
          ...old,
          messages: [
            ...old.messages.filter((m) => m.id < first),
            ...part.messages,
          ],
        });
      else threads.set(k, part);
    }
    room = { threads, at: Date.now() };
    save(name, room);
    paint();
    fill();
  }
  /** A thread that came with only its newest 5 messages. */
  function fill() {
    const thread = open && room?.threads.get(open);
    if (
      !open ||
      !thread ||
      thread.messages.length >= WINDOW ||
      !thread.more ||
      filled.has(open)
    )
      return;
    filled.add(open);
    void older(open);
  }
  async function older(key: Key) {
    const ticket = generation;
    const thread = room?.threads.get(key);
    if (!thread?.more) return;
    const got = await ask({
      t: "older",
      key,
      before: thread.messages[0]?.id ?? Number.MAX_SAFE_INTEGER,
      ...(thread.cursor ? { cursor: thread.cursor } : {}),
    });
    if (ticket !== generation || closed) return;
    if (got.t === "fail")
      return failed(got.reason, roomOf(key), () => void older(key));
    const now = room?.threads.get(key);
    if (got.t !== "older" || !now || !room) return;
    fails = 0;
    trouble = null;
    merge(now, got.messages);
    now.more = got.more;
    if (got.cursor) now.cursor = got.cursor;
    save(roomOf(key), room);
    paint();
  }
  /** Which rooms are still yours, and what changed. */
  async function changes() {
    const asked = performance.now();
    const first = since === null;
    const got = await ask({ t: "changes", since });
    if (closed) return;
    if (got.t === "fail") {
      if (got.reason === "credential") trouble = "credential";
      else if (got.reason === "network") trouble ??= "offline";
      checked = true;
      return paint();
    }
    if (got.t !== "changes") return;
    trouble = null;
    since = got.seq;
    if (got.reset) confirmFrom = asked;
    for (const name of got.rooms)
      confirmed.set(name, Math.max(asked, confirmed.get(name) ?? 0));
    checked = true;
    const names = await new Promise<string[]>((resolve) => {
      const request = db.transaction("rooms").objectStore("rooms").getAllKeys();
      request.onsuccess = () => resolve(request.result.map(String));
      request.onerror = () => resolve([]);
    });
    for (const name of names) if (!got.rooms.includes(name)) drop(name);
    if (open && !got.rooms.includes(roomOf(open))) {
      room = null;
      unavailable = true;
    }
    paint();
    if (got.reset && open && !first) return void readRoom(open);
    for (const { room: name, ids } of got.changed) await byIds(name, ids);
  }
  async function byIds(name: string, ids: number[]) {
    const mine = open !== null && roomOf(open) === name;
    const target = mine ? room : await read(name);
    // A room that was never opened here is not read ahead.
    if (!target) return;
    const got = await ask({ t: "ids", room: name, ids });
    if (got.t !== "ids" || closed) return;
    for (const m of got.messages) {
      const thread = target.threads.get(`${name}/${m.thread}`);
      if (thread) merge(thread, [m]);
    }
    for (const thread of target.threads.values())
      thread.messages = thread.messages.filter(
        (m) => !got.missing.includes(m.id),
      );
    save(name, target);
    if (target === room) paint();
  }
  void changes();

  return {
    open(key) {
      if (key === open) return;
      const same =
        open !== null && roomOf(open) === roomOf(key) && room !== null;
      open = key;
      const name = roomOf(key);
      const late =
        performance.now() - (confirmed.get(name) ?? -Infinity) >
        options.confirmMs;
      if (late) confirmed.delete(name);
      if (same) {
        if (late) void changes();
        paint();
        return fill();
      }
      generation++;
      room = null;
      unavailable = false;
      fails = 0;
      filled.clear();
      paint();
      const ticket = generation;
      let gone = false;
      const go = () => {
        if (gone || ticket !== generation || closed) return;
        gone = true;
        void readRoom(key);
      };
      const timer = setTimeout(go, READ_MS);
      busy++;
      void read(name).then((saved) => {
        busy--;
        clearTimeout(timer);
        if (ticket !== generation || closed) return;
        // The network can be first.
        if (saved && !room && !unavailable) {
          room = saved;
          paint();
        }
        go();
      });
    },
    older: () => void (open && older(open)),
    resume() {
      confirmFrom = performance.now();
      trouble = null;
      paint();
      void changes();
    },
    poll: () => void (busy || changes()),
    idle: () => !busy && !saving,
    ready: () => checked,
    close() {
      flush();
      closed = true;
      generation++;
      db.close();
    },
  };
}
