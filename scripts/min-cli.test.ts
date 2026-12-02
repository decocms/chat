// The minimum CLI for the room tools (src/minCli.ts, owner decision 5).
import { expect, mock, test } from "bun:test";
import { cliTooOld, isRoomTool, MIN_CLI, minCli, tooOldWords } from "../src/minCli";

test("a CLI below the floor is too old; no version, or an odd one, is not refused", () => {
  expect(cliTooOld("1.10.3", "1.10.4")).toBe(true);
  expect(cliTooOld("1.9.99", "1.10.4")).toBe(true);
  expect(cliTooOld("1.10.4", "1.10.4")).toBe(false);
  expect(cliTooOld("1.11.0", "1.10.4")).toBe(false);
  expect(cliTooOld(null, "1.10.4")).toBe(false);
  expect(cliTooOld("dev", "1.10.4")).toBe(false);
});

test("the floor: a valid worker var, else the default", () => {
  expect(minCli(undefined)).toBe(MIN_CLI);
  expect(minCli("")).toBe(MIN_CLI);
  expect(minCli("garbage")).toBe(MIN_CLI);
  expect(minCli(" 1.10.8 ")).toBe("1.10.8");
});

test("only the room tools are refused, so the machine can still check in and update", async () => {
  mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
  const { TOOLS } = await import("../src/agent");
  const of = (n: string) => TOOLS.find((t) => t.name === n)?.inputSchema.properties as Record<string, unknown> | undefined;
  for (const n of ["read_room", "post", "wait_for_messages", "ack"]) expect([n, isRoomTool(n, of(n))]).toEqual([n, true]);
  expect(isRoomTool("claude_rooms", of("claude_rooms"))).toBe(false);
  expect(tooOldWords("1.10.3", "1.10.4")).toStartWith("atualize: npm i -g @decocms/chat@latest");
});
