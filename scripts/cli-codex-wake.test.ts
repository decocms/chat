import { expect, test } from "bun:test";
import {
  codexListenerArgs,
  codexNewsKey,
  codexOpenIn,
  codexPidIn,
  codexWakeFallbackDelay,
  deliverCodexWake,
  listenerPresencePid,
} from "../cli/codexWake";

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
