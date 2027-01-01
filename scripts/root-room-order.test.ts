// The order of the open room's news (web/features/root-room/session.ts): who hears it, when, and what each one reads.
import { expect, test } from "bun:test";
import {
  createRootRoomSession,
  type RootConnection,
  type RootRoomSnapshot,
} from "../web/features/root-room/session";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const message = (id: number, thread = "main") => ({
  id,
  thread,
  author: "bia@example.com",
  ts: id,
  text: `m${id}`,
});
const state = (ids: number[]) => ({
  t: "state",
  id: ROOM,
  me: ME,
  members: [ME],
  messages: ids.map((id) => message(id)),
  epics: [{ id: "t1", title: "Tema", tasks: [] }],
  suggestions: [],
  online: [],
  book: { title: "Sala", owner: ME },
});

type Root = ReturnType<typeof createRootRoomSession>;
/** Each snapshot, at once, as a listener gets it. */
const hear = (root: Root, listener: (snapshot: RootRoomSnapshot) => void) => {
  let first = true;
  const stop = root.state.subscribe((snapshot) => {
    if (!first) listener(snapshot);
    first = false;
  });
  return stop;
};

function device(
  more: Partial<Parameters<typeof createRootRoomSession>[0]> = {},
) {
  const log: string[] = [];
  const sockets: {
    event(event: unknown): void;
    removed(): void;
    answer(outcome: object): void;
  }[] = [];
  const write = (snapshot: RootRoomSnapshot) =>
    `${snapshot.phase} ${snapshot.thread} ${snapshot.room?.messages.map((m) => m.id).join() ?? "-"}`;
  const root: Root = createRootRoomSession({
    url: () => "ws://x",
    acceptIdentity: () => false,
    onOpen: (snapshot) => log.push(`opened ${write(snapshot)}`),
    onTransition: ({ event, snapshot }) =>
      log.push(`transition ${event.t} ${write(snapshot)}`),
    onTerminal: (snapshot) => log.push(`terminal ${write(snapshot)}`),
    onRead: (_room, thread, upto) => log.push(`read ${thread} ${upto}`),
    schedule: () => 0,
    connection: (options) => {
      let answer = (_outcome: object) => {};
      sockets.push({
        event: options.onEvent as never,
        removed: () => options.onRemoved?.(),
        answer: (outcome) => answer(outcome),
      });
      return {
        start: () => log.push("start"),
        dispose: () => log.push("dispose"),
        send: () => true,
        request: () => new Promise((resolve) => (answer = resolve as never)),
        resync() {},
      } as unknown as RootConnection;
    },
    ...more,
  });
  return {
    root,
    log,
    write,
    socket: () => sockets.at(-1)!,
    take: () => log.splice(0),
  };
}

test("each snapshot is told once, in the command, before what follows it", () => {
  const { root, log, write, socket, take } = device();
  hear(root, (snapshot) => {
    log.push(`told ${write(snapshot)}`);
    expect(root.read()).toBe(snapshot);
  });
  root.open(ROOM);
  expect(take()).toEqual([
    "told idle main -",
    "told loading main -",
    "opened loading main -",
    "read main 0",
    "start",
  ]);
  socket().event(state([1, 2]));
  expect(take()).toEqual([
    "told live main 1,2",
    "read main 2",
    "transition state live main 1,2",
  ]);
  socket().event({ t: "msg", m: message(3) });
  socket().event({ t: "msg", m: message(4) });
  expect(take()).toEqual([
    "told live main 1,2,3",
    "read main 3",
    "transition msg live main 1,2,3",
    "told live main 1,2,3,4",
    "read main 4",
    "transition msg live main 1,2,3,4",
  ]);
  root.selectThread("t1");
  expect(take()).toEqual(["told live t1 1,2,3,4", "read t1 4"]);
  socket().removed();
  expect(take()).toEqual([
    "told removed main -",
    "dispose",
    "terminal removed main -",
  ]);
  root.dispose();
});

test("a page of the past is told with its cursor, and the next news without it", async () => {
  let give = (_page: unknown) => {};
  const { root, socket } = device({
    older: () => new Promise((resolve) => (give = resolve as never)),
  });
  root.open(ROOM);
  socket().event(state([5]));
  const pages: unknown[] = [];
  hear(root, (snapshot) => pages.push(snapshot.historyPage?.before));
  root.send({ t: "older", thread: "main", before: 5 } as never);
  give({ thread: "main", messages: [message(4)], more: false, acks: [] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket().event({ t: "msg", m: message(6) });
  expect(pages).toEqual([5, undefined]);
  root.dispose();
});

test("news that a listener causes waits until all heard the news before it, and each one hears its own snapshot", () => {
  const { root, log, write, socket, take } = device();
  hear(root, (snapshot) => {
    log.push(`first ${write(snapshot)}`);
    if (snapshot.thread === "main" && snapshot.phase === "live")
      root.selectThread("t1");
  });
  hear(root, (snapshot) => log.push(`second ${write(snapshot)}`));
  root.open(ROOM);
  take();
  socket().event(state([1]));
  expect(take().filter((line) => !/^(read|transition)/.test(line))).toEqual([
    "first live main 1",
    "second live main 1",
    "first live t1 1",
    "second live t1 1",
  ]);
  root.dispose();
});

test("a thread you create is told at once, and a refused create takes it away", async () => {
  const { root, socket } = device();
  const epics: string[] = [];
  root.open(ROOM);
  socket().event(state([1]));
  hear(root, ({ room }) =>
    epics.push(room?.epics.map((epic) => epic.id).join() ?? "-"),
  );
  const sent = root.request({ t: "epic", id: "n1", title: "Nova" } as never);
  expect(epics).toEqual(["t1,n1"]);
  // Another event keeps it drawn: one telling.
  socket().event({ t: "msg", m: message(2) });
  expect(epics).toEqual(["t1,n1", "t1,n1"]);
  socket().answer({ ok: false, error: "forbidden" });
  await sent;
  expect(epics).toEqual(["t1,n1", "t1,n1", "t1"]);
  root.dispose();
});

test("who types is told only when who types changes", () => {
  const { root, socket } = device();
  root.open(ROOM);
  socket().event(state([1]));
  let told = 0;
  hear(root, () => told++);
  const typing = { t: "typingStart", email: "bia@example.com", thread: "main" };
  socket().event(typing);
  const once = told;
  socket().event(typing);
  expect(once).toBe(1);
  expect(told).toBe(1);
  root.dispose();
});
