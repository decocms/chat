import { expect, test } from "bun:test";
import {
  codexListenerArgs,
  codexNewsKey,
  codexOpenIn,
  codexPidIn,
  codexWakeFallbackDelay,
  deliverCodexWake,
  freshCodexThread,
  codexSessionMeta,
  codexRootOf,
  codexDelegate,
  codexWakePermanent,
  codexWakeRejection,
  listenerPresencePid,
} from "../cli/codexWake";
import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("the no-socket listener backs off while Codex reads an already-queued message", () => {
  expect(codexWakeFallbackDelay("room:42", "room:42", 100, 101)).toBe(60_000);
  expect(codexWakeFallbackDelay("room:43", "room:42", 100, 101)).toBe(2_000);
  expect(codexWakeFallbackDelay("room:42", "room:42", 100, 10 * 60_000 + 101)).toBe(2_000);
});

test("separate briefs in the same room wake Codex while unread messages keep a stable key", () => {
  const brief = [{ room_id: "room", brief: true }];
  const unread = [{ room_id: "room", last_id: 42 }];
  expect(codexNewsKey(brief, () => "first")).not.toBe(codexNewsKey(brief, () => "second"));
  expect(codexNewsKey(unread, () => "first")).toBe(codexNewsKey(unread, () => "second"));
});

test("a failed queue attempt retries the consumed brief before polling again", async () => {
  let polls = 0;
  let pending = false;
  let notice = "";
  const delivered: string[] = [];
  const poll = async () => {
    notice = ++polls === 1 ? "brief" : "";
    return !!notice;
  };
  const deliver = async () => {
    delivered.push(notice);
    pending = delivered.length === 1; // first queue attempt fails
    return false;
  };
  await deliverCodexWake(pending, poll, deliver);
  await deliverCodexWake(pending, poll, deliver);
  await deliverCodexWake(pending, poll, deliver);
  expect(delivered).toEqual(["brief", "brief"]);
  expect(polls).toBe(2);
});

test("the Codex listener registers the Codex pid with the hub, else its own pid", () => {
  const claude = () => 4242;
  expect(listenerPresencePid(true, "777", 100, claude)).toBe(777);
  expect(listenerPresencePid(true, undefined, 100, claude)).toBe(100);
  for (const bad of ["", "0", "1", "-5", "12.5", "abc", "777x"])
    expect(listenerPresencePid(true, bad, 100, claude)).toBe(100);
  expect(listenerPresencePid(false, "777", 100, claude)).toBe(4242);
});

test("the runner and the hub start the same detached Codex listener, with the Codex pid", () => {
  expect(
    codexListenerArgs("019b-thread", { room: "f06e99521648" }, 4321),
  ).toEqual([
    "listen",
    "--codex-wake",
    "019b-thread",
    "--room=f06e99521648",
    "--codex-pid=4321",
  ]);
  expect(
    codexListenerArgs(
      "019b-thread",
      { room: "r1abcd", model: "GPT", role: 3, take: undefined },
      1,
    ),
  ).toEqual([
    "listen",
    "--codex-wake",
    "019b-thread",
    "--room=r1abcd",
    "--model=GPT",
  ]);
  for (const bad of [undefined, "4321", 0, -2, 12.5])
    expect(codexListenerArgs("t".repeat(8), {}, bad)).toEqual([
      "listen",
      "--codex-wake",
      "t".repeat(8),
    ]);
});

test("the runner finds the Codex in its terminal's process tree", () => {
  const rows = [
    { pid: 100, ppid: 1, comm: "/usr/bin/env" },
    { pid: 101, ppid: 100, comm: "node" },
    {
      pid: 102,
      ppid: 101,
      comm: "/Users/me/.codex/packages/standalone/bin/codex",
    },
    { pid: 103, ppid: 102, comm: "/bin/zsh" },
    { pid: 104, ppid: 103, comm: "codex" },
  ];
  // The terminal's program exec'd into Codex: its own pid.
  expect(
    codexPidIn([{ pid: 200, ppid: 1, comm: "/opt/homebrew/bin/codex" }], [200]),
  ).toBe(200);
  // A wrapper (node) before the Codex binary: the first codex down the tree, not a nested one.
  expect(codexPidIn(rows, [NaN, 100])).toBe(102);
  // A shell left after Codex ended, or pids not known: none.
  expect(
    codexPidIn([{ pid: 300, ppid: 1, comm: "/bin/zsh" }], [300]),
  ).toBeUndefined();
  expect(codexPidIn(rows, [NaN, 0])).toBeUndefined();
  // "codex app-server" is a codex too, but not under the terminal: not found from the terminal's roots.
  expect(
    codexPidIn([...rows, { pid: 500, ppid: 1, comm: "codex" }], [103]),
  ).toBe(104);
});

test("a runner Codex whose prompt says deco-chat counts as an open Codex, the daemon and deco-chat do not", () => {
  const runnerCodex =
    'codex resume --dangerously-bypass-approvals-and-sandbox --no-daemon -c shell_environment_policy.set.DECO_CHAT_ROOM="f06e99521648" 01a25355-5e5c-73d3-9d23-57a108c8b3b8 Ouça a sala do deco.chat desta pasta: rode `deco-chat listen --model "<seu modelo>"` uma vez';
  expect(codexOpenIn([runnerCodex])).toBe(true);
  expect(codexOpenIn(["/opt/homebrew/bin/codex"])).toBe(true);
  expect(codexOpenIn(["node /opt/homebrew/bin/codex resume abc"])).toBe(true);
  expect(codexOpenIn(["/Applications/Codex.app/Contents/MacOS/Codex"])).toBe(true);
  expect(
    codexOpenIn([
      "/Users/x/.codex/packages/app-server-daemon/releases/0.175.0/bin/codex app-server daemon",
      "codex queue --thread abc --message hi --resume",
      "codex exec run something",
      "node /Users/x/.local/bin/deco-chat listen --codex-wake 01a25355 --room=f06e99521648 --codex-pid=1313",
      "/bin/zsh -c echo codex",
      "",
    ]),
  ).toBe(false);
});

test("a new Codex's thread: the first rollout of its folder written after the launch", () => {
  const root = mkdtempSync(join(tmpdir(), "codex-sessions-"));
  const folder = mkdtempSync(join(tmpdir(), "codex-room-"));
  const other = mkdtempSync(join(tmpdir(), "codex-other-"));
  const launch = Date.now();
  const day = new Date(launch);
  const dir = join(root, String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0"));
  mkdirSync(dir, { recursive: true });
  const rollout = (id: string, cwd: string, at: number, mtime = at) => {
    const file = join(dir, `rollout-x-${id}.jsonl`);
    writeFileSync(file, JSON.stringify({ type: "session_meta", payload: { id, cwd, timestamp: new Date(at).toISOString() } }) + "\n{}\n");
    utimesSync(file, mtime / 1000, mtime / 1000);
  };
  // Nothing yet: undefined (the runner looks again at its next pass).
  expect(freshCodexThread(root, folder, launch)).toBeUndefined();
  // An older rollout of the same folder (still written to), and a new one of another folder: not this Codex's.
  rollout("old-thread-0001", folder, launch - 60_000, launch + 1_000);
  rollout("other-folder-01", other, launch + 2_000);
  expect(freshCodexThread(root, folder, launch)).toBeUndefined();
  // Its own, then a later one in the same folder: the first after the launch.
  rollout("mine-thread-001", folder, launch + 3_000);
  rollout("later-thread-01", folder, launch + 9_000);
  expect(freshCodexThread(root, folder, launch)).toBe("mine-thread-001");
  // One another terminal already took is skipped; the folder matches through a symlink too.
  expect(freshCodexThread(root, folder, launch, new Set(["mine-thread-001"]))).toBe("later-thread-01");
  const link = join(other, "link");
  symlinkSync(folder, link);
  expect(freshCodexThread(root, link, launch)).toBe("mine-thread-001");
  // No launch time known (a runner that restarted): no guess.
  expect(freshCodexThread(root, folder, 0)).toBeUndefined();
});

test("the durable root thread: session_id when it is a fork, the thread id when it is the root", () => {
  // A fork: session_id points at the root.
  expect(codexRootOf("fork-0001", { session_id: "root-0001" })).toBe("root-0001");
  // The root: session_id === id, so the thread id stands.
  expect(codexRootOf("root-0001", { session_id: "root-0001" })).toBe("root-0001");
  // No session_meta / no session_id (an old rollout, an unreadable file): fall back to the thread id.
  expect(codexRootOf("fork-0002", undefined)).toBe("fork-0002");
  expect(codexRootOf("fork-0003", {})).toBe("fork-0003");
});

test("codexSessionMeta reads the first record of a rollout with a bounded read", () => {
  const dir = mkdtempSync(join(tmpdir(), "codex-meta-"));
  const file = join(dir, "rollout-x-fork-0001.jsonl");
  writeFileSync(
    file,
    JSON.stringify({ type: "session_meta", payload: { id: "fork-0001", session_id: "root-0001" } }) + "\n{}\n",
  );
  const meta = codexSessionMeta(file);
  expect(meta?.session_id).toBe("root-0001");
  expect(codexRootOf("fork-0001", meta)).toBe("root-0001");
  // A missing file: undefined, so callers fall back to CODEX_THREAD_ID.
  expect(codexSessionMeta(join(dir, "nope.jsonl"))).toBeUndefined();
  // A first record that is not a session_meta: undefined.
  const other = join(dir, "rollout-x-other.jsonl");
  writeFileSync(other, JSON.stringify({ type: "message" }) + "\n");
  expect(codexSessionMeta(other)).toBeUndefined();
});

test("permanent codex-queue failures are told from transient ones", () => {
  // The real unloaded-fork error: permanent (do not retry; the wake-listener leaves).
  expect(
    codexWakePermanent(
      "thread/queue/add failed: direct app-server input is not allowed for unloaded spawned sub-agents (code -32600)",
    ),
  ).toBe(true);
  expect(codexWakePermanent("no such thread: root-0001")).toBe(true);
  // The generic queue-RPC prefix on its own (a daemon restart, lock contention): transient, keep retrying.
  expect(codexWakePermanent("thread/queue/add failed: timeout")).toBe(false);
  expect(codexWakePermanent("Command failed: codex queue --thread x --resume")).toBe(false);
});

test("the wake-listener logs which rejection made it exit, with the server's detail", () => {
  const at = new Date("2026-12-14T17:00:00.000Z");
  expect(codexWakeRejection({ evicted: true, name: "@engineer" }, at)).toBe(
    "2026-12-14T17:00:00.000Z server rejected this wake-listener: evicted (name=@engineer); exiting\n",
  );
  expect(codexWakeRejection({ removed: true, error: "launch token\nis stale" }, at)).toBe(
    "2026-12-14T17:00:00.000Z server rejected this wake-listener: removed (error=launch token is stale); exiting\n",
  );
  expect(codexWakeRejection({ unlinked: true }, at)).toBe(
    "2026-12-14T17:00:00.000Z server rejected this wake-listener: unlinked; exiting\n",
  );
  expect(codexWakeRejection({ error: "boom" }, at)).toBeUndefined();
});

test("only spawned Codex threads give up the launch token, including nested threads", () => {
  for (const depth of [1, 2]) {
    expect(codexDelegate({ source: { subagent: { thread_spawn: { depth, parent_thread_id: "parent" } } } })).toBe(true);
  }
  expect(codexDelegate({ source: "cli" })).toBe(false);
  expect(codexDelegate({ source: { subagent: "other" } })).toBe(false);
  expect(codexDelegate(undefined)).toBe(false);
});
