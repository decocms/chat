// The doc of a room and of a thread (web/features/documents/session.ts, versions.ts): what the session says at the
// moment that it calls somebody (a request, the editor, the clock, the saved mode). The same steps, in the same order,
// passed on Svelte stores.
//   bun test scripts/documents-order.test.ts
import { afterEach, expect, test } from "bun:test";
import type { RoomCommand } from "../shared/commands";
import type { RoomEvent } from "../shared/events";
import type { Room } from "../shared/room";
import { docDecisionsOpen } from "../web/features/documents/decisionsInDoc";
import {
  createDocumentDrafts,
  createDocumentSession,
} from "../web/features/documents/session";
import {
  docVersionEvent,
  docVersionList,
  docVersionOpen,
} from "../web/features/documents/versions";

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const ME = "ana@example.test";
const roomWith = (docs: Record<string, string>, doc = "room doc") =>
  ({
    id: "room01",
    me: ME,
    members: [ME],
    messages: [],
    epics: [{ id: "t1", title: "Thread" }],
    doc,
    docs,
    book: { title: "Sala" },
  }) as unknown as Room;

function open() {
  const log: unknown[] = [],
    asked: ((ok: boolean) => void)[] = [],
    timers = new Map<number, { run: () => void; ms: number }>();
  let id = 0,
    hooks: any;
  const view = () => {
    const v = session.state.peek();
    return [
      v.target?.epicId ?? null,
      v.mode,
      v.status,
      v.text.split("\n")[0],
      [
        v.readPending && "reading",
        v.fallbackPending && "saving",
        v.fallbackUnconfirmed && "unconfirmed",
        v.error && "error",
        v.synced && "synced",
        v.denied && "denied",
      ]
        .filter(Boolean)
        .join(" "),
    ];
  };
  const say = (what: string) => log.push([what, ...view()]);
  const drafts = createDocumentDrafts();
  const session = createDocumentSession({
    drafts,
    request: ((command: RoomCommand) => {
      say(command.t);
      return new Promise((done) =>
        asked.push((ok) => done(ok ? { ok } : { ok, error: "no" })),
      );
    }) as never,
    load: async () =>
      ({
        mountEditor: (_: unknown, options: unknown) => {
          hooks = options;
          say("editor");
          return {
            text: () => "typed",
            selection: () => ({ anchor: 0, head: 0 }),
            scroll: () => 0,
            setSelection() {},
            setScroll() {},
            focus: () => say("focus"),
            replace() {},
            pause() {},
            resume() {},
            destroy: () => say("editor goes"),
          };
        },
      }) as never,
    schedule: ((run: () => void, ms: number) => {
      timers.set(++id, { run, ms });
      return id;
    }) as never,
    cancel: (timer) => void timers.delete(timer as number),
    writeMode: () => say("saved mode"),
    onMode: () => say("told mode"),
    name: () => "Ana",
    color: () => "red",
  });
  return {
    log,
    drafts,
    session,
    say,
    hooks: () => hooks,
    answer: async (ok: boolean) => {
      asked.shift()!(ok);
      await settle();
    },
    pass(ms: number) {
      for (const [key, timer] of [...timers])
        if (timer.ms === ms) {
          timers.delete(key);
          timer.run();
        }
    },
  };
}
const host = { replaceChildren() {}, scrollTop: 0 } as unknown as HTMLElement;

test("a thread's doc that the room does not have: it is being read when the request goes, one time", async () => {
  const { log, session, say, answer } = open();
  session.sync(roomWith({}), "t1");
  session.sync(roomWith({}), "t1");
  say("waits");
  await answer(false);
  say("refused");
  session.sync(roomWith({ t1: "thread doc" }), "t1");
  say("came");
  session.chooseRoom(true);
  say("the room's");
  session.sync(roomWith({ t1: "thread doc" }), "main");
  session.sync(roomWith({ t1: "thread doc" }), "t1");
  say("back");
  expect(log).toEqual([
    ["doc.get", "t1", "preview", "idle", "# Thread", "reading"],
    ["waits", "t1", "preview", "idle", "# Thread", "reading"],
    ["refused", "t1", "preview", "idle", "# Thread", "error"],
    ["came", "t1", "preview", "idle", "thread doc", ""],
    ["the room's", null, "preview", "idle", "room doc", ""],
    ["back", "t1", "preview", "idle", "thread doc", ""],
  ]);
});

test("the editor: each of its steps sees the state of the one before, and the mode is saved after it changed", async () => {
  const { log, session, say, hooks } = open();
  session.sync(roomWith({}), "main");
  const leave = session.attach(host)!;
  session.mode("edit");
  say("asked");
  await settle();
  hooks().onStatus("connected");
  hooks().onSync(true);
  hooks().onText("typed", true);
  say("typed");
  session.mode("preview");
  hooks().onText("late", false);
  say("read");
  leave();
  session.dispose();
  say("gone");
  expect(log).toEqual([
    ["saved mode", null, "edit", "idle", "room doc", ""],
    ["told mode", null, "edit", "idle", "room doc", ""],
    ["asked", null, "edit", "loading", "room doc", ""],
    ["editor", null, "edit", "loading", "room doc", ""],
    ["focus", null, "edit", "loading", "room doc", ""],
    ["typed", null, "edit", "connected", "typed", "synced"],
    ["editor goes", null, "edit", "connected", "typed", "synced"],
    ["saved mode", null, "preview", "idle", "typed", ""],
    ["told mode", null, "preview", "idle", "typed", ""],
    ["read", null, "preview", "idle", "typed", ""],
    ["gone", null, "preview", "idle", "", ""],
  ]);
});

test("a tick in the text: it is there at once, one write goes, and the room's copy ends the wait", async () => {
  const { log, session, say, answer, pass } = open();
  session.sync(roomWith({}), "main");
  const target = session.target()!;
  expect(session.rewrite(target, "room doc", "one")).toBe(true);
  expect(session.rewrite(target, "one", "two")).toBe(false);
  say("ticked");
  pass(400);
  await answer(true);
  await answer(true);
  say("accepted");
  pass(30_000);
  say("no news");
  session.sync(roomWith({}, "one"), "main");
  say("came");
  expect(log).toEqual([
    ["ticked", null, "preview", "idle", "one", "saving"],
    ["doc", null, "preview", "idle", "one", "saving"],
    ["doc.get", null, "preview", "idle", "one", "saving"],
    ["accepted", null, "preview", "idle", "one", "saving"],
    ["no news", null, "preview", "idle", "one", "saving unconfirmed error"],
    ["came", null, "preview", "idle", "one", ""],
  ]);
});

test("the kept text of a thread that left the room: a newer one takes its place, the same one draws nothing", () => {
  const { drafts, session } = open();
  const room = { ...roomWith({}), epics: [] } as unknown as Room,
    left = { account: ME, roomId: room.id, epicId: "t1" };
  const kept = () => session.state.peek().orphaned.map((draft) => draft.text);
  session.sync(room, "main");
  drafts.set(left, { text: "old", scroll: 0 });
  session.sync(room, "main");
  expect(kept()).toEqual(["old"]);
  const drawn = session.state.peek();
  session.sync(room, "main");
  expect(session.state.peek()).toBe(drawn);
  drafts.set(left, { text: "newer", scroll: 0 });
  session.sync(room, "main");
  expect(kept()).toEqual(["newer"]);
});

afterEach(() => {
  docVersionList.set(null);
  docVersionOpen.set(null);
  docDecisionsOpen.set(false);
});
test("the versions that the room sent, and the decision log, are there on the next line", () => {
  const list = { t: "docVersions", versions: [] } as unknown as RoomEvent,
    one = { t: "docVersion", id: 3 } as unknown as RoomEvent;
  docVersionEvent(list);
  docVersionEvent(one);
  docVersionEvent({ t: "typing" } as unknown as RoomEvent);
  docDecisionsOpen.set(true);
  expect([
    docVersionList.peek(),
    docVersionOpen.peek(),
    docDecisionsOpen.peek(),
  ] as unknown[]).toEqual([list, one, true]);
});
