// OpenCode on the server: its session is proven by its hash (src/roomAgents.ts), a mention finds it by its handle and
// kind, and only a runner that knows it gets it in its list (src/desiredState.ts).
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { baseName } from "../shared/agentNames";
import { desiredFromRows, offeredKinds, OPENCODE_CLI, opensKind } from "../src/desiredState";
import { verifiedSession } from "../src/roomAgents";
import { RELEASE } from "../shared/release";

const agentOf = (client: string, id: string) =>
  `s_${createHash("sha256").update(`${client}:${id}`).digest("hex").slice(0, 32)}`;

describe("verifiedSession", () => {
  const id = "ses_0123456789ab";
  test("`opencode:<id>` of this agent is the session, with no prefix", async () => {
    const agent = agentOf("opencode", id);
    for (let i = 0; i < 2; i++) {
      expect(await verifiedSession(`opencode:${id}`, agent)).toEqual({ id, client: "opencode" });
    }
  });
  test("Claude Code and Codex send the bare id, as before", async () => {
    const raw = "11111111-2222-3333-4444-555555555555";
    expect(await verifiedSession(raw, agentOf("claude-code", raw))).toEqual({ id: raw, client: "claude-code" });
    expect(await verifiedSession(raw, agentOf("codex", raw))).toEqual({ id: raw, client: "codex" });
  });
  test("the prefix does not turn another client's session into an OpenCode", async () => {
    const agent = agentOf("claude-code", id);
    expect(await verifiedSession(id, agent)).toEqual({ id, client: "claude-code" });
    expect(await verifiedSession(`opencode:${id}`, agent)).toBeNull();
    expect(await verifiedSession(`opencode:${id}`, agentOf("opencode", "ses_of_another"))).toBeNull();
    expect(await verifiedSession(`codex:${id}`, agentOf("codex", id))).toBeNull();
    expect(await verifiedSession("opencode:", agentOf("opencode", ""))).toBeNull();
  });
});

test("the first name of an OpenCode is `opencode`", () => {
  expect(baseName("opencode")).toBe("opencode");
  expect(baseName("codex")).toBe("codex");
  expect(baseName("deco-chat CLI")).toBe("claude");
});

describe("the desired list", () => {
  const row = (kind: string, runner_v: string | null) => ({
    agent_id: `a_${kind}`,
    room_id: "r",
    title: "Room",
    name: kind,
    kind,
    machine: "M",
    nonce: "n",
    epoch: 1,
    session: null,
    listening: 0,
    runner_v,
  });
  test("a runner of this release gets both agents of the folder", () => {
    const rows = [row("claude", OPENCODE_CLI), row("opencode", OPENCODE_CLI)];
    expect(desiredFromRows(rows, "M").map((d) => d.kind)).toEqual(["claude", "opencode"]);
  });
  test("an older runner gets its Claude, not the OpenCode it would open as a Claude", () => {
    const rows = [row("claude", "1.10.202"), row("opencode", "1.10.202"), row("opencode", null)];
    expect(desiredFromRows(rows, "M").map((d) => d.kind)).toEqual(["claude"]);
  });
  test("opensKind", () => {
    expect(opensKind("opencode", OPENCODE_CLI)).toBe(true);
    expect(opensKind("opencode", "1.10.202")).toBe(false);
    expect(opensKind("codex", "1.10.202")).toBe(true);
    expect(opensKind("claude", null)).toBe(false);
  });
  // The gate must name the release that ships OpenCode. The first release after it changes this to `RELEASE` is not older.
  test("the gate is this release, the first one that opens an OpenCode", () => {
    expect(OPENCODE_CLI).toBe(RELEASE);
    const setup = readFileSync(join(import.meta.dir, "../public/setup.sh"), "utf8");
    expect(setup).toContain(`if older "$(cli_version)" ${OPENCODE_CLI}; then`);
  });
  test("a computer offers OpenCode only when its runner opens it", () => {
    const kinds = JSON.stringify({ claude: "2.1.0", opencode: "2.6.6" });
    expect(offeredKinds(kinds, OPENCODE_CLI)).toEqual({ claude: "2.1.0", opencode: "2.6.6" });
    for (const runner of ["1.10.202", null]) expect(offeredKinds(kinds, runner)).toEqual({ claude: "2.1.0" });
    expect(offeredKinds(null, OPENCODE_CLI)).toBeNull();
    expect(offeredKinds("{", OPENCODE_CLI)).toBeNull();
  });
});
