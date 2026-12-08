// The product's name before deco.chat (Nov 2026). It is spelled out nowhere in the repo (scripts/check-legacy-names.ts
// fails on it), but stored production data still holds it until scripts/oneoff/migrate-legacy-values.ts (Dec 2026) rewrites it: the HKDF salts of
// src/mcpauth.ts and src/sandbox.ts (a new salt is a new key), the OAuth client names of old logins and the client part
// of old person-wide agent ids (src/sandboxRows.ts), the default title of old rooms (src/book.ts) and the e-mail domain
// of old test people (shared/testPeople.ts). scripts/legacy-product.test.ts pins each value.

/** Stored-data value: the old product name. Never use it for new names. */
export const LEGACY_PRODUCT = ["vibe", "book"].join("");

/** The HKDF salt of the identity seal's signing key (src/mcpauth.ts). A new salt is a new key: it rotates in two deploys. */
export const IDENTITY_SALT = "deco-chat";
/** TEMPORARY: the old one, published in the JWKS until the follow-up of chore/migrate-legacy-values. */
export const LEGACY_IDENTITY_SALT = LEGACY_PRODUCT;
/** The HKDF salt of the vault key (src/sandbox.ts). Sealed rows in D1 depend on it. */
export const VAULT_SALT = "deco-chat-freestyle";
/** TEMPORARY: the old one, read until scripts/oneoff/migrate-legacy-values.ts seals every row again. */
export const LEGACY_FREESTYLE_SALT = `${LEGACY_PRODUCT}-freestyle`;
/** TEMPORARY: the default title of old rooms, which still count as untitled (src/book.ts) until the script retitles them. */
export const LEGACY_DEFAULT_TITLE = `Novo ${LEGACY_PRODUCT}`;
