// bun test cli/opencode.test.ts
// OpenCode in the CLI: which session runs a command, the wake, a subagent's session, the listener, and the runner's
// view of its terminal. OpenCode itself is a fake `run`: the real one was checked by hand (cli/opencodeWake.ts).
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentCallEnv } from "./agentEnv";
import { agentAncestor, type Proc, winTable } from "./clientPid";
import { type ClientKind, clientSession, sessionAgent, sessionHeader, TOKEN_SESSION_ENV } from "./clientSession";
import { codexPidIn, listenerPresencePid } from "./codexWake";
import { agentProgram, killTree, orphanRoots, type ProcessRow } from "./killTree";
import { menuOf } from "./menu";
import { screenStatus } from "./nativeTerminals";
import {
  bindingOf,
  ensureOpencodeSkill,
  OPENCODE_PROGRAM,
  opencodeDelegate,
  opencodeEnv,
  opencodeGone,
  opencodeBinary,
  opencodeId,
  opencodeInterrupt,
  opencodeListenerArgs,
  opencodeOpenIn,
  opencodePrivate,
  opencodeSession,
  opencodeSkill,
  opencodeSkillFile,
  opencodeWake,
  opencodeWindow,
  opencodeWindowPid,
} from "./opencodeWake";

const dir = mkdtempSync(join(tmpdir(), "dc-opencode-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const SES = "ses_0123456789abAAAAAAAAAAAAAA";
const CLAUDE = "11111111-2222-3333-4444-555555555555";
const CODEX = "0199aaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const never = (): ClientKind | undefined => {
  throw new Error("the process table was read");
};

describe("clientSession: which client runs the command", () => {
  test("one id is that client, with no look at the processes", () => {
    expect(clientSession({ OPENCODE_SESSION_ID: SES }, never)).toEqual({ kind: "opencode", id: SES });
    expect(clientSession({ CLAUDE_CODE_SESSION_ID: CLAUDE }, never)).toEqual({ kind: "claude", id: CLAUDE });
    expect(clientSession({ CODEX_THREAD_ID: CODEX }, never)).toEqual({ kind: "codex", id: CODEX });
    expect(clientSession({}, never)).toBeUndefined();
  });
  test("Claude Code and Codex: Claude Code, as before", () => {
    expect(clientSession({ CLAUDE_CODE_SESSION_ID: CLAUDE, CODEX_THREAD_ID: CODEX }, never)?.kind).toBe("claude");
  });
  test("OpenCode with another client: the nearest one decides, both ways", () => {
    const env = { CLAUDE_CODE_SESSION_ID: CLAUDE, CODEX_THREAD_ID: CODEX, OPENCODE_SESSION_ID: SES };
    expect(clientSession(env, () => "opencode")).toEqual({ kind: "opencode", id: SES });
    expect(clientSession(env, () => "claude")).toEqual({ kind: "claude", id: CLAUDE });
    expect(clientSession(env, () => "codex")).toEqual({ kind: "codex", id: CODEX });
    expect(clientSession(env, () => undefined)?.kind).toBe("claude");
  });
  test("an id that is not a session is not used", () => {
    expect(clientSession({ OPENCODE_SESSION_ID: "1; rm -rf" }, never)).toBeUndefined();
  });
  test("the agent id and the header name the client", () => {
    expect(sessionAgent(SES, "opencode")).toMatch(/^s_[a-f0-9]{32}$/);
    expect(new Set([sessionAgent(SES, "opencode"), sessionAgent(SES, "codex"), sessionAgent(SES)]).size).toBe(3);
    expect(sessionHeader({ kind: "opencode", id: SES })).toBe(`opencode:${SES}`);
    expect(sessionHeader({ kind: "claude", id: CLAUDE })).toBe(CLAUDE);
  });
});

describe("agentAncestor: the nearest client above a command", () => {
  const table = (rows: Record<number, Proc>) => (pid: number) => rows[pid] ?? null;
  test("a command of OpenCode is under its shell daemon", () => {
    const parent = table({
      50: { ppid: 40, exe: "/bin/bash" },
      40: { ppid: 30, exe: "opencode-pty" },
      30: { ppid: 20, exe: "/x/opencode.exe" },
      20: { ppid: 1, exe: "claude" },
    });
    expect(agentAncestor(50, parent)).toEqual({ pid: 40, kind: "opencode" });
  });
  test("a Claude opened from an OpenCode shell is the nearest", () => {
    const parent = table({ 60: { ppid: 55, exe: "zsh" }, 55: { ppid: 50, exe: "claude" }, 50: { ppid: 1, exe: "opencode" } });
    expect(agentAncestor(60, parent)).toEqual({ pid: 55, kind: "claude" });
  });
  test("`opencode2` is OpenCode; no other client has that name", () => {
    const kind = (exe: string) => agentAncestor(9, table({ 9: { ppid: 1, exe } }))?.kind;
    expect(kind("/x/opencode2")).toBe("opencode");
    expect(kind("opencode2.exe")).toBe("opencode");
    expect(kind("claude2")).toBeUndefined();
  });
  test("Windows' table is read once for the calls of 10 s", () => {
    let reads = 0;
    const read = () => (reads++, new Map([[5, { ppid: 1, exe: "opencode.exe" }]]));
    for (const at of [0, 9_999]) expect(winTable(1e15 + at, read)?.get(5)?.exe).toBe("opencode.exe");
    expect(reads).toBe(1);
    winTable(1e15 + 10_000, read);
    expect(reads).toBe(2);
  });
  test("the npm script, and no client", () => {
    const script = table({ 9: { ppid: 1, exe: "node.exe", command: "node.exe C:\\npm\\node_modules\\@opencode\\cli\\bin.js" } });
    expect(agentAncestor(9, script)?.kind).toBe("opencode");
    expect(agentAncestor(9, table({ 9: { ppid: 1, exe: "opencodex" } }))).toBeUndefined();
  });
});

describe("the wake", () => {
  const fake = (answers: { status?: string; api?: (args: string[]) => string }) => {
    const calls: string[][] = [];
    const run = (args: string[]) => {
      calls.push(args);
      if (args[0] === "service") return `${answers.status ?? "http://127.0.0.1:49374"}\n`;
      return answers.api?.(args) ?? "{}";
    };
    return { calls, run };
  };
  test("queues one message in the session, with the caller's id", () => {
    const { calls, run } = fake({});
    opencodeWake(run, SES, "news", "msg_1");
    expect(calls[0]).toEqual(["service", "status"]);
    expect(calls[1]!.slice(0, 4)).toEqual(["api", "session.prompt", "--param", `sessionID=${SES}`]);
    expect(JSON.parse(calls[1]!.at(-1)!)).toEqual({ id: "msg_1", text: "news", delivery: "queue" });
  });
  test("never starts a service that is stopped: `opencode api` would", () => {
    const { calls, run } = fake({ status: "stopped" });
    expect(() => opencodeWake(run, SES, "news", "msg_1")).toThrow("stopped");
    opencodeInterrupt(run, SES);
    expect(opencodeSession(run, SES)).toBeUndefined();
    expect(opencodeDelegate(SES, join(dir, "stopped.json"), run)).toBeUndefined();
    expect(calls.every((c) => c[0] === "service")).toBe(true);
  });
  test("a deleted session is for good, another error is not", () => {
    const up = "http://127.0.0.1:1\n";
    const gone = (args: string[]) => {
      if (args[0] === "service") return up;
      throw new Error('{"_tag":"SessionNotFoundError"}\nHTTP 404');
    };
    expect(opencodeSession(gone, SES)).toBeNull();
    expect(opencodeGone("HTTP 404 SessionNotFoundError")).toBe(true);
    const down = (args: string[]) => {
      if (args[0] === "service") return up;
      throw new Error("connect ECONNREFUSED");
    };
    expect(opencodeSession(down, SES)).toBeUndefined();
    expect(opencodeGone("connect ECONNREFUSED")).toBe(false);
  });
  test("interrupt never throws", () => {
    expect(() =>
      opencodeInterrupt(() => {
        throw new Error("no opencode");
      }, SES),
    ).not.toThrow();
  });
  test("ids sort as OpenCode's: messages by time, sessions newest first", () => {
    expect(opencodeId("ses")).toMatch(/^ses_[0-9a-f]{12}\w{14}$/);
    expect(opencodeId("msg", 1000) < opencodeId("msg", 2000)).toBe(true);
    expect(opencodeId("ses", 1000) > opencodeId("ses", 2000)).toBe(true);
    expect(opencodeId("msg", 1000)).not.toBe(opencodeId("msg", 1000));
  });
  test("a call to OpenCode carries no session and no launch token (the service would give them to subagents)", () => {
    const env = opencodeEnv({
      PATH: "/bin",
      XDG_CONFIG_HOME: "/c",
      DECO_CHAT_HOME: "/h",
      DECO_CHAT_AGENT_ID: "a:b",
      DECO_CHAT_AGENT_SESSION: SES,
      DECO_CHAT_ROOM: "r",
      OPENCODE_SESSION_ID: SES,
      CLAUDE_CODE_SESSION_ID: CLAUDE,
      CODEX_THREAD_ID: CODEX,
      CLAUDECODE: "1",
    });
    expect(env).toEqual({ PATH: "/bin", XDG_CONFIG_HOME: "/c", DECO_CHAT_HOME: "/h" });
  });
});

describe("the program behind npm's Windows shim", () => {
  test("an opencode.cmd becomes the .exe it starts, when that file is there", () => {
    const npm = mkdtempSync(join(dir, "npm-"));
    const shim = join(npm, "opencode.cmd");
    expect(opencodeBinary(shim)).toBe(shim);
    const bin = join(npm, "node_modules", "@opencode", "cli", "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "opencode.exe"), "");
    expect(opencodeBinary(shim)).toBe(join(bin, "opencode.exe"));
    expect(opencodeBinary(join(npm, "opencode"))).toBe(join(npm, "opencode"));
  });
});

describe("a subagent's session", () => {
  const up = (get: (args: string[]) => string) => (args: string[]) => (args[0] === "service" ? "http://127.0.0.1:1\n" : get(args));
  const get = (parentID?: string) => JSON.stringify({ data: { ...(parentID ? { parentID } : {}), location: { directory: "/w" } } });
  test("a session with a parent is a delegate; the answer is kept", () => {
    const cache = join(dir, "sessions.json");
    let asked = 0;
    const run = up((args) => {
      asked++;
      return get(args.includes(`sessionID=${SES}`) ? undefined : SES);
    });
    expect(opencodeSession(run, SES)).toEqual({ parent: null, directory: "/w" });
    asked = 0;
    for (let i = 0; i < 2; i++) {
      expect(opencodeDelegate(SES, cache, run)).toBe(false);
      expect(opencodeDelegate("ses_child_000", cache, run)).toBe(true);
    }
    expect(asked).toBe(2);
  });
  test("no answer: not known, not kept, and it asks again", () => {
    const cache = join(dir, "none.json");
    expect(opencodeDelegate(SES, cache, up(() => ""))).toBeUndefined();
    expect(existsSync(cache)).toBe(false);
    expect(opencodeDelegate(SES, cache, up(() => get("ses_parent_00")))).toBe(true);
  });
  test("not known: no folder and no launch token, except in the session that the runner opened", () => {
    const own = () => ({ "x-deco-chat-agent": "a:b", "x-deco-chat-folder": "f" });
    const cache = join(dir, "closed.json");
    const failing: Record<string, (args: string[]) => string> = {
      "service status prints no URL": () => "stopped\n",
      "session.get fails or times out": up(() => {
        throw new Error("spawnSync opencode ETIMEDOUT");
      }),
      "a private server has the session": up(() => {
        throw new Error("SessionNotFoundError");
      }),
    };
    for (const run of Object.values(failing)) {
      const delegate = opencodeDelegate("ses_child_000", cache, run);
      expect(delegate).toBeUndefined();
      expect(bindingOf(delegate, false, own)).toEqual({});
      expect(bindingOf(delegate, true, own)).toEqual(own());
      expect(existsSync(cache)).toBe(false);
    }
    expect(bindingOf(true, true, own)).toEqual({ "x-deco-chat-delegate": "1" });
    expect(bindingOf(false, false, own)).toEqual(own());
  });
  test("a broken cache file is replaced", () => {
    const cache = join(dir, "broken.json");
    writeFileSync(cache, "[1");
    expect(opencodeDelegate(SES, cache, up(() => get()))).toBe(false);
    expect(JSON.parse(readFileSync(cache, "utf8"))).toEqual({ [SES]: false });
  });
});

describe("the detached listener", () => {
  test("its arguments, with only what was given", () => {
    expect(opencodeListenerArgs(SES, { room: "aaaaaaaaaaaa", model: "m", role: undefined }, 42)).toEqual([
      "listen", "--opencode-wake", SES, "--room=aaaaaaaaaaaa", "--model=m", "--opencode-pid=42",
    ]);
    expect(opencodeListenerArgs(SES, {})).toEqual(["listen", "--opencode-wake", SES]);
  });
  test("the hub watches the window's pid, else the listener's own", () => {
    expect(listenerPresencePid(true, "42", 7, () => 1)).toBe(42);
    expect(listenerPresencePid(true, undefined, 7, () => 1)).toBe(7);
  });
  test("a window counts as open; the service and other commands do not", () => {
    expect(opencodeOpenIn(["/u/.bun/bin/opencode --auto --session ses_1 --prompt listen"])).toBe(true);
    expect(opencodeOpenIn(["node /x/bin/opencode"])).toBe(true);
    expect(opencodeOpenIn(["/x/opencode.exe run hello"])).toBe(true);
    expect(opencodeOpenIn(["/Applications/OpenCode.app/Contents/MacOS/OpenCode"])).toBe(true);
    expect(
      opencodeOpenIn(["/x/opencode.exe serve --service", "/x/opencode-pty daemon", "opencode api session.get", "vim opencode.md", "node cli.mjs listen --opencode-wake ses_1"]),
    ).toBe(false);
  });
  test("a private server is out of reach; the shared service and a plain shell are not private", () => {
    expect(opencodePrivate(["bash", "/x/opencode-pty daemon", "/x/opencode.exe serve --stdio --port 0"])).toBe(true);
    expect(opencodePrivate(["bash", "/x/opencode-pty daemon", "/x/opencode.exe serve --service"])).toBe(false);
    expect(opencodePrivate(["bash", "/x/opencode-pty daemon"])).toBe(false);
  });
  test("the OpenCode process of a terminal", () => {
    const rows = [
      { pid: 10, ppid: 1, comm: "bash" },
      { pid: 11, ppid: 10, comm: "/x/opencode.exe" },
    ];
    expect(codexPidIn(rows, [10], OPENCODE_PROGRAM)).toBe(11);
    expect(codexPidIn(rows, [10])).toBeUndefined();
    // Windows: the runner's wrapper is the terminal's program.
    const win = [
      { pid: 20, ppid: 1, comm: "node.exe" },
      { pid: 21, ppid: 20, comm: "opencode.exe" },
      { pid: 22, ppid: 20, comm: "codex.exe" },
    ];
    expect(codexPidIn(win, [20], OPENCODE_PROGRAM)).toBe(21);
    expect(codexPidIn(win, [20])).toBe(22);
  });
  test("the window of a session that a person opened", () => {
    const service = { pid: 1, ppid: 0, command: "/x/opencode.exe serve --service" };
    const mine = { pid: 10, ppid: 5, command: "node /x/bin/opencode" };
    const program = { pid: 11, ppid: 10, command: "/x/opencode.exe" };
    const other = { pid: 20, ppid: 5, command: "/x/opencode --auto --session ses_other_00 --prompt hi" };
    expect(opencodeWindowPid([service, mine, program], SES)).toBe(10);
    expect(opencodeWindowPid([service, mine, program, other], SES)).toBe(10);
    expect(opencodeWindowPid([mine, other], "ses_other_00")).toBe(20);
    // Not clear: two windows, only another session's, or none (the service is never one).
    expect(opencodeWindowPid([mine, { ...mine, pid: 30 }], SES)).toBeUndefined();
    expect(opencodeWindowPid([service, other], SES)).toBeUndefined();
    expect(opencodeWindowPid([service], SES)).toBeUndefined();
  });
});

describe("the runner", () => {
  test("a call for an OpenCode agent has its session only, and the token is for that session", () => {
    const base = { CLAUDE_CODE_SESSION_ID: CLAUDE, CODEX_THREAD_ID: CODEX, OPENCODE_SESSION_ID: "ses_other_00", [TOKEN_SESSION_ENV]: "ses_other_00" };
    expect(agentCallEnv(base, { kind: "opencode", session: SES, room: "r", token: "a:b" })).toEqual({
      OPENCODE_SESSION_ID: SES,
      [TOKEN_SESSION_ENV]: SES,
      DECO_CHAT_ROOM: "r",
      DECO_CHAT_AGENT_ID: "a:b",
    });
    expect(agentCallEnv(base, { kind: "claude", session: CLAUDE, room: "r", token: "a:b" })).toEqual({
      CLAUDE_CODE_SESSION_ID: CLAUDE,
      DECO_CHAT_ROOM: "r",
      DECO_CHAT_AGENT_ID: "a:b",
    });
  });

  test("Windows: the window gets the agent's variables from a file, and its exit code goes back", async () => {
    const vars = join(dir, "vars.json"),
      out = join(dir, "vars.out");
    writeFileSync(vars, JSON.stringify({ DECO_CHAT_ROOM: "r", DECO_CHAT_AGENT_ID: "a:b", [TOKEN_SESSION_ENV]: SES }));
    const script = `const e = process.env; require("fs").writeFileSync(process.argv.at(-1), [e.DECO_CHAT_ROOM, e.DECO_CHAT_AGENT_ID, e.${TOKEN_SESSION_ENV}, !!e.PATH].join()); process.exit(7)`;
    expect(await opencodeWindow(process.execPath, vars, ["-e", script, out])).toBe(7);
    expect(readFileSync(out, "utf8")).toBe(`r,a:b,${SES},true`);
  });

  // The first window starts the shared service as its child.
  const table: ProcessRow[] = [
    { pid: 100, ppid: 1, age: 90, command: "hc host" },
    { pid: 101, ppid: 100, age: 90, command: "/x/opencode --auto --session ses_1" },
    { pid: 102, ppid: 101, age: 90, command: "/x/opencode.exe serve --service --port 49374" },
    { pid: 103, ppid: 102, age: 90, command: "/x/opencode-pty daemon" },
    { pid: 104, ppid: 103, age: 90, command: "bash -c build" },
    { pid: 105, ppid: 101, age: 90, command: "/x/helper" },
  ];
  test("closing a terminal spares OpenCode's service and what runs in it", async () => {
    const killed: number[] = [];
    const res = await killTree([101], {
      table: () => table,
      signal: (pid) => void killed.push(pid),
      alive: (pid) => !killed.includes(pid),
      sleep: async () => {},
      now: () => 0,
    });
    expect(res.ok).toBe(true);
    expect(killed).toEqual([101, 105]);
  });
  test("the sweep never takes the service, but takes a stray OpenCode of the agent", () => {
    const agent = `a_${"1".repeat(32)}`;
    const stray: ProcessRow[] = [...table, { pid: 200, ppid: 1, age: 90, command: "/x/opencode --auto --session ses_1" }];
    const marked = new Map([102, 103, 104, 200].map((pid) => [pid, agent]));
    expect(orphanRoots(stray, marked, [101], { running: new Set([agent]) }).map((o) => o.pid)).toEqual([200]);
    expect(agentProgram("/u/.bun/bin/opencode --auto")).toBe(true);
    expect(agentProgram("/x/opencode2 --auto")).toBe(true);
    expect(agentProgram("node /x/bin/opencode2")).toBe(true);
    expect(agentProgram("vim opencode.md")).toBe(false);
  });

  const box = [
    "  ┃  Questions",
    "  ┃",
    "  ┃  Which color do you want?",
    "  ┃",
    "  ┃  1. Alpha",
    "  ┃     The first one",
    "  ┃  2. Beta",
    "  ┃     The second one",
    "  ┃  3. Type your own answer",
    "  ┃",
    "  ┃  ↑↓ select  enter submit  esc dismiss",
  ].join("\n");
  test("the question box is a menu that waits for an answer", () => {
    expect(menuOf(box)).toEqual({ question: "Which color do you want?", options: ["Alpha", "Beta"], selected: 0 });
    expect(screenStatus(box)).toBe("blocked");
  });
  test("a box that the room can't ask is no menu, but the agent still waits", () => {
    const ask = (labels: string[]) =>
      ["  ┃  Questions", "  ┃  Which one?", ...labels.map((l, i) => `  ┃  ${i + 1}. ${l}`), "  ┃  ↑↓ select  enter submit  esc dismiss"].join("\n");
    const long = "x".repeat(130);
    expect(menuOf(ask(["Alpha", long]))?.options).toEqual(["Alpha", `${"x".repeat(119)}…`]);
    expect(menuOf(ask(["1", "2", "3", "4", "5", "6", "7", "8"]))?.options).toHaveLength(8);
    for (const labels of [["Alpha", "Type your own answer"], ["1", "2", "3", "4", "5", "6", "7", "8", "9"], [`${long}a`, `${long}b`]]) {
      expect(menuOf(ask(labels))).toBeNull();
      expect(screenStatus(ask(labels))).toBe("blocked");
      // Nor is a numbered list in the message above it the question.
      expect(menuOf(`  Two ways:\n  1. Keep it\n  2. Drop it\n\n${ask(labels)}`)).toBeNull();
    }
  });
  test("a list in a message is not a box; `esc interrupt` is working", () => {
    expect(menuOf("  ┃  Questions\n  ┃  1. Alpha\n\n  done")).toBeNull();
    expect(screenStatus("  ⬝⬝■■  esc interrupt")).toBe("working");
    expect(screenStatus("  ┃  Ask anything…")).toBe("idle");
  });
});

describe("the skill in OpenCode's config folder", () => {
  test("follows XDG_CONFIG_HOME, is written once, and another version's is replaced", () => {
    const file = opencodeSkillFile({ XDG_CONFIG_HOME: dir }, "/home/x");
    expect(file).toBe(join(dir, "opencode", "skills", "deco-chat", "SKILL.md"));
    expect(opencodeSkillFile({}, "/home/x")).toBe(join("/home/x", ".config", "opencode", "skills", "deco-chat", "SKILL.md"));
    expect(opencodeSkill(file)).toBe("");
    expect(ensureOpencodeSkill(file)).toBe(true);
    expect(ensureOpencodeSkill(file)).toBe(false);
    expect(readFileSync(file, "utf8")).toStartWith("---\nname: deco-chat\n");
    writeFileSync(file, "older");
    expect(opencodeSkill(file)).toBe("old");
    expect(ensureOpencodeSkill(file)).toBe(true);
    expect(opencodeSkill(file)).toBe("ok");
  });
});
