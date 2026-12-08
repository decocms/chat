// The old→new client-name map (shared/legacyProduct.ts LEGACY_PRODUCT, src/sandboxRows.ts) keeps the exact bytes the old
// product name had when it was spelled out: old OAuth grants seal that client name in their props until they expire
// (2027-01-06), so the map and SANDBOX_CLIENTS' old entry must match them exactly. (The migration of Dec 2026 moved the
// rest of the stored data — salts, agent ids, room titles — off the old name; those legacy constants are gone.)
import { expect, test } from "bun:test";
import { LEGACY_PRODUCT } from "../shared/legacyProduct";
import {
  LEGACY_CLIENT_NAMES,
  SANDBOX_CLIENTS,
  clientName,
} from "../src/sandboxRows";

const OLD = String.fromCharCode(118, 105, 98, 101, 98, 111, 111, 107);

test("the stored-data values equal the old strings", () => {
  expect(LEGACY_PRODUCT).toBe(OLD);
  expect(SANDBOX_CLIENTS).toEqual(["deco-chat sandbox", `${OLD} sandbox`]);
  expect(LEGACY_CLIENT_NAMES).toEqual({
    [`${OLD} CLI`]: "deco-chat CLI",
    [`${OLD} sandbox`]: "deco-chat sandbox",
  });
});

test("old client names map to the new ones in the stored client", () => {
  expect(clientName(`${OLD} CLI`)).toBe("deco-chat CLI");
  expect(clientName(`${OLD} sandbox`)).toBe("deco-chat sandbox");
  expect(clientName("deco-chat CLI")).toBe("deco-chat CLI");
  expect(clientName("Claude Code")).toBe("Claude Code");
});
