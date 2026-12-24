import { describe, expect, test } from "bun:test";
import type { Ack, Message, Room } from "../shared/room";
import { messageFooters, RESUME_WAIT } from "../web/features/chat/model";
import {
  createPresenceLines,
  openRequest,
  withWorkers,
} from "../web/features/chat/presenceLine";

// The line under a message (docs/agents_deliberate_decisions.md, feat/presence-reserved-line).
const NOW = new Date(2026, 0, 15, 12).getTime();
const ANA = "ana@example.test",
  BRUNO = "bruno@example.test";
const msg = (id: number, extra: Partial<Message> = {}): Message => ({
  id,
  thread: "main",
  author: ANA,
  text: `m${id}`,
  ts: NOW - 60_000 + id * 1000,
  ...extra,
});
const ack = (msg_id: number, extra: Partial<Ack> = {}): Ack => ({
  msg_id,
  email: ANA,
  who: "claude",
  name: "claude",
  kind: "claude",
  agent_id: "a_1",
  status: "doing",
  ts: NOW - 1000,
  ...extra,
});
const roomOf = (messages: Message[], extra: Partial<Room> = {}) =>
  ({
    id: "r",
    me: ANA,
    members: [ANA, BRUNO],
    messages,
    acks: [],
    receipts: [],
    epics: [],
    ...extra,
  }) as unknown as Room;
const person = (email: string, read: number) => ({
  email,
  who: email,
  person: true,
  read,
  delivered: read,
});
/** Rows as Chat.svelte gives them: each list is a run; `!` marks a message with something under it. */
const rows = (...runs: string[][]) =>
  runs.flatMap((run) => {
    const keys: string[] = [];
    return run.map((item) => {
      const key = item.replace("!", "");
      keys.push(key);
      return { key, run: keys, needed: item.endsWith("!"), faces: [] };
    });
  });
const lines = (
  see: ReturnType<typeof createPresenceLines>["see"],
  ...args: Parameters<typeof see>
) => [...see(...args).lines];

describe("which messages have the line", () => {
  test("the last message always, another one only with content", () => {
    const { see } = createPresenceLines();
    expect(lines(see, "r", rows(["a!"], ["b"], ["c"]))).toEqual(["a", "c"]);
    expect(lines(see, "r", [])).toEqual([]);
  });
  test("one line in a run, at its end", () => {
    const { see } = createPresenceLines();
    expect(lines(see, "r", rows(["a", "b"]))).toEqual(["b"]);
    expect(lines(see, "r", rows(["a", "b", "c"]))).toEqual(["c"]);
  });
  test("a line that empties closes only with the next message", () => {
    const { see } = createPresenceLines();
    see("r", rows(["a!"], ["b"]));
    expect(lines(see, "r", rows(["a"], ["b"]))).toEqual(["a", "b"]);
    expect(lines(see, "r", rows(["a"], ["b"]))).toEqual(["a", "b"]);
    expect(lines(see, "r", rows(["a"], ["b"], ["c"]))).toEqual(["c"]);
  });
  test("a reader further up keeps the empty lines", () => {
    const { see } = createPresenceLines();
    see("r", rows(["a!"], ["b"]));
    expect(
      lines(see, "r", rows(["a"], ["b"], ["c"]), { following: false }),
    ).toEqual(["a", "c"]);
  });
  test("a deleted or moved last message gives the line to the one before", () => {
    const { see } = createPresenceLines();
    see("r", rows(["a"], ["b"]));
    expect(lines(see, "r", rows(["a"]))).toEqual(["a"]);
  });
  test("older pages bring no empty line", () => {
    const { see } = createPresenceLines();
    see("r", rows(["c"], ["d"]));
    expect(lines(see, "r", rows(["a"], ["b!"], ["c"], ["d"]))).toEqual([
      "b",
      "d",
    ]);
  });
  test("another conversation starts new", () => {
    const { see } = createPresenceLines();
    see("r:main", rows(["a!"], ["b"]));
    expect(lines(see, "r:t", rows(["a"], ["b"]))).toEqual(["b"]);
  });
});

describe("faces that fade in", () => {
  const row = (key: string, run: string[], faces: string[]) => ({
    key,
    run,
    needed: faces.length > 0,
    faces,
  });
  test("only those after the first draw, and not one that goes to the end of its run", () => {
    const { see } = createPresenceLines();
    expect(see("r", [row("a", ["a"], ["x"])]).fresh.size).toBe(0);
    expect([...see("r", [row("a", ["a"], ["x", "y"])]).fresh]).toEqual(["a|y"]);
    const after = see("r", [
      row("a", ["a"], []),
      row("b", ["a", "b"], ["x", "y"]),
    ]);
    expect(after.fresh.has("b|x")).toBe(false);
    expect(after.fresh.has("b|y")).toBe(false);
  });
  test("none while the room is not live", () => {
    const { see } = createPresenceLines();
    see("r", [row("a", ["a"], [])], { live: false });
    expect(see("r", [row("a", ["a"], ["x"])]).fresh.size).toBe(0);
  });
});

describe("an open request", () => {
  const refs = (addresses = true) =>
    ({
      agents: [{ agent_id: "a_1", start: 0, end: 5, addresses }],
    }) as unknown as Message["refs"];
  test("names an agent that gave no sign yet", () => {
    const request = msg(1, { refs: refs() });
    expect(openRequest(roomOf([request]), request, NOW)).toBe(true);
    expect(openRequest(roomOf([request]), msg(1), NOW)).toBe(false);
    const quoted = msg(1, { refs: refs(false) });
    expect(openRequest(roomOf([quoted]), quoted, NOW)).toBe(false);
  });
  test("ends with the ack, the agent's post, a delete, or time", () => {
    const request = msg(1, { refs: refs() });
    expect(
      openRequest(roomOf([request], { acks: [ack(1)] }), request, NOW),
    ).toBe(false);
    expect(
      openRequest(
        roomOf([request, msg(2, { kind: "agent", agent_id: "a_1" })]),
        request,
        NOW,
      ),
    ).toBe(false);
    expect(
      openRequest(
        roomOf([request]),
        { ...request, deleted: NOW } as never,
        NOW,
      ),
    ).toBe(false);
    expect(openRequest(roomOf([request]), request, NOW + RESUME_WAIT)).toBe(
      false,
    );
  });
});

describe("what a run's line has", () => {
  test("the status of an earlier message goes to the end and says which", () => {
    const footers = messageFooters(
      roomOf([msg(1), msg(2)], { acks: [ack(1)] }),
      "main",
      NOW,
    );
    expect(footers.has(1)).toBe(false);
    expect(footers.get(2)?.statuses.map((s) => [s.kind, s.on])).toEqual([
      ["doing", { id: 1, nth: 1 }],
    ]);
  });
  test("a reader of the first messages only says how many", () => {
    const at = (read: number) =>
      messageFooters(
        roomOf([msg(1), msg(2), msg(3)], { receipts: [person(BRUNO, read)] }),
        "main",
        NOW,
      ).get(3)?.readers[0];
    expect([at(1)?.read, at(1)?.upTo]).toEqual([false, 1]);
    expect([at(2)?.read, at(2)?.upTo]).toEqual([false, 2]);
    expect([at(3)?.read, at(3)?.upTo]).toEqual([true, undefined]);
  });
  test("your unsent message ends your run", () => {
    const unsent = msg(-1, { ts: NOW });
    const footers = messageFooters(
      roomOf([msg(1)], { receipts: [person(BRUNO, 1)] }),
      "main",
      NOW,
      undefined,
      [unsent],
    );
    expect(footers.has(1)).toBe(false);
    expect(footers.get(-1)?.readers[0]?.upTo).toBe(1);
  });
  test("a deleted end gives them back to the message before", () => {
    const footers = messageFooters(
      roomOf([msg(1)], { acks: [ack(1)], receipts: [person(BRUNO, 1)] }),
      "main",
      NOW,
    );
    expect(footers.get(1)?.statuses[0]?.on).toBeUndefined();
    expect(footers.get(1)?.readers[0]?.upTo).toBeUndefined();
  });
});

describe("agents at work on the last line", () => {
  const worker = { who: "claude", email: ANA, name: "claude" };
  test("one on this message keeps its status, one elsewhere is added", () => {
    const footer = messageFooters(
      roomOf([msg(1)], { acks: [ack(1)] }),
      "main",
      NOW,
    ).get(1);
    expect(withWorkers(footer, [worker])?.statuses).toHaveLength(1);
    expect(withWorkers(undefined, [worker])?.statuses[0]?.work?.elsewhere).toBe(
      true,
    );
    expect(withWorkers(footer, [])).toBe(footer);
  });
  test("it names the task and the thread", () => {
    const task = { title: "Testes", k: 3, n: 5 },
      epic = { id: "e1", title: "Login" };
    expect(
      withWorkers(undefined, [{ ...worker, epic }], task)?.statuses[0]?.work,
    ).toEqual({ epic, task, elsewhere: true });
  });
});
