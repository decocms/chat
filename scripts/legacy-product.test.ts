// The stored-data values built from the old product name (shared/legacyProduct.ts) keep the exact bytes they had when
// the name was spelled out: production keys, stored ids, OAuth grants and room titles depend on them.
import { expect, test } from "bun:test";
import {
  LEGACY_DEFAULT_TITLE,
  LEGACY_FREESTYLE_SALT,
  LEGACY_IDENTITY_SALT,
  LEGACY_PRODUCT,
} from "../shared/legacyProduct";
import {
  LEGACY_CLIENT_NAMES,
  SANDBOX_CLIENTS,
  clientName,
  legacyAgentId,
} from "../src/sandboxRows";

const OLD = String.fromCharCode(118, 105, 98, 101, 98, 111, 111, 107);

test("the stored-data values equal the old strings", () => {
  expect(LEGACY_PRODUCT).toBe(OLD);
  expect(LEGACY_IDENTITY_SALT).toBe(OLD);
  expect(LEGACY_FREESTYLE_SALT).toBe(`${OLD}-freestyle`);
  expect(LEGACY_DEFAULT_TITLE).toBe(`Novo ${OLD}`);
  expect(SANDBOX_CLIENTS).toEqual(["deco-chat sandbox", `${OLD} sandbox`]);
  expect(LEGACY_CLIENT_NAMES).toEqual({
    [`${OLD} CLI`]: "deco-chat CLI",
    [`${OLD} sandbox`]: "deco-chat sandbox",
  });
});

test("old client names map to the new ones, in the stored client and the person-wide agent id", () => {
  expect(clientName(`${OLD} CLI`)).toBe("deco-chat CLI");
  expect(clientName("deco-chat CLI")).toBe("deco-chat CLI");
  expect(clientName("Claude Code")).toBe("Claude Code");
  expect(legacyAgentId("a@b.c", "deco-chat CLI")).toBe(`c_a@b.c|${OLD} CLI`);
  expect(legacyAgentId("a@b.c", `${OLD} sandbox`)).toBe(
    `c_a@b.c|${OLD} sandbox`,
  );
  expect(legacyAgentId("a@b.c", "Claude Code")).toBeNull();
});
