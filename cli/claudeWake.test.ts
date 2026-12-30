import { describe, expect, test } from "bun:test";
import {
  claudeWakeText,
  IN_CLAUDE_LISTEN,
  LISTEN_QUIET_MS,
  ownListenUnder,
  staleListen,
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
    expect(ownListenUnder(rows, 10)).toBe(0); // no listen under it: the runner starts a waker
    rows.push({ pid: 12, ppid: 10, comm: "/bin/zsh -c source snap.sh && eval 'deco-chat listen --model \"opus\"'" });
    rows.push({ pid: 13, ppid: 12, comm: "node /x/bin/deco-chat listen --model opus" });
    expect(ownListenUnder(rows, 10)).toBe(13); // the listen itself, not the shell that started it
    expect(ownListenUnder([{ pid: 20, ppid: 1, comm: "node /x/bin/deco-chat listen" }], 20)).toBe(0); // itself never counts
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

describe("a Claude's own listen that is stale (30/12: 12 Claudes kept an npm 1.10.212 listen for 4 days, no waker)", () => {
  const now = Date.parse("2026-12-30T17:00:00Z");
  const day = 24 * 3600_000;
  // The Claude (10), its background shell (12) and the listen (13), as `ps` lists them.
  const rows = [
    { pid: 10, ppid: 1, comm: "claude --dangerously-skip-permissions --resume 3f14" },
    { pid: 12, ppid: 10, comm: "/bin/zsh -c source snap.sh && eval 'deco-chat listen --model \"claude-opus-5-6\"'" },
    { pid: 13, ppid: 12, comm: "node /x/lib/node_modules/@decocms/chat/cli.mjs listen --model claude-opus-5-6" },
  ];

  test("the runner replaces an old-version or quiet listen with the waker", () => {
    const listen = ownListenUnder(rows, 10);
    expect(listen).toBe(13); // the listen process is what the runner stops, never the Claude (10) or its shell (12)
    // An old CLI never told the hub its pid or version: no entry, with a hub up for 4 days.
    expect(staleListen({ up: now - 4 * day, waits: {} }, listen, "1.10.227", now)).toBe(
      "v?, quiet 4 d+: the hub never saw it wait",
    );
    // A listen that waits, but of an older CLI than the runner.
    expect(staleListen({ up: now - day, waits: { 13: { at: now - 30_000, v: "1.10.212" } } }, listen, "1.10.227", now)).toBe(
      "v1.10.212, older than v1.10.227, quiet 1 min",
    );
    // Same version, but the hub has not seen it wait for longer than LISTEN_QUIET_MS.
    expect(staleListen({ up: now - day, waits: { 13: { at: now - 3 * 3600_000, v: "1.10.227" } } }, listen, "1.10.227", now)).toBe(
      "v1.10.227, quiet 3 h",
    );
  });

  test("a fresh listen of the same or a newer CLI is respected, and so is one the runner cannot judge", () => {
    const fresh = now - LISTEN_QUIET_MS + 60_000;
    expect(staleListen({ up: now - day, waits: { 13: { at: fresh, v: "1.10.227" } } }, 13, "1.10.227", now)).toBe("");
    expect(staleListen({ up: now - day, waits: { 13: { at: fresh, v: "1.11.0" } } }, 13, "1.10.227", now)).toBe("");
    expect(staleListen(null, 13, "1.10.227", now)).toBe(""); // no answer from the hub (an older hub): as before
    expect(staleListen({ up: now - 60_000, waits: {} }, 13, "1.10.227", now)).toBe(""); // a new hub: not seen yet
  });
});
