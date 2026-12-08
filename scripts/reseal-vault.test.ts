// TEMPORARY (chore/migrate-legacy-values follow-up deletes this test with src/reseal.ts): the in-Worker vault re-seal.
// Exercises the real route (src/reseal.ts routeReseal: admin guard + POST-only + reseal) over a fake D1 whose rows are
// genuinely AES-GCM sealed with the OLD salt, so dry-run counts and idempotent re-seal are real.
import { expect, test } from "bun:test";
import { routeReseal, RESEAL_PATH } from "../src/reseal";
import { LEGACY_FREESTYLE_SALT, VAULT_SALT } from "../shared/legacyProduct";

const SESSION_SECRET = "reseal-vault-fixture-secret";
const MCP_AUTH_TOKEN = "admin-bearer-token";
const ORIGIN = "https://deco-chat.test";
const PATH = RESEAL_PATH;

const te = new TextEncoder();
const td = new TextDecoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function key(salt: string) {
  const base = await crypto.subtle.importKey(
    "raw",
    te.encode(SESSION_SECRET),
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
async function sealWith(salt: string, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      await key(salt),
      te.encode(text),
    ),
  );
  return { enc: b64(ct), iv: b64(iv) };
}
async function open(salt: string, enc: string, iv: string) {
  return td.decode(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: unb64(iv) },
      await key(salt),
      unb64(enc),
    ),
  );
}

// A tiny in-memory D1 that understands exactly the two statements src/reseal.ts issues: the nullable-guarded SELECT and
// the compare-and-set UPDATE. Each "table" is an array of row objects.
function fakeDb(tables: Record<string, Record<string, string | null>[]>) {
  const cols = (where: string) =>
    [...where.matchAll(/(\w+)\s*=\s*\?/g)].map((m) => m[1]);
  // The SELECT has no bound params so reseal calls .all() straight on the prepared statement; the UPDATE binds first.
  const stmt = (sql: string, args: unknown[]) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async all<T>() {
      const table = /FROM\s+(\w+)/.exec(sql)![1];
      const [encCol, ivCol] =
        /WHERE\s+(\w+)\s+IS NOT NULL\s+AND\s+(\w+)\s+IS NOT NULL/
          .exec(sql)!
          .slice(1);
      const results = (tables[table] ?? []).filter(
        (r) => r[encCol] != null && r[ivCol] != null,
      );
      return { results: results as T[] };
    },
    async run() {
      const table = /UPDATE\s+(\w+)/.exec(sql)![1];
      const [setEnc, setIv] = /SET\s+(\w+)\s*=\s*\?,\s*(\w+)\s*=\s*\?/
        .exec(sql)!
        .slice(1);
      const whereCols = cols(/WHERE\s+(.*)$/.exec(sql)![1]); // [...keys, encCol, ivCol]
      const [newEnc, newIv, ...whereVals] = args as string[];
      let changes = 0;
      for (const r of tables[table] ?? []) {
        if (whereCols.every((c, i) => r[c] === whereVals[i])) {
          r[setEnc] = newEnc;
          r[setIv] = newIv;
          changes++;
        }
      }
      return { meta: { changes } };
    },
  });
  return { prepare: (sql: string) => stmt(sql, []) };
}

function env(db: unknown) {
  return { DB: db, SESSION_SECRET, MCP_AUTH_TOKEN } as never;
}
const admin = { Authorization: `Bearer ${MCP_AUTH_TOKEN}` };
type Counts = {
  scanned: number;
  resealed: number;
  alreadyNew: number;
  failed: number;
};
type Body = { dry_run: boolean; tables: Record<string, Counts> };
const call = (init: RequestInit, db: unknown, path = PATH) =>
  routeReseal(new Request(`${ORIGIN}${path}`, init), env(db));
const callJson = async (init: RequestInit, db: unknown, path = PATH) =>
  (await (await call(init, db, path)).json()) as Body;

test("reseal endpoint rejects callers without the admin bearer with 404 and never touches the vault", async () => {
  let touched = false;
  const db = {
    prepare: () => (
      (touched = true),
      {
        bind: () => ({
          all: async () => ({ results: [] }),
          run: async () => ({ meta: { changes: 0 } }),
        }),
      }
    ),
  };
  expect((await call({ method: "POST" }, db)).status).toBe(404);
  expect(
    (
      await call(
        { method: "POST", headers: { Authorization: "Bearer wrong" } },
        db,
      )
    ).status,
  ).toBe(404);
  // Right bearer but wrong method is also 404 (POST only), still no DB work.
  expect((await call({ method: "GET", headers: admin }, db)).status).toBe(404);
  expect(touched).toBe(false);
});

test("dry-run counts old-salt rows without writing; apply re-seals them and is idempotent", async () => {
  const fk = await sealWith(LEGACY_FREESTYLE_SALT, "freestyle-key-1");
  const ct = await sealWith(LEGACY_FREESTYLE_SALT, "claude-token-1");
  const already = await sealWith(VAULT_SALT, "claude-token-2"); // already migrated
  const access = await sealWith(LEGACY_FREESTYLE_SALT, "access-token-1");
  const refresh = await sealWith(LEGACY_FREESTYLE_SALT, "refresh-token-1");
  const oauth = await sealWith(LEGACY_FREESTYLE_SALT, "oauth-secret-1");
  const conn = await sealWith(LEGACY_FREESTYLE_SALT, "conn-token-1");
  const connNew = await sealWith(VAULT_SALT, "conn-token-2"); // already migrated
  const hook = await sealWith(LEGACY_FREESTYLE_SALT, "hook-token-1");
  const tables = {
    freestyle_keys: [{ email: "a@x.test", enc: fk.enc, iv: fk.iv }],
    claude_tokens: [
      { email: "a@x.test", enc: ct.enc, iv: ct.iv },
      { email: "b@x.test", enc: already.enc, iv: already.iv },
    ],
    // One grant with both access+refresh sealed, plus a null refresh (not every grant has one).
    mcp_grants: [
      {
        email: "a@x.test",
        resource: "r1",
        access_enc: access.enc,
        access_iv: access.iv,
        refresh_enc: refresh.enc,
        refresh_iv: refresh.iv,
      },
      {
        email: "b@x.test",
        resource: "r2",
        access_enc: (await sealWith(LEGACY_FREESTYLE_SALT, "access-2")).enc,
        access_iv: (await sealWith(LEGACY_FREESTYLE_SALT, "access-2")).iv,
        refresh_enc: null,
        refresh_iv: null,
      },
    ],
    // The three tables swept for safety: they usually hold nothing on the old salt, so cover one old-salt row (gets
    // resealed), the composite-key table, and one already-new row (stays put).
    mcp_oauth_clients: [
      {
        issuer: "https://idp.test",
        redirect: "https://app.test/cb",
        secret_enc: oauth.enc,
        secret_iv: oauth.iv,
      },
    ],
    mcp_connections: [
      { id: "conn-1", enc: conn.enc, iv: conn.iv },
      { id: "conn-2", enc: connNew.enc, iv: connNew.iv }, // already on the new salt
    ],
    thread_hooks: [{ id: "hook-1", enc: hook.enc, iv: hook.iv }],
  };
  // The second grant's access_enc/iv were produced by two separate seals above; fix them to a consistent pair.
  const a2 = await sealWith(LEGACY_FREESTYLE_SALT, "access-2");
  tables.mcp_grants[1].access_enc = a2.enc;
  tables.mcp_grants[1].access_iv = a2.iv;
  const db = fakeDb(JSON.parse(JSON.stringify(tables)));

  // Dry run: counts but writes nothing.
  const dry = await callJson(
    { method: "POST", headers: admin },
    db,
    `${PATH}?dry_run=1`,
  );
  expect(dry.dry_run).toBe(true);
  expect(dry.tables["freestyle_keys.enc"]).toEqual({
    scanned: 1,
    resealed: 1,
    alreadyNew: 0,
    failed: 0,
  });
  expect(dry.tables["claude_tokens.enc"]).toEqual({
    scanned: 2,
    resealed: 1,
    alreadyNew: 1,
    failed: 0,
  });
  expect(dry.tables["mcp_grants.access_enc"]).toEqual({
    scanned: 2,
    resealed: 2,
    alreadyNew: 0,
    failed: 0,
  });
  expect(dry.tables["mcp_grants.refresh_enc"]).toEqual({
    scanned: 1,
    resealed: 1,
    alreadyNew: 0,
    failed: 0,
  });
  // The swept-for-safety tables (composite key, single key, already-new row).
  expect(dry.tables["mcp_oauth_clients.secret_enc"]).toEqual({
    scanned: 1,
    resealed: 1,
    alreadyNew: 0,
    failed: 0,
  });
  expect(dry.tables["mcp_connections.enc"]).toEqual({
    scanned: 2,
    resealed: 1,
    alreadyNew: 1,
    failed: 0,
  });
  expect(dry.tables["thread_hooks.enc"]).toEqual({
    scanned: 1,
    resealed: 1,
    alreadyNew: 0,
    failed: 0,
  });

  // Apply: re-seals every old-salt row.
  const applyDb = fakeDb(tables);
  const applied = await callJson({ method: "POST", headers: admin }, applyDb);
  expect(applied.dry_run).toBe(false);
  expect(applied.tables["freestyle_keys.enc"].resealed).toBe(1);
  expect(applied.tables["mcp_grants.access_enc"].resealed).toBe(2);
  expect(applied.tables["mcp_grants.refresh_enc"].resealed).toBe(1);
  expect(applied.tables["mcp_oauth_clients.secret_enc"].resealed).toBe(1);
  expect(applied.tables["mcp_connections.enc"].resealed).toBe(1);
  expect(applied.tables["thread_hooks.enc"].resealed).toBe(1);

  // Every sealed row now opens with the NEW salt and still holds its plaintext; none opens with the old salt.
  const g = tables.mcp_grants[0];
  expect(await open(VAULT_SALT, g.access_enc!, g.access_iv!)).toBe(
    "access-token-1",
  );
  expect(await open(VAULT_SALT, g.refresh_enc!, g.refresh_iv!)).toBe(
    "refresh-token-1",
  );
  expect(
    await open(
      VAULT_SALT,
      tables.freestyle_keys[0].enc!,
      tables.freestyle_keys[0].iv!,
    ),
  ).toBe("freestyle-key-1");
  // A newly swept table: its composite-key row opens with the new salt and keeps its plaintext.
  const oc = tables.mcp_oauth_clients[0];
  expect(await open(VAULT_SALT, oc.secret_enc!, oc.secret_iv!)).toBe(
    "oauth-secret-1",
  );
  const c1 = tables.mcp_connections[0];
  expect(await open(VAULT_SALT, c1.enc!, c1.iv!)).toBe("conn-token-1");

  // Idempotent: a second apply re-seals nothing (all already-new) and writes nothing.
  const again = await callJson({ method: "POST", headers: admin }, applyDb);
  for (const c of Object.values(again.tables)) {
    expect(c.resealed).toBe(0);
    expect(c.failed).toBe(0);
  }
  expect(again.tables["claude_tokens.enc"].alreadyNew).toBe(2);
});
