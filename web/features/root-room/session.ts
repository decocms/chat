import type { Epic, Room, RoomEvent } from "../../../shared/room";
import type { RoomCommand, CommandOutcome } from "../../../shared/commands";
import type { MessagesPage } from "../../../shared/schemas";
import type { RoomStateEvent } from "../../../shared/events";
import {
  createRoomConnection,
  type RoomConnectionOptions,
} from "../../app/roomConnection";
import { readThread, reduceRoom } from "../../app/roomStore";
import { isRoomMember, roomHasThread } from "../../../shared/call";
import { createCell, type Reading } from "../../lib/cell.svelte";
import { createEvent } from "../../lib/event";
import type { RoomCache } from "../room-cache/store";
import {
  checkKept,
  reduceState,
  resumeOf,
  type MessagesByIds,
} from "../../../shared/replica/sync";
import { classify, createOverlay } from "../optimistic";
import { roomOpened, roomRead, roomSynced } from "../rum/browser";
import { scheduled, scheduledKey } from "../schedule/store";
import {
  pruneTypers,
  sameTypers,
  shownTypers,
  typersAfter,
  TYPING_TTL_MS,
  type Typers,
  type TypersShown,
} from "./typers";

export type RootConnection = ReturnType<typeof createRoomConnection>;
export type RootRoomSnapshot = {
  roomId: string | null;
  room: Room | null;
  thread: string;
  /** "stalled": the room kept here does not have the thread you asked for, and the server did not answer in
   *  STALLED_MS. It is still asked: its state makes the room "live". */
  phase:
    | "idle"
    | "loading"
    | "stalled"
    | "cached"
    | "live"
    | "removed"
    | "unavailable";
  generation: number;
  snapshotGeneration: number;
  connection: RootConnection | null;
  typingNotes: ReadonlyMap<number, string>;
  /** A second page for a cursor can add rows inside the current window. */
  historyPage?: { thread: string; before: number; dataOnly: boolean };
  /** Who types in this room now (typingStart / typingEnd): view state, never reduced or saved. */
  typers: TypersShown;
};
export type RootRoomTransition = {
  event: RoomEvent;
  /** The cursor of a local HTTP request. Legacy socket events do not identify it. */
  historyBefore?: number;
  previous: Room | null;
  snapshot: RootRoomSnapshot;
};
/** Events that are only true now: a saved room never waits on them. */
const TRANSIENT = new Set<RoomEvent["t"]>([
  "typing",
  "typingStart",
  "typingEnd",
  "delta",
  "online",
  "threadActivity",
]);
/** How long a thread that the kept room does not have shows as opening before the page says that it could not open. */
const STALLED_MS = 10_000;
/** The room here does not have this thread. Only a state read after you asked for it says that the thread is gone: a
 *  saved room takes new messages while it is closed, not new threads (ws-me-dataflow `prefetch`). */
export const lacksThread = (room: Room, thread: string) =>
  !thread.startsWith("pre:") && !roomHasThread(room, thread);
export function createRootRoomSession(options: {
  url(
    roomId: string,
    thread: string,
    lastCloseCode: string,
    resume?: { since: number; at: number; eh?: string; rev: number },
    /** lite=1: the socket sends hello, not state, and the room comes from `room` over HTTP. */
    lite?: boolean,
  ): string;
  /** Temporary host thread adapter; callers can instead use selectThread. */
  thread?: () => string;
  acceptIdentity(account: string): boolean;
  cacheAllowed?: (room: Room) => boolean;
  /** Presentation fixes applied to every reduced room (your own DM's title in the app's language). */
  present?: (room: Room) => Room;
  onOpen(snapshot: RootRoomSnapshot): void;
  onTransition(transition: RootRoomTransition): void;
  onTerminal(snapshot: RootRoomSnapshot): void;
  connection?: (options: RoomConnectionOptions) => RootConnection;
  /** Rooms saved in IndexedDB (cache plan PR 3); without it, rooms live in memory only. */
  persist?: RoomCache;
  /** Messages by id over HTTP (messages.getMany), null when it failed. With it, a whole state does not drop the older
   *  messages that this device has of the thread on screen and of the unread ones: they are read again one time. */
  byIds?: (
    roomId: string,
    ids: readonly number[],
  ) => Promise<MessagesByIds | null>;
  /** The signed-in person before any state arrives (a reload): which account's saved rooms to read. */
  whenAccount?: (found: (email: string) => void) => () => void;
  schedule?: (fn: () => void, ms: number) => unknown;
  /** The page is seen (application/seen.ts pageSeen: the tab shows and its window has focus). Only then is the thread
   *  on screen read, as the room reads it (room.here `visible`, #1502). Without it, the page is always seen. */
  seen?: () => boolean;
  /** Calls back when `seen` changes. */
  listenSeen?: (callback: () => void) => () => void;
  /** The one read of the app (docs/architecture.md, "The state module"): the thread on screen of the open room is
   *  read, and the room up to `upto` (its newest message here, 0 when none is loaded yet). Only when the page is seen:
   *  on open, on a thread selected, on a message in it, and when the page is seen again. */
  onRead?: (roomId: string, thread: string, upto: number) => void;
  /** Scroll-back over HTTP (GET /messages, cache plan PR 1): "older" goes here instead of the socket; null = send it
   *  on the socket as before. */
  older?: (
    roomId: string,
    thread: string,
    before: number | undefined,
    signal: AbortSignal,
  ) => Promise<MessagesPage | null>;
  /** The room's snapshot over HTTP (GET /room, compressed; a WebSocket frame is not). With it, the socket opens light
   *  (lite=1) and answers hello; null = reconnect without lite, so the socket sends the state as before. */
  room?: (
    roomId: string,
    thread: string,
    resume?: { since: number; at: number; eh?: string; rev: number },
  ) => Promise<RoomStateEvent | null>;
}) {
  const blank = (generation: number): RootRoomSnapshot => ({
    roomId: null,
    room: null,
    thread: "main",
    phase: "idle",
    generation,
    snapshotGeneration: 0,
    connection: null,
    typingNotes: new Map(),
    typers: new Map(),
  });
  const state = createCell<RootRoomSnapshot>(blank(0));
  /** Each snapshot, in the command that made it: a listener that skips one loses a page of the past or a new state. */
  const published = createEvent<RootRoomSnapshot>();
  function publish(next: RootRoomSnapshot) {
    state.set(next);
    published.tell(next);
  }
  const change = (patch: Partial<RootRoomSnapshot>) =>
    publish({ ...read(), ...patch });
  const cache = new Map<string, Room>();
  // In request order, for this room generation. A timeout still permits a late answer.
  type HistoryRead = {
    thread: string;
    before?: number;
    controller: AbortController;
    deliveredIn?: number;
  };
  const historyReads = new Set<HistoryRead>();
  let active = true,
    generation = 0,
    account: string | null = null;
  /** The room kept here, not drawn because it does not have the thread you asked for (lacksThread): the read resumes
   *  from it. */
  let held: Room | null = null;
  const read = state.peek;
  const seen = () => options.seen?.() ?? true;
  /** The thread on screen is read: the state module's `read` (onRead). Nothing while the page is not seen. */
  function readShown() {
    const { roomId, room, thread } = read();
    if (!active || !roomId || thread.startsWith("pre:") || !seen()) return;
    options.onRead?.(
      roomId,
      thread,
      room?.messages.reduce((top, m) => Math.max(top, m.id), 0) ?? 0,
    );
  }
  // The page is seen again: what came in the thread on screen while it was hidden is read now (the room reads it too).
  const stopSeen = options.listenSeen?.(() => {
    if (!seen()) return;
    const { room, thread } = read();
    if (room) {
      const next = readThread(room, thread);
      if (next !== room) change({ room: next });
    }
    readShown();
  });
  // A thread you create (`epic` with its id) shows in the room at once and can be opened (optimistic/index.ts): its
  // pending epic is drawn over the server's copy until that copy has it, and goes if the create is refused. It is view
  // state only: never reduced, cached or saved. The create's answer (HTTP) and its epic (/realtime) come on different
  // channels, so the answer often came first and the app did not open the thread it just made.
  const drawn = new WeakSet<Epic>();
  const serverHas = (id: string) =>
    !!read().room?.epics.some((epic) => epic.id === id && !drawn.has(epic));
  const pendingEpics = createOverlay<Epic>({
    confirmed: (epic) => serverHas(epic.id),
    changed: () => {
      const room = read().room,
        next = draw(room);
      if (next !== room) change({ room: next });
    },
  });
  /** The creates not answered yet, by epic id: a command about that thread waits for its create. */
  const creating = new Map<string, Promise<unknown>>();
  const canonical = (room: Room | null) =>
    room?.epics.some((epic) => drawn.has(epic))
      ? { ...room, epics: room.epics.filter((epic) => !drawn.has(epic)) }
      : room;
  function draw(room: Room | null) {
    const base = canonical(room);
    const extra = base
      ? pendingEpics
          .peek()
          .filter((epic) => !base.epics.some((have) => have.id === epic.id))
      : [];
    return base && extra.length
      ? { ...base, epics: [...base.epics, ...extra] }
      : base;
  }
  const owns = (ticket: number, connection: RootConnection) =>
    active && ticket === generation && read().connection === connection;
  // The typers with their times, for the room of `ticket`. The snapshot gets only who types where (TypersShown), so a
  // typingStart that only moves a shown typer's time (every 3 s while they type) redraws nothing.
  let typing: { ticket: number; typers: Typers } = {
    ticket: -1,
    typers: new Map(),
  };
  function typersAt(ticket: number, next: (typers: Typers) => Typers) {
    typing = {
      ticket,
      typers: next(typing.ticket === ticket ? typing.typers : new Map()),
    };
    const before = read().typers,
      shown = shownTypers(typing.typers, Date.now());
    return sameTypers(shown, before) ? before : shown;
  }
  function pruneLater(ticket: number, connection: RootConnection) {
    // A typingStart that is not sent again leaves when its time is up, also with no other event to redraw the room.
    (options.schedule ?? setTimeout)(() => {
      if (!owns(ticket, connection)) return;
      const typers = typersAt(ticket, (all) => pruneTypers(all, Date.now()));
      if (typers !== read().typers) change({ typers });
    }, TYPING_TTL_MS + 50);
  }
  function leave() {
    const connection = read().connection;
    creating.clear();
    historyReads.clear();
    held = null;
    generation++;
    publish(blank(generation));
    // After the blank state: nothing is drawn over a room that is gone.
    if (pendingEpics.peek().length) pendingEpics.clear();
    connection?.dispose();
  }
  function terminal(
    ticket: number,
    connection: RootConnection,
    phase: "removed" | "unavailable",
  ) {
    if (!owns(ticket, connection)) return;
    const current = read();
    if (current.roomId) cache.delete(current.roomId);
    if (current.roomId && phase === "removed")
      options.persist?.drop(current.roomId);
    // Revoke public state before notifying consumers or disposing pending requests.
    historyReads.clear();
    held = null;
    generation++;
    const next = { ...blank(generation), roomId: current.roomId, phase };
    publish(next);
    connection.dispose();
    if (active && generation === next.generation && read() === next)
      options.onTerminal(next);
  }
  function receive(
    event: RoomEvent,
    roomId: string,
    ticket: number,
    connection: RootConnection,
    dataOnly = false,
    historyBefore?: number,
    /** A local change after the event's. */
    also: (room: Room) => Room = (room) => room,
  ) {
    if (!owns(ticket, connection)) return;
    const before = read(),
      previous = canonical(before.room);
    // Typing changes only the typers: no reduce, no saved copy, no transition (the room view redraws from the state).
    if (event.t === "typingStart" || event.t === "typingEnd") {
      if (!previous) return;
      const typers = typersAt(ticket, (all) =>
        typersAfter(all, event, Date.now()),
      );
      if (typers !== before.typers) publish({ ...before, typers });
      if (event.t === "typingStart") pruneLater(ticket, connection);
      return;
    }
    // Yours alone, and no part of the room's copy: kept in memory only (schedule/store.ts), never saved.
    if (event.t === "scheduled") {
      if (previous) scheduled.receive(scheduledKey(previous.me, roomId), event);
      return;
    }
    if (event.t === "epicsPatch" && previous) {
      const known = new Set([
        ...previous.epics.map((epic) => epic.id),
        ...event.changed.map((epic) => epic.id),
      ]);
      if (event.order.some((id) => !known.has(id))) {
        connection.resync();
        return;
      }
    }
    if (event.t === "state") {
      // Identity replacement can synchronously reset/dispose this session.
      if (options.acceptIdentity(event.me) || !owns(ticket, connection)) return;
      if (account !== null && account !== event.me) {
        cache.clear();
        options.persist?.clear();
      }
      account = event.me;
      scheduled.expire(scheduledKey(event.me, roomId));
    }
    const shown = options.thread?.() ?? before.thread;
    const value = (options.byIds ? reduceState : reduceRoom)(
        event.t === "state" ? (previous ?? held) : previous,
        event,
        roomId,
        shown,
      ),
      reduced = value && also(value);
    const presented =
      reduced && options.present ? options.present(reduced) : reduced;
    // The thread on screen is read when the page is seen: what arrives in it is not new to you (the Book reads it for
    // this tab too). A hidden tab reads nothing: the thread stays bold.
    const room =
      presented && (seen() ? readThread(presented, shown) : presented);
    if (!room) {
      if (event.t === "error")
        options.onTransition({ event, previous, snapshot: before });
      return;
    }
    // Membership is authority, not a presentation update. Do not publish a
    // nonmember snapshot or wait for a subsequent socket close to revoke it.
    if ((event.t === "state" || event.t === "members") && !isRoomMember(room)) {
      terminal(ticket, connection, "removed");
      return;
    }
    const notes = new Map(before.typingNotes);
    if (event.t === "state") notes.clear();
    else if (event.t === "delta") notes.delete(event.id);
    else if (event.t === "typing") {
      if (event.note) notes.set(event.id, event.note);
      else notes.delete(event.id);
    }
    const next: RootRoomSnapshot = {
      ...before,
      room: draw(room),
      historyPage:
        historyBefore !== undefined && event.t === "older"
          ? { thread: event.thread, before: historyBefore, dataOnly }
          : undefined,
      thread: shown,
      phase: event.t === "state" ? "live" : before.phase,
      snapshotGeneration:
        before.snapshotGeneration + (event.t === "state" ? 1 : 0),
      typingNotes: notes,
      // Only a new message ends its author's typing: the data flow sends `msg` again for an edit or a reaction.
      typers:
        event.t === "msg" && !previous?.messages.some((m) => m.id >= event.m.id)
          ? typersAt(ticket, (all) => typersAfter(all, event, Date.now()))
          : before.typers,
    };
    if (event.t === "state") {
      held = null;
      cache.delete(roomId);
      // Browser RUM: the first answer after a room drawn from the local replica, and how many messages it added.
      // Only the thread on screen: a saved room keeps a window of each thread, so other threads can gain old
      // messages that are not news.
      if (before.phase === "cached" && previous) {
        const newest = previous.messages.reduce(
          (m, x) => (x.thread === shown ? Math.max(m, x.id) : m),
          0,
        );
        roomSynced(
          roomId,
          room.messages.filter((x) => x.thread === shown && x.id > newest)
            .length,
        );
      } else roomSynced(roomId, null);
    }
    if (isRoomMember(room) && (options.cacheAllowed?.(room) ?? true)) {
      cache.set(roomId, room);
      // Durable changes only: typing, streaming deltas and presence are never written.
      if (account && !TRANSIENT.has(event.t))
        options.persist?.save(account, room);
    } else {
      cache.delete(roomId);
      options.persist?.drop(roomId);
    }
    // Cache plan PR 4: with IndexedDB, memory keeps only the open room; a switch reads the saved one. Without it
    // (a private window), memory keeps the 12 newest rooms, as before.
    if (options.persist)
      for (const id of cache.keys()) if (id !== roomId) cache.delete(id);
    while (cache.size > 12) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      cache.delete(oldest.value);
    }
    publish(next);
    pendingEpics.sync();
    if (event.t === "state" || (event.t === "msg" && event.m.thread === shown))
      readShown();
    if (!dataOnly && owns(ticket, connection))
      options.onTransition({
        event,
        previous,
        snapshot: read(),
        ...(historyBefore !== undefined ? { historyBefore } : {}),
      });
    if (event.t === "state") verifyKept(roomId, ticket, connection);
  }
  /** The messages that a whole state did not have and this device kept are read one time: an edit or a delete that this
   *  device missed applies. A read that failed waits for the next state. */
  function verifyKept(
    roomId: string,
    ticket: number,
    connection: RootConnection,
  ) {
    const asked = canonical(read().room);
    if (!owns(ticket, connection) || !options.byIds || !asked?.kept?.length)
      return;
    const answer = options.byIds(roomId, asked.kept).catch(() => null);
    void answer.then((found) => {
      if (!found || !owns(ticket, connection)) return;
      receive(
        { t: "ackRows", acks: found.acks },
        roomId,
        ticket,
        connection,
        false,
        undefined,
        (room) => checkKept(room, asked, found),
      );
      // One that changed here during the read.
      verifyKept(roomId, ticket, connection);
    });
  }
  function request(
    command: RoomCommand,
    timeout?: number,
  ): Promise<CommandOutcome> {
    const connection = read().connection,
      ticket = generation;
    if (!active || !connection)
      return Promise.resolve({ ok: false, error: "offline" });
    // A message (or a doc read) in a thread still being created goes after its create: the room refuses an unknown
    // thread. A refused create then refuses it too, and the outbox keeps the message as "Não enviada".
    const about =
      "thread" in command
        ? command.thread
        : "epic" in command && typeof command.epic === "string"
          ? command.epic
          : undefined;
    const before = about ? creating.get(about) : undefined;
    if (before)
      return before.then(() =>
        ticket === generation
          ? request(command, timeout)
          : { ok: false, error: "disconnected" },
      );
    const answer = connection
      .request(command, timeout)
      .then((outcome) =>
        owns(ticket, connection)
          ? outcome
          : { ok: false, error: "disconnected" },
      );
    const room = read().room;
    if (command.t !== "epic" || !command.id || !room || serverHas(command.id))
      return answer;
    const id = command.id,
      origin =
        command.from === undefined
          ? undefined
          : room.messages.find((m) => m.id === command.from),
      now = Date.now(),
      epic: Epic = {
        id,
        title: command.title,
        tasks: [],
        from_msg: command.from ?? null,
        owner: origin?.author.includes("@") ? origin.author : room.me,
        created: now,
        last: now,
      };
    drawn.add(epic);
    const child = pendingEpics.add(epic);
    const done = answer.then((outcome) => {
      if (creating.get(id) === done) creating.delete(id);
      child.settle(classify(outcome));
      // The thread was opened before the room knew it, so the room did not read it for this tab: tell it now.
      if (outcome.ok && owns(ticket, connection) && read().thread === id)
        connection.send({ t: "thread.open", thread: id });
      return outcome;
    });
    creating.set(id, done);
    return done;
  }
  return {
    state: state as Reading<RootRoomSnapshot>,
    published: { on: published.on },
    read,
    /** Eviction-only compatibility surface for existing Viewer/Apps access adapters. */
    cache: {
      delete: (id: string) => cache.delete(id),
      clear: () => cache.clear(),
    },
    /** The room on screen, or the one kept in memory, without opening it. */
    kept(roomId: string, who: string | null): Room | null {
      const open = read(),
        room = open.roomId === roomId ? open.room : cache.get(roomId);
      return room && who && room.me === who && isRoomMember(room) ? room : null;
    },
    /** Brings the room that is about to open from IndexedDB into memory, so its first draw is the room and not the
     *  loading state for one frame. `who`: the account that /api/me answered, null while it is not known (then nothing
     *  is read). It never waits for the network; `open` resumes from it as from any kept room. */
    async warm(roomId: string, who: string | null) {
      const persist = options.persist;
      const mine = () => active && (account === null || account === who);
      if (!mine() || !persist || !who || read().roomId === roomId) return;
      if (cache.has(roomId)) return;
      const saved = await persist.load(who, roomId).catch(() => null);
      if (!saved || !mine() || read().roomId === roomId) return;
      if (cache.has(roomId) || saved.me !== who || !isRoomMember(saved)) return;
      cache.set(roomId, options.present ? options.present(saved) : saved);
    },
    /** `confirm`: a thread that the kept room does not have waits for the server's state; false = the kept room draws
     *  at once (a thread that you did not ask for). */
    open(roomId: string, selected = "main", confirm = true) {
      if (!active) return;
      const intent = generation + 1;
      leave();
      if (!active || generation !== intent) return;
      const ticket = generation;
      const cached = cache.get(roomId);
      const kept =
        cached &&
        isRoomMember(cached) &&
        (account === null || cached.me === account)
          ? cached
          : null;
      const lacks = !!kept && lacksThread(kept, selected);
      const room = lacks && confirm ? null : kept;
      // Browser RUM (web/features/rum/): where this room's first messages come from.
      roomOpened(roomId, !!room);
      const thread = room && lacks ? "main" : selected;
      // A light socket (lite=1) sends hello; the state comes over HTTP with the params this socket was opened with.
      // Events after hello wait in `queue` until that state is applied: each one is newer than the read (the Book
      // sends hello first), and each kind is an upsert by id or a whole value, so applying it again is safe.
      // fallback: the next socket only opens without lite (a failed HTTP read); the one after tries lite again. It used
      // to stay off for the connection's life, and every reconnect of that tab got the whole room or a clock resume
      // over the socket (212 of 225 ws_state via=clock in a week came after another one; 29/11/2026).
      let lite = !!options.room,
        fallback = false,
        asked: {
          thread: string;
          resume?: { since: number; at: number; eh?: string; rev: number };
        } = { thread: "main" },
        hello = 0,
        queue: RoomEvent[] | null = null;
      const snapshot = (room: NonNullable<typeof options.room>) => {
        const mine = ++hello;
        queue = [];
        void room(roomId, asked.thread, asked.resume).then((state) => {
          if (!owns(ticket, connection) || mine !== hello) return;
          const waiting = queue ?? [];
          queue = null;
          // No room over HTTP: the same room again without lite, whose socket sends the state.
          if (!state) {
            lite = false;
            fallback = true;
            connection.resync();
            return;
          }
          receive(state, roomId, ticket, connection);
          for (const event of waiting)
            receive(event, roomId, ticket, connection);
        });
      };
      const connection = (options.connection ?? createRoomConnection)({
        url: (code) => {
          const current = options.thread?.() ?? read().thread;
          // The room this socket already has (a reconnect, or a cached room opened again) resumes from it, by the
          // change log (rev). A room kept without a rev (an old cache) opens whole: the Book resumes only from the log.
          const had = read().roomId === roomId ? (read().room ?? held) : null;
          asked = {
            thread: current.startsWith("pre:") ? "main" : current,
            resume: resumeOf(had),
          };
          lite = !!options.room && !fallback;
          fallback = false;
          return options.url(roomId, asked.thread, code, asked.resume, lite);
        },
        onEvent: (event) => {
          if (event.t === "hello") {
            if (lite && options.room && owns(ticket, connection))
              snapshot(options.room);
            return;
          }
          if (queue) queue.push(event);
          else receive(event, roomId, ticket, connection);
        },
        onRemoved: () => terminal(ticket, connection, "removed"),
        onUnavailable: () => terminal(ticket, connection, "unavailable"),
      });
      const next: RootRoomSnapshot = {
        ...blank(ticket),
        roomId,
        room,
        thread,
        phase: room ? "cached" : "loading",
        connection,
      };
      const schedule = options.schedule ?? setTimeout;
      const hold = (value: Room) => {
        held = value;
        schedule(() => {
          if (owns(ticket, connection) && !read().room)
            change({ phase: "stalled" });
        }, STALLED_MS);
      };
      if (kept && !room) hold(kept);
      publish(next);
      if (owns(ticket, connection)) options.onOpen(next);
      // The socket's open reads the thread it shows (src/book.ts, `t`): its news goes at once, as selectThread's, so
      // the list you go back to draws it read in its place on the first frame (Gimenes, df22340d msg 3922).
      if (owns(ticket, connection)) readShown();
      // Not in memory: the room saved in IndexedDB draws first and the socket resumes from it (cache plan PR 3).
      // The socket waits at most 300 ms for that read, then it starts anyway, and the saved room still draws if it is
      // here before the server's state. After a reload the account is not known yet: a saved room never draws for an
      // account that is not known.
      const persist = options.persist;
      const whenAccount = options.whenAccount;
      if (kept || !persist || (!account && !whenAccount)) {
        if (owns(ticket, connection)) connection.start();
        return;
      }
      let started = false;
      const start = () => {
        if (started || !owns(ticket, connection)) return;
        started = true;
        connection.start();
      };
      schedule(start, 300);
      let stopAccount: (() => void) | undefined;
      const who = account
        ? Promise.resolve(account)
        : new Promise<string | null>((resolve) => {
            stopAccount = whenAccount!(resolve);
          });
      let readAt = 0;
      void who
        .then((who) => {
          stopAccount?.();
          if (!who || !owns(ticket, connection) || read().room) return null;
          // Only a read that happens is timed (not the 300 ms timeout without an account).
          readAt = performance.now();
          return persist.load(who, roomId);
        })
        .then((saved) => {
          const usable = !!(
            saved &&
            owns(ticket, connection) &&
            !read().room &&
            isRoomMember(saved) &&
            (account === null || saved.me === account)
          );
          const drawn = usable && !(confirm && lacksThread(saved!, selected));
          if (usable && !drawn) hold(saved!);
          if (readAt) roomRead(roomId, performance.now() - readAt, drawn);
          if (drawn)
            change({
              room: options.present ? options.present(saved!) : saved,
              phase: "cached",
            });
          start();
        });
    },
    selectThread(thread: string) {
      if (!active) return;
      const before = read();
      change({
        thread,
        room:
          before.room &&
          (seen() ? readThread(before.room, thread) : before.room),
      });
      // The Book reads the thread for this tab, and what arrives in it while it shows.
      if (before.thread !== thread && !thread.startsWith("pre:")) {
        before.connection?.send({ t: "thread.open", thread });
        readShown();
      }
    },
    send(command: RoomCommand): boolean {
      if (!active) return false;
      const { connection, roomId } = read();
      if (command.t !== "older" || !options.older || !connection || !roomId)
        return connection?.send(command) ?? false;
      // The page comes back as the socket's events would (ackRows, then older), so nothing above changes.
      const ticket = generation;
      const operation: HistoryRead = {
        thread: command.thread,
        before: command.before,
        controller: new AbortController(),
      };
      historyReads.add(operation);
      void options
        .older(
          roomId,
          command.thread,
          command.before,
          operation.controller.signal,
        )
        .then((page) => {
          if (!owns(ticket, connection) || !historyReads.has(operation)) return;
          // The viewport sees only the thread. Only the first success for this cursor
          // should advance it. Later attempts can still bring new data.
          const snapshot = read().snapshotGeneration;
          const delivered = operation.deliveredIn === snapshot;
          if (!delivered && page && page.thread === operation.thread) {
            let earlier = true;
            for (const other of historyReads) {
              if (other === operation) {
                earlier = false;
                continue;
              }
              if (
                other.thread !== operation.thread ||
                other.before !== operation.before
              )
                continue;
              if (earlier) {
                historyReads.delete(other);
                other.controller.abort();
              } else other.deliveredIn = snapshot;
            }
          }
          historyReads.delete(operation);
          if (!page) {
            if (!delivered) connection.send(command);
            return;
          }
          let acks = page.acks;
          if (acks.length && read().room?.acks?.length) {
            // A previous page or the socket may already have a newer status.
            const key = (a: MessagesPage["acks"][number]) =>
              `${a.msg_id}|${a.agent ?? a.email}`;
            const seen = new Map(read().room?.acks?.map((a) => [key(a), a.ts]));
            acks = acks.filter((a) => (seen.get(key(a)) ?? -Infinity) <= a.ts);
          }
          if (acks.length)
            receive({ t: "ackRows", acks }, roomId, ticket, connection);
          receive(
            {
              t: "older",
              thread: page.thread,
              messages: page.messages,
              more: page.more,
            },
            roomId,
            ticket,
            connection,
            delivered,
            operation.before ?? 0,
          );
        });
      return true;
    },
    request,
    /** A definite HTTP membership refusal revokes only the captured live room. */
    denyMembership(
      roomId: string,
      deniedAccount: string,
      roomGeneration: number,
    ) {
      const before = read();
      if (
        !active ||
        before.roomId !== roomId ||
        before.room?.me !== deniedAccount ||
        before.generation !== roomGeneration ||
        !before.connection
      )
        return;
      terminal(roomGeneration, before.connection, "removed");
    },
    resync() {
      if (active) read().connection?.resync();
    },
    /** `present` again on the open room, with no event: what it reads outside the room changed (/api/me says the
     *  room is a group conversation, markGroup). Same room when nothing changes, so nothing redraws. */
    represent() {
      const room = read().room;
      if (!active || !room || !options.present) return;
      const next = options.present(room);
      if (next !== room) change({ room: next });
    },
    leave,
    resetAccount() {
      cache.clear();
      options.persist?.clear();
      account = null;
      leave();
    },
    dispose() {
      if (!active) return;
      active = false;
      stopSeen?.();
      leave();
      cache.clear();
      account = null;
    },
  };
}
