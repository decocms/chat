// deco's own people, for the growth metrics' external segment (Cecilia, 2026-12-16: track the people from outside deco).
// External = an e-mail whose domain is not one of INTERNAL_DOMAINS (or a subdomain of one), not a verified alias of
// one in org_domains (src/orgDomains.ts), and not a test person (shared/testPeople.ts).
import { isTestEmail, notTestEmail } from "./testPeople";

/** deco's own e-mail domains. The one list: change it here. */
export const INTERNAL_DOMAINS = ["deco.cx", "decocms.com"] as const;

const lits = INTERNAL_DOMAINS.map((d) => `'${d}'`).join(", ");

/** SQL that is true when `column` holds an external person's e-mail. The domains are constants, not input; the aliases
 *  come from org_domains in the same query. */
export const externalEmail = (column: string) => {
  const domain = `lower(substr(${column}, instr(${column}, '@') + 1))`;
  return [
    `instr(${column}, '@') > 0`,
    notTestEmail(column),
    `${domain} NOT IN (${lits})`,
    ...INTERNAL_DOMAINS.map((d) => `${domain} NOT LIKE '%.${d}'`),
    `${domain} NOT IN (SELECT alias FROM org_domains WHERE verified_at IS NOT NULL AND canonical IN (${lits}))`,
  ].join(" AND ");
};

/** The part of D1 that isInternalEmail reads (browser-safe: no Worker types). */
type FirstDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): { first<T>(): Promise<T | null> };
  };
};

/** True for a deco person: the opposite of externalEmail, for one e-mail. A test person is not one (its domain,
 *  test.chat.decocms.com, is under decocms.com). */
export async function isInternalEmail(
  db: FirstDb,
  email: string,
): Promise<boolean> {
  const lower = email.toLowerCase(),
    at = lower.indexOf("@");
  if (at < 1 || isTestEmail(lower)) return false;
  const domain = lower.slice(at + 1);
  if (INTERNAL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`)))
    return true;
  return !!(await db
    .prepare(
      `SELECT 1 AS x FROM org_domains WHERE alias = ? AND verified_at IS NOT NULL AND canonical IN (${lits})`,
    )
    .bind(domain)
    .first<{ x: number }>());
}

/** The `since` of a growth query: a day (YYYY-MM-DD, from 00:00 in São Paulo) or an ISO time, in ms. Missing: null.
 *  Anything else: undefined (a 400). */
export function parseSince(
  text: string | undefined,
): number | null | undefined {
  if (!text) return null;
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? Date.parse(`${text}T00:00:00-03:00`)
    : /^\d{4}-\d{2}-\d{2}T/.test(text)
      ? Date.parse(text)
      : NaN;
  return Number.isFinite(ms) ? ms : undefined;
}
