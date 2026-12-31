// bun test cli/terminalHost.test.ts
// Which host opens a new agent session, and what happens to the ones that run. The real `watch` with the real hc:
// scripts/terminals-e2e/run.ts.
import { describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { terminalsCheck } from "./doctor";
import {
  askedTerminals,
  bunSupportsPty,
  chooseTerminalHost,
  earlierSessions,
  executables,
  hcProblem,
  herdrState,
  loginShellFinds,
  nativeWithHerdr,
  procTable,
  type HcProblem,
  type HostKind,
} from "./terminalHost";
import { hcTerminals, type Terminals } from "./terminals";

describe("the host for new sessions", () => {
  const choose = (o: { asked?: HostKind; installed?: string; shipped?: string; problem?: HcProblem; bun?: boolean; agents?: boolean | null }) =>
    chooseTerminalHost({
      asked: o.asked ?? null,
      installed: o.installed ?? "",
      shipped: o.shipped ?? "",
      problem: () => o.problem ?? null,
      native: () => (o.bun ? { bin: "/bun" } : { why: "no Bun" }),
      agentsInHerdr: () => (o.agents === undefined ? false : o.agents),
    });

  test("the option wins over the environment; any other value is refused", () => {
    expect(askedTerminals("native", "hc")).toEqual({ asked: "native" });
    expect(askedTerminals(undefined, "hc")).toEqual({ asked: "hc" });
    expect(askedTerminals(undefined, undefined)).toEqual({ asked: null });
    expect(askedTerminals(undefined, "")).toEqual({ asked: null });
    expect(askedTerminals("screen", "hc")).toEqual({ asked: null, invalid: "screen" });
    expect(askedTerminals(true, undefined)).toEqual({ asked: null, invalid: "" });
  });

  test("hc on PATH, else native, else the app's hc", () => {
    expect(choose({ installed: "/hc", shipped: "/app/hc", bun: true })).toEqual({ kind: "hc", bin: "/hc" });
    expect(choose({ installed: "/hc" })).toEqual({ kind: "hc", bin: "/hc" }); // Node only
    expect(choose({ shipped: "/app/hc", bun: true })).toEqual({ kind: "native", bin: "/bun" });
    expect(choose({ shipped: "/app/hc" })).toEqual({ kind: "hc", bin: "/app/hc" });
    expect(choose({})).toEqual({ kind: null, why: "no Bun" });
  });

  test("a choice is never replaced by the other host", () => {
    expect(choose({ asked: "native", installed: "/hc", bun: true })).toEqual({ kind: "native", bin: "/bun" });
    expect(choose({ asked: "native", installed: "/hc" })).toEqual({ kind: null, why: "no Bun" });
    expect(choose({ asked: "hc", shipped: "/app/hc", bun: true })).toEqual({ kind: "hc", bin: "/app/hc" });
    expect(choose({ asked: "hc", bun: true }).kind).toBeNull();
    expect(choose({ asked: "hc", installed: "/hc", problem: "broken", bun: true }).kind).toBeNull();
    expect(choose({ asked: "hc", installed: "/hc", problem: "old", bun: true })).toMatchObject({ kind: null, why: expect.stringContaining("too old") });
  });

  test("a broken or old hc on PATH: native with a warning, unless agents run in it", () => {
    expect(choose({ installed: "/hc", problem: "broken", bun: true })).toMatchObject({ kind: "native", warn: expect.stringContaining("does not answer") });
    expect(choose({ installed: "/hc", problem: "old", bun: true, agents: true })).toMatchObject({ kind: "native", warn: expect.stringContaining("too old") });
    expect(choose({ installed: "/hc", problem: "broken", bun: true, agents: true })).toMatchObject({ kind: null, why: expect.stringContaining("agents run in it") });
    expect(choose({ installed: "/hc", problem: "broken" }).kind).toBeNull();
    expect(choose({ installed: "/hc", problem: "old" })).toMatchObject({ kind: null, why: expect.stringContaining("too old") });
  });

  test("a broken hc, and the process list cannot say if agents run in it: no host, not native", () => {
    expect(choose({ installed: "/hc", problem: "broken", bun: true, agents: null })).toMatchObject({ kind: null, twice: true, why: expect.stringContaining("could not be read") });
    expect(choose({ installed: "/hc", problem: "broken", bun: true, agents: true })).toMatchObject({ kind: null, twice: true });
    expect(choose({ installed: "/hc", bun: true, agents: null })).toEqual({ kind: "hc", bin: "/hc" });
  });

  test("what is wrong with an hc", () => {
    const help = "--bg --name --cwd --label --no-parent --outlive-parent --rm";
    const hc = (ls: string, h = help) => (args: string[]) => (args[0] === "run" ? h : ls);
    expect(hcProblem(hc('{"terminals":[]}'))).toBeNull();
    expect(hcProblem(hc('{"terminals":[]}', "--bg --name"))).toBe("old");
    expect(hcProblem(hc("hc: another program"))).toBe("broken");
    expect(hcProblem(hc("{}"))).toBe("broken");
    expect(hcProblem(() => { throw new Error("ENOENT"); })).toBe("broken");
    // doctor: `ls` would start herdr-core.
    expect(hcProblem((args) => { if (args[0] === "ls") throw new Error("asked"); return help; }, false)).toBeNull();
  });

  test("doctor says which host, and what to install when there is none", () => {
    expect(terminalsCheck({ kind: "hc", bin: "/hc" }, false)).toMatchObject({ id: "terminals", status: "ok", detail: "herdr (hc), /hc" });
    expect(terminalsCheck({ kind: "native", bin: "/bun" }, false)).toMatchObject({ status: "ok", detail: "native, /bun" });
    expect(terminalsCheck({ kind: "native", bin: "/bun", warn: "old hc" }, false)).toMatchObject({ status: "warn", detail: "native, /bun: old hc" });
    expect(terminalsCheck({ kind: null, why: "no Bun" }, false)).toMatchObject({ status: "warn", detail: "no Bun", fix: expect.stringContaining("bun.sh") });
  });
});

describe.skipIf(process.platform === "win32")("programs on this computer", () => {
  test("only an executable file counts; the login shell finds what a short PATH does not", () => {
    const root = mkdtempSync(join(tmpdir(), "dc-host-"));
    try {
      const dir = (name: string) => (mkdirSync(join(root, name)), join(root, name));
      const [plain, folder, good] = [dir("plain"), dir("folder"), dir("good")];
      writeFileSync(join(plain, "hc"), "");
      mkdirSync(join(folder, "hc"));
      writeFileSync(join(good, "hc"), "#!/bin/sh\n");
      chmodSync(join(good, "hc"), 0o755);
      expect(executables("hc", ["", plain, folder, good, good])).toEqual([join(good, "hc")]);
      const shell = join(root, "shell");
      writeFileSync(shell, `#!/bin/sh\necho 'Welcome'\necho '${good}/hc'\n`);
      chmodSync(shell, 0o755);
      expect(loginShellFinds("hc", shell)).toBe(join(good, "hc"));
      writeFileSync(shell, `#!/bin/sh\necho '${plain}/hc'\n`);
      expect(loginShellFinds("hc", shell)).toBe("");
      expect(loginShellFinds("hc", join(root, "missing"))).toBe("");
      expect(bunSupportsPty(join(root, "missing"))).toBe(false);
      expect(bunSupportsPty(process.execPath)).toBe(true);
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});

describe("the sessions that herdr has when a native runner starts", () => {
  test("adopted, ignored when herdr does not run, waited for when it does not answer", () => {
    const never = () => { throw new Error("asking starts herdr-core"); };
    expect(earlierSessions({ runs: false, agents: false, answers: never })).toBe("ignore");
    expect(earlierSessions({ runs: true, agents: true, answers: () => true })).toBe("adopt");
    expect(earlierSessions({ runs: true, agents: true, answers: () => false })).toBe("wait");
    expect(earlierSessions({ runs: true, agents: false, answers: () => false })).toBe("ignore");
  });

  test("unknown is not empty: with no process list and no answer, the runner waits", () => {
    const unread = herdrState([], () => new Map(), 99);
    expect(unread).toEqual({ runs: null, agents: null });
    expect(earlierSessions({ ...unread, answers: () => true })).toBe("adopt");
    expect(earlierSessions({ ...unread, answers: () => false })).toBe("wait");
    // A list without this process is cut short.
    expect(herdrState([{ pid: 1, ppid: 0, command: "init" }], () => new Map(), 99)).toEqual(unread);
    // herdr runs with a Claude in it, and the environments (whose Claude it is) could not be read.
    const table = [
      { pid: 10, ppid: 1, command: "hc serve" },
      { pid: 12, ppid: 10, command: "claude" },
      { pid: 99, ppid: 1, command: "deco-chat" },
    ];
    const state = herdrState(table, () => null, 99);
    expect(state).toEqual({ runs: true, agents: null });
    expect(earlierSessions({ ...state, answers: () => false })).toBe("wait");
    expect(herdrState(table.filter((r) => r.pid !== 12), () => null, 99)).toEqual({ runs: true, agents: false });
  });

  test("macOS: a core that the app started runs as `hc --hc-launchd`, and its agents count", () => {
    const table = [
      { pid: 10, ppid: 1, command: "/Applications/deco.chat.app/Contents/MacOS/hc --hc-launchd /tmp/hc-launchd-1-2-3/ready" },
      { pid: 12, ppid: 10, command: "claude" },
      { pid: 99, ppid: 1, command: "deco-chat" },
    ];
    const state = herdrState(table, () => new Map([[12, "a"]]), 99);
    expect(state).toEqual({ runs: true, agents: true });
    expect(earlierSessions({ ...state, answers: () => false })).toBe("wait");
  });

  test.skipIf(process.platform !== "linux")("Linux with no ps: the process list comes from /proc", () => {
    const table = procTable();
    const self = table.find((r) => r.pid === process.pid);
    expect(self?.ppid).toBe(process.ppid);
    expect(self?.command).toContain("bun");
  });

  test("only an agent under herdr counts, not what an agent left running", () => {
    const table = [
      { pid: 10, ppid: 1, command: "/Applications/deco.chat.app/Contents/MacOS/hc serve" },
      { pid: 11, ppid: 10, command: "/Applications/deco.chat.app/Contents/MacOS/hc hold --socket /x" },
      { pid: 12, ppid: 11, command: "claude --resume x" },
      { pid: 20, ppid: 1, command: "node /x/dev-server.js" },
      { pid: 21, ppid: 1, command: "claude" },
      { pid: 99, ppid: 1, command: "deco-chat" },
    ];
    expect(herdrState(table, () => new Map([[12, "a"]]), 99)).toEqual({ runs: true, agents: true });
    expect(herdrState(table, () => new Map([[20, "a"], [21, "a"]]), 99)).toEqual({ runs: true, agents: false });
    expect(herdrState(table.slice(3), () => new Map([[21, "a"]]), 99)).toEqual({ runs: false, agents: false });
  });

  const spec = { name: "dc-a-1", cwd: "/tmp", labels: {}, argv: ["fake"] };
  const native = {
    kind: "native",
    run: () => ({ address: "pty-f1" }),
    ls: () => [{ address: "pty-f1", state: "live" }],
    read: () => "native",
  } as unknown as Terminals;

  test("a new session is native; the one in herdr stays there and is read there", () => {
    const calls: string[] = [];
    const hc = hcTerminals(([cmd]) => {
      calls.push(cmd!);
      if (cmd === "ls") return '{"terminals":[{"address":"t1","name":"dc-b-1","state":"live"}]}';
      if (cmd === "get") return '{"pid":123,"labels":{"deco-chat.epoch":"1"}}';
      if (cmd === "read") return '{"text":"herdr"}';
      if (cmd === "send") return ""; // no answer: only `ls` and `get` need one
      throw new Error(`herdr's session must not change: ${cmd}`);
    }, true);
    const terms = nativeWithHerdr(native, hc);
    expect(terms.ls().map((row) => row.address)).toEqual(["t1", "pty-f1"]);
    expect(terms.run(spec)).toEqual({ address: "pty-f1" });
    expect(terms.read("t1", 1)).toBe("herdr");
    expect(terms.get("t1").pid).toBe(123);
    expect(terms.read("pty-f1", 1)).toBe("native");
    terms.send("t1", "hi");
    expect(calls).toEqual(["ls", "read", "get", "send"]);
  });

  test("no answer is not an empty list, until herdr has no session of the runner left", () => {
    let answer = "garbage";
    const terms = nativeWithHerdr(native, hcTerminals(() => answer, true));
    expect(() => terms.ls()).toThrow("no answer to ls");
    answer = "{}";
    expect(() => terms.ls()).toThrow("no list");
    answer = '{"terminals":[{"address":"t1","name":"dc-b-1","state":"live"}]}';
    expect(terms.ls()).toHaveLength(2);
    answer = "garbage";
    expect(() => terms.ls()).toThrow();
    answer = '{"terminals":[{"address":"t2","name":"mine","state":"live"}]}';
    expect(terms.ls()).toHaveLength(2);
    answer = "garbage";
    expect(terms.ls().map((row) => row.address)).toEqual(["pty-f1"]);
    expect(() => terms.inventory!()).toThrow(); // the sweep kills what is not in it
  });
});
