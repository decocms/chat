import { LEGACY_PRODUCT } from "./legacyProduct";
// Test people: the accounts that the scripts make (scripts/agent-check.ts). Reports and the issues room leave them out.

/** The domain of test e-mails. It is a subdomain of decocms.com that has no mail. */
export const TEST_EMAIL_DOMAIN = "test.chat.decocms.com";
/** The domain of the test people before Nov 2026. Their rows stay in D1 (stored data: do not change it), so reports
 *  leave out both domains. */
export const LEGACY_TEST_EMAIL_DOMAIN = `test.${LEGACY_PRODUCT}.dev`;
const DOMAINS = [TEST_EMAIL_DOMAIN, LEGACY_TEST_EMAIL_DOMAIN];

/** True for a test person's e-mail (the new or the old domain). */
export const isTestEmail = (email: string) =>
  DOMAINS.some((d) => email.endsWith(`@${d}`));

/** SQL that is true when `column` is not a test person's e-mail. The domains are constants, not input. */
export const notTestEmail = (column: string) =>
  DOMAINS.map((d) => `${column} NOT LIKE '%@${d}'`).join(" AND ");
