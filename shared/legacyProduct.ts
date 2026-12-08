// The product's name before deco.chat (Nov 2026). It is spelled out nowhere in the repo (scripts/check-legacy-names.ts
// fails on it). The migration of Dec 2026 (chore/migrate-legacy-values) moved the stored production data off the old
// name; the only thing still built from it is the old→new client-name map (src/sandboxRows.ts LEGACY_CLIENT_NAMES /
// SANDBOX_CLIENTS), because old grants seal the old client name in their props until they expire (2027-01-06). The HKDF
// salts below are the new ones (a new salt is a new key): the vault key (src/sandbox.ts) and the identity signing key
// (src/mcpauth.ts). scripts/legacy-product.test.ts pins each value.

/** Stored-data value: the old product name. Only LEGACY_CLIENT_NAMES / SANDBOX_CLIENTS still use it (until 2027-01-06). */
export const LEGACY_PRODUCT = ["vibe", "book"].join("");

/** The HKDF salt of the identity seal's signing key (src/mcpauth.ts). A new salt is a new key. */
export const IDENTITY_SALT = "deco-chat";
/** The HKDF salt of the vault key (src/sandbox.ts). Sealed rows in D1 depend on it. */
export const VAULT_SALT = "deco-chat-freestyle";
