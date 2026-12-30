// The product's name before deco.chat (Nov 2026) is purged from the repo (scripts/check-legacy-names.ts fails on it).
// The migration of Dec 2026 (chore/migrate-legacy-values) moved the stored production data off the old name, and in
// Dec 2026 the last old-name OAuth grants were revoked, so nothing builds or reads the old name any more.
// The HKDF salts below are the new ones (a new salt is a new key): the vault key (src/sandbox.ts) and the identity
// signing key (src/mcpauth.ts). scripts/legacy-product.test.ts pins each value.

/** The HKDF salt of the identity seal's signing key (src/mcpauth.ts). A new salt is a new key. */
export const IDENTITY_SALT = "deco-chat";
/** The HKDF salt of the vault key (src/sandbox.ts). Sealed rows in D1 depend on it. */
export const VAULT_SALT = "deco-chat-freestyle";
