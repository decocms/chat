// bun test cli/terminals.test.ts
// The Terminals contract (cli/terminals.ts) on an in-memory fake, and hcTerminals' hc command lines.
import { describe, expect, test } from "bun:test";
import { hcTerminals, type RunSpec, type Terminals } from "./terminals";

/** An in-memory terminal host: each terminal's screen is what was typed into it. */
function fakeTerminals(): Terminals & { screens: Map<string, string[]> } {
  const rows = new Map<
    string,
    { spec: RunSpec; labels: Record<string, string>; pid: number }
  >();
  const screens = new Map<string, string[]>();
  let n = 0;
  const must = (a: string) => {
    const r = rows.get(a);
    if (!r) throw new Error(`no terminal ${a}`);
    return r;
  };
  return {
    kind: "native",
    screens,
    run: (spec) => {
      const address = `f${++n}`;
      rows.set(address, { spec, labels: { ...spec.labels }, pid: 1000 + n });
      screens.set(address, [`$ ${spec.argv.join(" ")}`]);
      return { address };
    },
    ls: () =>
      [...rows].map(([address, r]) => ({
        address,
        name: r.spec.name,
        cwd: r.spec.cwd,
        state: "live",
        status: "idle",
      })),
    get: (a) => ({ pid: must(a).pid, labels: must(a).labels }),
    read: (a, lines) => (must(a), screens.get(a)!.slice(-lines).join("\n")),
    keys: (a, ...keys) =>
      void (must(a), screens.get(a)!.push(`keys ${keys.join(" ")}`)),
    send: (a, text) => void (must(a), screens.get(a)!.push(text)),
    label: (a, label) => {
      const i = label.indexOf("=");
      must(a).labels[label.slice(0, i)] = label.slice(i + 1);
    },
    kill: (a) => {
      must(a);
      rows.delete(a);
      screens.delete(a);
    },
  };
}

/** What every host must do, as the runner uses it. */
function contract(make: () => Terminals) {
  const spec: RunSpec = {
    name: "dc-abc-1",
    cwd: "/tmp",
    labels: {
      "deco-chat.agent": "a_1",
      "deco-chat.epoch": "1",
      "deco-chat.room": "r1",
    },
    argv: ["claude", "--resume", "s1"],
  };
  test("run lists the terminal with its name, and get returns its labels and pid", () => {
    const t = make();
    const { address } = t.run(spec);
    expect(t.ls().map((r) => [r.address, r.name])).toEqual([
      [address, "dc-abc-1"],
    ]);
    const info = t.get(address);
    expect(info.labels).toEqual(spec.labels);
    expect(Number(info.pid)).toBeGreaterThan(1);
  });
  test("send and keys reach the screen that read returns", () => {
    const t = make();
    const { address } = t.run(spec);
    t.send(address, "/compact");
    t.keys(address, "down", "enter");
    expect(t.read(address, 2)).toBe("/compact\nkeys down enter");
  });
  test("label adds a label", () => {
    const t = make();
    const { address } = t.run(spec);
    t.label(address, "herdr.space=spa1");
    expect(t.get(address).labels?.["herdr.space"]).toBe("spa1");
  });
  test("kill ends it: it is not listed, and get throws", () => {
    const t = make();
    const { address } = t.run(spec);
    t.kill(address);
    expect(t.ls()).toEqual([]);
    expect(() => t.get(address)).toThrow();
  });
}

describe("Terminals contract (fake)", () => contract(fakeTerminals));

describe("hcTerminals", () => {
  const calls: string[][] = [];
  const answers: Record<string, string> = {
    run: '{"address":"t7"}',
    ls: '{"terminals":[{"address":"t7","name":"dc-abc-1","state":"live","status":"idle","agent":"claude-code"}]}',
    get: '{"pid":42,"labels":{"deco-chat.room":"r1"}}',
    read: '{"text":"hello"}',
  };
  const t = hcTerminals(
    (args) => (calls.push(args), answers[args[0]!] ?? "{}"),
  );

  test("run: --json after the command, labels in order, the agent's argv after --", () => {
    calls.length = 0;
    const r = t.run({
      name: "dc-abc-1",
      cwd: "/w",
      labels: { "deco-chat.agent": "a_1", "deco-chat.epoch": "3" },
      argv: ["claude", "--json"],
    });
    expect(r.address).toBe("t7");
    expect(calls[0]).toEqual([
      "run",
      "--json",
      "--bg",
      "--name",
      "dc-abc-1",
      "--cwd",
      "/w",
      "--label",
      "deco-chat.agent=a_1",
      "--label",
      "deco-chat.epoch=3",
      "--no-parent",
      "--outlive-parent",
      "--rm",
      "--",
      "claude",
      "--json",
    ]);
  });
  test("run without an address in the answer: the terminal's name", () => {
    const u = hcTerminals(() => "{}");
    expect(
      u.run({ name: "dc-x-1", cwd: "/", labels: {}, argv: ["sh"] }).address,
    ).toBe("dc-x-1");
  });
  test("ls, get and read parse hc's JSON", () => {
    expect(t.ls()[0]?.agent).toBe("claude-code");
    expect(t.get("t7").pid).toBe(42);
    expect(t.read("t7", 30)).toBe("hello");
  });
  test("keys, send, label and kill: the hc commands", () => {
    calls.length = 0;
    t.keys("t7", "down", "enter");
    t.send("t7", "/exit");
    t.label("t7", "herdr.space=s");
    t.kill("t7");
    t.read("t7", 15);
    expect(calls).toEqual([
      ["keys", "--json", "t7", "down", "enter"],
      ["send", "--json", "t7", "/exit"],
      ["label", "--json", "t7", "herdr.space=s"],
      ["kill", "--json", "t7"],
      ["read", "--json", "t7", "--lines", "15"],
    ]);
  });
  test("a non-JSON answer is an empty object; an hc failure throws", () => {
    expect(hcTerminals(() => "oops").ls()).toEqual([]);
    const failing = hcTerminals(() => {
      throw new Error("no holder");
    });
    expect(() => failing.ls()).toThrow("no holder");
  });
});
