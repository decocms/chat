// What a room's agents session (web/features/agents/room.ts) tells, and when: the room's page draws from each change in
// its tick (web/features/room-scope/controller.ts), and a request starts after the state that says so. The same steps,
// in the same order, passed when its state was a Svelte store.
//   bun test scripts/room-agent-order.test.ts
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import type { Room } from "../shared/room";
import type { AgentsResult } from "../shared/schemas";
import { createAgentAccountSession } from "../web/features/agents/account";
import { AgentsFailure, type AgentsApi } from "../web/features/agents/api";
import {
  createRoomAgentSession,
  type RoomAgentSession,
  type RoomAgentState,
} from "../web/features/agents/room";

const now = (session: RoomAgentSession) => get(session.state);
/** Hears each change in its tick, and not the state of now. */
function hear(
  session: RoomAgentSession,
  listener: (value: RoomAgentState) => void,
) {
  let first = true;
  const stop = session.state.subscribe((value) => {
    if (!first) listener(value);
  });
  first = false;
  return stop;
}

const settle = async () => {
  for (let i = 0; i < 60; i++) await Promise.resolve();
};
function stopped() {
  let id = 0,
    at = 1_000_000;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    now: () => at,
    schedule(run: () => void, ms: number) {
      due.set(++id, { run, ms });
      return id;
    },
    cancel: (timer: unknown) => void due.delete(timer as number),
    waiting: () => due.size,
    async pass(ms: number) {
      at += ms;
      for (const [timer, one] of [...due])
        if (one.ms === ms) {
          due.delete(timer);
          one.run();
        }
      await settle();
    },
  };
}
const data = (on: boolean, mine: object[] = []) =>
  ({
    agents: [],
    sandboxes: [],
    claude_on: on,
    mine,
  }) as unknown as AgentsResult;
const room = (members = ["me"], messages: object[] = []) =>
  ({
    id: "r",
    me: "me",
    members,
    book: { title: "Sala", owner: "me" },
    messages,
  }) as unknown as Room;

/** A session whose log has each told state and each call, in order. A call says the state that it reads at once. */
function open() {
  const log: string[] = [],
    replies: { yes(value: unknown): void; no(error: unknown): void }[] = [],
    clock = stopped();
  const line = (value: RoomAgentState) =>
    [
      value.room ? "room" : "-",
      value.data ? (value.data.claude_on ? "on" : "off") : "-",
      value.data?.mine?.map((one) => `${one.id}:${one.on}`).join() || "-",
      value.loading ? "loading" : "-",
      value.readError || "-",
      value.togglePhase,
      value.toggleError || "-",
      value.dismissPhase,
      value.dismissId ?? "-",
    ].join(" ");
  const call = (name: string) => () => {
    log.push(`${name} < ${line(now(session))}`);
    return new Promise<never>((yes, no) => void replies.push({ yes, no }));
  };
  const session: RoomAgentSession = createRoomAgentSession(
    "me",
    "r",
    {
      identity: call("who"),
      room: call("read"),
      toggle: call("toggle"),
      delivery: call("delivery"),
      removeAgent: call("remove"),
    } as unknown as AgentsApi,
    createAgentAccountSession("me", {
      api: { grants: () => new Promise(() => {}) } as unknown as AgentsApi,
      clock,
    }),
    {
      origin: "https://x.test",
      clock,
      runnerFetch: () => Promise.reject(new Error("no runner")),
      onData: (value) => log.push(`onData ${!!value} < ${line(now(session))}`),
      onChanged: () => log.push(`onChanged < ${line(now(session))}`),
      onUnauthorized: () => log.push(`onUnauthorized < ${line(now(session))}`),
    },
  );
  session.setRequest(((command: { t: string }) => call(command.t)()) as never);
  const stop = hear(session, (value) => {
    // Who hears it and asks the session reads the same state.
    expect(now(session)).toBe(value);
    log.push(line(value));
  });
  return {
    session,
    clock,
    stop,
    /** What happened since the last time. */
    took: () => log.splice(0),
    async yes(value: unknown) {
      replies.shift()!.yes(value);
      await settle();
    },
    async no(status: number, code = "x") {
      replies.shift()!.no(new AgentsFailure(code, status));
      await settle();
    },
  };
}

test("it opens, turns your agent on and off, and a failure stays until the next read", async () => {
  const w = open();
  w.session.sync(room(), "main", [], false);
  await settle();
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room - - - - idle - idle -",
      "room - - loading - idle - idle -",
      "room - - loading - idle - idle -",
      "read < room - - loading - idle - idle -",
    ]
  `);
  await w.yes(data(false));
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room off - - - idle - idle -",
      "onData true < room off - - - idle - idle -",
    ]
  `);
  void w.session.toggle();
  await settle();
  await w.yes({ ok: true, claude_on: true });
  await w.yes(data(true));
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room off - - - idle - idle -",
      "room off - - - pending - idle -",
      "toggle < room off - - - pending - idle -",
      "room off - - - idle - idle -",
      "room on - - - idle - idle -",
      "onChanged < room on - - - idle - idle -",
      "room on - loading - idle - idle -",
      "read < room on - loading - idle - idle -",
      "room on - - - idle - idle -",
      "onData true < room on - - - idle - idle -",
    ]
  `);
  void w.session.toggle();
  await settle();
  await w.no(400);
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room on - - - pending - idle -",
      "toggle < room on - - - pending - idle -",
      "room on - - - error toggle-failed idle -",
    ]
  `);
  await w.clock.pass(10_000);
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room on - - - error toggle-failed idle -",
    ]
  `);
  w.session.detach();
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "- - - - - error toggle-failed idle -",
    ]
  `);
  w.session.dispose();
  w.stop();
  expect(w.clock.waiting()).toBe(0);
});

test("a switch and a removal show at once, and the read that follows decides", async () => {
  const w = open(),
    mine = [
      { id: "a", name: "a", on: false, machine: "m" },
      { id: "b", name: "b", on: true, machine: "m" },
    ];
  w.session.sync(room(), "main", [], false);
  await settle();
  await w.yes(data(true, mine));
  w.took();
  void w.session.delivery({ agent: "a" }, true);
  expect(now(w.session).data?.mine?.[0]?.on).toBe(true);
  await settle();
  await w.no(500);
  await w.yes(data(true, mine));
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room on a:true,b:true - - idle - idle -",
      "delivery < room on a:true,b:true - - idle - idle -",
      "room on a:true,b:true loading - idle - idle -",
      "read < room on a:true,b:true loading - idle - idle -",
      "room on a:false,b:true - - idle - idle -",
      "onData true < room on a:false,b:true - - idle - idle -",
    ]
  `);
  void w.session.removeAgent("b");
  await settle();
  await w.yes({ ok: true });
  await w.yes(data(true, mine.slice(0, 1)));
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room on a:false - - idle - idle -",
      "remove < room on a:false - - idle - idle -",
      "onChanged < room on a:false - - idle - idle -",
      "room on a:false loading - idle - idle -",
      "read < room on a:false loading - idle - idle -",
      "room on a:false - - idle - idle -",
      "onData true < room on a:false - - idle - idle -",
    ]
  `);
  w.session.dispose();
  w.stop();
});

test("the session is over in the middle of a switch: all goes, and nothing is told after the end", async () => {
  const w = open();
  w.session.sync(room(), "main", [], false);
  await settle();
  await w.yes(data(false));
  w.took();
  void w.session.delivery({ all: true }, true);
  await settle();
  await w.no(401, "unauthenticated");
  expect(w.took()).toMatchInlineSnapshot(`
    [
      "room on - - - idle - idle -",
      "delivery < room on - - - idle - idle -",
      "- - - - denied idle - idle -",
      "onData false < - - - - denied idle - idle -",
      "onUnauthorized < - - - - denied idle - idle -",
    ]
  `);
  void w.session.refresh(true);
  await settle();
  w.session.dispose();
  w.took();
  await w.no(500);
  await w.clock.pass(10_000);
  expect(w.took()).toEqual([]);
  w.stop();
});

test("who stops listening while it is told hears nothing more", async () => {
  const w = open(),
    heard: string[] = [];
  const first = hear(w.session, () => {
    heard.push("first");
    second();
  });
  const second = hear(w.session, () => heard.push("second"));
  w.session.sync(room(), "main", [], false);
  expect(heard.length).toBeGreaterThan(0);
  const after = heard.filter((one) => one === "second").length;
  w.session.dismissBanner("start");
  expect(heard.filter((one) => one === "second").length).toBe(after);
  first();
  w.session.dispose();
  w.stop();
});
