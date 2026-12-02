import { describe, expect, test } from "bun:test";
import { createRoomStore, reduceRoom } from "../web/app/roomStore";
import { wholeThreads } from "../shared/replica/reduce";
import type {
  Ack,
  Attachment,
  Epic,
  Message,
  Room,
  RoomEvent,
} from "../shared/room";

const roomId = "test-room";
const message = (id: number, text = `message ${id}`): Message => ({
  id,
  text,
  ts: id * 1000,
  author: "person@example.com",
  thread: "main",
});
const epic = (id: string, title = id): Epic => ({ id, title, tasks: [] });
const file = (id: string, name = `${id}.txt`): Attachment => ({
  id,
  name,
  type: "text/plain",
  size: 20,
  author: "person@example.com",
  ts: 1000,
});
const ack = (agent: string, status = "doing", msg_id = 1): Ack => ({
  agent,
  status,
  msg_id,
  email: "person@example.com",
  who: "Agent",
  ts: 1000,
});
const room = (changes: Partial<Room> = {}): Room => ({
  id: roomId,
  me: "person@example.com",
  book: { title: "Test room", owner: "person@example.com" },
  messages: [message(2)],
  epics: [epic("a"), epic("b")],
  typing: {},
  members: ["person@example.com"],
  online: [],
  suggestions: [],
  files: [],
  filesN: 0,
  docs: {},
  ...changes,
});
const apply = (current: Room, event: RoomEvent) =>
  reduceRoom(current, event, roomId)!;

// These cases exercise the wire contract, especially retries/partial responses
// that happen on reconnects and concurrent agent activity.
describe("Book room state reducer", () => {
  test("a fresh snapshot discards prior transient typing and stale room data", () => {
    const old = room({ typing: { "2": "smart" }, docs: { old: "stale" } });
    const fresh = room({ messages: [message(10)], epics: [epic("fresh")] });
    const { id: _id, typing: _typing, ...snapshot } = fresh;
    const result = apply(old, { t: "state", ...snapshot });
    expect(result.id).toBe(roomId);
    expect(result.typing).toEqual({});
    expect(result.messages.map((m) => m.id)).toEqual([10]);
    expect(result.epics.map((e) => e.id)).toEqual(["fresh"]);
    expect(result.docs).toEqual({});
    expect(old.typing).toEqual({ "2": "smart" });
  });

  test("a resumed reconnect merges its messages and acks into the room, keeps the threads when epicsSame (cache plan PR 2)", () => {
    const old = room({
      messages: [message(1), message(2), message(3)],
      acks: [ack("A", "doing", 1), ack("B", "doing", 3)],
      typing: { "2": "smart" },
      filesAll: true,
      eh: "h1",
    });
    const { id: _id, typing: _typing, ...base } = room();
    const resumed = apply(old, {
      t: "state",
      ...base,
      messages: [message(3, "edited"), message(4)],
      acks: [ack("B", "done", 3)],
      epics: [],
      epicsSame: true,
      resume: true,
      at: 9,
      eh: "h1",
    });
    expect(resumed.messages.map((m) => [m.id, m.text])).toEqual([
      [1, "message 1"],
      [2, "message 2"],
      [3, "edited"],
      [4, "message 4"],
    ]);
    expect(resumed.acks?.map((a) => [a.msg_id, a.status])).toEqual([
      [1, "doing"],
      [3, "done"],
    ]);
    expect(resumed.epics.map((e) => e.id)).toEqual(["a", "b"]);
    expect(resumed.typing).toEqual({});
    expect(resumed.filesAll).toBeUndefined();
    expect(resumed.at).toBe(9);
    // Threads that changed come whole.
    const changed = apply(old, {
      t: "state",
      ...base,
      messages: [],
      epics: [epic("c")],
      resume: true,
    });
    expect(changed.epics.map((e) => e.id)).toEqual(["c"]);
    // An epics event after the state: its hash no longer names the threads.
    expect(apply(old, { t: "epics", epics: [epic("z")] }).eh).toBeUndefined();
    // A resume for another room is a full state there.
    expect(
      reduceRoom(
        old,
        { t: "state", ...base, messages: [message(9)], resume: true },
        "other",
      )?.messages.map((m) => m.id),
    ).toEqual([9]);
  });
  test("a resume from the log keeps the lists it left out (Gimenes #6240)", () => {
    const old = room({
      files: [file("f1")],
      filesAll: true,
      pins: [{ id: "p1", kind: "live", ref: "https://x.test", ts: 1 }],
      doc: "room doc",
      docs: { e1: "epic doc" },
      decisions: [{ id: 1, text: "d", who: "x", kind: "decision", ts: 1 }],
    });
    const {
      id: _id,
      typing: _typing,
      files: _f,
      filesN: _n,
      docs: _d,
      ...base
    } = room();
    const resumed = apply(old, {
      t: "state",
      ...base,
      messages: [message(3)],
      epicsSame: true,
      resume: true,
    });
    expect(resumed.files?.map((f) => f.id)).toEqual(["f1"]);
    expect(resumed.filesAll).toBe(true);
    expect(resumed.pins?.map((p) => p.id)).toEqual(["p1"]);
    expect(resumed.doc).toBe("room doc");
    expect(resumed.docs).toEqual({ e1: "epic doc" });
    expect(resumed.decisions?.map((d) => d.id)).toEqual([1]);
    expect(resumed.messages.map((m) => m.id)).toEqual([2, 3]);
  });
  test("duplicate msg delivery does not duplicate or replace a newer message", () => {
    const initial = room({ messages: [message(2, "fresh text")] });
    const retry = apply(initial, { t: "msg", m: message(2, "old retry") });
    expect(retry.messages).toEqual([message(2, "fresh text")]);
    const next = apply(retry, { t: "msg", m: message(3) });
    expect(next.messages.map((m) => m.id)).toEqual([2, 3]);
    expect(initial.messages).toHaveLength(1);
  });

  test("delta updates its message and ends only that message's typing", () => {
    const initial = room({
      messages: [message(1), message(2)],
      typing: { "1": "smart", "2": "fast" },
    });
    const result = apply(initial, {
      t: "delta",
      id: 1,
      text: "final response",
    });
    expect(result.messages.map((m) => m.text)).toEqual([
      "final response",
      "message 2",
    ]);
    expect(result.typing).toEqual({ "2": "fast" });
    expect(initial.messages[0].text).toBe("message 1");
    expect(initial.typing).toEqual({ "1": "smart", "2": "fast" });
  });

  test("epicsPatch updates changed rows, follows server order and removes absent epics", () => {
    const initial = room({ epics: [epic("a"), epic("b"), epic("removed")] });
    const result = apply(initial, {
      t: "epicsPatch",
      changed: [epic("b", "Renamed"), epic("new")],
      order: ["new", "b", "a"],
    });
    expect(result.epics.map((e) => e.id)).toEqual(["new", "b", "a"]);
    expect(result.epics[1].title).toBe("Renamed");
    expect(result.epics[2]).toBe(initial.epics[0]);
    expect(initial.epics[1].title).toBe("b");
  });

  test("epicsPatch with a missing ordered id leaves state intact for host resync", () => {
    const initial = room();
    const result = apply(initial, {
      t: "epicsPatch",
      changed: [epic("b", "not yet applicable")],
      order: ["missing", "b"],
    });
    expect(result).toBe(initial);
    expect(result.epics[1].title).toBe("b");
  });

  test("older pages are sorted and overlapping stale copies never overwrite loaded messages", () => {
    const initial = room({ messages: [message(5), message(3, "fresh edit")] });
    const result = apply(initial, {
      t: "older",
      thread: "main",
      more: true,
      messages: [message(4), message(3, "stale page"), message(1)],
    });
    expect(result.messages.map((m) => m.id)).toEqual([1, 3, 4, 5]);
    expect(result.messages[1].text).toBe("fresh edit");
    expect(initial.messages.map((m) => m.id)).toEqual([5, 3]);
  });

  test("ackRows updates one agent without losing another agent on the same message", () => {
    const initial = room({
      acks: [ack("agent-a"), ack("agent-b"), ack("agent-a", "doing", 2)],
    });
    const result = apply(initial, {
      t: "ackRows",
      acks: [ack("agent-a", "done")],
    });
    expect(result.acks).toHaveLength(3);
    expect(
      result.acks?.find((a) => a.agent === "agent-a" && a.msg_id === 1)?.status,
    ).toBe("done");
    expect(result.acks?.find((a) => a.agent === "agent-b")?.status).toBe(
      "doing",
    );
    expect(result.acks?.find((a) => a.msg_id === 2)?.status).toBe("doing");
    expect(initial.acks?.[0].status).toBe("doing");
  });

  test("ackRows supports old email-only agent identities", () => {
    const legacy: Ack = {
      msg_id: 1,
      email: "legacy@example.com",
      who: "old agent",
      status: "doing",
      ts: 1,
    };
    const result = apply(room({ acks: [legacy, ack("agent-a")] }), {
      t: "ackRows",
      acks: [{ ...legacy, status: "done" }],
    });
    expect(result.acks).toHaveLength(2);
    expect(result.acks?.find((a) => !a.agent)?.status).toBe("done");
  });

  test("fileAdd replaces retried file metadata without incrementing the server total twice", () => {
    const initial = room({ files: [file("a")], filesN: 100 });
    const result = apply(initial, { t: "fileAdd", file: file("b") });
    const retried = apply(result, {
      t: "fileAdd",
      file: file("b", "renamed.txt"),
    });
    expect(retried.filesN).toBe(101);
    expect(retried.files?.map((f) => f.id)).toEqual(["b", "a"]);
    expect(retried.files?.[0].name).toBe("renamed.txt");
    expect(initial.filesN).toBe(100);
  });

  test("filesPatch upserts changed files by id, drops removed ones, newest first, and keeps filesAll", () => {
    const at = (f: Attachment, ts: number) => ({ ...f, ts });
    const all = room({
      files: [at(file("c"), 3), at(file("b"), 2), at(file("a"), 1)],
      filesN: 3,
      filesAll: true,
    });
    // An upload, a rename (same id, new name) and a delete in one patch.
    const next = apply(all, {
      t: "filesPatch",
      changed: [at(file("d"), 4), at(file("b", "renamed.txt"), 2)],
      removed: ["a"],
      filesN: 3,
    });
    expect(next.files?.map((f) => f.id)).toEqual(["d", "c", "b"]);
    expect(next.files?.find((f) => f.id === "b")?.name).toBe("renamed.txt");
    expect(next.filesN).toBe(3);
    expect(next.filesAll).toBe(true);
    // A removal alone, with no count: the count stays.
    const less = apply(next, { t: "filesPatch", changed: [], removed: ["c"] });
    expect(less.files?.map((f) => f.id)).toEqual(["d", "b"]);
    expect(less.filesN).toBe(3);
    // The short list: a new file joins it, and the list is still not all of them.
    const short = room({ files: [at(file("x"), 5)], filesN: 40 });
    const grown = apply(short, {
      t: "filesPatch",
      changed: [at(file("y"), 6)],
      removed: ["not-loaded"],
      filesN: 41,
    });
    expect(grown.files?.map((f) => f.id)).toEqual(["y", "x"]);
    expect(grown.filesAll).toBeUndefined();
    expect(grown.filesN).toBe(41);
  });

  test("a resume with a filesPatch merges it into the room's list and keeps filesAll; a full files list resets it", () => {
    const old = room({
      files: [
        { ...file("f2"), ts: 2 },
        { ...file("f1"), ts: 1 },
      ],
      filesN: 2,
      filesAll: true,
    });
    const { id: _id, typing: _typing, files: _f, filesN: _n, ...base } = room();
    const resumed = apply(old, {
      t: "state",
      ...base,
      messages: [],
      epicsSame: true,
      resume: true,
      filesPatch: { changed: [{ ...file("f3"), ts: 3 }], removed: ["f1"] },
      filesN: 2,
    });
    expect(resumed.files?.map((f) => f.id)).toEqual(["f3", "f2"]);
    expect(resumed.filesAll).toBe(true);
    expect(resumed.filesN).toBe(2);
    expect("filesPatch" in resumed).toBe(false);
    // The short list (an app without fp, or too many changes) still means "not all".
    const reset = apply(old, {
      t: "state",
      ...base,
      messages: [],
      epicsSame: true,
      resume: true,
      files: [file("f3")],
      filesN: 3,
    });
    expect(reset.filesAll).toBeUndefined();
  });

  test("non-snapshot events from a previous room are ignored", () => {
    const initial = room();
    expect(
      reduceRoom(initial, { t: "msg", m: message(9) }, "another-room"),
    ).toBe(initial);
    expect(reduceRoom(null, { t: "msg", m: message(9) }, roomId)).toBeNull();
  });

  test("stale epic document is invalidated then recovered without losing other docs", () => {
    const initial = room({
      doc: "room overview",
      docs: { a: "outdated", b: "retain" },
    });
    const stale = apply(initial, { t: "doc", epic: "a", stale: true });
    expect(stale.docs).toEqual({ b: "retain" });
    expect(stale.doc).toBe("room overview");
    const recovered = apply(stale, {
      t: "doc",
      epic: "a",
      text: "reloaded",
      fetched: true,
    });
    expect(recovered.docs).toEqual({ a: "reloaded", b: "retain" });
    expect(initial.docs).toEqual({ a: "outdated", b: "retain" });
    const overview = apply(recovered, { t: "doc", text: "new overview" });
    expect(overview.doc).toBe("new overview");
    expect(overview.docs).toEqual(recovered.docs);
  });

  test("store apply publishes successive snapshots and get agrees with subscriptions", () => {
    const store = createRoomStore();
    const snapshots: (Room | null)[] = [];
    const unsubscribe = store.subscribe((s) => snapshots.push(s));
    store.replace(room());
    const result = store.apply({ t: "msg", m: message(3) }, roomId);
    expect(store.get()).toBe(result);
    expect(snapshots.at(-1)).toBe(result);
    expect(result?.messages.map((m) => m.id)).toEqual([2, 3]);
    unsubscribe();
  });
});

test("msgCard replaces only an existing live card without losing message identity or origins", () => {
  const initial = room({
    messages: [{ ...message(2), card: "old" }, message(3)],
    origins: [{ ...message(2), card: "old" }],
  });
  const next = apply(initial, { t: "msgCard", id: 2, card: "new" });
  expect(next.messages[0]).toEqual({ ...initial.messages[0], card: "new" });
  expect(next.messages[1]).toEqual(initial.messages[1]);
  expect(next.origins?.[0].card).toBe("new");
  expect(initial.messages[0].card).toBe("old");
  expect(
    apply(next, { t: "msgCard", id: 99, card: "missing" }).messages,
  ).toHaveLength(2);
});

test("live card updates cannot mutate a different room", () => {
  const initial = room();
  expect(
    reduceRoom(
      initial,
      { t: "msgCard", id: 2, card: "other room" },
      "different-room",
    ),
  ).toBe(initial);
});

test("person-targeted openSide contributes only exact validated file metadata without rewriting known versions", () => {
  const first = file("aa", "report.html"),
    existing = room({ files: [first], filesN: 1, filesAll: true });
  expect(
    apply(existing, { t: "openSide", file: { ...first, name: "changed" } }),
  ).toBe(existing);
  const next = apply(existing, {
    t: "openSide",
    file: file("bb", "report.html"),
  });
  expect(next.files?.map((item) => item.id)).toEqual(["bb", "aa"]);
  expect(next.filesN).toBe(1);
  expect(next.filesAll).toBe(true);
});

describe("epics delta on resume (Gimenes #6066)", () => {
  const { id: _id, typing: _typing, ...base } = room();
  test("an ed=1 resume merges the changed threads by id in the Book's order", () => {
    const old = room({ epics: [epic("a"), epic("b"), epic("c")], eh: "h1" });
    const resumed = apply(old, {
      t: "state",
      ...base,
      messages: [],
      epics: [epic("b", "b renamed"), epic("d")],
      epicsOrder: ["d", "a", "b"],
      resume: true,
      eh: "h2",
    });
    expect(resumed.epics.map((e) => [e.id, e.title])).toEqual([
      ["d", "d"],
      ["a", "a"],
      ["b", "b renamed"],
    ]);
    expect(resumed.eh).toBe("h2");
    expect("epicsOrder" in resumed).toBe(false);
  });
  test("an order naming a thread the room lacks keeps the room's and drops its eh", () => {
    const old = room({ eh: "h1" });
    const resumed = apply(old, {
      t: "state",
      ...base,
      messages: [],
      epics: [],
      epicsOrder: ["a", "zz"],
      resume: true,
      eh: "h2",
    });
    expect(resumed.epics.map((e) => e.id)).toEqual(["a", "b"]);
    expect(resumed.eh).toBeUndefined();
  });
  test("a live push carries the Book's eh", () => {
    const old = room({ eh: "h1" });
    expect(apply(old, { t: "epics", epics: [epic("z")], eh: "h3" }).eh).toBe(
      "h3",
    );
    expect(
      apply(old, {
        t: "epicsPatch",
        changed: [epic("a", "x")],
        order: ["a", "b"],
        eh: "h4",
      }).eh,
    ).toBe("h4");
  });
});

describe("the threads a room holds whole (full)", () => {
  const inThread = (id: number, thread: string): Message => ({
    ...message(id),
    thread,
  });
  test("full keeps a thread only when the room holds as many of its messages as counts says", () => {
    const held = {
      messages: [inThread(1, "a"), inThread(2, "a"), inThread(3, "b")],
      counts: { a: 2, b: 2, c: 1 },
      countsAt: 3,
    };
    expect(wholeThreads({ ...held, full: ["a", "b", "c"] })).toEqual(["a"]);
    // No count for the thread (or no counts at all): it cannot be checked, so it is not whole.
    expect(wholeThreads({ ...held, full: ["a", "d"] })).toEqual(["a"]);
    expect(wholeThreads({ messages: held.messages, full: ["a"] })).toEqual([]);
    // A message newer than countsAt is not in the count: it does not stand in for an older one that is missing.
    expect(
      wholeThreads({
        messages: [inThread(2, "a"), inThread(4, "a")],
        counts: { a: 2 },
        countsAt: 3,
        full: ["a"],
      }),
    ).toEqual([]);
    // A room with no full list keeps none.
    expect(wholeThreads({ ...held })).toBeUndefined();
    expect(wholeThreads({ ...held, full: [] })).toEqual([]);
  });
  test("a resume keeps in full only the threads whose messages the room has; a whole state keeps the server's list", () => {
    const state = {
      t: "state" as const,
      ...room(),
      messages: [inThread(1, "a"), inThread(2, "main")],
      counts: { a: 1, b: 1, main: 1 },
      countsAt: 2,
      full: ["a", "b", "main"],
    };
    expect(reduceRoom(null, state, roomId)?.full).toEqual(["a", "b", "main"]);
    const old = room({ messages: [inThread(1, "a")] });
    expect(
      reduceRoom(
        old,
        { ...state, messages: [inThread(2, "main")], resume: true },
        roomId,
      )?.full,
    ).toEqual(["a", "main"]);
  });
});
