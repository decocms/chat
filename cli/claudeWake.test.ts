import { describe, expect, test } from "bun:test";
import { claudeWakeText, tokenAgent, wakeFile, wakerPidFile } from "./claudeWake";
import { codexPidIn } from "./codexWake";
import { runnerWakes } from "../claude-plugin/hooks/stop-listen.mjs";
import { mkdtempSync, writeFileSync } from "node:fs";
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
