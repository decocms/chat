import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { LEGACY_PLUGIN_DIR } from "../shared/legacy";
import {
  bundleFiles,
  cliInputs,
  nextPatch,
  releaseGate,
  shipsToClients,
} from "./release-gate";

describe("release gate", () => {
  test("a change to client code without a bump fails, with the files and the bump command", () => {
    const result = releaseGate({
      changed: ["cli/deco-chat.ts", "src/router.ts"],
      base: "1.10.3",
      head: "1.10.3",
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("  cli/deco-chat.ts");
    expect(result.message).not.toContain("src/router.ts");
    expect(result.message).toContain(
      "Base branch: 1.10.3, this branch: 1.10.3",
    );
    expect(result.message).toContain("bun run bump 1.10.4");
  });

  test("a change to client code with a higher version passes", () => {
    expect(
      releaseGate({
        changed: ["claude-plugin/skills/deco-chat/SKILL.md"],
        base: "1.10.3",
        head: "1.10.4",
      }).ok,
    ).toBe(true);
  });

  test("a lower version fails and suggests the next patch of the base branch", () => {
    // A stale branch: main is at 1.11.0 after another pull request bumped it.
    const result = releaseGate({
      changed: ["tray/src/main.rs"],
      base: "1.11.0",
      head: "1.10.4",
    });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("bun run bump 1.11.1");
  });

  test("a change that does not ship to clients passes without a bump", () => {
    expect(
      releaseGate({
        changed: [
          "docs/workflow.md",
          "src/router.ts",
          "shared/release.ts",
          "web/app.ts",
        ],
        base: "1.10.3",
        head: "1.10.3",
      }).ok,
    ).toBe(true);
    expect(
      releaseGate({ changed: [], base: "1.10.3", head: "1.10.3" }).ok,
    ).toBe(true);
  });

  test("a version that is not found fails when client code changed", () => {
    expect(
      releaseGate({
        changed: ["herdr-plugin/start.sh"],
        base: "1.10.3",
        head: null,
      }).ok,
    ).toBe(false);
  });

  test("the client paths", () => {
    for (const path of [
      "cli/deco-chat.ts",
      "cli/package.json",
      "tray/Cargo.toml",
      "scripts/tray-bins.ts",
      "claude-plugin/hooks/notify.sh",
      `${LEGACY_PLUGIN_DIR}/commands/listen.md`,
      "herdr-plugin/herdr-plugin.toml",
    ])
      expect(shipsToClients(path)).toBe(true);
    for (const path of [
      "public/llms.txt",
      "public/cli.mjs",
      "shared/legacy.ts",
      "scripts/versions.ts",
      "src/cli.ts",
      "client/x.ts",
      "docs/workflow.md",
    ])
      expect(shipsToClients(path)).toBe(false);
  });

  test("a shared module counts only when the CLI bundle contains it", async () => {
    const inputs = await cliInputs(join(import.meta.dir, ".."));
    expect(inputs).toContain("cli/deco-chat.ts");
    expect(inputs).toContain("shared/legacy.ts");
    expect(inputs).not.toContain("shared/release.ts");
    expect(inputs.every((file) => !file.startsWith("node_modules/"))).toBe(
      true,
    );
    const gate = (changed: string[]) =>
      releaseGate({
        changed,
        base: "1.10.3",
        head: "1.10.3",
        cliInputs: inputs,
      });
    expect(gate(["shared/legacy.ts"]).ok).toBe(false);
    expect(gate(["shared/legacy.ts"]).message).toContain("  shared/legacy.ts");
    expect(gate(["shared/release.ts", "shared/agentRules.ts"]).ok).toBe(true);
  });

  test("a package from node_modules in the CLI bundle makes bun.lock a client file", () => {
    expect(bundleFiles(["cli/deco-chat.ts", "shared/legacy.ts"])).toEqual([
      "cli/deco-chat.ts",
      "shared/legacy.ts",
    ]);
    expect(
      bundleFiles([
        "cli/deco-chat.ts",
        "node_modules/zod/index.js",
        "node_modules/zod/v4.js",
      ]),
    ).toEqual(["cli/deco-chat.ts", "bun.lock"]);
  });

  test("a version that is not x.y.z fails", () => {
    for (const head of ["1.10.4-beta", "1.10", "x"])
      expect(
        releaseGate({ changed: ["cli/menu.ts"], base: "1.10.3", head }).ok,
      ).toBe(false);
  });

  test("nextPatch", () => {
    expect(nextPatch("1.10.3")).toBe("1.10.4");
    expect(nextPatch("1.9.9")).toBe("1.9.10");
  });
});
