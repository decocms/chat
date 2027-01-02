// What the account's agents and this computer's runner say at the moment that they call somebody: a request, a timer,
// the room's agents (they hear each change of the account's, in its tick). The same steps, in the same order, passed
// when these sessions were Svelte stores.
//   bun test scripts/agent-order.test.ts
import { expect, test } from "bun:test";
import type { AgentGrantsResult, AgentsResult } from "../shared/schemas";
import type { Room } from "../shared/room";
import { createAgentAccountSession } from "../web/features/agents/account";
import { AgentsFailure, type AgentsApi } from "../web/features/agents/api";
import {
  createRoomAgentSession,
  type RoomAgentState,
} from "../web/features/agents/room";
import {
  createLocalRunner,
  runnerStateOf,
} from "../web/features/agents/runner";
import type { Reading } from "../web/lib/cell.svelte";

const now = <T>(state: Reading<T>) => state.peek();

const settle = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
function answers<T>() {
  const open: { yes(value: T): void; no(error: unknown): void }[] = [];
  return {
    ask: () => new Promise<T>((yes, no) => void open.push({ yes, no })),
    waiting: () => open.length,
    async yes(value: T) {
      open.shift()!.yes(value);
      await settle();
    },
    async no(error: unknown) {
      open.shift()!.no(error);
      await settle();
    },
  };
}
/** A clock that moves only when a test says so. */
function stopped() {
  let id = 0,
    at = 0;
  const due = new Map<number, { run: () => void; ms: number }>();
  return {
    now: () => at,
    schedule(run: () => void, ms: number) {
      due.set(++id, { run, ms });
      return id;
    },
    cancel: (timer: unknown) => void due.delete(timer as number),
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
const grants = (...ids: string[]) =>
  ({ agents: ids.map((id) => ({ id })) }) as unknown as AgentGrantsResult;
const blank = {
  grants: null,
  loading: false,
  readError: "",
  phase: "idle",
  error: "",
};

test("account: loading before the read, a poll while there is no agent, and a revoke that the list confirms", async () => {
  const log: unknown[] = [],
    read = answers<AgentGrantsResult>(),
    write = answers<{ ok: true }>(),
    clock = stopped();
  const say = () => {
    const { grants, loading, readError, phase, error } = now(session.state);
    return [
      grants?.agents.map((grant) => grant.id) ?? null,
      loading,
      readError,
      phase,
      error,
    ];
  };
  const session = createAgentAccountSession("me", {
    api: {
      grants: () => (log.push(["read", ...say()]), read.ask()),
      revoke: () => (log.push(["revoke", ...say()]), write.ask()),
    } as unknown as AgentsApi,
    clock,
    onChanged: () => log.push(["changed", ...say()]),
  });
  const stop = session.watch();
  log.push(["watched", ...say()]);
  await settle();
  await read.yes(grants());
  log.push(["none", ...say()]);
  await clock.pass(4000);
  await read.yes(grants("a", "b"));
  log.push(["two", ...say()]);
  void session.revoke(["a"]);
  await settle();
  await write.yes({ ok: true });
  await read.yes(grants("b"));
  log.push(["one", ...say()]);
  void session.revoke(["b"]);
  await settle();
  await write.no(new AgentsFailure("x", 500));
  while (read.waiting()) await read.yes(grants("b"));
  log.push(["not sure", ...say()]);
  session.review();
  log.push(["reviewed", ...say()]);
  void session.refresh();
  stop();
  log.push(["left", ...say()]);
  session.dispose();
  expect(now(session.state)).toEqual(blank as never);
  expect(log).toEqual([
    ["watched", null, true, "", "idle", ""],
    ["read", null, true, "", "idle", ""],
    ["none", [], false, "", "idle", ""],
    ["read", [], true, "", "idle", ""],
    ["two", ["a", "b"], false, "", "idle", ""],
    ["revoke", ["a", "b"], false, "", "pending", ""],
    ["changed", ["a", "b"], false, "", "pending", ""],
    ["read", ["a", "b"], true, "", "pending", ""],
    ["one", ["b"], false, "", "idle", ""],
    ["revoke", ["b"], false, "", "pending", ""],
    ["read", ["b"], true, "", "unconfirmed", "unconfirmed"],
    ["not sure", ["b"], false, "", "unconfirmed", "unconfirmed"],
    ["reviewed", ["b"], false, "", "idle", ""],
    ["left", ["b"], false, "", "idle", ""],
  ]);
});

test("account: a session that ended is told after the state is empty, and comes back only for the same person", async () => {
  const log: unknown[] = [],
    read = answers<AgentGrantsResult>();
  let who = "me";
  const session = createAgentAccountSession("me", {
    api: {
      grants: read.ask,
      identity: async () => who,
    } as unknown as AgentsApi,
    clock: stopped(),
    onUnauthorized: () => log.push(["out", now(session.state)]),
    onIdentityProved: () => log.push(["proved", now(session.state).grants]),
  });
  void session.refresh();
  await settle();
  await read.no(new AgentsFailure("unauthenticated", 401));
  log.push(["end", now(session.state), session.current()]);
  who = "other";
  await session.refresh();
  log.push(["other", now(session.state).readError]);
  who = "me";
  void session.refresh();
  await settle();
  await read.yes(grants("a"));
  log.push([now(session.state).grants, session.current()]);
  const empty = { ...blank, readError: "read-failed" };
  expect(log).toEqual([
    ["out", empty],
    ["end", empty, false],
    ["other", "read-failed"],
    ["proved", null],
    [grants("a"), true],
  ]);
});

test("account: a revoke that the list does not confirm, and a first agent that a visible page finds", async () => {
  const read = answers<AgentGrantsResult>(),
    write = answers<{ ok: true }>(),
    clock = stopped();
  const session = createAgentAccountSession("me", {
    api: { grants: read.ask, revoke: write.ask } as unknown as AgentsApi,
    clock,
  });
  const stop = session.watch();
  await settle();
  await read.yes(grants("a"));
  void session.revoke(["a"]);
  await settle();
  await write.yes({ ok: true });
  while (read.waiting()) await read.yes(grants("a"));
  expect(now(session.state)).toMatchObject({
    phase: "unconfirmed",
    error: "canonical-unconfirmed",
    grants: grants("a"),
  });
  session.review();
  expect(now(session.state).phase).toBe("idle");

  // Nobody has an agent, and the reads for one ended after a failure.
  void session.refresh(true);
  await settle();
  await read.yes(grants());
  expect(session.onVisibleGrants()).toBeUndefined();
  void session.refresh(true);
  await settle();
  await read.no(new TypeError("no network"));
  expect(now(session.state).readError).toBe("read-failed");
  const found = session.onVisibleGrants()!;
  found(grants());
  expect(now(session.state).readError).toBe("read-failed");
  found(grants("b"));
  expect(now(session.state)).toMatchObject({
    grants: grants("b"),
    readError: "",
  });
  found(grants("c"));
  expect(now(session.state).grants).toEqual(grants("b"));
  stop();
  session.dispose();
});

test("account and room: the room hears each change of the account in its tick", async () => {
  const read = answers<AgentGrantsResult>(),
    room = answers<AgentsResult>(),
    clock = stopped();
  const account = createAgentAccountSession("me", {
    api: { grants: read.ask } as unknown as AgentsApi,
    clock,
  });
  const session = createRoomAgentSession(
    "me",
    "r",
    { room: room.ask } as unknown as AgentsApi,
    account,
    {
      origin: "https://x.test",
      clock,
      runnerFetch: () => Promise.reject(new Error("no runner")),
    },
  );
  const seen: unknown[] = [];
  const look = (value: RoomAgentState) => {
    const last = [value.hasAgent, value.setupFeedback, value.readError];
    if (JSON.stringify(seen.at(-1)) !== JSON.stringify(last)) seen.push(last);
  };
  look(now(session.state));
  const stop = session.changed.on(look);
  session.sync(
    {
      id: "r",
      me: "me",
      members: ["me"],
      book: { title: "Sala", owner: "me" },
      messages: [],
    } as unknown as Room,
    "main",
    [],
    false,
  );
  await settle();
  await room.yes({
    agents: [],
    sandboxes: [],
    claude_on: false,
  } as unknown as AgentsResult);
  await read.yes(grants());
  expect(now(session.state).hasAgent).toBe(false);
  // The first agent: the account's list arrives, and the room says it before anyone else's turn.
  let at: unknown = null;
  const grant = session.changed.on((value) => {
    if (value.hasAgent && at === null) at = now(account.state).grants;
  });
  await clock.pass(4000);
  await read.yes(grants("a"));
  grant();
  expect(at).toEqual(grants("a"));
  expect(now(session.state).setupFeedback).toBe(true);
  await clock.pass(6000);
  // The room refuses you: its copy is empty until the account's next change, that gives it back.
  void session.refresh(true);
  await settle();
  await room.no(new AgentsFailure("forbidden", 403));
  expect(now(session.state).hasAgent).toBe(null);
  void account.refresh();
  expect(now(session.state).hasAgent).toBe(true);
  await settle();
  await read.yes(grants("a"));
  // A room made when the account has its answer already knows it.
  const late = createRoomAgentSession("me", "r2", {} as AgentsApi, account, {
    origin: "https://x.test",
    clock,
  });
  expect(now(late.state).hasAgent).toBe(true);
  session.dispose();
  account.dispose();
  expect(now(session.state).hasAgent).toBe(true);
  expect(now(late.state).hasAgent).toBe(null);
  stop();
  expect(seen).toEqual([
    [null, false, ""],
    [false, false, ""],
    [false, true, ""],
    [true, true, ""],
    [true, false, ""],
    [null, false, "denied"],
    [true, false, "denied"],
  ]);
});

test("runner: looking before the request, what it found, and nothing after the end", async () => {
  const log: unknown[] = [],
    reply = answers<Response>(),
    clock = stopped();
  const say = () => {
    const { where, available, rooms, probing } = now(runner.state);
    return [where?.folder ?? null, available, rooms, probing];
  };
  const runner = createLocalRunner({
    clock,
    permission: async () => "granted",
    fetcher: ((url: string) => {
      log.push([new URL(url).pathname, ...say()]);
      return reply.ask();
    }) as never,
  });
  const first = runner.probe("r", "Sala", true);
  log.push(["looking", ...say()]);
  void runner.probe("r", "Sala", true);
  await settle();
  await reply.yes(Response.json({ folder: "/x" }));
  await reply.yes(Response.json({ rooms: ["r"] }));
  await first;
  log.push(["found", ...say()]);
  const second = runner.probe("r2", "Outra", false);
  await settle();
  await reply.no(new Error("no"));
  await second;
  log.push(["gone", ...say()]);
  void runner.probe("r3", "Mais", false);
  runner.cancel();
  log.push(["cancelled", ...say()]);
  const third = runner.probe("r4", "Mais", false);
  await settle();
  runner.dispose();
  await reply.yes(Response.json({ folder: "/late" }));
  await third;
  log.push(["end", ...say()]);
  expect(now(runnerStateOf({}))).toEqual({
    where: null,
    machines: [],
    available: false,
    rooms: [],
    probing: false,
  });
  expect(log).toEqual([
    ["looking", null, false, [], true],
    ["/where", null, false, [], true],
    ["/ping", null, false, [], true],
    ["found", "/x", true, ["r"], false],
    ["/where", "/x", true, ["r"], true],
    ["gone", null, true, ["r"], false],
    ["cancelled", null, true, ["r"], false],
    ["/where", null, true, ["r"], true],
    ["end", null, false, [], false],
  ]);
});
