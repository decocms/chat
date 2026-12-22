// bun test cli/nativeTerminals.test.ts
// The native terminal host (cli/nativeTerminals.ts) with real PTYs: a dummy program instead of Claude.
import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bunLacksPty, KEYS, nativeTerminals, nativeUnsupported, screenStatus, shimTarget, withoutWin32Input, type RegistryEntry } from "./nativeTerminals";

describe("screenStatus", () => {
  test("a menu is blocked, esc to interrupt is working, else idle", () => {
    expect(screenStatus("Do you trust the files in this folder?\n❯ 1. Yes, proceed\n  2. No, exit")).toBe("blocked");
    expect(screenStatus(" Trust this folder?\n ❯ No, exit\n   Yes, I trust this folder\n enter to confirm · esc to cancel")).toBe("blocked");
    expect(screenStatus("✻ Thinking… (3s · esc to interrupt)")).toBe("working");
    expect(screenStatus("> \n  ? for shortcuts")).toBe("idle");
  });
  test("key names are terminal bytes", () => {
    expect(KEYS.enter).toBe("\r");
    expect(KEYS.down).toBe("\x1b[B");
  });
});

describe("Windows", () => {
  test("ConPTY needs Bun 1.3.14; the PTY of macOS and Linux 1.3.5", () => {
    expect(bunLacksPty("1.3.13", true, "win32")).toContain("1.3.14");
    expect(bunLacksPty("1.3.14", true, "win32")).toBeNull();
    expect(bunLacksPty("1.4.4", true, "win32")).toBeNull();
    expect(bunLacksPty("1.3.5", true, "darwin")).toBeNull();
    expect(bunLacksPty("1.3.4", false, "linux")).toContain("1.3.5");
  });
  test("what an npm shim runs", () => {
    const js = 'IF EXIST "%dp0%\\node.exe" (\r\n)\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n';
    expect(shimTarget(js)).toBe("node_modules\\@openai\\codex\\bin\\codex.js");
    expect(shimTarget('"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*')).toBe("node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe");
    expect(shimTarget("@echo off\r\ndel %*")).toBeNull();
  });
  test("ConPTY's request for win32 key records is taken out", () => {
    expect(Buffer.from(withoutWin32Input(Buffer.from("\x1b[?9001h\x1b[?1004hhi\x1b[?9001h"))).toString()).toBe("\x1b[?1004hhi");
  });
});

const until = async (f: () => boolean, ms = 5_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error("timed out");
    await Bun.sleep(25);
  }
};

describe.skipIf(!!nativeUnsupported())("nativeTerminals (PTY)", () => {
  const dir = mkdtempSync(join(tmpdir(), "dc-terminals-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const spec = (argv: string[]) => ({
    name: "dc-test-1",
    cwd: tmpdir(),
    labels: { "deco-chat.agent": "a_test", "deco-chat.room": "room1", "deco-chat.epoch": "1" },
    argv,
    agent: "claude-code",
  });

  test("runs a program in a PTY: read its screen, send a line, it answers, and it is gone when it ends", async () => {
    const t = await nativeTerminals({ dir });
    const { address } = t.run(spec(["bash", "--norc", "--noprofile", "-c", 'printf "name? "; read x; echo "hello $x"; sleep 0.3']));
    expect(t.ls().map((r) => [r.address, r.name, r.agent, r.state])).toEqual([[address, "dc-test-1", "claude-code", "live"]]);
    const reg = JSON.parse(readFileSync(join(dir, `${address}.json`), "utf8")) as RegistryEntry;
    expect(reg).toMatchObject({ address, room: "room1", agent_id: "a_test", runner_pid: process.pid });
    expect(reg.pid).toBe(Number(t.get(address).pid));
    await until(() => t.read(address, 5).includes("name?"));
    t.send(address, "deco");
    await until(() => t.read(address, 5).includes("hello deco"));
    // The program ended: the terminal and its file are gone (hc's --rm).
    await until(() => !t.ls().length);
    expect(existsSync(join(dir, `${address}.json`))).toBe(false);
    expect(() => t.get(address)).toThrow();
  });

  test("keys: a menu answered with a digit (blocked until it leaves the screen), then text and Enter", async () => {
    const t = await nativeTerminals({ dir });
    const { address } = t.run(
      spec(["bash", "--norc", "--noprofile", "-c", 'printf "Pick one\\n❯ 1. Yes\\n  2. No\\n"; read -n1 x; printf "\\033[2J\\033[H"; echo "picked $x"; read y; echo "then $y"; sleep 5']),
    );
    await until(() => t.ls()[0]?.status === "blocked");
    t.keys(address, "2");
    await until(() => t.read(address, 5).includes("picked 2"));
    t.keys(address, "o", "k", "enter");
    await until(() => t.read(address, 5).includes("then ok"));
    expect(t.ls()[0]?.status).toBe("idle");
    t.kill(address);
    expect(t.ls()).toEqual([]);
  });

  test("tap right after a chunk came in: what xterm has not drawn yet is not lost", async () => {
    const t = await nativeTerminals({ dir });
    const { address } = t.run(spec(["bash", "--norc", "--noprofile", "-c", "read x; echo late-line; sleep 5"]));
    let got: { screen: string; undrawn: string } | null = null;
    t.tap(address, (d) => {
      // After this chunk's own delivery, before xterm parses it (a timer).
      if (Buffer.from(d).includes("late-line"))
        queueMicrotask(() => {
          const tap = t.tap(address, () => {});
          got = { screen: tap.screen, undrawn: Buffer.concat(tap.undrawn).toString("utf8") };
        });
    });
    t.write(address, "go\r");
    await until(() => !!got);
    expect(got!.screen).not.toContain("late-line");
    expect(got!.undrawn).toContain("late-line");
    await t.flush(address);
    const after = t.tap(address, () => {});
    expect(after.screen).toContain("late-line");
    expect(after.undrawn).toEqual([]);
    t.kill(address);
  });

  test("kill hangs up the program", async () => {
    const t = await nativeTerminals({ dir });
    const { address } = t.run(spec(["sleep", "30"]));
    const pid = Number(t.get(address).pid);
    t.kill(address);
    await until(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    });
  });

  test("a registry file of an earlier runner is removed at start", async () => {
    await Bun.write(join(dir, "pty-old.json"), "{}");
    await nativeTerminals({ dir });
    expect(existsSync(join(dir, "pty-old.json"))).toBe(false);
  });
});
