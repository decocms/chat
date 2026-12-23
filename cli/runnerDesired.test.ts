import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { runnerDesired } from "./runnerDesired";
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
