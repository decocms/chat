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

/** externalEmail for text that is not in SQL: reads the aliases, then tells for an e-mail (or any text that ends with
 *  its "@domain") if the person is external. */
export async function externalDomains(
  db: Pick<D1Database, "prepare">,
): Promise<(email: string) => boolean> {
  const { results } = await db
    .prepare(
      `SELECT alias FROM org_domains WHERE verified_at IS NOT NULL AND canonical IN (${lits})`,
    )
    .bind()
    .all<{ alias: string }>();
  const internal = new Set<string>([
    ...INTERNAL_DOMAINS,
    ...results.map((r) => r.alias),
  ]);
  return (email) => {
    const at = email.indexOf("@");
    const domain = email.slice(at + 1).toLowerCase();
    return (
      at >= 0 &&
      !isTestEmail(email.toLowerCase()) &&
      !internal.has(domain) &&
      !INTERNAL_DOMAINS.some((d) => domain.endsWith(`.${d}`))
    );
  };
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
