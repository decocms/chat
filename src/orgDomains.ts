// Company domain aliases (epic 86f0a8a7, Gui #7530): one company, two email domains (deco.cx and decocms.com). Someone
// with the canonical domain adds the alias; it counts only once a DNS TXT record on the alias proves that whoever
// controls the whole domain agreed (a code sent to one mailbox proves the mailbox, not the domain). From then on every
// company rule (rooms open to the company, colleagues, DMs without a request, @mention invites) resolves an email
// through `orgDomain`, so the same toggle covers both domains.
import { corporateDomain } from "../shared/dm";

export const ORG_DOMAINS_SCHEMA = `CREATE TABLE IF NOT EXISTS org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT, added_at INTEGER, verified_at INTEGER)`;

/** An email's domain, as users_domain indexes it. `u.email LIKE '%@' || d.value` read every user once per domain
 *  (~525 rows a call for /api/me's colleagues); `USER_DOMAIN("u.email") = d.value` reads the company's people only.
 *  lower(): LIKE ignored case, and the domains (corporateDomain, org_domains) are lowercase. */
export const USER_DOMAIN = (email: string) => `lower(substr(${email}, instr(${email}, '@') + 1))`;
/** Made at startup (src/index.ts POST_ALTERS). The expression must be USER_DOMAIN's, or SQLite does not use it. */
export const USERS_DOMAIN_INDEX = `CREATE INDEX IF NOT EXISTS users_domain ON users (${USER_DOMAIN("email")})`;

export const TXT_PREFIX = "deco-chat-verify=";

/** The company of an email: its domain, or the canonical one when that domain is a verified alias. Null for a free
 *  provider. */
export async function orgDomain(db: D1Database, email: string) {
  const domain = corporateDomain(email);
  if (!domain) return null;
  const row = await db
    .prepare(`SELECT canonical FROM org_domains WHERE alias = ? AND verified_at IS NOT NULL`)
    .bind(domain)
    .first<{ canonical: string }>();
  return row?.canonical ?? domain;
}

/** Every email domain of a company: the canonical one and its verified aliases. */
export async function orgDomainsOf(db: D1Database, canonical: string) {
  const rows = await db
    .prepare(`SELECT alias FROM org_domains WHERE canonical = ? AND verified_at IS NOT NULL`)
    .bind(canonical)
    .all<{ alias: string }>();
  return [canonical, ...rows.results.map((r) => r.alias)];
}

export type OrgDomainRow = { alias: string; canonical: string; txt: string; added_by: string | null; verified: boolean };

const view = (r: { alias: string; canonical: string; token: string; added_by: string | null; verified_at: number | null }): OrgDomainRow => ({
  alias: r.alias,
  canonical: r.canonical,
  txt: TXT_PREFIX + r.token,
  added_by: r.added_by,
  verified: r.verified_at != null,
});

/** Your company's aliases, verified or waiting for the DNS record. */
export async function listOrgDomains(db: D1Database, email: string) {
  const canonical = await orgDomain(db, email);
  if (!canonical) return [];
  const rows = await db
    .prepare(`SELECT * FROM org_domains WHERE canonical = ? ORDER BY added_at`)
    .bind(canonical)
    .all<Parameters<typeof view>[0]>();
  return rows.results.map(view);
}

/** Adds `alias` to your company, unverified: it returns the TXT record to put on the alias. Only someone whose own
 *  email is on the canonical domain adds one (an alias can't add more aliases). */
export async function addOrgDomain(db: D1Database, email: string, alias: string, now = Date.now()): Promise<OrgDomainRow | string> {
  alias = alias.trim().toLowerCase().replace(/^@/, "");
  const mine = corporateDomain(email);
  if (!mine) return "Your email is on a free provider: there's no company to add a domain to.";
  if ((await orgDomain(db, email)) !== mine) return `Only someone with an email on the company's main domain can add one.`;
  if (corporateDomain(`x@${alias}`) !== alias) return `${alias} is not a company domain.`;
  if (alias === mine) return `${alias} is already your company's domain.`;
  if (await db.prepare(`SELECT 1 FROM org_domains WHERE canonical = ? AND verified_at IS NOT NULL`).bind(alias).first())
    return `${alias} has domains of its own.`;
  const had = await db.prepare(`SELECT * FROM org_domains WHERE alias = ?`).bind(alias).first<Parameters<typeof view>[0]>();
  if (had?.verified_at != null && had.canonical !== mine) return `${alias} already belongs to another company.`;
  if (had && had.canonical === mine) return view(had);
  const token = crypto.randomUUID().replaceAll("-", "");
  // An unverified claim by another company is replaced: only the DNS record decides.
  await db
    .prepare(`INSERT OR REPLACE INTO org_domains (alias, canonical, token, added_by, added_at, verified_at) VALUES (?, ?, ?, ?, ?, NULL)`)
    .bind(alias, mine, token, email, now)
    .run();
  return view({ alias, canonical: mine, token, added_by: email, verified_at: null });
}

/** TXT records of a domain, through DNS over HTTPS (Cloudflare's resolver). */
export async function txtRecords(domain: string, fetcher: typeof fetch = fetch) {
  const r = await fetcher(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=TXT`, {
    headers: { accept: "application/dns-json" },
  });
  if (!r.ok) throw new Error(`DNS lookup failed (${r.status})`);
  const body = (await r.json()) as { Answer?: { type: number; data: string }[] };
  // A TXT answer is quoted and may come split in 255-byte chunks: "a" "b".
  return (body.Answer ?? []).filter((a) => a.type === 16).map((a) => a.data.replace(/"\s*"/g, "").replace(/^"|"$/g, ""));
}

/** Checks the alias's TXT record; once it's there, the alias counts, and rooms open to the alias move to the company. */
export async function verifyOrgDomain(
  db: D1Database,
  email: string,
  alias: string,
  fetcher: typeof fetch = fetch,
  now = Date.now(),
): Promise<OrgDomainRow | string> {
  alias = alias.trim().toLowerCase().replace(/^@/, "");
  const canonical = await orgDomain(db, email);
  const row = await db.prepare(`SELECT * FROM org_domains WHERE alias = ?`).bind(alias).first<Parameters<typeof view>[0]>();
  if (!canonical || !row || row.canonical !== canonical) return `${alias} is not a domain your company added.`;
  if (row.verified_at != null) return view(row);
  const want = TXT_PREFIX + row.token;
  if (!(await txtRecords(alias, fetcher)).includes(want)) return `No TXT record "${want}" on ${alias} yet (DNS can take a few minutes).`;
  await db.prepare(`UPDATE org_domains SET verified_at = ? WHERE alias = ?`).bind(now, alias).run();
  await db.prepare(`UPDATE books SET org = ? WHERE org = ? AND dm IS NULL`).bind(canonical, alias).run();
  return view({ ...row, verified_at: now });
}

/** Removes an alias of your company. People who joined rooms through it stay members. */
export async function removeOrgDomain(db: D1Database, email: string, alias: string) {
  alias = alias.trim().toLowerCase().replace(/^@/, "");
  const canonical = await orgDomain(db, email);
  if (!canonical) return false;
  const r = await db.prepare(`DELETE FROM org_domains WHERE alias = ? AND canonical = ?`).bind(alias, canonical).run();
  return r.meta.changes > 0;
}
