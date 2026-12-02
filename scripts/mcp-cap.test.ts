// The per-person /mcp cap counted in the isolate (src/agent.ts overLocalCap): 300 a minute, then refused until the
// minute that started with the first call ends.
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { overLocalCap } = await import("../src/agent");

test("300 calls a minute pass, the 301st is refused, a new minute starts over", () => {
  for (let i = 0; i < 300; i++) expect(overLocalCap("a@x.com", 1_000 + i)).toBe(false);
  expect(overLocalCap("a@x.com", 2_000)).toBe(true);
  expect(overLocalCap("b@x.com", 2_000)).toBe(false);
  expect(overLocalCap("a@x.com", 61_000)).toBe(false);
});
