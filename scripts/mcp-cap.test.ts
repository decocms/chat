// The per-person /mcp cap counted in the isolate (src/agent.ts overLocalCap): 300 in a sliding 60 s window.
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { overLocalCap } = await import("../src/agent");

test("300 calls in 60 s pass, the 301st is refused, also across a minute boundary", () => {
  for (let i = 0; i < 300; i++) expect(overLocalCap("a@x.com", 1_000 + i)).toBe(false);
  expect(overLocalCap("a@x.com", 2_000)).toBe(true);
  expect(overLocalCap("b@x.com", 2_000)).toBe(false);
  // Just past the minute the previous burst still counts almost whole.
  expect(overLocalCap("a@x.com", 61_100)).toBe(true);
  // Two minutes quiet: a fresh allowance.
  expect(overLocalCap("a@x.com", 200_000)).toBe(false);
});
