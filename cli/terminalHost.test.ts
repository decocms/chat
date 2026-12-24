import { describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import {
  bunSupportsPty,
  chooseTerminalHost,
  hcOnPath,
  nativeWithHerdr,
  terminalPreference,
} from "./terminalHost";
import { hcTerminals, type Terminals } from "./terminals";

describe("terminal selection", () => {
  const bun = () => "/tools/bun";
  const noBun = () => "";

  test("the option overrides the environment and accepts both backends", () => {
    expect(terminalPreference("native", "hc")).toBe("native");
    expect(terminalPreference(undefined, "hc")).toBe("hc");
    expect(terminalPreference(undefined, undefined)).toBeNull();
  });

  test("hc on PATH wins by default, including on Node without Bun", () => {
    const unexpected = () => {
      throw new Error("the default hc must not need Bun");
    };
    expect(
      chooseTerminalHost(null, "/tools/hc", "/app/hc", unexpected),
    ).toEqual({ kind: "hc", bin: "/tools/hc" });
  });

  test("native falls back from missing PATH hc, even with a bundled hc for old sessions", () => {
    expect(chooseTerminalHost(null, "", "/app/hc", bun)).toEqual({
      kind: "native",
      bin: "/tools/bun",
    });
    expect(chooseTerminalHost(null, "", "/app/hc", noBun)).toEqual({
      kind: "hc",
      bin: "/app/hc",
    });
    expect(chooseTerminalHost(null, "", "", noBun)).toBeNull();
  });

  test("an available explicit choice wins", () => {
    expect(chooseTerminalHost("native", "/tools/hc", "", bun)).toEqual({
      kind: "native",
      bin: "/tools/bun",
    });
    expect(chooseTerminalHost("hc", "", "/app/hc", bun)).toEqual({
      kind: "hc",
      bin: "/app/hc",
    });
  });

  test.skipIf(process.platform === "win32")(
    "requires an executable PATH file and probes the external Bun",
    () => {
      const first = mkdtempSync(join(tmpdir(), "dc-hc-unusable-"));
      const second = mkdtempSync(join(tmpdir(), "dc-hc-available-"));
      try {
        writeFileSync(join(first, "hc"), "");
        writeFileSync(join(second, "hc"), "");
        chmodSync(join(second, "hc"), 0o700);
        expect(hcOnPath([first, second].join(delimiter))).toBe(
          join(second, "hc"),
        );
        expect(bunSupportsPty(join(first, "missing-bun"))).toBe(false);
        expect(bunSupportsPty(process.execPath)).toBe(true);
      } finally {
        rmSync(first, { recursive: true });
        rmSync(second, { recursive: true });
      }
    },
  );
});

describe("herdr sessions in a native runner", () => {
  const spec = { name: "dc-a-1", cwd: "/tmp", labels: {}, argv: ["fake"] };
  const native = {
    kind: "native",
    run: () => ({ address: "pty-f1" }),
    ls: () => [{ address: "pty-f1", state: "live" }],
    read: () => "native",
  } as Terminals;

  test("opening a new PTY never closes or reopens the herdr session", () => {
    const calls: string[] = [];
    const hc = hcTerminals(([cmd]) => {
      calls.push(cmd!);
      if (cmd === "ls")
        return '{"terminals":[{"address":"t1","state":"live"}]}';
      if (cmd === "get") return '{"pid":123,"labels":{"deco-chat.epoch":"1"}}';
      if (cmd === "read") return '{"text":"herdr"}';
      throw new Error("inventoried herdr must not change");
    }, true);
    const terms = nativeWithHerdr(native, hc);
    expect(terms.ls().map((row) => row.address)).toEqual(["t1", "pty-f1"]);
    expect(terms.run(spec)).toEqual({ address: "pty-f1" });
    expect(terms.read("t1", 1)).toBe("herdr");
    expect(terms.get("t1").pid).toBe(123);
    expect(terms.read("pty-f1", 1)).toBe("native");
    expect(calls).toEqual(["ls", "read", "get"]);
  });

  test("a failed inventory stays unknown when hc disappears or responds with invalid JSON", () => {
    expect(() =>
      nativeWithHerdr(
        native,
        hcTerminals(() => {
          throw new Error("ENOENT");
        }, true),
      ).ls(),
    ).toThrow("ENOENT");
    expect(() =>
      nativeWithHerdr(
        native,
        hcTerminals(() => "garbage", true),
      ).ls(),
    ).toThrow("invalid herdr terminal response");
    expect(() =>
      nativeWithHerdr(
        native,
        hcTerminals(() => "{}", true),
      ).ls(),
    ).toThrow("inventory is incomplete");
  });
});
