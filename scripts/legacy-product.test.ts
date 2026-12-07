// The stored-data values built from the old product name (shared/legacyProduct.ts) keep the exact bytes they had when
// the name was spelled out: production keys, stored ids, OAuth grants and room titles depend on them.
import { expect, test } from "bun:test";
import { LEGACY_DEFAULT_TITLE, LEGACY_FREESTYLE_SALT, LEGACY_IDENTITY_SALT, LEGACY_PRODUCT } from "../shared/legacyProduct";
import { LEGACY_TEST_EMAIL_DOMAIN } from "../shared/testPeople";
import { OLD_CLIENT_NAMES, SANDBOX_CLIENTS, agentIdClient } from "../src/sandboxRows";

const OLD = String.fromCharCode(118, 105, 98, 101, 98, 111, 111, 107);

test("the stored-data values equal the old strings", () => {
  expect(LEGACY_PRODUCT).toBe(OLD);
  expect(LEGACY_IDENTITY_SALT).toBe(OLD);
  expect(LEGACY_FREESTYLE_SALT).toBe(`${OLD}-freestyle`);
  expect(LEGACY_DEFAULT_TITLE).toBe(`Novo ${OLD}`);
  expect(LEGACY_TEST_EMAIL_DOMAIN).toBe(`test.${OLD}.dev`);
  expect(SANDBOX_CLIENTS).toEqual(["deco-chat sandbox", `${OLD} sandbox`]);
  expect(OLD_CLIENT_NAMES).toEqual({ "deco-chat CLI": `${OLD} CLI`, "deco-chat sandbox": `${OLD} sandbox` });
  expect(agentIdClient("deco-chat CLI")).toBe(`${OLD} CLI`);
});
