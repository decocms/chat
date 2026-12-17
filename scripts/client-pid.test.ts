// The listen's client pid (cli/clientPid.ts): the hub keeps the agent live while that pid runs. On Windows (Circulei,
// Dec 2026) `ps -o` failed and the listen sent its short-lived parent shell, so the agent went off and then unlinked.
// A fake process table: the walk finds the client, and "can't read" never falls back to a shell that ends with the listen.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentPid, claudeTranscript, listenerAlive, TRANSCRIPT_FRESH_MS, winProcesses, type Proc } from "../cli/clientPid";

const table = (rows: Record<number, Proc>) => (pid: number) => rows[pid] ?? null;

test("Windows: Git Bash under claude.exe gives claude.exe, not the bash", () => {
  const rows = { 20: { ppid: 10, exe: "bash.exe" }, 10: { ppid: 4, exe: "claude.exe" }, 4: { ppid: 1, exe: "explorer.exe" } };
  expect(agentPid(20, table(rows)) ?? 20).toBe(10);
});

test("Windows: Claude Code installed with npm (node.exe and its cli.js) is the client", () => {
  const rows = {
    20: { ppid: 11, exe: "bash.exe" },
    11: { ppid: 4, exe: "node.exe", command: "C:\\nvm\\node.exe C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js" },
  };
  expect(agentPid(20, table(rows)) ?? 20).toBe(11);
});

test("no client found gives the listen's parent, never a far ancestor that outlives it (Windows Terminal)", () => {
  const rows = { 20: { ppid: 21, exe: "bash.exe" }, 21: { ppid: 30, exe: "cmd.exe" }, 30: { ppid: 4, exe: "WindowsTerminal.exe" } };
  expect(agentPid(20, table(rows)) ?? 20).toBe(20);
});

test("the table can't be read (ps fails, PowerShell fails): the listen's parent, as before, and nothing throws", () => {
  expect(agentPid(20, () => { throw new Error("ps: unknown option -- o"); }) ?? 20).toBe(20);
  expect(agentPid(20, () => null) ?? 20).toBe(20);
  expect(winProcesses(() => { throw new Error("no powershell"); })).toBeNull();
  expect(winProcesses(() => "not json")).toBeNull();
});

test("macOS/Linux: the walk finds claude by its path", () => {
  const rows = { 20: { ppid: 10, exe: "/bin/zsh" }, 10: { ppid: 1, exe: "/Users/a/.local/bin/claude" } };
  expect(agentPid(20, table(rows)) ?? 20).toBe(10);
});

test("winProcesses reads CIM's JSON (an array, or one object)", () => {
  const one = winProcesses(() => JSON.stringify({ ProcessId: 10, ParentProcessId: 4, Name: "claude.exe", CommandLine: null }));
  expect(one?.get(10)).toEqual({ ppid: 4, exe: "claude.exe" });
  const many = winProcesses(() =>
    JSON.stringify([
      { ProcessId: 20, ParentProcessId: 10, Name: "bash.exe", CommandLine: "bash -c x" },
      { ProcessId: 10, ParentProcessId: 4, Name: "claude.exe" },
    ]),
  );
  expect(agentPid(20, (pid) => many?.get(pid) ?? null) ?? 20).toBe(10);
});

test("agentPid: only a real claude or codex, else undefined (the Codex listener's codex_pid)", () => {
  const withClient = { 20: { ppid: 10, exe: "bash.exe" }, 10: { ppid: 4, exe: "codex.exe" } };
  expect(agentPid(20, table(withClient))).toBe(10);
  const noClient = { 20: { ppid: 30, exe: "bash.exe" }, 30: { ppid: 4, exe: "WindowsTerminal.exe" } };
  expect(agentPid(20, table(noClient))).toBeUndefined();
  expect(agentPid(20, () => { throw new Error("ps: unknown option -- o"); })).toBeUndefined();
});

// Windows: Claude Code runs a background listen through a shell whose parent already exited, so no walk reaches
// claude.exe and the shell ends at every wake. The hub keeps such a session live while its transcript is written.
test("a listener lives while its pid runs, or its transcript was written within TRANSCRIPT_FRESH_MS", () => {
  const now = 10_000_000;
  const dead = () => false;
  const runs = () => true;
  const written = (ago: number) => () => now - ago;
  // A Claude found above the listen (macOS, Linux): its pid alone decides, as before.
  expect(listenerAlive({ pid: 7 }, now, runs, written(0))).toBe(true);
  expect(listenerAlive({ pid: 7 }, now, dead, written(0))).toBe(false);
  // The listen's shell ended at the wake; the Claude is still working.
  const shell = { pid: 7, log: "C:/u/.claude/projects/p/s.jsonl" };
  expect(listenerAlive(shell, now, dead, written(60_000))).toBe(true);
  expect(listenerAlive(shell, now, dead, written(TRANSCRIPT_FRESH_MS - 1))).toBe(true);
  // The Claude exited (or its transcript is gone): off, TRANSCRIPT_FRESH_MS after its last write.
  expect(listenerAlive(shell, now, dead, written(TRANSCRIPT_FRESH_MS))).toBe(false);
  expect(listenerAlive(shell, now, dead, () => undefined)).toBe(false);
});

test("claudeTranscript finds <config>/projects/<folder>/<sid>.jsonl in any project folder", () => {
  const base = mkdtempSync(join(tmpdir(), "claude-cfg-"));
  mkdirSync(join(base, "projects", "C--a"), { recursive: true });
  mkdirSync(join(base, "projects", "C--b"), { recursive: true });
  writeFileSync(join(base, "projects", "C--b", "f45d-81.jsonl"), "");
  expect(claudeTranscript("f45d-81", base)).toBe(join(base, "projects", "C--b", "f45d-81.jsonl"));
  expect(claudeTranscript("other", base)).toBeUndefined();
  expect(claudeTranscript(undefined, base)).toBeUndefined();
  expect(claudeTranscript("../x", base)).toBeUndefined();
  expect(claudeTranscript("f45d-81", join(base, "missing"))).toBeUndefined();
});
