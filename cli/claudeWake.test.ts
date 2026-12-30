import { describe, expect, test } from "bun:test";
import {
  claudeWakeText,
  IN_CLAUDE_LISTEN,
  ownListenUnder,
  tokenAgent,
  transcriptHas,
  WAKE_BUSY_MS,
  WAKE_CONFIRM_MS,
  WAKE_TRIES,
  wakeFile,
  wakerPidFile,
  wakeStep,
  wakeTyped,
} from "./claudeWake";
import { codexPidIn } from "./codexWake";
import { agentOf, runnerWakes, stoppedRoom } from "../claude-plugin/hooks/stop-listen.mjs";
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const A = `a_${"0".repeat(32)}`;

describe("claude wake", () => {
  test("the agent of a runner token only", () => {
    expect(tokenAgent(`${A}:${"f".repeat(32)}`)).toBe(A);
    expect(tokenAgent(undefined)).toBeUndefined();
    expect(tokenAgent("s_123:abc")).toBeUndefined();
    expect(wakeFile("/h", A)).toBe(`/h/wakes/${A}.json`);
    expect(wakerPidFile("/h", A)).toBe(`/h/claude-wake-${A}.pid`);
  });

  test("one line: the news, the read_room of the room, no listen to start again", () => {
    const t = claudeWakeText(['deco-chat: 2 nova(s) em "Sala" room_id=b1e9be13fb69', "x\ny\u0007"], "b1e9be13fb69", "deco-chat", 'opus"$');
    expect(t).not.toMatch(/[\n\r\u0007]/);
    expect(t).toStartWith('deco-chat: 2 nova(s) em "Sala" room_id=b1e9be13fb69 | x y');
    expect(t).toContain(`deco-chat call read_room '{"room_id":"b1e9be13fb69"}' --model "opus"`);
    expect(t).toContain("não rode `deco-chat listen`");
  });

  test("a Claude by its name in the terminal's tree, a Codex by default", () => {
    const rows = [
      { pid: 10, ppid: 1, comm: "/bin/zsh" },
      { pid: 11, ppid: 10, comm: "/Users/x/.local/bin/claude" },
      { pid: 12, ppid: 10, comm: "codex" },
    ];
    expect(codexPidIn(rows, [10], /(^|\/)claude$/i)).toBe(11);
    expect(codexPidIn(rows, [10])).toBe(12);
  });

  test("the stop hook yields when the runner's waker runs", () => {
    const home = mkdtempSync(join(tmpdir(), "wake-"));
    const token = `${A}:${"f".repeat(32)}`;
    expect(runnerWakes(home, token, () => true)).toBe(false); // no pid file
    writeFileSync(join(home, `claude-wake-${A}.pid`), "4242");
    expect(runnerWakes(home, token, (pid: number) => pid === 4242)).toBe(true);
    expect(runnerWakes(home, token, () => false)).toBe(false); // the waker ended
    expect(runnerWakes(home, undefined, () => true)).toBe(false); // not a runner's Claude
  });
});

describe("wake delivery (26/12: wakes waited forever, then were lost)", () => {
  const w = { address: "t6mg", line: "deco-chat: 1 nova(s)", at: 1_000_000 };

  test("a busy Claude still gets its wake: herdr counts background agents as working", () => {
    expect(wakeStep(w, { free: true, seen: false, now: w.at })).toBe("type");
    expect(wakeStep(w, { free: false, seen: false, now: w.at + 5_000 })).toBe("wait");
    expect(wakeStep(w, { free: false, seen: false, now: w.at + WAKE_BUSY_MS })).toBe("type");
  });

  test("typed is not delivered: confirmed by the transcript, typed again, then given up", () => {
    const sent = { ...w, nonce: "abc", sent_at: w.at, tries: 1 };
    expect(wakeStep(sent, { free: true, seen: false, now: w.at + 1_000 })).toBe("wait");
    expect(wakeStep(sent, { free: true, seen: true, now: w.at + 1_000 })).toBe("done");
    expect(wakeStep(sent, { free: false, seen: false, now: w.at + WAKE_CONFIRM_MS })).toBe("type");
    expect(wakeStep({ ...sent, tries: WAKE_TRIES }, { free: true, seen: false, now: w.at + WAKE_CONFIRM_MS })).toBe("give up");
    expect(wakeTyped(sent)).toBe("deco-chat: 1 nova(s) [wake abc]");
  });

  test("the nonce found in a transcript written since the typing, a user turn or a queued one", () => {
    const projects = mkdtempSync(join(tmpdir(), "projects-"));
    mkdirSync(join(projects, "-Users-x-room"));
    const f = join(projects, "-Users-x-room", "s1.jsonl");
    writeFileSync(f, `${JSON.stringify({ type: "queue-operation", operation: "enqueue", content: "deco-chat: 1 nova(s) [wake 1a2b3c4d5e6f]" })}\n`);
    expect(transcriptHas(projects, "1a2b3c4d5e6f", Date.now() - 1_000)).toBe(true);
    expect(transcriptHas(projects, "ffffffffffff", Date.now() - 1_000)).toBe(false);
    utimesSync(f, new Date(0), new Date(0)); // written before the typing: not looked at
    expect(transcriptHas(projects, "1a2b3c4d5e6f", Date.now() - 1_000)).toBe(false);
    expect(transcriptHas(join(projects, "none"), "1a2b3c4d5e6f", 0)).toBe(false);
  });

  test("the Claude's own listen, of any version, is told from the runner's wakers", () => {
    expect(IN_CLAUDE_LISTEN.test("node /Users/x/.nvm/versions/node/v22/bin/deco-chat listen --model opus")).toBe(true);
    expect(IN_CLAUDE_LISTEN.test("/bin/zsh -c source snap.sh && eval 'deco-chat listen --model \"opus\"'")).toBe(true);
    expect(IN_CLAUDE_LISTEN.test("node /Users/x/.deco-chat/cli.mjs listen")).toBe(true);
    expect(IN_CLAUDE_LISTEN.test("/Applications/deco.chat.app/Contents/MacOS/deco-chat listen --claude-wake t6mg --room=r")).toBe(false);
    expect(IN_CLAUDE_LISTEN.test("deco-chat listen --codex-wake 01a2 --room=r")).toBe(false);
    expect(IN_CLAUDE_LISTEN.test("node /x/bin/deco-chat call read_room {}")).toBe(false);
  });

  test("the runner's Claude itself is not its own listen: its command line names ~/.deco-chat and `deco-chat listen`", () => {
    // 26/12: this line matched, so after the 1.10.212 update the runner started no waker for any Claude.
    const claude =
      "claude --dangerously-skip-permissions --settings /Users/x/.deco-chat/agent-settings/a_1.json --resume 3f14 " +
      "Ouça a sala do deco.chat desta pasta: rode `deco-chat listen --model \"<seu modelo>\"` em background";
    expect(IN_CLAUDE_LISTEN.test(claude)).toBe(false);
    const rows = [
      { pid: 10, ppid: 1, comm: claude },
      { pid: 11, ppid: 10, comm: "node /x/mcp-server.js" },
    ];
    expect(ownListenUnder(rows, 10)).toBe(false); // no listen under it: the runner starts a waker
    rows.push({ pid: 12, ppid: 10, comm: "/bin/zsh -c source snap.sh && eval 'deco-chat listen --model \"opus\"'" });
    rows.push({ pid: 13, ppid: 12, comm: "node /x/bin/deco-chat listen --model opus" });
    expect(ownListenUnder(rows, 10)).toBe(true);
    expect(ownListenUnder([{ pid: 20, ppid: 1, comm: "node /x/bin/deco-chat listen" }], 20)).toBe(false); // itself never counts
  });

  test("an old Stop hook stops asking for a listen once the waker's pid is in the session's lock", () => {
    const home = mkdtempSync(join(tmpdir(), "wake-"));
    const lock = join(home, `listen-${agentOf("sess-1")}-room1.pid`);
    writeFileSync(lock, "111"); // the listen that returned "runner wakes"
    expect(stoppedRoom(home, "sess-1", (pid: number) => pid === 4242)).toBe("room1"); // before: blocked, every turn
    writeFileSync(lock, "4242"); // the waker's pid, written by the listen that yields to it
    expect(stoppedRoom(home, "sess-1", (pid: number) => pid === 4242)).toBeNull();
  });
});
