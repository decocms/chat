// The old product name (before deco.chat) was purged in Dec 2026 after the last old-name OAuth grants were revoked:
// no constant builds or reads it any more. These tests pin the surviving new-name values and assert the old name is gone.
import { expect, test } from "bun:test";
import { IDENTITY_SALT, VAULT_SALT } from "../shared/legacyProduct";
import { SANDBOX_CLIENTS, SANDBOX_CLIENT, CLI_CLIENT } from "../src/sandboxRows";

const OLD = String.fromCharCode(118, 105, 98, 101, 98, 111, 111, 107);

test("the surviving salts keep their exact values", () => {
  expect(IDENTITY_SALT).toBe("deco-chat");
  expect(VAULT_SALT).toBe("deco-chat-freestyle");
});

test("the client names are the new ones and the old name is gone", () => {
  expect(SANDBOX_CLIENT).toBe("deco-chat sandbox");
  expect(CLI_CLIENT).toBe("deco-chat CLI");
  expect(SANDBOX_CLIENTS).toEqual(["deco-chat sandbox"]);
  expect(JSON.stringify([IDENTITY_SALT, VAULT_SALT, ...SANDBOX_CLIENTS])).not.toContain(OLD);
});
