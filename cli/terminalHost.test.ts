// bun test cli/terminalHost.test.ts
// Which host the runner uses (cli/terminalHost.ts), and how it leaves herdr-core for native terminals.
import { describe, expect, test } from "bun:test";
import { askedHost, bunUnsupported, chooseHost, retireHcTerminals } from "./terminalHost";
import type { TerminalRow, Terminals } from "./terminals";

describe("askedHost", () => {
  test("the flag wins over the environment; anything else is no answer", () => {
    expect(askedHost(undefined, undefined)).toEqual({ asked: null });
    expect(askedHost(undefined, "")).toEqual({ asked: null });
    expect(askedHost(undefined, "hc")).toEqual({ asked: "hc" });
    expect(askedHost("native", "hc")).toEqual({ asked: "native" });
    expect(askedHost("tmux", "hc")).toEqual({ asked: null, unknown: "tmux" });
    expect(askedHost(true, undefined)).toEqual({ asked: null, unknown: "(no value)" });
  });
});

describe("chooseHost", () => {
  const no = "native terminals need Bun";
  const pick = (asked: "hc" | "native" | null, native: string | null, hc: string) => {
    const c = chooseHost({ asked, native, hc });
    return [c.kind, c.kind ? c.level : "-"];
  };
  test("native is the default, also with an hc on PATH", () => {
    expect(pick(null, null, "/bin/hc")).toEqual(["native", "info"]);
    expect(pick(null, null, "")).toEqual(["native", "info"]);
    expect(pick("native", null, "/bin/hc")).toEqual(["native", "info"]);
  });
  test("hc when asked for", () => expect(pick("hc", null, "/bin/hc")).toEqual(["hc", "info"]));
  test("hc asked for and missing: native, with a warning", () => expect(pick("hc", null, "")).toEqual(["native", "warn"]));
  test("native cannot run: hc, a warning only when native was asked for", () => {
    expect(pick(null, no, "/bin/hc")).toEqual(["hc", "info"]);
    expect(pick("native", no, "/bin/hc")).toEqual(["hc", "warn"]);
    expect(chooseHost({ asked: null, native: no, hc: "/bin/hc" }).why).toContain(no);
  });
  test("neither: no host, and the reason names both", () => {
    for (const asked of [null, "native", "hc"] as const) {
      const c = chooseHost({ asked, native: no, hc: "" });
      expect(c.kind).toBeNull();
      expect(c.why).toContain(no);
      expect(c.why).toContain("herdr-core (hc)");
    }
  });
});

describe("bunUnsupported", () => {
  test("this Bun has a PTY; a program that is not Bun does not", () => {
    expect(bunUnsupported(process.execPath)).toBeNull();
    expect(bunUnsupported("/no/such/bun")).toContain("did not start");
  });
});

/** An hc with these terminals. `exits`: what /exit does to one (default: it ends). */
function fakeHc(rows: TerminalRow[], exits: (address: string) => boolean = () => true) {
  let live = rows.map((r) => ({ state: "live", ...r }));
  const calls: string[] = [];
  const end = (a: string) => (live = live.filter((t) => t.address !== a));
  const hc: Terminals = {
    kind: "hc",
    run: () => ({ address: "x" }),
    ls: () => live,
    get: () => ({}),
    read: () => "Background work is running",
    keys: (a, ...k) => void calls.push(`keys ${a} ${k.join(" ")}`),
    send: (a, line) => {
      calls.push(`send ${a} ${line}`);
      if (exits(a)) end(a);
    },
    label: () => {},
    kill: (a) => {
      calls.push(`kill ${a}`);
      end(a);
    },
  };
  return { hc, calls, addresses: () => live.map((t) => t.address) };
}

describe("retireHcTerminals", () => {
  const own = (t: TerminalRow) => !!t.name?.startsWith("dc-");
  const quiet = { own, log: () => {}, sleep: async () => {} };

  test("the runner's terminals get /exit; one that the runner did not open is never touched", async () => {
    const f = fakeHc([
      { address: "t1", name: "dc-a", agent: "claude-code" },
      { address: "t2", name: "my shell", agent: "claude-code" },
      { address: "t3", name: "dc-b", agent: null },
    ]);
    expect(await retireHcTerminals({ ...quiet, hc: f.hc })).toBe(true);
    expect(f.calls).toEqual(["send t1 /exit", "kill t3"]);
    expect(f.addresses()).toEqual(["t2"]);
  });

  test("one that does not exit: its question is confirmed, then it is killed", async () => {
    const f = fakeHc([{ address: "t1", name: "dc-a", agent: "codex" }], () => false);
    expect(await retireHcTerminals({ ...quiet, hc: f.hc, patience: 4_000 })).toBe(true);
    expect(f.calls).toEqual(["send t1 /exit", "keys t1 enter", "keys t1 enter", "kill t1"]);
  });

  test("hc fails: not taken for an empty list", async () => {
    const f = fakeHc([]);
    f.hc.ls = () => {
      throw new Error("registry timed out");
    };
    expect(await retireHcTerminals({ ...quiet, hc: f.hc })).toBe(false);
    // It answers once and then fails: the terminals it had are still there, so they are killed.
    const g = fakeHc([{ address: "t1", name: "dc-a", agent: "codex" }], () => false);
    const ls = g.hc.ls;
    let n = 0;
    g.hc.ls = () => {
      if (n++) throw new Error("registry timed out");
      return ls();
    };
    expect(await retireHcTerminals({ ...quiet, hc: g.hc, patience: 2_000 })).toBe(false);
    expect(g.calls).toContain("kill t1");
  });
});
