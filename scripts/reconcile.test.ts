// The runner's reconcile (cli/reconcile.ts, owner Dec 2026): the server's desired list against the live terminals of
// herdr-core. Nothing local decides what runs: a terminal the runner opened is kept only while its agent is desired
// here with the same launch epoch; a terminal of an older runner (no agent id) is reopened; a hand-opened Claude is
// never touched.
import { expect, test } from "bun:test";
import { ownTerminal, reconcile, terminalName, type DesiredAgent, type LiveTerminal } from "../cli/reconcile";

const MAC = `m_${"a".repeat(32)}`;
const PC = `m_${"b".repeat(32)}`;
const A = `a_${"1".repeat(32)}`;
const B = `a_${"2".repeat(32)}`;

const want = (agent: string, o: Partial<DesiredAgent> = {}): DesiredAgent => ({
  agent_id: agent,
  room_id: "roomaaaaaaaa",
  title: "Room",
  name: "claude",
  kind: "claude",
  machine: MAC,
  token: `${agent}:${"f".repeat(32)}`,
  epoch: 1,
  session: null,
  ...o,
});
const term = (agent: string | null, epoch: number | null, o: Partial<LiveTerminal> = {}): LiveTerminal => ({
  address: `t${Math.random().toString(36).slice(2, 6)}`,
  name: agent ? terminalName(agent, epoch ?? 0) : "vb-roomaaaaaaaa",
  agent_id: agent,
  epoch,
  room: "roomaaaaaaaa",
  ...o,
});
const kinds = (actions: ReturnType<typeof reconcile>) => actions.map((a) => `${a.do}:${"agent" in a ? a.agent.agent_id.slice(2, 3) : "-"}`);

test("enable: a desired agent with no terminal is opened", () => {
  const actions = reconcile(MAC, [want(A)], []);
  expect(kinds(actions)).toEqual(["open:1"]);
});

test("disable: a terminal whose agent left the desired list is closed", () => {
  const t = term(A, 1);
  const actions = reconcile(MAC, [], [t]);
  expect(actions).toEqual([{ do: "close", terminal: t, why: expect.stringContaining("not desired") }]);
});

test("delete: the agent leaves the list, its terminal closes, the others stay", () => {
  const ta = term(A, 1),
    tb = term(B, 1);
  const before = reconcile(MAC, [want(A), want(B)], [ta, tb]);
  expect(kinds(before)).toEqual(["keep:1", "keep:2"]);
  const after = reconcile(MAC, [want(B)], [ta, tb]);
  expect(after.map((a) => [a.do, "terminal" in a ? a.terminal : null])).toEqual([
    ["close", ta],
    ["keep", tb],
  ]);
});

test("no agent id: an older runner's terminal is reopened for its room's agent, else closed", () => {
  const old = term(null, null, { name: "vb-roomaaaaaaaa" });
  expect(kinds(reconcile(MAC, [want(A)], [old]))).toEqual(["reopen:1"]);
  expect(kinds(reconcile(MAC, [], [old]))).toEqual(["close:-"]);
  // An old terminal of another room is not reopened for this one: it closes, and the agent opens.
  const other = term(null, null, { name: "vb-roombbbbbbbb", room: "roombbbbbbbb" });
  expect(kinds(reconcile(MAC, [want(A)], [other]))).toEqual(["close:-", "open:1"]);
});

test("a current terminal stays open when its labels are unavailable", () => {
  const current = term(null, null, { name: terminalName(A, 1), room: null });
  expect(kinds(reconcile(MAC, [want(A)], [current]))).toEqual(["keep:1"]);
  expect(kinds(reconcile(MAC, [], [current]))).toEqual(["close:-"]);
  expect(kinds(reconcile(MAC, [want(A, { epoch: 2 })], [current]))).toEqual(["close:-", "open:1"]);
  expect(kinds(reconcile(MAC, [want(A)], [current], [], new Set([current.address])))).toEqual(["reopen:1"]);
});

test("stale epoch: a terminal of an older launch is reopened, and the agent is not opened twice meanwhile", () => {
  const t = term(A, 1);
  const actions = reconcile(MAC, [want(A, { epoch: 2 })], [t]);
  expect(kinds(actions)).toEqual(["reopen:1"]);
  // Once it is gone, the next pass opens the new launch.
  expect(kinds(reconcile(MAC, [want(A, { epoch: 2 })], []))).toEqual(["open:1"]);
});

test("a stale cached seat is never launched: only the server's list opens anything", () => {
  // Whatever the runner remembered (herdr-core.json, an old room list), an empty desired list opens nothing and
  // closes the runner's terminals.
  const t = term(A, 1);
  expect(reconcile(MAC, [], []).length).toBe(0);
  expect(kinds(reconcile(MAC, [], [t]))).toEqual(["close:-"]);
});

test("another machine's agents are ignored", () => {
  expect(reconcile(MAC, [want(A, { machine: PC })], [])).toEqual([]);
  const t = term(A, 1);
  expect(kinds(reconcile(MAC, [want(A, { machine: PC })], [t]))).toEqual(["close:-"]);
});

test("an agent added for a machine is launched by that machine's runner only", () => {
  const added = want(B, { name: "reviewer", machine: PC });
  expect(kinds(reconcile(PC, [added], []))).toEqual(["open:2"]);
  expect(reconcile(MAC, [added], [])).toEqual([]);
});

test("a Claude the person opened by hand is never touched", () => {
  const mine: LiveTerminal = { address: "t9", name: "my-claude", agent_id: null, epoch: null, room: null };
  expect(reconcile(MAC, [], [mine])).toEqual([]);
  expect(kinds(reconcile(MAC, [want(A)], [mine]))).toEqual(["open:1"]);
});

test("another machine's terminals (host in the address) are never touched, even with a dc- or vb- name", () => {
  // A Herdr connected to another machine over ssh lists that machine's terminals too: `bugmachine/t6v3`.
  const remote = term(B, 1, { address: "bugmachine/t6v3" });
  const legacy = term(null, null, { address: "bugmachine/t6v8" });
  expect(ownTerminal(remote)).toBe(false);
  expect(ownTerminal(legacy)).toBe(false);
  expect(ownTerminal(term(A, 1, { address: "t6r" }))).toBe(true);
  // Not closed (its agent is not desired here), not killed (its agent is on the kill list), not reopened, not kept.
  expect(reconcile(MAC, [], [remote, legacy])).toEqual([]);
  expect(reconcile(MAC, [], [remote], [{ agent_id: B, epoch: 1 }]).map((a) => a.do)).toEqual(["gone"]);
  // A desired agent of this machine still opens here, even when the other machine runs a terminal of the same agent.
  const same = term(A, 1, { address: "bugmachine/t6v4" });
  expect(kinds(reconcile(MAC, [want(A)], [same, legacy]))).toEqual(["open:1"]);
});

test("two terminals of one agent: one is kept, the other closed", () => {
  const t1 = term(A, 1),
    t2 = term(A, 1);
  expect(kinds(reconcile(MAC, [want(A)], [t1, t2]))).toEqual(["close:-", "keep:1"]);
});

test("terminal names are unique per agent and launch, and fit herdr-core", () => {
  expect(terminalName(A, 3)).not.toBe(terminalName(A, 4));
  expect(terminalName(A, 3)).not.toBe(terminalName(B, 3));
  expect(terminalName(A, 123456).length).toBeLessThanOrEqual(32);
  expect(terminalName(A, 1)).toMatch(/^dc-/);
});

test("trash: a removed agent's terminal is killed (not closed); switched off still closes with /exit", () => {
  const ta = term(A, 1),
    tb = term(B, 1);
  // A removed (in the kill list), B switched off (only gone from the desired list).
  const actions = reconcile(MAC, [], [ta, tb], [{ agent_id: A, epoch: 1 }]);
  expect(actions).toEqual([
    { do: "kill", agent_id: A, epoch: 1, terminal: ta, why: expect.stringContaining("removed") },
    { do: "close", terminal: tb, why: expect.stringContaining("not desired") },
  ]);
  // Any launch of the removed agent dies, also one of an older epoch.
  const old = term(A, 0);
  expect(reconcile(MAC, [], [old], [{ agent_id: A, epoch: 1 }]).map((a) => a.do)).toEqual(["kill"]);
  // An agent that is desired again wins over a stale kill entry.
  expect(kinds(reconcile(MAC, [want(A)], [ta], [{ agent_id: A, epoch: 1 }]))).toEqual(["keep:1"]);
  // A hand-opened Claude is never killed.
  const hand = term(A, 1, { name: "claude" });
  expect(reconcile(MAC, [], [hand], [{ agent_id: A, epoch: 1 }])).toEqual([{ do: "gone", agent_id: A, epoch: 1 }]);
});

test("trash: a removed agent with no terminal here is reported gone at once", () => {
  expect(reconcile(MAC, [], [], [{ agent_id: A, epoch: 3 }])).toEqual([{ do: "gone", agent_id: A, epoch: 3 }]);
});

test("trash: not gone while an older runner's terminal (no agent id) still closes: it may be the removed agent's", () => {
  const old = term(null, null, { name: "vb-roomaaaaaaaa" });
  expect(reconcile(MAC, [], [old], [{ agent_id: A, epoch: 3 }]).map((a) => a.do)).toEqual(["close"]);
});

test("relocate: a kept terminal whose room's folder changed in the app is reopened, the others are kept", () => {
  const moved = term(A, 1);
  const other = term(B, 1, { room: "roombbbbbbbb" });
  const actions = reconcile(MAC, [want(A), want(B, { room_id: "roombbbbbbbb" })], [moved, other], [], new Set([moved.address]));
  expect(kinds(actions)).toEqual(["reopen:1", "keep:2"]);
  // Once that terminal is gone, the agent opens again (in its new folder).
  expect(kinds(reconcile(MAC, [want(A)], [], [], new Set([moved.address])))).toEqual(["open:1"]);
});
