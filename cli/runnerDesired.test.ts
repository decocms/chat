import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { terminalName, type RunnerHandoff } from "./reconcile";
import { runnerDesired, type RunnerSnapshot } from "./runnerDesired";
import { runnerScopeKey } from "./runnerPilot";

const scope = {
  account: "pilot@example.test",
  origin: "https://fixture.example.test",
  machine: `m_${"a".repeat(32)}`,
  login: "fixture-login",
};
const empty = { machine: scope.machine, agents: [], kill: [] };
const kill = [{ agent_id: `a_${"b".repeat(32)}`, epoch: 3 }];
const pending = { ...empty, kill };

test("no authority is distinct from current empty; resets drop cached and in-flight state", () => {
  let key = runnerScopeKey(scope);
  const desired = runnerDesired(() => key);
  const connection = desired.begin(scope, "ws");
  expect(desired.current()).toBeNull();
  desired.publish(connection, empty);
  expect(desired.current()).toMatchObject({
    source: "ws",
    agents: [],
    kill: [],
  });
  const delayed = desired.begin(scope, "http");
  desired.reset();
  desired.publish(connection, pending);
  desired.publish(delayed, pending);
  expect(desired.current()).toBeNull();
  const http = desired.begin(scope, "http");
  desired.publish(http, pending);
  expect(desired.current()).toMatchObject({ source: "http", kill });

  for (const delta of [
    { account: "other@example.test" },
    { origin: "https://other.example.test" },
    { machine: `m_${"d".repeat(32)}` },
    { login: "a-different-grant" },
  ]) {
    const beforeChange = desired.begin(scope, "http");
    key = runnerScopeKey({ ...scope, ...delta });
    expect(desired.current()).toBeNull();
    key = runnerScopeKey(scope);
    desired.publish(beforeChange, pending);
    expect(desired.current()).toBeNull();
  }
});

test("a newer frame wins and HTTP cannot resurrect stale work on validation failure", () => {
  const desired = runnerDesired(() => runnerScopeKey(scope));
  const old = desired.begin(scope, "http");
  const latest = desired.begin(scope, "http");
  desired.publish(latest, empty);
  desired.publish(old, pending);
  expect(desired.current()).toMatchObject({ agents: [], kill: [] });

  const wrongMachine = desired.begin(scope, "http");
  desired.publish(wrongMachine, {
    ...empty,
    machine: `m_${"c".repeat(32)}`,
  });
  expect(desired.current()).toBeNull();

  const outstanding = desired.begin(scope, "http");
  const connection = desired.begin(scope, "ws");
  const remapped = createHash("sha256")
    .update(`${scope.machine}|${scope.account}`)
    .digest("hex")
    .slice(0, 32);
  desired.publish(connection, { ...empty, machine: `m_${remapped}` });
  desired.publish(outstanding, pending);
  expect(desired.current()).toMatchObject({
    source: "ws",
    agents: [],
    kill: [],
  });
  desired.publish(connection, { ...empty, agents: [null] });
  expect(desired.current()).toBeNull();
  desired.publish(connection, empty);
  expect(desired.current()).toMatchObject({ source: "ws", agents: [] });
});

test("the fallback lifetime starts when the check-in is sent", () => {
  let now = 0;
  const desired = runnerDesired(
    () => runnerScopeKey(scope),
    () => now,
  );
  const late = desired.begin(scope, "http");
  now = 4 * 60_000;
  desired.publish(late, empty);
  expect(desired.current()).toBeNull();
  const fresh = desired.begin(scope, "http");
  desired.publish(fresh, empty);
  expect(desired.current()).toMatchObject({
    source: "http",
    agents: [],
    kill: [],
  });
  now += 4 * 60_000;
  expect(desired.current()).toBeNull();
});

const agentId = kill[0]!.agent_id;
const makeAgent = (epoch: number) => ({
  agent_id: agentId,
  room_id: "fixture-room",
  title: "Fixture room",
  name: "@claude",
  kind: "claude" as const,
  machine: scope.machine,
  token: `${agentId}:fixture-${epoch}`,
  epoch,
  session: null,
});

test("snapshots and publish tickets cannot be replaced by copies or mutated", () => {
  const desired = runnerDesired(() => runnerScopeKey(scope));
  const ticket = desired.begin(scope, "ws")!;
  const entry = makeAgent(1);
  const frame = { ...empty, agents: [entry] };
  desired.publish({ ...ticket }, frame);
  expect(desired.current()).toBeNull();

  desired.publish(ticket, frame);
  const first = desired.current()!;
  expect(first).toMatchObject({
    machine: scope.machine,
    scopeKey: runnerScopeKey(scope),
    revision: 1,
  });
  entry.epoch = 99;
  expect(first.agents[0]?.epoch).toBe(1);
  expect(Object.isFrozen(first)).toBe(true);
  expect(Object.isFrozen(first.agents)).toBe(true);
  expect(Object.isFrozen(first.agents[0])).toBe(true);

  desired.publish(ticket, { ...empty, agents: [makeAgent(2)] });
  const second = desired.current()!;
  expect(second.generation).toBe(first.generation);
  expect(second.revision).toBeGreaterThan(first.revision);
  desired.publish(ticket, { ...empty, agents: [makeAgent(1)] });
  expect(desired.current()).toBeNull();

  const connection = desired.begin(scope, "ws")!;
  desired.publish(ticket, { ...empty, agents: [makeAgent(3)] });
  expect(desired.current()).toBeNull();
  desired.publish(connection, { ...empty, agents: [makeAgent(1)] });
  expect(desired.current()).toBeNull();
  desired.publish(connection, { ...empty, agents: [makeAgent(3)] });
  expect(desired.current()!.revision).toBeGreaterThan(second.revision);
  expect(desired.current()!.generation).toBeGreaterThan(second.generation);
});

test("scope, generation and revision fence reconciliation through logout and fallback expiry", () => {
  let key = runnerScopeKey(scope);
  let now = 10;
  const desired = runnerDesired(
    () => key,
    () => now,
  );
  const ticket = desired.begin(scope, "http")!;
  const frame = { ...empty, agents: [makeAgent(2)] };
  const inventory: RunnerHandoff = {
    supervisor: {},
    scopeKey: key!,
    machine: scope.machine,
    permission: () => true,
    terminals: [],
    claims: new Map(),
  };
  let handoff: RunnerHandoff | null = inventory;
  const plan = (snapshot: RunnerSnapshot | null = desired.current()) =>
    desired.plan(snapshot, inventory, () => handoff);
  expect(plan()).toEqual([]);
  desired.publish(ticket, frame);
  const first = desired.current()!;
  expect(plan()).toMatchObject([{ do: "open", agent: { epoch: 2 } }]);
  expect(plan({ ...first })).toEqual([]);
  handoff = { ...inventory };
  expect(plan()).toEqual([]);
  handoff = inventory;
  now += 4 * 60_000;
  expect(plan(first)).toEqual([]);
  desired.publish(ticket, frame);
  expect(plan()).toEqual([]);

  const connection = desired.begin(scope, "ws")!;
  desired.publish(connection, frame);
  const old = desired.current()!;
  desired.publish(connection, { ...frame, agents: [makeAgent(3)] });
  expect(plan(old)).toEqual([]);
  const active = desired.current()!;
  key = null;
  expect(plan(active)).toEqual([]);
  key = runnerScopeKey(scope);
  desired.publish(connection, frame);
  expect(plan()).toEqual([]);
  const fresh = desired.begin(scope, "ws")!;
  desired.publish(fresh, { ...frame, agents: [makeAgent(3)] });
  expect(desired.current()!.generation).toBeGreaterThan(active.generation);
  desired.reset();
  expect(plan()).toEqual([]);
});

test("wire frames with an ambiguous launch or a mismatched token give no authority", () => {
  const desired = runnerDesired(() => runnerScopeKey(scope));
  const ticket = desired.begin(scope, "ws")!;
  const agent = makeAgent(3);
  for (const agents of [
    [{ ...agent, epoch: -1 }],
    [{ ...agent, token: "someone-elses-token" }],
    [{ ...agent, agent_id: [agentId] }],
    [{ ...agent, session: {} }],
    [agent, { ...agent, epoch: 4 }],
  ]) {
    desired.publish(ticket, { ...empty, agents });
    expect(desired.current()).toBeNull();
  }
  desired.publish(ticket, { ...empty, agents: [agent], kill });
  expect(desired.current()).toBeNull();
});

test("only a current handoff can reconcile the exact terminal and its launch", () => {
  const desired = runnerDesired(() => runnerScopeKey(scope));
  const ticket = desired.begin(scope, "ws")!;
  const supervisor = {};
  const scopeKey = runnerScopeKey(scope)!;
  const incarnation = {};
  const terminal = {
    address: "term1",
    name: terminalName(agentId, 3),
    agent_id: agentId,
    epoch: 3,
    room: "fixture-room",
  };
  const manual = {
    address: "hand",
    name: "My terminal",
    room: "fixture-room",
  };
  desired.publish(ticket, { ...empty, agents: [makeAgent(3)] });
  const started = desired.current()!;
  const inventory: RunnerHandoff = {
    supervisor,
    scopeKey,
    machine: scope.machine,
    permission: () => true,
    terminals: [
      { terminal, incarnation },
      { terminal: manual, incarnation: null },
    ],
    claims: new Map([
      [
        terminal.address,
        {
          supervisor,
          incarnation,
          scopeKey,
          machine: scope.machine,
          agentId,
          room: terminal.room,
          epoch: 3,
          desiredGeneration: started.generation,
          desiredRevision: started.revision,
        },
      ],
    ]),
  };
  const plan = (handoff: RunnerHandoff = inventory) =>
    desired.plan(desired.current(), handoff, () => handoff);
  expect(plan()).toMatchObject([{ do: "keep", terminal }]);
  expect(plan({ ...inventory, permission: null })).toEqual([]);
  expect(plan({ ...inventory, permission: () => false })).toEqual([]);
  expect(plan({ ...inventory, terminals: null })).toEqual([]);
  expect(plan({ ...inventory, scopeKey: "other" })).toEqual([]);
  expect(plan({ ...inventory, machine: "other" })).toEqual([]);
  expect(plan({ ...inventory, supervisor: {} })).toEqual([]);
  expect(plan({ ...inventory, claims: new Map() })).toEqual([]);
  expect(
    plan({ ...inventory, terminals: [{ terminal, incarnation: {} }] }),
  ).toEqual([]);
  expect(
    plan({
      ...inventory,
      terminals: [{ terminal: manual, incarnation: null }],
    }),
  ).toEqual([]);
  expect(
    plan({
      ...inventory,
      terminals: [{ terminal: { ...terminal, epoch: 4 }, incarnation }],
    }),
  ).toEqual([]);
  expect(
    plan({
      ...inventory,
      terminals: [
        ...inventory.terminals!,
        {
          terminal: { address: "legacy", name: "vb-old", room: terminal.room },
          incarnation: null,
        },
      ],
    }),
  ).toEqual([]);
  expect(
    plan({
      ...inventory,
      terminals: [
        ...inventory.terminals!,
        { terminal: { ...manual, agent_id: agentId }, incarnation: null },
      ],
    }),
  ).toEqual([]);

  desired.publish(ticket, { ...empty, agents: [makeAgent(4)] });
  expect(plan()).toMatchObject([
    { do: "reopen", agent: { epoch: 4 }, terminal },
  ]);
  desired.publish(ticket, { ...empty, kill });
  expect(plan()).toEqual([]); // stale kill on the same connection invalidates authority
  desired.publish(ticket, {
    ...empty,
    kill: [{ agent_id: agentId, epoch: 4 }],
  });
  expect(plan()).toEqual([]); // cannot apply the epoch 4 kill to our epoch 3 terminal

  desired.publish(ticket, empty);
  expect(plan()).toMatchObject([{ do: "close", terminal }]);
  expect(plan({ ...inventory, claims: new Map() })).toEqual([]);
  expect(
    plan({
      ...inventory,
      terminals: [
        { terminal: { ...manual, name: terminal.name }, incarnation: null },
      ],
    }),
  ).toEqual([]);

  const newer = { ...terminal, epoch: 4, name: terminalName(agentId, 4) };
  const claim = inventory.claims.get(terminal.address)!;
  const recent = {
    ...inventory,
    terminals: [{ terminal: newer, incarnation }],
    claims: new Map([[terminal.address, { ...claim, epoch: 4 }]]),
  };
  desired.publish(ticket, {
    ...empty,
    kill: [{ agent_id: agentId, epoch: 4 }],
  });
  expect(plan(recent)).toMatchObject([
    { do: "kill", agent_id: agentId, epoch: 4, terminal: newer },
  ]);
  expect(plan({ ...recent, terminals: [] })).toEqual([]); // terminal absence does not prove process death
  desired.publish(ticket, { ...empty, agents: [makeAgent(5)] });
  const future = { ...newer, epoch: 6, name: terminalName(agentId, 6) };
  expect(
    plan({
      ...recent,
      terminals: [{ terminal: future, incarnation }],
      claims: new Map([[terminal.address, { ...claim, epoch: 6 }]]),
    }),
  ).toEqual([]);
});
