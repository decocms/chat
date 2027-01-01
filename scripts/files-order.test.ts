// The files of a room, the opened file and the file beside the chat (web/features/files, web/features/file-viewer): what
// each one says at the moment that it calls somebody (a request, a read, the clock, the room that draws again). The same
// steps, in the same order, passed on Svelte stores.
//   bun test scripts/files-order.test.ts
import { expect, test } from "bun:test";
import { get, writable } from "svelte/store";
import type { RoomCommand } from "../shared/commands";
import type { Attachment, Room } from "../shared/room";
import { createFileViewer } from "../web/features/file-viewer/session";
import { createSideFileSession } from "../web/features/file-viewer/side";
import { keepLast } from "../web/features/file-viewer/view";
import { createFilesSession } from "../web/features/files/session";

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
const ME = "ana@example.test";
const file = (id: string, name = "a.md", ts = 1): Attachment =>
  ({
    id,
    name,
    type: "text/markdown",
    size: 3,
    ts,
    author: ME,
  }) as unknown as Attachment;
const roomWith = (files: Attachment[], more: object = {}) =>
  ({
    id: "room01",
    me: ME,
    members: [ME],
    messages: [],
    epics: [],
    files,
    filesAll: true,
    pins: [],
    ...more,
  }) as unknown as Room;
/** A clock and a server that answer only when a test says so. */
function outside(log: unknown[], view: () => unknown) {
  const timers = new Map<number, { run: () => void; ms: number }>(),
    asked: ((ok: boolean) => void)[] = [];
  let id = 0;
  return {
    clock: {
      schedule(run: () => void, ms: number) {
        timers.set(++id, { run, ms });
        return id;
      },
      cancel: (timer: unknown) => void timers.delete(timer as number),
    },
    pass(ms: number) {
      for (const [key, timer] of [...timers])
        if (timer.ms === ms) {
          timers.delete(key);
          timer.run();
        }
    },
    request: (command: RoomCommand) => {
      log.push([command.t, view()]);
      return new Promise<{ ok: true } | { ok: false; error: string }>(
        (done) =>
          void asked.push((ok) =>
            done(ok ? { ok } : { ok: false, error: "no" }),
          ),
      );
    },
    answer: async (ok: boolean) => {
      asked.shift()!(ok);
      await settle();
    },
  };
}

test("files: the pin and the whole list, each request with the state of its step", async () => {
  const log: unknown[] = [];
  const view = () => {
    const { pending, error, loading, loadError } = get(files.state);
    return [pending && [pending.pin, pending.ack], error, loading, loadError];
  };
  const { clock, pass, request, answer } = outside(log, view);
  const say = (what: string) => log.push([what, view()]);
  const files = createFilesSession("room01", clock);
  const a = file("a1"),
    room = roomWith([a], { filesAll: false });
  files.sync(room);
  void files.load(request as never);
  void files.load(request as never);
  await answer(true);
  say("accepted");
  files.sync(roomWith([a]));
  say("all");
  void files.toggle(a, request as never);
  void files.toggle(a, request as never);
  await answer(true);
  say("pinned?");
  files.sync(roomWith([a], { pins: [{ id: "p", kind: "file", ref: "a1" }] }));
  say("pinned");
  void files.toggle(a, request as never);
  await answer(true);
  pass(10_000);
  say("no news");
  void files.toggle(a, request as never);
  await answer(false);
  say("refused");
  expect(log).toEqual([
    ["files.get", [null, "", true, ""]],
    ["accepted", [null, "", true, ""]],
    ["all", [null, "", false, ""]],
    ["pin.add", [[true, false], "", false, ""]],
    ["pinned?", [[true, true], "", false, ""]],
    ["pinned", [null, "", false, ""]],
    ["pin.del", [[false, false], "", false, ""]],
    ["no news", [null, "unconfirmed", false, ""]],
    ["pin.del", [[false, false], "", false, ""]],
    ["refused", [null, "no", false, ""]],
  ]);
});

/** A viewer beside the chat, with its reads. */
function viewer() {
  const log: unknown[] = [],
    reads: ((text: string) => void)[] = [];
  const view = () => {
    const now = get(files.state);
    return [
      now.open && now.file?.id,
      now.phase,
      now.pinPending,
      now.pinError || now.error,
      now.content?.text ?? null,
    ];
  };
  const world = outside(log, view);
  const files = createFileViewer({
    href: () => "https://deco.chat/b/room01",
    state: () => null,
    history: {} as never,
    embedded: true,
    clock: world.clock,
    api: {
      probe: async (target: { id: string }) => (
        log.push([`probe ${target.id}`, view()]),
        { type: "text/markdown" }
      ),
      text: () => {
        log.push(["text", view()]);
        return new Promise((done) =>
          reads.push((text) => done({ text, truncated: false } as never)),
        );
      },
    } as never,
  });
  const read = async (text: string) => {
    reads.shift()!(text);
    await settle();
  };
  return { ...world, log, view, files, read };
}

test("the opened file: its read, and its pin is pending before the request goes", async () => {
  const { log, view, files, read, request, answer } = viewer();
  const say = (what: string) => log.push([what, view()]);
  const a = file("a1"),
    b = file("b2", "b.md");
  files.sync(roomWith([a, b]), request as never);
  expect(files.open({ roomId: "room01", id: "a1" })).toBe(true);
  say("opened");
  await settle();
  // Another file before the first one came: the late text is not the new file's.
  files.open({ roomId: "room01", id: "b2" });
  await settle();
  await read("late");
  say("late");
  await read("b");
  say("read");
  files.togglePin();
  await answer(false);
  say("refused");
  // The pin's notice stays with the next file, as before.
  files.open({ roomId: "room01", id: "a1" });
  say("next");
  files.closeUser();
  say("closed");
  expect(log).toEqual([
    ["probe a1", ["a1", "loading", false, "", null]],
    ["opened", ["a1", "loading", false, "", null]],
    ["text", ["a1", "loading", false, "", null]],
    ["probe b2", ["b2", "loading", false, "", null]],
    ["text", ["b2", "loading", false, "", null]],
    ["late", ["b2", "loading", false, "", null]],
    ["read", ["b2", "ready", false, "", "b"]],
    ["pin.add", ["b2", "ready", true, "", "b"]],
    ["refused", ["b2", "ready", false, "no", "b"]],
    ["probe a1", ["a1", "loading", false, "no", null]],
    ["next", ["a1", "loading", false, "no", null]],
    ["closed", [false, "idle", false, "", null]],
  ]);
});

test("the file that left the room is an error, and who left the room sees no file", async () => {
  const { view, files, read, request } = viewer();
  const a = file("a1");
  files.sync(roomWith([a]), request as never);
  files.open({ roomId: "room01", id: "a1" });
  await settle();
  await read("a");
  files.sync(roomWith([]), request as never);
  expect(view()).toEqual(["a1", "error", false, "missing", null]);
  files.sync(roomWith([a], { members: [] }), request as never);
  expect(view()).toEqual([false, "idle", false, "", null]);
});

test("the dialog keeps its file while it goes", () => {
  const shown = (open: boolean, name: string) =>
    ({ open, name, closingUnconfirmed: !open }) as never;
  const keep = keeper(shown(false, ""));
  expect(keep(shown(true, "a"))).toMatchObject({ open: true, name: "a" });
  expect(keep(shown(false, ""))).toMatchObject({
    open: false,
    name: "a",
    closingUnconfirmed: true,
  });
  const inline = keeper(shown(false, ""), true);
  inline(shown(true, "a"));
  expect(inline(shown(false, ""))).toMatchObject({ open: false, name: "" });
});

test("beside the chat: the room draws again after the file and its read are there", async () => {
  const { log, view, files, request } = viewer();
  let here = true;
  const side = createSideFileSession(files, {
    current: () => here,
    changed: () => log.push(["draw", get(side.state)?.id ?? null, view()]),
  });
  const a = file("a1"),
    newer = file("b2", "a.md", 2);
  side.sync(roomWith([a]), request as never);
  expect(side.open(a)).toBe(true);
  // A new version of the file that you follow takes its place, with no call of the room.
  side.sync(roomWith([newer, a]), request as never);
  const target = side.target()!;
  expect(target.id).toBe("b2");
  side.select(target, "a1");
  side.sync(roomWith([newer, a]), request as never);
  expect(side.target()?.id).toBe("a1");
  side.close();
  await settle();
  here = false;
  expect(side.open(a)).toBe(false);
  expect(log).toEqual([
    ["probe a1", ["a1", "loading", false, "", null]],
    ["draw", "a1", ["a1", "loading", false, "", null]],
    ["probe b2", ["b2", "loading", false, "", null]],
    ["probe a1", ["a1", "loading", false, "", null]],
    ["draw", "a1", ["a1", "loading", false, "", null]],
    ["draw", null, [false, "idle", false, "", null]],
  ]);
});

/** What the dialog draws for each state of the session. */
function keeper(first: never, inline = false) {
  const live = writable(first),
    view = keepLast(live, () => inline);
  const seen: unknown[] = [];
  view.subscribe((value) => seen.push(value));
  return (next: never) => (live.set(next), seen.at(-1));
}
