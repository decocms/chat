import { expect, setSystemTime, test } from "bun:test";
import { createMessagesApi } from "../web/features/root-room/api";
import { createChatViewport } from "../web/features/chat-viewport/controller";
import { manualClock, deferred, settle } from "./home-fixtures";
import type { MessagesPage } from "../shared/schemas";
import type { Room, RoomEvent } from "../shared/room";
import type { CommandOutcome } from "../shared/commands";
import {
  createRootRoomSession,
  type RootConnection,
  type RootRoomTransition,
  type RootRoomSnapshot,
} from "../web/features/root-room/session";
import type { RoomConnectionOptions } from "../web/app/roomConnection";
import {
  pruneTypers,
  shownTypers,
  typersAfter,
  typingIn,
  TYPING_QUIET_MS,
  TYPING_TTL_MS,
} from "../web/features/root-room/typers";

const room = (id = "aaaaaa", me = "a@test"): Room => ({
  id,
  me,
  book: { title: id, owner: me },
  members: [me],
  messages: [],
  epics: [],
  typing: {},
  online: [],
  suggestions: [],
});
function snapshot(value: Room): RoomEvent {
  const { id: _id, typing: _typing, ...data } = value;
  return { t: "state", ...data };
}
function harness(
  acceptIdentity: (account: string) => boolean = () => false,
  cacheAllowed: (room: Room) => boolean = () => true,
  older?: Parameters<typeof createRootRoomSession>[0]["older"],
  roomRead?: Parameters<typeof createRootRoomSession>[0]["room"],
  schedule?: (fn: () => void, ms: number) => unknown,
) {
  const sockets: {
    callbacks: RoomConnectionOptions;
    connection: RootConnection;
    disposed: number;
    started: number;
    resyncs: number;
    commands: unknown[];
  }[] = [];
  const transitions: RootRoomTransition[] = [],
    opens: RootRoomSnapshot[] = [],
    terminals: RootRoomSnapshot[] = [];
  let outcome: Promise<CommandOutcome> = Promise.resolve({ ok: true });
  const owner = createRootRoomSession({
    url: (id, thread, code, resume, lite) =>
      `${id}/${thread}/${code}${resume ? `/since=${resume.since}` : ""}${lite ? "/lite" : ""}`,
    acceptIdentity,
    cacheAllowed,
    ...(older ? { older } : {}),
    ...(roomRead ? { room: roomRead } : {}),
    ...(schedule ? { schedule } : {}),
    onOpen: (value) => opens.push(value),
    onTransition: (value) => transitions.push(value),
    onTerminal: (value) => terminals.push(value),
    connection: (callbacks) => {
      const record: {
        disposed: number;
        started: number;
        resyncs: number;
        commands: unknown[];
      } = { disposed: 0, started: 0, resyncs: 0, commands: [] };
      const connection: RootConnection = {
        start() {
          record.started++;
        },
        dispose() {
          record.disposed++;
        },
        resync() {
          record.resyncs++;
        },
        send(command) {
          record.commands.push(command);
          return true;
        },
        request(command) {
          record.commands.push(command);
          return outcome;
        },
      };
      sockets.push({
        callbacks,
        connection,
        commands: record.commands,
        get disposed() {
          return record.disposed;
        },
        get started() {
          return record.started;
        },
        get resyncs() {
          return record.resyncs;
        },
      });
      return connection;
    },
  });
  return {
    owner,
    sockets,
    transitions,
    opens,
    terminals,
    outcome(value: Promise<CommandOutcome>) {
      outcome = value;
    },
  };
}
test("scroll-back goes over HTTP and lands as the socket's events; a failed read falls back to the socket (cache plan, PR 1)", async () => {
  const asked: unknown[] = [];
  let answer: Awaited<ReturnType<NonNullable<Parameters<typeof harness>[2]>>> =
    {
      thread: "main",
      messages: [
        { id: 3, author: "b@test", text: "old one", ts: 1, thread: "main" },
      ],
      acks: [
        { msg_id: 3, email: "a@test", who: "a@test", status: "done", ts: 2 },
      ],
      more: true,
    };
  const h = harness(
    () => false,
    () => true,
    async (roomId, thread, before) => {
      asked.push({ roomId, thread, before });
      return answer;
    },
  );
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  expect(h.owner.send({ t: "older", thread: "main", before: 9 })).toBe(true);
  await Promise.resolve();
  await Promise.resolve();
  expect(asked).toEqual([{ roomId: "aaaaaa", thread: "main", before: 9 }]);
  expect(socket.commands).toEqual([]);
  expect(h.transitions.map((t) => t.event.t).slice(-2)).toEqual([
    "ackRows",
    "older",
  ]);
  expect(h.owner.read().room?.messages.map((m) => m.id)).toEqual([3]);
  // Other commands still use the socket.
  h.owner.send({ t: "call.leave" });
  expect(socket.commands).toEqual([{ t: "call.leave" }]);
  answer = null;
  h.owner.send({ t: "older", thread: "main", before: 3 });
  await Promise.resolve();
  await Promise.resolve();
  expect(socket.commands.at(-1)).toEqual({
    t: "older",
    thread: "main",
    before: 3,
  });
  h.owner.dispose();
});
const olderPage = (id: number): MessagesPage => ({
  thread: "main",
  messages: [{ id, author: "a@test", thread: "main", text: "older", ts: id }],
  more: true,
  acks: [],
});
function pendingHistory() {
  const requests: {
    before?: number;
    signal: AbortSignal;
    result: ReturnType<typeof deferred<MessagesPage | null>>;
  }[] = [];
  const h = harness(undefined, undefined, (_room, _thread, before, signal) => {
    const result = deferred<MessagesPage | null>();
    requests.push({ before, signal, result });
    return result.promise;
  });
  h.owner.open("aaaaaa");
  h.sockets[0]!.callbacks.onEvent(
    snapshot({ ...room(), messages: olderPage(42).messages }),
  );
  return { ...h, requests };
}
const ack = (ts: number) => ({
  msg_id: 20,
  email: "a@test",
  who: "a@test",
  status: ts === 1 ? "doing" : "done",
  ts,
});
for (const order of [
  "retry first",
  "original first",
  "stale retry",
  "failed retry",
  "socket recovered first",
]) {
  test(`a late HTTP page cannot release the next cursor: ${order}`, async () => {
    const { owner, requests, sockets, transitions } = pendingHistory();
    const { clock, advance } = manualClock();
    const view = createChatViewport({
      current: () => true,
      send: owner.send,
      selectThread() {},
      render() {},
      notice() {},
      schedule: clock.schedule,
      cancel: clock.cancel,
    });
    const sync = () => view.sync(owner.read().room!, "main", 1, true);
    const deliver = async () => {
      await settle();
      sync();
      for (const { event, historyBefore } of transitions.splice(0))
        if (event.t === "older") view.older(event, historyBefore);
    };
    sync();
    view.ensureFilled();
    advance(10_000);
    view.loadOlder();
    expect(requests.map((r) => r.before)).toEqual([42, 42]);
    const [a, b] = requests;
    expect(a!.signal.aborted).toBe(false);
    const socketFirst = order === "socket recovered first";
    const retryFirst = order === "retry first" || socketFirst;
    const first = retryFirst ? b! : a!;
    const second = retryFirst ? a! : b!;
    if (socketFirst) {
      first.result.resolve(null);
      await deliver();
      expect(sockets[0]!.commands.splice(0)).toEqual([
        { t: "older", thread: "main", before: 42 },
      ]);
      sockets[0]!.callbacks.onEvent({ t: "ackRows", acks: [ack(2)] });
      sockets[0]!.callbacks.onEvent({
        t: "older",
        thread: "main",
        messages: olderPage(20).messages,
        more: true,
      });
    } else
      first.result.resolve({
        ...olderPage(20),
        acks: [ack(order === "original first" ? 1 : 2)],
      });
    await deliver();
    view.loadOlder();
    expect(requests.map((r) => r.before)).toEqual([42, 42, 20]);
    // The late result may carry another message and a newer receipt.
    second.result.resolve(
      order === "failed retry"
        ? null
        : { ...olderPage(21), acks: [ack(order === "original first" ? 2 : 1)] },
    );
    await deliver();
    view.loadOlder();
    expect(requests.map((r) => r.before)).toEqual([42, 42, 20]);
    if (order === "original first" || socketFirst)
      expect(owner.read().historyPage).toEqual({
        thread: "main",
        before: 42,
        dataOnly: !socketFirst,
      });
    expect(a!.signal.aborted).toBe(retryFirst && !socketFirst);
    expect(b!.signal.aborted).toBe(false);
    expect(requests[2]!.signal.aborted).toBe(false);
    requests[2]!.result.resolve(olderPage(5));
    await deliver();
    expect(owner.read().room?.messages.map((m) => m.id)).toEqual(
      (retryFirst && !socketFirst) || order === "failed retry"
        ? [5, 20, 42]
        : [5, 20, 21, 42],
    );
    expect(owner.read().room?.acks).toEqual([ack(2)]);
    expect(sockets[0]!.commands).toEqual([]);
    view.dispose();
    owner.dispose();
  });
}
test("a late duplicate does not consume a new attempt at the same cursor", async () => {
  const { owner, requests, transitions } = pendingHistory();
  const send = () => owner.send({ t: "older", thread: "main", before: 42 });
  send();
  send();
  requests[0]!.result.resolve({ ...olderPage(42), messages: [] });
  await settle();
  send();
  requests[1]!.result.resolve({ ...olderPage(42), messages: [] });
  await settle();
  requests[2]!.result.resolve(olderPage(20));
  await settle();
  expect(
    transitions.flatMap(({ event }) =>
      event.t === "older" ? [event.messages.length] : [],
    ),
  ).toEqual([0, 1]);
  owner.dispose();
});
test("success leaves other cursors, threads and generations alone", async () => {
  const { owner, requests, sockets } = pendingHistory();
  const older = { t: "older", thread: "main", before: 42 } as const;
  owner.send(older);
  owner.open("aaaaaa");
  sockets[1]!.callbacks.onEvent(snapshot(room()));
  owner.send({ ...older, before: 44 });
  owner.send({ ...older, thread: "other" });
  owner.send(older);
  requests[3]!.result.resolve(olderPage(20));
  await settle();
  expect(requests.map((r) => r.signal.aborted)).toEqual([
    false,
    false,
    false,
    false,
  ]);
  requests[0]!.result.resolve(olderPage(19));
  await settle();
  expect(owner.read().room?.messages.map((m) => m.id)).toEqual([20]);
  owner.dispose();
});
test("a failed retry preserves the first HTTP page and the socket fallback", async () => {
  const { owner, requests, sockets } = pendingHistory();
  const command = { t: "older", thread: "main", before: 42 } as const;
  owner.send(command);
  owner.send(command);
  requests[1]!.result.resolve(null);
  await settle();
  expect(sockets[0]!.commands).toEqual([command]);
  requests[0]!.result.resolve(olderPage(20));
  await settle();
  expect(owner.read().room?.messages.map((m) => m.id)).toEqual([20, 42]);
  owner.dispose();
});
test("an aborted HTTP page does not retry over the socket", async () => {
  let reads = 0,
    aborted = false;
  const api = createMessagesApi(async (_input, init) => {
    if (++reads === 1)
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    return Response.json(olderPage(20));
  });
  const h = harness(undefined, undefined, (id, thread, before, signal) =>
    api.page(id, { thread, before }, signal),
  );
  h.owner.open("aaaaaa");
  h.sockets[0]!.callbacks.onEvent(snapshot(room()));
  for (let i = 0; i < 2; i++)
    h.owner.send({ t: "older", thread: "main", before: 42 });
  await settle();
  await settle();
  expect(aborted).toBe(true);
  expect(h.sockets[0]!.commands).toEqual([]);
  expect(h.owner.read().room?.messages.map((m) => m.id)).toEqual([20]);
  h.owner.dispose();
});
test("a page can finish across the cached room's promotion to live", async () => {
  const { owner, requests, sockets } = pendingHistory();
  owner.open("aaaaaa");
  expect(owner.read().phase).toBe("cached");
  owner.send({ t: "older", thread: "main", before: 42 });
  sockets[1]!.callbacks.onEvent(
    snapshot({ ...room(), messages: olderPage(42).messages }),
  );
  requests[0]!.result.resolve(olderPage(20));
  await settle();
  expect(owner.read().phase).toBe("live");
  expect(owner.read().room?.messages.map((m) => m.id)).toEqual([20, 42]);
  owner.dispose();
});
type StateEvent = Extract<RoomEvent, { t: "state" }>;
const flush = async () => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
test("a light socket reads the room over HTTP on hello; events that come before it are applied after it", async () => {
  const asked: unknown[] = [];
  const answers: ((state: StateEvent | null) => void)[] = [];
  const h = harness(
    () => false,
    () => true,
    undefined,
    (roomId, thread, resume) => {
      asked.push({ roomId, thread, resume });
      return new Promise((resolve) => answers.push(resolve));
    },
  );
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  expect(socket.callbacks.url("")).toBe("aaaaaa/main//lite");
  socket.callbacks.onEvent({ t: "hello", at: 1 });
  expect(asked).toEqual([
    { roomId: "aaaaaa", thread: "main", resume: undefined },
  ]);
  const message = (id: number, text: string) => ({
    id,
    author: "b@test",
    text,
    ts: id,
    thread: "main",
  });
  // Live events while the read is on its way: they wait, nothing is drawn yet.
  socket.callbacks.onEvent({ t: "msg", m: message(5, "in the state too") });
  socket.callbacks.onEvent({ t: "msg", m: message(7, "after the state") });
  socket.callbacks.onEvent({ t: "msgEdit", id: 5, text: "edited", edited: 9 });
  socket.callbacks.onEvent({ t: "online", online: ["a@test", "b@test"] });
  expect(h.owner.read().room).toBeNull();
  expect(h.owner.read().phase).toBe("loading");
  expect(h.transitions).toHaveLength(0);
  answers[0]!({
    ...(snapshot({
      ...room(),
      messages: [message(5, "in the state too")],
    }) as StateEvent),
    at: 100,
    eh: "h1",
    rev: 3,
  });
  await flush();
  const live = h.owner.read();
  expect(live.phase).toBe("live");
  expect(h.transitions.map((t) => t.event.t)).toEqual([
    "state",
    "msg",
    "msg",
    "msgEdit",
    "online",
  ]);
  expect(live.room?.messages.map((m) => [m.id, m.text])).toEqual([
    [5, "edited"],
    [7, "after the state"],
  ]);
  expect(live.room?.online).toEqual(["a@test", "b@test"]);
  // After the state, events apply at once.
  socket.callbacks.onEvent({ t: "msg", m: message(8, "live") });
  expect(h.owner.read().room?.messages.at(-1)?.id).toBe(8);
  // A reconnect resumes over HTTP with the params this socket was opened with; an answer of an older hello is dropped.
  expect(socket.callbacks.url("1006")).toBe("aaaaaa/main/1006/since=8/lite");
  socket.callbacks.onEvent({ t: "hello", at: 2 });
  socket.callbacks.onEvent({ t: "hello", at: 3 });
  expect(asked.at(-1)).toEqual({
    roomId: "aaaaaa",
    thread: "main",
    resume: { since: 8, at: 100, eh: "h1", rev: 3 },
  });
  answers[1]!(snapshot(room()) as StateEvent);
  await flush();
  expect(h.transitions).toHaveLength(6);
  h.owner.dispose();
});
test("a failed HTTP read of the room reconnects without lite, and that socket's state applies as before", async () => {
  let reads = 0;
  const h = harness(
    () => false,
    () => true,
    undefined,
    async () => {
      reads++;
      return null;
    },
  );
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent({ t: "hello", at: 1 });
  socket.callbacks.onEvent({ t: "online", online: ["a@test"] });
  await flush();
  expect(reads).toBe(1);
  expect(socket.resyncs).toBe(1);
  expect(socket.callbacks.url("1000")).toBe("aaaaaa/main/1000");
  // A stray hello does not read again; the socket's state is the room.
  socket.callbacks.onEvent({ t: "hello", at: 2 });
  await flush();
  expect(reads).toBe(1);
  socket.callbacks.onEvent(snapshot(room()));
  expect(h.owner.read().phase).toBe("live");
  expect(h.transitions.map((t) => t.event.t)).toEqual(["state"]);
  // Only that one socket goes without lite: the next reconnect is light again and reads over HTTP on its hello.
  expect(socket.callbacks.url("1006")).toBe("aaaaaa/main/1006/lite");
  socket.callbacks.onEvent({ t: "hello", at: 3 });
  await flush();
  expect(reads).toBe(2);
  h.owner.dispose();
});
test("cache first paint is distinct from authoritative reconnect state and cannot mark reads", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const first = h.sockets[0]!;
  first.callbacks.onEvent(snapshot({ ...room(), filesAll: true, filesN: 18 }));
  expect(h.owner.read().phase).toBe("live");
  expect(h.owner.read().snapshotGeneration).toBe(1);
  h.owner.leave();
  h.owner.open("aaaaaa");
  expect(h.owner.read().phase).toBe("cached");
  expect(h.owner.read().snapshotGeneration).toBe(0);
  h.sockets[1]!.callbacks.onEvent(
    snapshot({ ...room(), filesAll: false, filesN: 18, files: [] }),
  );
  const transition = h.transitions.at(-1)!;
  expect(transition.previous?.filesAll).toBe(true);
  expect(transition.snapshot.room?.filesAll).toBe(false);
  expect(transition.snapshot.snapshotGeneration).toBe(1);
  h.owner.dispose();
});
test("departed room callbacks, terminal failures and pending command outcomes cannot own a replacement", async () => {
  const h = harness();
  let resolve!: (result: CommandOutcome) => void;
  h.outcome(
    new Promise((done) => {
      resolve = done;
    }),
  );
  h.owner.open("aaaaaa");
  const old = h.sockets[0]!;
  old.callbacks.onEvent(snapshot(room()));
  const request = h.owner.request({ t: "title", title: "old" });
  h.owner.open("bbbbbb");
  old.callbacks.onEvent(snapshot(room()));
  old.callbacks.onRemoved();
  old.callbacks.onUnavailable();
  resolve({ ok: true });
  expect(await request).toEqual({ ok: false, error: "disconnected" });
  expect(h.owner.read().roomId).toBe("bbbbbb");
  expect(h.terminals).toHaveLength(0);
  expect(h.transitions).toHaveLength(1);
  h.owner.dispose();
});
test("access loss clears preview authority and cache before notification and is idempotent", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  socket.callbacks.onRemoved();
  socket.callbacks.onRemoved();
  expect(h.owner.read().room).toBeNull();
  expect(h.owner.read().connection).toBeNull();
  expect(h.terminals).toHaveLength(1);
  expect(h.terminals[0]!.phase).toBe("removed");
  h.owner.open("aaaaaa");
  expect(h.owner.read().phase).toBe("loading");
  h.owner.dispose();
});
test("unknown epic patch requests resync without applying or publishing fabricated state", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  const before = h.owner.read();
  socket.callbacks.onEvent({
    t: "epicsPatch",
    order: ["missing"],
    changed: [],
  });
  expect(socket.resyncs).toBe(1);
  expect(h.owner.read()).toBe(before);
  expect(h.transitions).toHaveLength(1);
  h.owner.dispose();
});
test("typing notes are transient and a fresh state owns a new partial snapshot generation", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  socket.callbacks.onEvent({
    t: "typing",
    id: 2,
    mode: "fast",
    note: "working",
  });
  expect(h.owner.read().typingNotes.get(2)).toBe("working");
  socket.callbacks.onEvent(snapshot(room()));
  expect(h.owner.read().typingNotes.size).toBe(0);
  expect(h.owner.read().snapshotGeneration).toBe(2);
  h.owner.dispose();
});
test("synchronous identity replacement prevents a foreign state from entering caches or transitions", () => {
  let reset = () => {};
  const h = harness((email) => {
    if (email === "b@test") {
      reset();
      return true;
    }
    return false;
  });
  reset = () => h.owner.resetAccount();
  h.owner.open("aaaaaa");
  h.sockets[0]!.callbacks.onEvent(snapshot(room()));
  h.sockets[0]!.callbacks.onEvent(snapshot(room("aaaaaa", "b@test")));
  expect(h.owner.read().room).toBeNull();
  expect(h.transitions).toHaveLength(1);
  h.owner.open("aaaaaa");
  expect(h.owner.read().phase).toBe("loading");
  h.owner.dispose();
});
test("cache retains newest twelve room snapshots, evicts nonmember metadata, and respects selected thread URLs", () => {
  const h = harness();
  for (let index = 0; index < 13; index++) {
    const id = `room${index}`;
    h.owner.open(id);
    h.sockets[index]!.callbacks.onEvent(snapshot(room(id)));
  }
  h.owner.open("room0");
  expect(h.owner.read().phase).toBe("loading");
  h.owner.open("room12");
  expect(h.owner.read().phase).toBe("cached");
  h.owner.selectThread("pre:0");
  expect(h.sockets.at(-1)!.callbacks.url("1006")).toBe("room12/main/1006");
  h.sockets
    .at(-1)!
    .callbacks.onEvent(snapshot({ ...room("room12"), members: [] }));
  h.owner.leave();
  h.owner.open("room12");
  expect(h.owner.read().phase).toBe("loading");
  h.owner.dispose();
});
test("reentrant navigation during leave publication wins without starting an abandoned connection", () => {
  const h = harness();
  let armed = false;
  const stop = h.owner.state.subscribe((value) => {
    if (armed && value.phase === "idle") {
      armed = false;
      h.owner.open("bbbbbb");
    }
  });
  armed = true;
  h.owner.open("aaaaaa");
  expect(h.owner.read().roomId).toBe("bbbbbb");
  expect(h.sockets).toHaveLength(1);
  expect(h.sockets[0]!.started).toBe(1);
  stop();
  h.owner.dispose();
});
test("canonical nonmember state and members frames revoke active authority before any private publication", async () => {
  for (const firstState of [false, true]) {
    const h = harness();
    h.owner.open("aaaaaa");
    const socket = h.sockets[0]!;
    if (!firstState) socket.callbacks.onEvent(snapshot(room()));
    const published: RootRoomSnapshot[] = [];
    const stop = h.owner.state.subscribe((value) => published.push(value));
    const before = h.transitions.length;
    socket.callbacks.onEvent(
      firstState
        ? snapshot({
            ...room(),
            book: { title: "must not publish", owner: "a@test" },
            members: [],
          })
        : { t: "members", members: [], pending: [] },
    );
    expect(h.owner.read().phase).toBe("removed");
    expect(h.owner.read().room).toBeNull();
    expect(h.owner.read().connection).toBeNull();
    expect(
      published.some(
        (value) => value.room && !value.room.members.includes(value.room.me),
      ),
    ).toBe(false);
    expect(h.transitions).toHaveLength(before);
    expect(h.terminals).toHaveLength(1);
    expect(socket.disposed).toBe(1);
    expect(h.owner.send({ t: "title", title: "forbidden" })).toBe(false);
    expect(await h.owner.request({ t: "title", title: "forbidden" })).toEqual({
      ok: false,
      error: "offline",
    });
    socket.callbacks.onEvent(snapshot(room()));
    socket.callbacks.onRemoved();
    expect(h.owner.read().room).toBeNull();
    expect(h.terminals).toHaveLength(1);
    stop();
    h.owner.open("aaaaaa");
    expect(h.owner.read().phase).toBe("loading");
    h.owner.dispose();
  }
});
test("terminal observer navigation cannot let the departed terminal adapter clear its replacement", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  let replace = true;
  const stop = h.owner.state.subscribe((value) => {
    if (replace && value.phase === "removed") {
      replace = false;
      h.owner.open("bbbbbb");
    }
  });
  socket.callbacks.onEvent({ t: "members", members: [], pending: [] });
  expect(h.owner.read().roomId).toBe("bbbbbb");
  expect(h.owner.read().phase).toBe("loading");
  expect(h.terminals).toHaveLength(0);
  expect(h.sockets[1]!.started).toBe(1);
  socket.callbacks.onRemoved();
  expect(h.owner.read().roomId).toBe("bbbbbb");
  stop();
  h.owner.dispose();
});
test("denied feature authority prevents private cache reinsertion before public room publication", () => {
  let allowed = true;
  const h = harness(
    () => false,
    () => allowed,
  );
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  allowed = false;
  const stop = h.owner.state.subscribe((value) => {
    if (value.phase === "live" && value.room?.book.title === "changed") {
      h.owner.open("aaaaaa");
    }
  });
  socket.callbacks.onEvent({ t: "meta", title: "changed" });
  expect(h.owner.read().phase).toBe("loading");
  expect(h.owner.read().room).toBeNull();
  stop();
  h.owner.dispose();
});

test("definite HTTP membership refusal revokes its exact room generation and cannot remove a reopened room or another identity", async () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const old = h.sockets[0]!;
  old.callbacks.onEvent(snapshot(room()));
  const captured = h.owner.read().generation;
  h.owner.denyMembership("aaaaaa", "other@test", captured);
  h.owner.denyMembership("bbbbbb", "a@test", captured);
  expect(h.owner.read().phase).toBe("live");
  h.owner.open("aaaaaa");
  const next = h.sockets[1]!;
  next.callbacks.onEvent(snapshot(room()));
  h.owner.denyMembership("aaaaaa", "a@test", captured);
  expect(h.owner.read().phase).toBe("live");
  const generation = h.owner.read().generation;
  let finish!: (value: CommandOutcome) => void;
  h.outcome(
    new Promise((yes) => {
      finish = yes;
    }),
  );
  const request = h.owner.request({ t: "doc.get" });
  h.owner.denyMembership("aaaaaa", "a@test", generation);
  expect(h.owner.read()).toMatchObject({
    phase: "removed",
    room: null,
    connection: null,
  });
  expect(next.disposed).toBe(1);
  finish({ ok: true });
  expect(await request).toEqual({ ok: false, error: "disconnected" });
  next.callbacks.onEvent(snapshot(room()));
  expect(h.owner.read().room).toBeNull();
  h.owner.open("aaaaaa");
  expect(h.owner.read().phase).toBe("loading");
  h.owner.dispose();
});

test("a message in another thread marks it unread; the thread on screen stays read, and opening one tells the Book", () => {
  const h = harness();
  h.owner.open("aaaaaa", "main");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(
    snapshot({ ...room(), epics: [{ id: "e1", title: "E1", tasks: [] }] }),
  );
  const msg = (id: number, thread: string, author = "b@test"): RoomEvent => ({
    t: "msg",
    m: { id, thread, author, ts: id, text: "oi" },
  });
  socket.callbacks.onEvent(msg(1, "e1"));
  socket.callbacks.onEvent(msg(2, "main"));
  socket.callbacks.onEvent(msg(3, "main", "a@test"));
  expect(h.owner.read().room?.unread).toEqual(["e1"]);
  h.owner.selectThread("e1");
  expect(h.owner.read().room?.unread).toEqual([]);
  expect(socket.commands).toContainEqual({ t: "thread.open", thread: "e1" });
  // Your own words never make a thread unread; someone else's in main does, now that main is not on screen.
  socket.callbacks.onEvent(msg(4, "e1"));
  socket.callbacks.onEvent(msg(5, "main", "a@test"));
  expect(h.owner.read().room?.unread).toEqual([]);
  socket.callbacks.onEvent(msg(6, "main"));
  expect(h.owner.read().room?.unread).toEqual(["main"]);
});

test("a new thread shows and can be opened before its create is answered; the server's copy takes its place, and a message in it waits for the create", async () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  let answer!: (outcome: CommandOutcome) => void;
  h.outcome(new Promise((resolve) => (answer = resolve)));
  const created = h.owner.request({
    t: "epic",
    title: "Nova",
    id: "abcdef12",
  });
  // Drawn at once: the app opens it now, not after the answer (which came after the epic only on the room socket).
  expect(h.owner.read().room?.epics.map((epic) => epic.id)).toEqual([
    "abcdef12",
  ]);
  h.owner.selectThread("abcdef12");
  expect(h.owner.read().thread).toBe("abcdef12");
  // A message typed in it goes only after the create (the room refuses an unknown thread).
  const sent = h.owner.request({
    t: "msg",
    thread: "abcdef12",
    text: "oi",
    client_id: "c1",
  } as never);
  expect(
    socket.commands.filter((c) => (c as { t: string }).t === "msg"),
  ).toEqual([]);
  // The server's epic lands (a patch whose order does not know the pending one yet is no resync).
  socket.callbacks.onEvent({
    t: "epicsPatch",
    order: ["abcdef12"],
    changed: [{ id: "abcdef12", title: "Nova", tasks: [], owner: "a@test" }],
  });
  expect(socket.resyncs).toBe(0);
  expect(h.owner.read().room?.epics).toEqual([
    { id: "abcdef12", title: "Nova", tasks: [], owner: "a@test" },
  ]);
  answer({ ok: true });
  expect(await created).toEqual({ ok: true });
  expect(await sent).toEqual({ ok: true });
  expect(socket.commands).toContainEqual({
    t: "thread.open",
    thread: "abcdef12",
  });
  expect(
    socket.commands.filter((c) => (c as { t: string }).t === "msg"),
  ).toHaveLength(1);
  expect(h.owner.read().room?.epics).toHaveLength(1);
  h.owner.dispose();
});

test("a refused thread create takes the drawn thread away, and the room never reduced it", async () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  h.outcome(
    Promise.resolve({ ok: false, error: "this message already has a thread" }),
  );
  const created = h.owner.request({ t: "epic", title: "Nova", id: "abcdef12" });
  expect(h.owner.read().room?.epics).toHaveLength(1);
  // Another event meanwhile reduces the server's copy, not the drawn one: it is still drawn over it.
  socket.callbacks.onEvent({ t: "title", title: "Renamed" } as never);
  expect(h.transitions.at(-1)?.previous?.epics).toEqual([]);
  expect(await created).toEqual({
    ok: false,
    error: "this message already has a thread",
  });
  expect(h.owner.read().room?.epics).toEqual([]);
  h.owner.dispose();
});
test("typers: a typingStart shows, a typingEnd or the person's message ends it, and your own never shows", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "main" });
  socket.callbacks.onEvent({ t: "typingStart", by: "c@test", thread: "x" });
  expect(typingIn(h.owner.read().typers, "main", "a@test")).toEqual(["b@test"]);
  // Your own start (another tab of yours) never shows.
  expect(typingIn(h.owner.read().typers, "main", "b@test")).toEqual([]);
  socket.callbacks.onEvent({ t: "typingEnd", by: "c@test", thread: "x" });
  expect(typingIn(h.owner.read().typers, "x", "a@test")).toEqual([]);
  socket.callbacks.onEvent({
    t: "msg",
    m: { id: 9, thread: "main", author: "b@test", ts: 1, text: "oi" },
  });
  expect(h.owner.read().typers.size).toBe(0);
  h.owner.dispose();
});
test("typers: a refresh of a shown typer publishes nothing and makes no transition", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  const transitions = h.transitions.length;
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "main" });
  const shown = h.owner.read();
  expect(shown.typers.get("b@test")).toBe("main");
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "main" });
  expect(h.owner.read()).toBe(shown);
  // A move to another thread is a change.
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "x" });
  expect(h.owner.read().typers.get("b@test")).toBe("x");
  expect(h.transitions.length).toBe(transitions);
  h.owner.dispose();
});
test("typers: a message the room had (sent again for an edit or a reaction), an agent's message or one in another thread does not end the typing", () => {
  const h = harness();
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  const old = { id: 4, thread: "x", author: "b@test", ts: 1, text: "old" };
  socket.callbacks.onEvent(snapshot({ ...room(), messages: [old] }));
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "x" });
  // The data flow's read by id of a reacted message: `msg` again, then its other events.
  socket.callbacks.onEvent({ t: "msg", m: old });
  socket.callbacks.onEvent({
    t: "reactions",
    id: 4,
    reactions: { "👍": ["c@test"] },
  });
  // b's Claude posts with b's email as its author.
  socket.callbacks.onEvent({
    t: "msg",
    m: {
      id: 5,
      thread: "x",
      author: "b@test",
      ts: 2,
      text: "ok",
      kind: "agent",
    },
  });
  // b's other tab sends in main.
  socket.callbacks.onEvent({
    t: "msg",
    m: { id: 6, thread: "main", author: "b@test", ts: 3, text: "oi" },
  });
  expect(typingIn(h.owner.read().typers, "x", "a@test")).toEqual(["b@test"]);
  h.owner.dispose();
});
test("typers: a typingEnd from another thread (another tab) keeps the typer; a late typingStart after the end is dropped", () => {
  const start = (thread: string) =>
    ({ t: "typingStart", by: "b@test", thread }) as const;
  const end = (thread: string) =>
    ({ t: "typingEnd", by: "b@test", thread }) as const;
  let typers = typersAfter(new Map(), start("x"), 1000);
  typers = typersAfter(typers, end("main"), 1100);
  expect(typingIn(shownTypers(typers, 1100), "x", "a@test")).toEqual([
    "b@test",
  ]);
  // Out of order over HTTP: the end of "ok" + Enter arrives, then its first start.
  typers = typersAfter(new Map(), end("main"), 2000);
  typers = typersAfter(typers, start("main"), 2000 + TYPING_QUIET_MS - 1);
  expect(shownTypers(typers, 2000 + TYPING_QUIET_MS).size).toBe(0);
  // After the quiet time a start shows again, and the stopped entry is pruned.
  typers = typersAfter(typers, start("main"), 2000 + TYPING_QUIET_MS);
  expect(
    typingIn(shownTypers(typers, 2000 + TYPING_QUIET_MS), "main", "a@test"),
  ).toEqual(["b@test"]);
  expect(pruneTypers(typers, 2000 + TYPING_QUIET_MS + TYPING_TTL_MS).size).toBe(
    0,
  );
});
test("typers: the person's message after their typingEnd renews no quiet time, and a start in another thread shows at once", () => {
  const start = (thread: string) =>
    ({ t: "typingStart", by: "b@test", thread }) as const;
  // Send, then keep typing: the end comes first, then the message (a read by id later), then the sender's next start
  // 1.5 s after its typing.end.
  let typers = typersAfter(new Map(), start("main"), 1000);
  typers = typersAfter(
    typers,
    { t: "typingEnd", by: "b@test", thread: "main" },
    2100,
  );
  typers = typersAfter(
    typers,
    {
      t: "msg",
      m: { id: 7, thread: "main", author: "b@test", ts: 2, text: "ok" },
    },
    2400,
  );
  typers = typersAfter(typers, start("main"), 2100 + TYPING_QUIET_MS);
  expect(
    typingIn(shownTypers(typers, 2100 + TYPING_QUIET_MS), "main", "a@test"),
  ).toEqual(["b@test"]);
  // A thread switch: the end of "main", then a start in "x" at once.
  typers = typersAfter(
    typers,
    { t: "typingEnd", by: "b@test", thread: "main" },
    5000,
  );
  typers = typersAfter(typers, start("x"), 5100);
  expect(typingIn(shownTypers(typers, 5100), "x", "a@test")).toEqual([
    "b@test",
  ]);
});
test("typers: the session's timer takes away a start that was not sent again, with no other event", () => {
  const timers: { fn: () => void; ms: number }[] = [];
  const h = harness(
    () => false,
    () => true,
    undefined,
    undefined,
    (fn, ms) => timers.push({ fn, ms }),
  );
  h.owner.open("aaaaaa");
  const socket = h.sockets[0]!;
  socket.callbacks.onEvent(snapshot(room()));
  const at = Date.now();
  socket.callbacks.onEvent({ t: "typingStart", by: "b@test", thread: "main" });
  const prune = timers.find((timer) => timer.ms > TYPING_TTL_MS);
  expect(prune).toBeDefined();
  prune!.fn();
  // Not yet: the time is not up.
  expect(h.owner.read().typers.size).toBe(1);
  try {
    setSystemTime(new Date(at + TYPING_TTL_MS + 100));
    prune!.fn();
  } finally {
    setSystemTime();
  }
  expect(h.owner.read().typers.size).toBe(0);
  h.owner.dispose();
});
test("typers: a start that is not sent again is gone after TYPING_TTL_MS", () => {
  const typers = typersAfter(
    new Map(),
    { t: "typingStart", by: "b@test", thread: "main" },
    1000,
  );
  expect(shownTypers(typers, 1000 + TYPING_TTL_MS - 1).get("b@test")).toBe(
    "main",
  );
  expect(shownTypers(typers, 1000 + TYPING_TTL_MS).size).toBe(0);
  expect(pruneTypers(typers, 1000 + TYPING_TTL_MS).size).toBe(0);
  expect(pruneTypers(typers, 1000)).toBe(typers);
});
