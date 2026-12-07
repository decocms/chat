// The listen's client pid (cli/clientPid.ts): the hub keeps the agent live while that pid runs. On Windows (Circulei,
// Dec 2026) `ps -o` failed and the listen sent its short-lived parent shell, so the agent went off and then unlinked.
// A fake process table: the walk finds the client, and "can't read" never falls back to a shell that ends with the listen.
import { expect, test } from "bun:test";
import { agentPid, clientPid, winProcesses, type Proc } from "../cli/clientPid";

const table = (rows: Record<number, Proc>) => (pid: number) => rows[pid] ?? null;

test("Windows: Git Bash under claude.exe gives claude.exe, not the bash", () => {
  const rows = { 20: { ppid: 10, exe: "bash.exe" }, 10: { ppid: 4, exe: "claude.exe" }, 4: { ppid: 1, exe: "explorer.exe" } };
  expect(clientPid(20, table(rows), true)).toBe(10);
});

test("Windows: Claude Code installed with npm (node.exe and its cli.js) is the client", () => {
  const rows = {
    20: { ppid: 11, exe: "bash.exe" },
    11: { ppid: 4, exe: "node.exe", command: "C:\\nvm\\node.exe C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js" },
  };
  expect(clientPid(20, table(rows), true)).toBe(11);
});

test("Windows: no client found gives the first ancestor that is not a shell", () => {
  const rows = { 20: { ppid: 21, exe: "bash.exe" }, 21: { ppid: 30, exe: "cmd.exe" }, 30: { ppid: 4, exe: "WindowsTerminal.exe" } };
  expect(clientPid(20, table(rows), true)).toBe(30);
});

test("the table can't be read (ps fails, PowerShell fails): the walk stops and nothing throws", () => {
  expect(clientPid(20, () => { throw new Error("ps: unknown option -- o"); }, true)).toBe(20);
  expect(clientPid(20, () => null, false)).toBe(20);
  expect(winProcesses(() => { throw new Error("no powershell"); })).toBeNull();
  expect(winProcesses(() => "not json")).toBeNull();
});

test("macOS/Linux: the walk finds claude by its path", () => {
  const rows = { 20: { ppid: 10, exe: "/bin/zsh" }, 10: { ppid: 1, exe: "/Users/a/.local/bin/claude" } };
  expect(clientPid(20, table(rows), false)).toBe(10);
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
  expect(clientPid(20, (pid) => many?.get(pid) ?? null, true)).toBe(10);
});

test("agentPid: only a real claude or codex, never the shell fallback (the Codex listener's codex_pid)", () => {
  const withClient = { 20: { ppid: 10, exe: "bash.exe" }, 10: { ppid: 4, exe: "codex.exe" } };
  expect(agentPid(20, table(withClient), true)).toBe(10);
  const noClient = { 20: { ppid: 30, exe: "bash.exe" }, 30: { ppid: 4, exe: "WindowsTerminal.exe" } };
  expect(agentPid(20, table(noClient), true)).toBeUndefined();
  expect(agentPid(20, () => { throw new Error("ps: unknown option -- o"); }, true)).toBeUndefined();
});
