// The notice of an agent that stopped at a question: who sees what, and on which line.
import { describe, expect, test } from "bun:test";
import type { Ack, Message, Room } from "../shared/room";
import { ASK_LIFE_MS } from "../shared/room";
import { acksFor } from "../src/privateAsk";
import {
  ackStatuses,
  messageFooters,
  threadWorkers,
} from "../web/features/chat/model";
import {
  agentStopped,
  noticeStopped,
  ownStopped,
  stoppedAgents,
  stoppedAsWork,
  stoppedWait,
} from "../web/features/chat/stopped";

const NOW = new Date(2026, 0, 15, 12).getTime();
const ANA = "ana@example.test",
  BRUNO = "bruno@example.test";
const msg = (id: number, extra: Partial<Message> = {}): Message => ({
  id,
  thread: "main",
  author: id % 2 ? ANA : BRUNO,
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
  status: "blocked",
  ts: NOW - 1000,
  ...extra,
});
const ask = (id: number, extra: Partial<Message> = {}) =>
  msg(id, {
    kind: "agent",
    author: ANA,
    agent_id: "a_1",
    agent_name: "claude",
    text: "❓ Seu Claude pergunta: qual?",
    choices: JSON.stringify({ options: ["a", "b"], multi: false }),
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
/** What each line says, as Chat.svelte builds them. */
const drawn = (room: Room, last: number) => {
  const stopped = stoppedAgents(room, NOW);
  const footers = new Map(
    messageFooters(room, "main", NOW, ackStatuses(room, NOW)),
  );
  const working = noticeStopped(
    footers,
    last,
    threadWorkers(stoppedAsWork(room, stopped, NOW), "main", NOW),
    stopped,
    room.me,
  );
  return {
    working: working.map((w) => w.name),
    lines: [...footers].flatMap(([id, f]) =>
      f.statuses.map((s) => [id, s.ack.name, s.kind]),
    ),
    slot: ownStopped(room, "main", NOW).map((at) => [at.ack.name, at.ask?.id]),
  };
};

test("the reason goes to the agent's person only", () => {
  const rows = [
    { email: ANA, note: "rm -rf dist", id: 1 },
    { email: BRUNO, note: null, id: 2 },
  ];
  expect(acksFor(rows, ANA)).toEqual(rows);
  expect(acksFor(rows, BRUNO)[0]).toEqual({ email: ANA, note: null, id: 1 });
  expect(acksFor(rows, "")[0]!.note).toBeNull();
  expect(acksFor([{ email: ANA, note: "" }], ANA)[0]!.note).toBeNull();
});

describe("the notice's line", () => {
  test("another person's: on the last line, once, and the agent is not at work", () => {
    const room = roomOf([msg(1), msg(2), msg(3)], {
      acks: [ack(1)],
      me: BRUNO,
    });
    expect(drawn(room, 3)).toEqual({
      working: [],
      lines: [[3, "claude", "blocked"]],
      slot: [],
    });
  });
  test("yours: only in the composer's slot", () => {
    const room = roomOf([msg(1), msg(2), msg(3)], { acks: [ack(1)] });
    expect(drawn(room, 3)).toEqual({
      working: [],
      lines: [],
      slot: [["claude", undefined]],
    });
  });
  test("two agents of one person: only the stopped one", () => {
    const room = roomOf([msg(1), msg(2)], {
      acks: [
        ack(1),
        ack(1, { name: "codex", agent_id: "a_2", status: "doing" }),
      ],
    });
    expect(drawn(room, 2).working).toEqual(["codex"]);
  });
  test("an old blocked ack of an agent that works since says nothing", () => {
    const room = roomOf([msg(1), msg(3)], {
      acks: [ack(1, { ts: NOW - 5000 }), ack(3, { status: "doing" })],
    });
    expect(drawn(room, 3)).toEqual({
      working: ["claude"],
      lines: [[3, "claude", "doing"]],
      slot: [],
    });
  });
  test("its question in the room comes first, also while it reads as at work", () => {
    for (const status of ["blocked", "doing"]) {
      const room = roomOf([msg(1), ask(4, { thread: "t" })], {
        acks: [ack(1, { status })],
      });
      expect(drawn(room, 1)).toMatchObject({
        lines: [],
        slot: [["claude", 4]],
      });
    }
  });
  test("its question in this thread is in the slot itself: no second row", () => {
    const room = roomOf([msg(1), ask(4)], { acks: [ack(1)] });
    expect(drawn(room, 1)).toMatchObject({ lines: [], slot: [] });
  });
});

describe("the question in the room", () => {
  const asked = (m: Message, extra: Partial<Room> = {}) =>
    stoppedAgents(roomOf([msg(1), m], { acks: [ack(1)], ...extra }), NOW).get(
      `claude|${ANA}`,
    )?.ask;
  test("open, yours and not too old", () => {
    expect(asked(ask(4))).toEqual({ id: 4, thread: "main" });
    expect(asked(ask(4), { me: BRUNO })).toBeUndefined();
    expect(asked(ask(4, { ts: NOW - ASK_LIFE_MS - 1 }))).toBeUndefined();
    expect(asked(ask(4, { text: "Qual das duas?" }))).toBeUndefined();
    expect(
      asked(
        ask(4, {
          choices: JSON.stringify({
            options: ["a", "b"],
            multi: false,
            closed: "terminal",
          }),
        }),
      ),
    ).toBeUndefined();
  });
  test("the agents list reads it by the agent's id", () => {
    const at = stoppedAgents(roomOf([msg(1)], { acks: [ack(1)] }), NOW);
    expect(agentStopped(at, ANA, { id: "a_1", name: "renamed" })).toBe(
      "screen",
    );
    expect(agentStopped(at, ANA, { id: "a_9", name: "claude" })).toBe(
      undefined,
    );
  });
});

test("two of your agents stopped: Feito is for the one on the row, whatever the order of the waits", () => {
  const room = roomOf([msg(1), msg(3)], {
    acks: [
      ack(1, { ts: NOW - 5_000 }),
      ack(3, { who: "codex", name: "codex", agent_id: "a_2" }),
    ],
  });
  const own = ownStopped(room, "main", NOW);
  expect(own).toHaveLength(2);
  for (const waits of [
    [{ ref: "b1" }, { ref: "b3" }],
    [{ ref: "m1" }, { ref: "b3" }, { ref: "b1" }],
  ])
    for (const { ack } of own)
      expect(stoppedWait(waits, ack)?.ref).toBe(`b${ack.msg_id}`);
  expect(stoppedWait([{ ref: "b3" }], own[0]!.ack)?.ref).toBe(
    own[0]!.ack.msg_id === 3 ? "b3" : undefined,
  );
});
