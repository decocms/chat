// The runner's reconcile (cli/reconcile.ts, owner Dec 2026): the server's desired list against the live terminals of
// herdr-core. Nothing local decides what runs: a terminal the runner opened is kept only while its agent is desired
// here with the same launch epoch; a terminal of an older runner (no agent id) is reopened; a hand-opened Claude is
// never touched.
import { expect, test } from "bun:test";
import { reconcile, terminalName, type DesiredAgent, type LiveTerminal } from "../cli/reconcile";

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

// The Herdr app (cli/herdrApp.ts): a room's agents share one space, and a rail reorder moves only the rooms' spaces.
import { roomSpace, spaceMoves, spaceOrder } from "../cli/herdrApp";

test("Herdr: one space per room, of Herdr's id shape, the same every pass", () => {
  expect(roomSpace("roomaaaaaaaa")).toMatch(/^sp[a-f0-9]{32}$/);
  expect(roomSpace("roomaaaaaaaa")).toBe(roomSpace("roomaaaaaaaa"));
  expect(roomSpace("roomaaaaaaaa")).not.toBe(roomSpace("roombbbbbbbb"));
});

test("Herdr: the rooms' spaces take the rail's order in the places they hold; other spaces stay; no moves when in order", () => {
  const spaces = [
    { id: "home", room: null },
    { id: "sA", room: "a" },
    { id: "proj", room: null },
    { id: "sC", room: "c" },
    { id: "sB", room: "b" },
    { id: "gone", room: "z" }, // a room not on the rail (archived, left): stays where it is
  ];
  const want = spaceOrder(spaces, ["c", "a", "b"]);
  expect(want).toEqual(["home", "sC", "proj", "sA", "sB", "gone"]);
  const now = spaces.map((s) => s.id);
  const moves = spaceMoves(now, want);
  // Replaying the moves as Herdr's space.move does (to that position, from 1) gives the wanted order.
  const cur = [...now];
  for (const [id, index] of moves) {
    cur.splice(cur.indexOf(id), 1);
    cur.splice(index - 1, 0, id);
  }
  expect(cur).toEqual(want);
  expect(spaceMoves(want, spaceOrder(want.map((id) => spaces.find((s) => s.id === id)!), ["c", "a", "b"]))).toEqual([]);
  expect(spaceMoves(now, spaceOrder(spaces, []))).toEqual([]);
});
