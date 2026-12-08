// TEMPORARY one-off (chore/migrate-legacy-values; the follow-up pull request deletes this folder). It moves the stored
// data that still holds the old product name (shared/legacyProduct.ts) to the new values, in production D1 and KV:
//   1. person-wide agent ids `c_<email>|<old> CLI|sandbox` → `c_<email>|deco-chat CLI|sandbox` in every table that
//      holds an agent id (a row that would collide with the new id is merged into it), and agents.client;
//   2. the OAuth client registrations named `<old> CLI|sandbox` (KV `client:*`), so new logins carry the new name.
//      Grants are not rewritten: their props are sealed with the token, and a grant record rewritten while it refreshes
//      would lose the new refresh token. They expire by 2027-01-06; until then src/sandboxRows.ts maps the old name;
//   3. the rooms titled with the old default title → "Nova sala";
//   4. test people at the old test domain (none in Dec 2026; it stops if it finds any);
//   5. every row sealed with the old vault salt is sealed again with VAULT_SALT (needs SESSION_SECRET).
// Idempotent: each step only touches rows that still hold an old value; a sealed row is written only if it did not
// change meanwhile. Run it after the deploy of this pull request (the code reads both values), then deploy the follow-up.
//   bun scripts/oneoff/migrate-legacy-values.ts --dry-run [--sql]    counts only (reads); --sql prints the D1 statements
//   SESSION_SECRET=… bun scripts/oneoff/migrate-legacy-values.ts --apply
// It runs wrangler (a wrangler login with D1 and KV access on the deco account).
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  LEGACY_DEFAULT_TITLE,
  LEGACY_FREESTYLE_SALT,
  LEGACY_PRODUCT,
  VAULT_SALT,
} from "../../shared/legacyProduct";
import { LEGACY_CLIENT_NAMES } from "../../src/sandboxRows";

const ROOT = join(import.meta.dir, "../..");
const DB = "chat";
const KV = "21d1c87a65a344729b7b707f36ebb203"; // OAUTH_KV (wrangler.jsonc)
const NEW_TITLE = "Nova sala"; // src/book.ts DEFAULT_TITLE
const OLD_TEST_DOMAIN = `test.${LEGACY_PRODUCT}.dev`;

const args = process.argv.slice(2);
const apply = args.includes("--apply");
if (apply === args.includes("--dry-run")) {
  console.error(
    "usage: bun scripts/oneoff/migrate-legacy-values.ts --dry-run | --apply",
  );
  process.exit(2);
}
const work = join(ROOT, "node_modules/.cache/migrate-legacy-values");
mkdirSync(work, { recursive: true });

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
function wrangler(argv: string[]) {
  return execFileSync("bunx", ["wrangler", ...argv], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 256 << 20,
    stdio: ["ignore", "pipe", "inherit"],
  });
}
function select<T = Record<string, unknown>>(sql: string): T[] {
  const out = JSON.parse(
    wrangler(["d1", "execute", DB, "--remote", "--json", "--command", sql]),
  );
  return out[0].results as T[];
}
function write(name: string, statements: string[]) {
  if (!statements.length) return;
  const file = join(work, `${name}.sql`);
  writeFileSync(file, statements.map((s) => `${s};`).join("\n"));
  wrangler(["d1", "execute", DB, "--remote", "--yes", "--file", file]);
  rmSync(file);
}

// ---- 1. agent ids and client names ----
// Every column that holds an agent id; `key` is the rest of the table's primary key (a collision is merged into the
// new row), null when the column is not in the primary key.
const ID_COLUMNS: { table: string; col: string; key: string[] | null }[] = [
  { table: "agents", col: "id", key: [] },
  { table: "agents", col: "conn_id", key: null },
  { table: "agents", col: "prev_conn_id", key: null },
  { table: "agent_reads", col: "agent", key: ["book_id"] },
  { table: "agent_listeners", col: "agent", key: ["book_id"] },
  { table: "agent_names", col: "agent_id", key: ["name"] },
  { table: "usage_sessions", col: "agent", key: ["sid"] },
  { table: "notify_agents", col: "agent", key: null },
  { table: "upload_links", col: "agent", key: null },
  { table: "room_agents", col: "agent_id", key: null },
  { table: "thread_hooks", col: "agent_id", key: null },
];
const pairs = Object.entries(LEGACY_CLIENT_NAMES).map(([from, to]) => ({
  from: `|${from}`,
  to: `|${to}`,
  oldClient: from,
  newClient: to,
}));
const isOld = (x: string, from: string) =>
  `(${x} LIKE 'c\\_%' ESCAPE '\\' AND substr(${x}, -${from.length}) = ${q(from)})`;
const renamed = (x: string, from: string, to: string) =>
  `(substr(${x}, 1, length(${x}) - ${from.length}) || ${q(to)})`;

function agentIds() {
  const counts: Record<string, number> = {};
  const sql: string[] = ["PRAGMA defer_foreign_keys = on"];
  for (const { from, to, oldClient, newClient } of pairs) {
    for (const { table, col, key } of ID_COLUMNS) {
      const [{ n }] = select<{ n: number }>(
        `SELECT count(*) AS n FROM ${table} WHERE ${isOld(col, from)}`,
      );
      counts[`${table}.${col} ${from.slice(1)}`] = n;
      if (key) {
        const same = (o: string, n: string) =>
          [
            `${n}.${col} = ${renamed(`${o}.${col}`, from, to)}`,
            ...key.map((k) => `${n}.${k} = ${o}.${k}`),
          ].join(" AND ");
        // A read cursor that exists under both ids keeps the furthest position.
        if (table === "agent_reads")
          sql.push(
            `UPDATE agent_reads AS n SET last_id = max(coalesce(n.last_id, 0), coalesce(o.last_id, 0)), delivered_id = max(coalesce(n.delivered_id, 0), coalesce(o.delivered_id, 0)), seen_at = max(coalesce(n.seen_at, 0), coalesce(o.seen_at, 0)) FROM agent_reads AS o WHERE ${isOld("o.agent", from)} AND ${same("o", "n")}`,
          );
        sql.push(
          `DELETE FROM ${table} WHERE ${isOld(col, from)} AND EXISTS (SELECT 1 FROM ${table} AS n WHERE ${same(table, "n")})`,
        );
      }
      sql.push(
        `UPDATE ${table} SET ${col} = ${renamed(col, from, to)} WHERE ${isOld(col, from)}`,
      );
    }
    const [{ n }] = select<{ n: number }>(
      `SELECT count(*) AS n FROM agents WHERE client = ${q(oldClient)}`,
    );
    counts[`agents.client ${oldClient}`] = n;
    sql.push(
      `UPDATE agents SET client = ${q(newClient)} WHERE client = ${q(oldClient)}`,
    );
  }
  return { counts, sql };
}

// ---- 2. OAuth client registrations (KV) ----
type KeyInfo = { name: string; expiration?: number; metadata?: unknown };
function kvClients() {
  const keys = JSON.parse(
    wrangler([
      "kv",
      "key",
      "list",
      "--namespace-id",
      KV,
      "--remote",
      "--prefix",
      "client:",
    ]),
  ) as KeyInfo[];
  const old: { key: KeyInfo; value: Record<string, unknown> }[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const file = join(work, "keys.json");
    writeFileSync(
      file,
      JSON.stringify(keys.slice(i, i + 100).map((k) => k.name)),
    );
    const values = JSON.parse(
      wrangler(["kv", "bulk", "get", file, "--namespace-id", KV, "--remote"]),
    ) as Record<string, string | null>;
    for (const key of keys.slice(i, i + 100)) {
      const raw = values[key.name];
      const value = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      if (
        value &&
        typeof value.clientName === "string" &&
        value.clientName in LEGACY_CLIENT_NAMES
      )
        old.push({ key, value });
    }
  }
  return old;
}

// ---- 5. the vault ----
const SEALED: { table: string; key: string[]; enc: string; iv: string }[] = [
  { table: "freestyle_keys", key: ["email"], enc: "enc", iv: "iv" },
  { table: "claude_tokens", key: ["email"], enc: "enc", iv: "iv" },
  {
    table: "mcp_grants",
    key: ["email", "resource"],
    enc: "access_enc",
    iv: "access_iv",
  },
  {
    table: "mcp_grants",
    key: ["email", "resource"],
    enc: "refresh_enc",
    iv: "refresh_iv",
  },
  {
    table: "mcp_oauth_clients",
    key: ["issuer", "redirect"],
    enc: "secret_enc",
    iv: "secret_iv",
  },
  { table: "mcp_connections", key: ["id"], enc: "enc", iv: "iv" },
  { table: "thread_hooks", key: ["id"], enc: "enc", iv: "iv" },
];
const te = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function vaultKey(secret: string, salt: string) {
  const base = await crypto.subtle.importKey(
    "raw",
    te.encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: te.encode(salt),
      info: te.encode("v1"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function vault(secret: string | undefined) {
  const keys = secret
    ? {
        now: await vaultKey(secret, VAULT_SALT),
        old: await vaultKey(secret, LEGACY_FREESTYLE_SALT),
      }
    : null;
  const counts: Record<string, string> = {};
  const sql: string[] = [];
  for (const s of SEALED) {
    const rows = select(
      `SELECT ${[...s.key, s.enc, s.iv].join(", ")} FROM ${s.table} WHERE ${s.enc} IS NOT NULL AND ${s.iv} IS NOT NULL`,
    );
    if (!keys) {
      counts[`${s.table}.${s.enc}`] =
        `${rows.length} sealed (pass SESSION_SECRET to tell old from new)`;
      continue;
    }
    let now = 0,
      old = 0,
      neither = 0;
    for (const r of rows) {
      const ct = unb64(String(r[s.enc])),
        iv = unb64(String(r[s.iv]));
      if (
        await crypto.subtle.decrypt({ name: "AES-GCM", iv }, keys.now, ct).then(
          () => true,
          () => false,
        )
      ) {
        now++;
        continue;
      }
      const pt = await crypto.subtle
        .decrypt({ name: "AES-GCM", iv }, keys.old, ct)
        .catch(() => null);
      if (!pt) {
        neither++;
        continue;
      }
      old++;
      const fresh = crypto.getRandomValues(new Uint8Array(12));
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: fresh },
          keys.now,
          pt,
        ),
      );
      // Written only if the row still holds what was read (the Worker may have sealed it again meanwhile).
      sql.push(
        `UPDATE ${s.table} SET ${s.enc} = ${q(b64(sealed))}, ${s.iv} = ${q(b64(fresh))} WHERE ${s.key.map((k) => `${k} = ${q(String(r[k]))}`).join(" AND ")} AND ${s.enc} = ${q(String(r[s.enc]))} AND ${s.iv} = ${q(String(r[s.iv]))}`,
      );
    }
    counts[`${s.table}.${s.enc}`] =
      `${old} old salt, ${now} new salt${neither ? `, ${neither} NEITHER (wrong SESSION_SECRET?)` : ""}`;
    if (neither)
      throw new Error(
        `${s.table}.${s.enc}: ${neither} row(s) open with neither salt: is SESSION_SECRET the production one?`,
      );
  }
  return { counts, sql };
}

// ---- run ----
const secret = process.env.SESSION_SECRET || undefined;
if (apply && !secret) {
  console.error(
    "--apply needs SESSION_SECRET (the Worker's secret) to seal the vault rows again",
  );
  process.exit(2);
}

const [{ people }] = select<{ people: number }>(
  `SELECT (SELECT count(*) FROM users WHERE email LIKE ${q(`%@${OLD_TEST_DOMAIN}`)}) + (SELECT count(*) FROM members WHERE email LIKE ${q(`%@${OLD_TEST_DOMAIN}`)}) AS people`,
);
const [{ rooms }] = select<{ rooms: number }>(
  `SELECT count(*) AS rooms FROM books WHERE title = ${q(LEGACY_DEFAULT_TITLE)}`,
);
const ids = agentIds();
const clients = kvClients();
const sealed = await vault(secret);

console.log("agent ids and client names (rows):", ids.counts);
console.log("OAuth client registrations with an old name:", clients.length);
console.log("rooms with the old default title:", rooms);
console.log("test people at the old domain:", people);
console.log("vault rows:", sealed.counts);

if (people) {
  // None in Dec 2026. Test accounts are disposable: delete them by hand rather than move them.
  console.error(
    `${people} test people at the old domain: handle them by hand first`,
  );
  process.exit(1);
}
if (!apply) {
  // --dry-run --sql: the statements that --apply would run, without the vault ones (they carry sealed secrets).
  if (args.includes("--sql"))
    console.log(
      [
        ...ids.sql,
        `UPDATE books SET title = ${q(NEW_TITLE)} WHERE title = ${q(LEGACY_DEFAULT_TITLE)}`,
      ].join(";\n") + ";",
    );
  process.exit(0);
}

write("agent-ids", ids.sql);
if (clients.length) {
  const file = join(work, "clients.json");
  writeFileSync(
    file,
    JSON.stringify(
      clients.map(({ key, value }) => ({
        key: key.name,
        value: JSON.stringify({
          ...value,
          clientName: LEGACY_CLIENT_NAMES[value.clientName as string],
        }),
        ...(key.expiration ? { expiration: key.expiration } : {}),
        ...(key.metadata ? { metadata: key.metadata } : {}),
      })),
    ),
  );
  wrangler(["kv", "bulk", "put", file, "--namespace-id", KV, "--remote"]);
  rmSync(file);
}
write("titles", [
  `UPDATE books SET title = ${q(NEW_TITLE)} WHERE title = ${q(LEGACY_DEFAULT_TITLE)}`,
]);
write("vault", sealed.sql);
console.log(
  "applied; run --dry-run again: every count but the new-salt ones should be 0",
);
