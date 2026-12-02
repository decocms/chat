// How the runner stops a process tree (cli/killTree.ts, Gimenes Dec 2026): SIGTERM, SIGKILL after a grace, then confirm;
// an error with a reason when even SIGKILL leaves a pid. And the failsafe sweep: only processes with an agent's launch
// token, outside every live terminal, are targets. A fake system: a process table, signals that a pid may ignore, and a
// clock that the sleeps move.
import { expect, test } from "bun:test";
import { KILL_CONFIRM, KILL_GRACE, killTree, markerOf, orphanRoots, parseEtime, parseProcessTable, processTree, type KillDeps, type ProcessRow } from "../cli/killTree";

const A = `a_${"1".repeat(32)}`;
const B = `a_${"2".repeat(32)}`;
const TOKEN = (a: string) => `${a}:${"f".repeat(32)}`;

/** A fake system: `ignores` maps a pid to the signals it survives. */
function system(table: ProcessRow[], ignores: Record<number, ("SIGTERM" | "SIGKILL")[]> = {}) {
  const alive = new Set(table.map((r) => r.pid));
  const sent: string[] = [];
  let clock = 0;
  const deps: KillDeps = {
    table: () => table.filter((r) => alive.has(r.pid)),
    signal: (pid, sig) => {
      sent.push(`${sig}:${pid}`);
      if (!(ignores[pid] ?? []).includes(sig)) alive.delete(pid);
    },
    alive: (pid) => alive.has(pid),
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
  };
  return { deps, sent, alive, elapsed: () => clock };
}

// launchd 1 → herdr-core 100 → terminal shell 200 → claude 300 → its tool shell 400 and a dev server 401.
const TREE: ProcessRow[] = [
  { pid: 1, ppid: 0 },
  { pid: 100, ppid: 1, command: "herdr-core server" },
  { pid: 200, ppid: 100, command: "/bin/zsh -ilc" },
  { pid: 300, ppid: 200, command: "claude --session-id x" },
  { pid: 400, ppid: 300, command: "/bin/zsh -c npm test" },
  { pid: 401, ppid: 300, command: "node server.js" },
  { pid: 999, ppid: 1, command: "claude" },
];

test("a tree that takes SIGTERM ends in the grace: no SIGKILL", async () => {
  const s = system(TREE);
  const r = await killTree([200], s.deps);
  expect(r).toEqual({ ok: true, pids: [200, 300, 400, 401], forced: [] });
  expect(s.sent).toEqual(["SIGTERM:200", "SIGTERM:300", "SIGTERM:400", "SIGTERM:401"]);
  expect(s.alive.has(999)).toBe(true); // not in the tree: never touched
});

test("a pid that ignores SIGTERM gets SIGKILL after the grace, and only it", async () => {
  const s = system(TREE, { 300: ["SIGTERM"] });
  const polite: string[] = [];
  const r = await killTree([200], s.deps, { polite: () => polite.push("hc kill") });
  expect(r).toEqual({ ok: true, pids: [200, 300, 400, 401], forced: [300] });
  expect(polite).toEqual(["hc kill"]);
  expect(s.sent.filter((x) => x.startsWith("SIGKILL"))).toEqual(["SIGKILL:300"]);
  expect(s.elapsed()).toBeGreaterThanOrEqual(KILL_GRACE);
});

test("a pid that survives even SIGKILL is an error with its reason, after grace + confirm (bounded)", async () => {
  const s = system(TREE, { 300: ["SIGTERM", "SIGKILL"] });
  const r = await killTree([200], s.deps);
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.survivors).toEqual([300]);
  expect(r.forced).toEqual([300]);
  expect(r.reason).toBe("pid 300 (claude) still running after SIGKILL");
  expect(s.sent).toEqual(["SIGTERM:200", "SIGTERM:300", "SIGTERM:400", "SIGTERM:401", "SIGKILL:300"]);
  expect(s.elapsed()).toBeGreaterThanOrEqual(KILL_GRACE + KILL_CONFIRM);
  expect(s.elapsed()).toBeLessThan(KILL_GRACE + KILL_CONFIRM + 1_000);
});

test("the tree is read before any signal: a child moved to init after its parent died is still killed", async () => {
  const table = TREE.map((r) => ({ ...r }));
  const s = system(table);
  const signal = s.deps.signal;
  s.deps.signal = (pid, sig) => {
    signal(pid, sig);
    if (pid === 300) for (const r of table) if (r.ppid === 300) r.ppid = 1; // reparented
  };
  const r = await killTree([200], s.deps);
  expect(r.ok && r.pids).toEqual([200, 300, 400, 401]);
  expect([...s.alive].sort()).toEqual([1, 100, 999]);
});

test("nothing to kill: the polite step still runs, no signal; spared pids and pid 1 are never in a tree", async () => {
  const s = system(TREE);
  let polite = 0;
  expect(await killTree([], s.deps, { polite: () => polite++ })).toEqual({ ok: true, pids: [], forced: [] });
  expect(polite).toBe(1);
  expect(s.sent).toEqual([]);
  expect(processTree([1, 100], TREE, new Set([300]))).toEqual([100, 200]);
});

test("ps lines: pid, ppid, stat, etime and the command", () => {
  expect(parseEtime("05:03")).toBe(303);
  expect(parseEtime("1:00:00")).toBe(3600);
  expect(parseEtime("2-01:00:00")).toBe(2 * 86400 + 3600);
  expect(parseEtime("x")).toBeNaN();
  expect(parseProcessTable("  300   200 S+   01:02 claude --resume x\n 12 1\nbad")).toEqual([
    { pid: 300, ppid: 200, stat: "S+", age: 62, command: "claude --resume x" },
    { pid: 12, ppid: 1 },
  ]);
});

test("the launch token marks the runner's processes; a person's own claude has none", () => {
  expect(markerOf(`claude /listen HOME=/x DECO_CHAT_AGENT_ID=${TOKEN(A)} PATH=/bin`)).toBe(A);
  expect(markerOf(`claude /deco-chat:listen 68b0 HOME=/x PATH=/bin`)).toBeNull();
  expect(markerOf(`DECO_CHAT_AGENT_ID=${A} x`)).toBeNull(); // no nonce: not a launch token
});

// The sweep: 1 → herdr-core 100 → live terminal 200 → claude 300 (agent A, in its terminal);
// 1 → 500 claude of agent B whose terminal is gone, with its child 501; 1 → 600 a dev server agent A left running;
// 1 → 700 a second claude of agent A outside its terminal; 1 → 800 the person's own claude (no token); 900 the runner.
const SWEEP: ProcessRow[] = [
  { pid: 1, ppid: 0 },
  { pid: 100, ppid: 1, command: "herdr-core server", age: 9999 },
  { pid: 200, ppid: 100, command: "/bin/zsh", age: 9999 },
  { pid: 300, ppid: 200, command: "claude --session-id x", age: 9999 },
  { pid: 500, ppid: 1, command: "claude --resume y", age: 9999 },
  { pid: 501, ppid: 500, command: "node deco-chat.mjs listen", age: 9999 },
  { pid: 600, ppid: 1, command: "node server.js", age: 9999 },
  { pid: 700, ppid: 1, command: "/opt/bin/claude --resume z", age: 9999 },
  { pid: 800, ppid: 1, command: "claude", age: 9999 },
  { pid: 900, ppid: 1, command: "node cli.mjs herdr --core", age: 9999 },
  { pid: 901, ppid: 900, command: "node cli.mjs call post", age: 9999 },
];
const MARKED = new Map([
  [200, A],
  [300, A],
  [500, B],
  [501, B],
  [600, A],
  [700, A],
  [901, A],
]);

test("the sweep: a standalone tree of a removed agent is a target, once (its top), never a terminal's or the person's", () => {
  const out = orphanRoots(SWEEP, MARKED, [900, 200], { running: new Set([A]) });
  // 500 (B, its terminal gone) with 501 under it; 700, a second Claude of A. Not 300 (in its live terminal), 600 (a
  // process A left running while A runs here), 800 (no token), 901 (the runner's child), 100 (above a terminal).
  expect(out).toEqual([
    { pid: 500, agent_id: B, command: "claude" },
    { pid: 700, agent_id: A, command: "/opt/bin/claude" },
  ]);
});

test("the sweep: when the agent no longer runs here, everything it left outside a terminal goes", () => {
  const out = orphanRoots(SWEEP, MARKED, [900, 200], { running: new Set() });
  expect(out.map((o) => o.pid)).toEqual([500, 600, 700]);
});

test("the sweep: a young process waits for the next sweep; herdr-core with a token in its env is never a target", () => {
  const young = SWEEP.map((r) => (r.pid === 500 ? { ...r, age: 3 } : r));
  // 501 is then the top of what is old enough.
  expect(orphanRoots(young, MARKED, [900, 200]).map((o) => o.pid)).toEqual([501, 600, 700]);
  const herdr = new Map([...MARKED, [100, A]]);
  expect(orphanRoots(SWEEP, herdr, [900, 200]).map((o) => o.pid)).not.toContain(100);
  // A herdr-core that is not above any terminal yet is still spared by its name.
  expect(orphanRoots(SWEEP, herdr, [900]).map((o) => o.pid)).not.toContain(100);
});

test("the tree of a terminal: its program, its listen, its MCP servers and their children; two roots share one tree", () => {
  // 500 is the terminal's agent; 510 its `deco-chat listen`, 520 an MCP server with a child 521; 600 is not of it.
  const table = parseProcessTable(["  PID  PPID", "    1     0", "  500   400", "  510   500", "  520   500", "  521   520", "  600     1", "garbage"].join("\n"));
  expect(table).toContainEqual({ pid: 521, ppid: 520 });
  expect(processTree([500], table)).toEqual([500, 510, 520, 521]);
  // A root that is not running, init and launchd are never in a tree.
  expect(processTree([999, 1, 0], table)).toEqual([]);
  // Two roots (the program and its foreground) share a tree once.
  expect(processTree([500, 520], table)).toEqual([500, 520, 510, 521]);
});

test("closing the first Codex room spares its shared daemon and other rooms", () => {
  const table = [...SWEEP,
    { pid: 910, ppid: 1, age: 40, command: "/home/user/.codex/packages/app-server-daemon/releases/v1/codex app-server-daemon" },
    { pid: 911, ppid: 910, age: 40, command: "codex app-server" },
  ];
  const marked = new Map([...MARKED, [910, B], [911, B]]);
  expect(orphanRoots(table, marked, [900, 200]).map((o) => o.pid)).toEqual([500, 600, 700]);
});

test("stopping the terminal that started the shared daemon spares the daemon subtree", async () => {
  const table = [...TREE,
    { pid: 910, ppid: 300, command: "/home/user/.codex/packages/app-server-daemon/releases/v1/codex app-server-daemon" },
    { pid: 911, ppid: 910, command: "codex app-server" },
  ];
  const s = system(table);
  await killTree([200], s.deps);
  expect(s.alive.has(300)).toBe(false);
  expect(s.alive.has(910)).toBe(true);
  expect(s.alive.has(911)).toBe(true);
});
