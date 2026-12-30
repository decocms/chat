// Test people: the accounts that the scripts make (scripts/agent-check.ts). Reports and the issues room leave them out.

/** The domain of test e-mails. It is a subdomain of decocms.com that has no mail. */
export const TEST_EMAIL_DOMAIN = "test.chat.decocms.com";
const DOMAINS = [TEST_EMAIL_DOMAIN];

/** True for a test person's e-mail. */
export const isTestEmail = (email: string) =>
  DOMAINS.some((d) => email.endsWith(`@${d}`));

/** SQL that is true when `column` is not a test person's e-mail. The domains are constants, not input. */
export const notTestEmail = (column: string) =>
  DOMAINS.map((d) => `${column} NOT LIKE '%@${d}'`).join(" AND ");
