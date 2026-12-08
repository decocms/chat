// TEMPORARY (chore/migrate-legacy-values follow-up deletes this whole file and its route in src/index.ts).
//
// In-Worker vault re-seal. The one-off scripts/oneoff/migrate-legacy-values.ts handles every other part of the legacy
// migration from a laptop (agent ids, OAuth client names, room titles, grant name mapping), but a handful of vault rows
// in D1 are AES-GCM sealed with a key derived from the Worker's SESSION_SECRET (HKDF). Re-sealing them from the old salt
// (LEGACY_FREESTYLE_SALT) to the new salt (VAULT_SALT) needs that secret, and the secret must never leave production.
//
// So this admin-only endpoint does it inside the Worker: decrypt each row with the OLD salt, re-encrypt with the NEW
// salt, write back with a compare-and-set on the old ciphertext (idempotent, safe to re-run, safe against a concurrent
// Worker reseal). It returns ONLY counts; it never returns or logs plaintext or the secret.
//
// Scope: all six vault tables that scripts/oneoff/migrate-legacy-values.ts seals (freestyle_keys, claude_tokens,
// mcp_grants, mcp_oauth_clients, mcp_connections, thread_hooks). The dry-run found old-salt rows only in the first three,
// but we sweep all six for safety — it is idempotent, so the empty ones just report alreadyNew. Everything else the
// dual-read deploy introduced (src/sandbox.ts openSealed) keeps reading both salts until this has run, after which the
// follow-up removes the legacy salt, this file, and the route.
//
// Call it (dry-run first, then apply):
//   curl -sS -X POST 'https://<worker-host>/api/_ops/reseal-vault?dry_run=1' -H "Authorization: Bearer $MCP_AUTH_TOKEN"
//   curl -sS -X POST 'https://<worker-host>/api/_ops/reseal-vault'            -H "Authorization: Bearer $MCP_AUTH_TOKEN"

import { safeEqual } from "./auth";
import { LEGACY_FREESTYLE_SALT, VAULT_SALT } from "../shared/legacyProduct";
import type { Env } from "./index";

export const RESEAL_PATH = "/api/_ops/reseal-vault";

// The same admin guard the app already uses for its privileged /mcp endpoint: the static bearer MCP_AUTH_TOKEN
// (src/mcp.ts isAdminMcp), inlined here so this whole temporary feature deletes with one file. It ALSO accepts a
// one-time RESEAL_ONCE_TOKEN secret: a brand-new secret set only for the migration run and deleted right after, so the
// operator can drive the re-seal without touching (and disrupting) the shared MCP_AUTH_TOKEN that deco Studio's
// back-office uses. Unset by default; the follow-up deletes this file and the secret together.
const isAdmin = (request: Request, env: Pick<Env, "MCP_AUTH_TOKEN">) => {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const bearer = auth.slice(7).trim();
  const once = (env as { RESEAL_ONCE_TOKEN?: string }).RESEAL_ONCE_TOKEN;
  return (
    (!!env.MCP_AUTH_TOKEN && safeEqual(bearer, env.MCP_AUTH_TOKEN)) ||
    (!!once && safeEqual(bearer, once))
  );
};

const enc = new TextEncoder();
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

// Same derivation as src/sandbox.ts vaultKey — kept self-contained so the follow-up deletes this file without touching
// the rest.
async function vaultKey(secret: string, salt: string) {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: enc.encode(salt),
      info: enc.encode("v1"),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// One sealed column pair, with the primary-key columns that identify its row for the compare-and-set write-back.
type Sealed = { table: string; key: string[]; enc: string; iv: string };
const SEALED: Sealed[] = [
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
  // The other three vault tables scripts/oneoff/migrate-legacy-values.ts covers. The dry-run found 0 old-salt rows in
  // them, but we sweep them too for safety: idempotent, so a table with nothing to do just reports every row as
  // alreadyNew.
  {
    table: "mcp_oauth_clients",
    key: ["issuer", "redirect"],
    enc: "secret_enc",
    iv: "secret_iv",
  },
  { table: "mcp_connections", key: ["id"], enc: "enc", iv: "iv" },
  { table: "thread_hooks", key: ["id"], enc: "enc", iv: "iv" },
];

type Counts = {
  scanned: number;
  resealed: number;
  alreadyNew: number;
  failed: number;
};

async function resealColumn(
  env: Pick<Env, "DB">,
  keys: { now: CryptoKey; old: CryptoKey },
  s: Sealed,
  dryRun: boolean,
): Promise<Counts> {
  const cols = [...s.key, s.enc, s.iv].join(", ");
  // refresh_enc/refresh_iv are nullable (not every grant has a refresh token): only rows with both set are sealed.
  const rows = (
    await env.DB.prepare(
      `SELECT ${cols} FROM ${s.table} WHERE ${s.enc} IS NOT NULL AND ${s.iv} IS NOT NULL`,
    ).all<Record<string, string>>()
  ).results;
  const counts: Counts = {
    scanned: rows.length,
    resealed: 0,
    alreadyNew: 0,
    failed: 0,
  };
  for (const r of rows) {
    const ct = unb64(String(r[s.enc]));
    const iv = unb64(String(r[s.iv]));
    // Already sealed with the new salt? Leave it alone (idempotent).
    const openNew = await crypto.subtle
      .decrypt({ name: "AES-GCM", iv }, keys.now, ct)
      .then(
        () => true,
        () => false,
      );
    if (openNew) {
      counts.alreadyNew++;
      continue;
    }
    // Decrypt with the old salt; if neither opens it the row is foreign (wrong SESSION_SECRET or corrupt) — count it as
    // failed and move on, never throw with a secret in scope.
    const pt = await crypto.subtle
      .decrypt({ name: "AES-GCM", iv }, keys.old, ct)
      .then(
        (b) => new Uint8Array(b),
        () => null,
      );
    if (!pt) {
      counts.failed++;
      continue;
    }
    if (dryRun) {
      counts.resealed++;
      continue;
    }
    const fresh = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv: fresh }, keys.now, pt),
    );
    // Compare-and-set on the old ciphertext: write only if the row still holds what we read, so a concurrent Worker
    // reseal (or a re-run of this endpoint) never clobbers a newer value. 0 changes => someone else resealed it first.
    const res = await env.DB.prepare(
      `UPDATE ${s.table} SET ${s.enc} = ?, ${s.iv} = ? WHERE ${s.key
        .map((k) => `${k} = ?`)
        .join(" AND ")} AND ${s.enc} = ? AND ${s.iv} = ?`,
    )
      .bind(
        b64(sealed),
        b64(fresh),
        ...s.key.map((k) => r[k]),
        r[s.enc],
        r[s.iv],
      )
      .run();
    if (res.meta.changes > 0) counts.resealed++;
    else counts.alreadyNew++;
  }
  return counts;
}

/** Re-seal the legacy vault rows inside the Worker. Returns only counts; never plaintext or the secret. */
export async function reseal(
  env: Pick<Env, "DB" | "SESSION_SECRET">,
  dryRun: boolean,
): Promise<Record<string, Counts>> {
  const keys = {
    now: await vaultKey(env.SESSION_SECRET, VAULT_SALT),
    old: await vaultKey(env.SESSION_SECRET, LEGACY_FREESTYLE_SALT),
  };
  const out: Record<string, Counts> = {};
  for (const s of SEALED)
    out[`${s.table}.${s.enc}`] = await resealColumn(env, keys, s, dryRun);
  return out;
}

// The whole route, admin guard included, so src/index.ts wires it with one call and the follow-up deletes it with one
// file. Anyone without the admin bearer, or any method but POST, gets a bare 404 so the route stays invisible.
// ?dry_run=1 counts without writing. Returns ONLY counts; never plaintext or the secret.
export async function routeReseal(
  request: Request,
  env: Env,
): Promise<Response> {
  if (!isAdmin(request, env) || request.method !== "POST")
    return new Response("not found", { status: 404 });
  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dry_run") === "1";
  try {
    const tables = await reseal(env, dryRun);
    return Response.json({ dry_run: dryRun, tables });
  } catch {
    // Never echo the error (it could carry a secret in scope); log only a generic marker.
    console.error("reseal failed");
    return Response.json({ error: "reseal failed" }, { status: 500 });
  }
}
