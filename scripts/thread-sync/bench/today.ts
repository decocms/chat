// A model of what the web app does today, from the code at 673174abd6. It is a model: no DOM, no parsing time.
//
// - Opening a room draws the room saved in IndexedDB, then reads room.get, resumed when it can
//   (web/features/root-room/session.ts open(); the room.get step is createHttpRoomConnection in
//   web/features/ws-me-dataflow/dataflow.ts). Memory keeps only the open room (session.ts, "Cache plan PR 4").
// - room.get answers the newest 60 messages of the open thread and the newest 5 of each other open thread, and the
//   threads of the room (src/book.ts roomWindow). A resume sends the open thread's 60, what changed after `rev`, and
//   only the changed threads; over 200 changed rows or 6 hours it sends everything (book.ts resumeOf).
// - Opening another thread of the same room draws what the room has. With fewer than 60 of its messages and older
//   ones on the server, the chat reads a page of 100 (web/features/chat-viewport/controller.ts ensureFilled, pull;
//   web/features/root-room/api.ts page).
// - A notice reads its messages by id, for the open room and for each saved room; a room that was never opened here
//   is skipped (dataflow.ts prefetch). A saved room keeps its newest 400 messages for 7 days
//   (shared/replica/storage.ts). A gap over 200 notices reads only the open room again (dataflow.ts resync).
// - A failed room.get waits 1 s, 2 s, 4 s… (dataflow.ts connection.resync). No request has a timeout.
// - The Inbox reads 10 threads at the start and again 2 s after a change that moves its rows
//   (web/features/application/inbox.ts INBOX_PAGE, THREADS_AGAIN_MS).
//
// In favour of today: the origins of roomWindow, the people, files and doc of the room, and /api/me are not counted.
// A page of older messages that fails is asked again with the same backoff (the app shows a notice and waits).
import { roomOf, type Key } from "../core/types";
import type { Msg } from "../sim/server";
import { ME, messageBytes, ROW_BYTES, sizeOf } from "./data";
import { storeMs } from "./net";
import type { Model, World } from "./run";

const ROOM_WINDOW = 60,
  OTHER_THREADS = 5,
  OLDER_PAGE = 100,
  SAVED = 400,
  RESUME_ROWS = 200,
  RESUME_AGE = 6 * 3600_000,
  SAVED_AGE = 7 * 86_400_000,
  ROOM_LOG = 200;
type Copy = {
  threads: Map<Key, Msg[]>;
  full: Set<Key>;
  rev: number;
  at: number;
};
export type TodayStore = {
  rooms: Map<string, { copy: Copy; bytes: number }>;
  /** The newest notice applied (localStorage). */
  seq: number;
};
export const emptyToday = (): TodayStore => ({ rooms: new Map(), seq: 0 });
const cloned = (copy: Copy): Copy => ({
  ...copy,
  threads: new Map([...copy.threads].map(([k, v]) => [k, [...v]])),
  full: new Set(copy.full),
});

export function createToday(world: World, store: TodayStore): Model {
  const { clock, net, server, account, log } = world;
  // Threads in state "done": the room window leaves them out.
  const done = new Set(account.threads.filter((t) => t.done).map((t) => t.key));
  const byRoom = new Map<string, Key[]>();
  for (const t of account.threads)
    byRoom.set(roomOf(t.key), [...(byRoom.get(roomOf(t.key)) ?? []), t.key]);
  let open: Key | null = null,
    room: string | null = null,
    copy: Copy | null = null,
    generation = 0,
    live = false,
    pulling = new Set<Key>(),
    filled = new Set<Key>(),
    chain: (() => void)[] = [],
    busy = false,
    inboxTimer = false;

  const shown = (key: Key) => copy?.threads.get(key) ?? [];
  function paint() {
    if (open)
      world.drawn(open, shown(open), copy ? copy.full.has(open) : false);
  }
  function merge(target: Copy, messages: readonly Msg[]) {
    for (const m of messages) {
      const key = world.threadOf(m.id);
      const list = target.threads.get(key) ?? [];
      const at = list.findIndex((x) => x.id === m.id);
      if (at >= 0) list[at] = m;
      else {
        list.push(m);
        if (list.length > 1 && list.at(-2)!.id > m.id)
          list.sort((a, b) => a.id - b.id);
      }
      target.threads.set(key, list);
    }
  }
  function drop(target: Copy, ids: readonly number[]) {
    for (const id of ids) {
      const list = target.threads.get(world.threadOf(id));
      const at = list?.findIndex((m) => m.id === id) ?? -1;
      if (at >= 0) list!.splice(at, 1);
    }
  }
  function save(name: string, source: Copy) {
    const all = [...source.threads].flatMap(([key, list]) =>
      list.map((m) => ({ key, m })),
    );
    all.sort((a, b) => a.m.id - b.m.id);
    const kept = all.slice(-SAVED);
    const threads = new Map<Key, Msg[]>();
    for (const { key, m } of kept)
      threads.set(key, [...(threads.get(key) ?? []), m]);
    const full = new Set(source.full);
    for (const { key } of all.slice(0, -SAVED)) full.delete(key);
    store.rooms.set(name, {
      copy: { ...source, threads, full },
      bytes:
        sizeOf(kept.map((x) => x.m)) +
        (byRoom.get(name)?.length ?? 0) * ROW_BYTES,
    });
  }
  /** src/book.ts roomWindow, or resumeOf over it. */
  function roomGet(
    name: string,
    thread: Key,
    from: { rev: number; at: number } | null,
  ) {
    const { rev, changes } = world.roomLog(name);
    const mine = server.messages(thread, ME).slice(-ROOM_WINDOW);
    const recent = from ? changes.filter((c) => c.rev > from.rev) : [];
    const ids = new Set(recent.map((c) => c.id));
    const resume =
      from && world.now() - from.at < RESUME_AGE && ids.size <= RESUME_ROWS
        ? ids
        : null;
    const total = server.messages(thread, ME).length;
    if (resume) {
      const messages = new Map(mine.map((m) => [m.id, m]));
      const gone: number[] = [];
      const threads = new Set<Key>();
      for (const id of resume) {
        const key = world.threadOf(id);
        threads.add(key);
        const m = server.messages(key, ME).find((x) => x.id === id);
        if (m) messages.set(id, m);
        else gone.push(id);
      }
      log.rows += messages.size + threads.size;
      return {
        bytes: 500 + sizeOf([...messages.values()]) + threads.size * ROW_BYTES,
        answer: {
          messages: [...messages.values()],
          gone,
          full: total <= ROOM_WINDOW ? [thread] : [],
          rev,
          whole: false,
        },
      };
    }
    const messages = [...mine];
    const full = total <= ROOM_WINDOW ? [thread] : [];
    let threads = 0;
    for (const key of byRoom.get(name) ?? []) {
      if (done.has(key) && key !== thread) continue;
      threads++;
      if (key === thread) continue;
      const all = server.messages(key, ME);
      messages.push(...all.slice(-OTHER_THREADS));
      if (all.length <= OTHER_THREADS) full.push(key);
    }
    log.rows += messages.length + threads;
    return {
      bytes: 500 + sizeOf(messages) + threads * ROW_BYTES,
      answer: { messages, gone: [] as number[], full, rev, whole: true },
    };
  }
  /** The open room's reads run one after the other. */
  function next() {
    if (busy) return;
    const step = chain.shift();
    if (!step) return;
    busy = true;
    step();
  }
  const enqueue = (step: () => void) => {
    chain.push(step);
    next();
  };
  function readRoom(ticket: number, tries = 0) {
    enqueue(() => {
      if (ticket !== generation || !room || !open)
        return ((busy = false), next());
      const name = room,
        thread = open,
        from = copy && { rev: copy.rev, at: copy.at };
      world.asked(thread);
      net.request(
        `room ${thread}`,
        () => roomGet(name, thread, from),
        (got, flow) => {
          world.landed(thread, flow, !!got, false);
          // What came for the other threads of the room counts as read ahead.
          if (got && flow.bytes)
            for (const m of got.messages) {
              const key = world.threadOf(m.id);
              log.window(key, messageBytes(m), key !== thread);
            }
          log.list(flow.moved - (got ? sizeOf(got.messages) : 0));
          if (ticket !== generation) return;
          busy = false;
          if (!got)
            clock.after(Math.min(30_000, 1000 * 2 ** tries), () => {
              if (ticket === generation) readRoom(ticket, tries + 1);
            });
          else {
            copy =
              got.whole || !copy
                ? { threads: new Map(), full: new Set(), rev: 0, at: 0 }
                : copy;
            merge(copy, got.messages);
            drop(copy, got.gone);
            for (const key of got.full) copy.full.add(key);
            copy.rev = got.rev;
            copy.at = world.now();
            live = true;
            save(name, copy);
            paint();
            fill();
          }
          next();
        },
      );
    });
  }
  function fill() {
    if (!open || !copy || !live) return;
    const key = open;
    if (
      shown(key).length >= ROOM_WINDOW ||
      copy.full.has(key) ||
      pulling.has(key) ||
      filled.has(key)
    )
      return;
    filled.add(key);
    pull(key, generation, 0);
  }
  function pull(key: Key, ticket: number, tries: number) {
    pulling.add(key);
    const before = shown(key)[0]?.id ?? Infinity;
    world.asked(key);
    net.request(
      `older ${key}`,
      () => {
        const below = server.messages(key, ME).filter((m) => m.id < before);
        const messages = below.slice(-OLDER_PAGE);
        log.rows += messages.length + 1;
        return {
          bytes: 200 + sizeOf(messages),
          answer: { messages, more: below.length > messages.length },
        };
      },
      (got, flow) => {
        world.landed(key, flow, !!got, false);
        log.window(key, flow.moved, false);
        if (ticket !== generation || !copy) return;
        if (!got)
          return clock.after(Math.min(30_000, 1000 * 2 ** tries), () => {
            if (ticket === generation && open === key)
              pull(key, ticket, tries + 1);
            else pulling.delete(key);
          });
        pulling.delete(key);
        merge(copy, got.messages);
        if (!got.more) copy.full.add(key);
        save(room!, copy);
        paint();
      },
    );
  }
  function byIds(
    name: string,
    ids: number[],
    done: (got: { messages: Msg[]; gone: number[] } | null) => void,
  ) {
    net.request(
      `ids ${ids.join()}`,
      () => {
        const messages = ids.flatMap((id) => {
          const m = server
            .messages(world.threadOf(id), ME)
            .find((x) => x.id === id);
          return m ? [m] : [];
        });
        log.rows += ids.length;
        const have = new Set(messages.map((m) => m.id));
        return {
          bytes: 200 + sizeOf(messages),
          answer: { messages, gone: ids.filter((id) => !have.has(id)) },
        };
      },
      (got, flow) => {
        for (const id of ids)
          log.window(
            world.threadOf(id),
            flow.moved / ids.length,
            world.threadOf(id) !== open,
          );
        done(got);
      },
    );
  }
  function readInbox() {
    net.request(
      "inbox",
      () => ((log.rows += 10), { bytes: 200 + 10 * ROW_BYTES, answer: true }),
      (_, flow) => log.list(flow.moved),
    );
  }
  const chains = new Map<string, (() => void)[]>();
  function prefetch(name: string, ids: number[]) {
    const queue = chains.get(name) ?? [];
    chains.set(name, queue);
    queue.push(() => {
      const end = () => {
        queue.shift();
        queue[0]?.();
      };
      const saved = store.rooms.get(name);
      if (!saved) return end();
      clock.after(storeMs(saved.bytes), () =>
        byIds(name, ids, (got) => {
          if (got && room !== name) {
            const copy = cloned(saved.copy);
            merge(copy, got.messages);
            drop(copy, got.gone);
            save(name, copy);
          }
          end();
        }),
      );
    });
    if (queue.length === 1) queue[0]!();
  }
  return {
    noticeBytes: 100,
    coming: () => false,
    start() {
      readInbox();
      const behind = world.seq() - store.seq;
      // The socket opens with since: up to 200 notices come again, else it says resync.
      if (store.seq && behind <= ROOM_LOG)
        for (const c of world.changesAfter(store.seq)) notice(c.id, c.key);
      store.seq = world.seq();
    },
    open(key) {
      const name = roomOf(key);
      open = key;
      if (name === room && copy) {
        paint();
        fill();
        return;
      }
      if (name === room) return;
      if (room && copy) save(room, copy);
      const ticket = ++generation;
      room = name;
      copy = null;
      live = false;
      busy = false;
      chain = [];
      pulling = new Set();
      filled = new Set();
      const saved = store.rooms.get(name);
      clock.after(saved ? storeMs(saved.bytes) : storeMs(0), () => {
        if (ticket !== generation) return;
        if (saved && world.now() - saved.copy.at < SAVED_AGE) {
          copy = cloned(saved.copy);
          paint();
        }
        readRoom(ticket);
      });
    },
    notice,
    storedBytes: () =>
      [...store.rooms.values()].reduce((n, r) => n + r.bytes, 0),
  };
  function notice(id: number, key: Key) {
    store.seq = world.seq();
    if (!inboxTimer) {
      inboxTimer = true;
      clock.after(2000, () => {
        inboxTimer = false;
        readInbox();
      });
    }
    const name = roomOf(key);
    if (name !== room) return prefetch(name, [id]);
    const ticket = generation;
    enqueue(() =>
      byIds(name, [id], (got) => {
        if (ticket !== generation) return;
        busy = false;
        if (!got) readRoom(ticket);
        else if (copy && live) {
          merge(copy, got.messages);
          drop(copy, got.gone);
          paint();
        }
        next();
      }),
    );
  }
}
