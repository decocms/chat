// The deco organizations of a person, read from deco Studio and never kept in D1 (Viktor, 2026-12-18; AGENTS.md rule 1,
// "Exception ... the organizations of a person").
// - At sign-in, Studio gives an access token and a refresh token. The Worker seals them (AES-GCM, the vault key of
//   src/sandbox.ts) and keeps them with the session: inside the session cookie for a browser, and in OAUTH_KV next to
//   the grant for a native app (scope "person", key `studio-grant:<gid>`).
// - `orgsFor` calls only `GET /api/_me/organizations` with that token. Its answer is cached for each person for 5
//   minutes (the isolate's memory, then the Cache API of the data center). An expired access token is refreshed once.
// - `accessToken` gives the token for the other use: the person's calls to a linked MCP server that takes Studio's login
//   (Viktor, 2026-12-29; src/auth.ts studioSession).
// - Studio down: the last answer serves for 24 hours ("stale"). No token, a refused token, or no answer: no
//   organizations ("none"). Only access through an organization is refused then; nothing else depends on it.
import * as z from "zod/mini";
import { seal, unseal } from "./sandbox";
import type { Env } from "./index";

/** One organization of the person in Studio. `id` is Studio's id (it never changes); `slug` can change. */
export type StudioOrg = { id: string; slug: string; name: string; logo: string | null };
/** A sealed session's Studio tokens: access token, refresh token (null = none was given), access expiry (ms). */
export type StudioTokens = { a: string; r: string | null; x: number };
/** Where one session keeps its tokens: read them, or write new ones (null = forget them). `cookie`: the browser keeps
 *  them, so new ones are saved only when the answer of this request arrives. */
export type TokenSlot = { cookie?: true; read(): Promise<StudioTokens | null>; write(tokens: StudioTokens | null): Promise<void> };
/** fresh = Studio answered within 5 minutes; stale = Studio is down and this is its last answer (24 hours at most);
 *  none = nothing to go by (no token, a refused token, or Studio down with no earlier answer). */
export type OrgsState = "fresh" | "stale" | "none";
export type OrgsAnswer = { state: OrgsState; orgs: StudioOrg[] };
type Entry = { at: number; orgs: StudioOrg[] };
export type OrgCache = { get(email: string): Promise<Entry | null>; put(email: string, entry: Entry): Promise<void> };

export const ORGS_FRESH_MS = 5 * 60_000;
export const ORGS_STALE_MS = 24 * 60 * 60_000;
/** A native app's tokens in OAUTH_KV live a little longer than Studio's refresh token (7 days, rotated on use). */
export const GRANT_TOKENS_TTL_S = 8 * 24 * 60 * 60;
export const grantTokensKey = (gid: string) => `studio-grant:${gid}`;

const Tokens = z.object({ a: z.string(), r: z.nullable(z.string()), x: z.number() });
const TokenAnswer = z.object({
  access_token: z.string().check(z.minLength(1)),
  refresh_token: z.optional(z.string()),
  expires_in: z.optional(z.number()),
});
const Orgs = z.object({
  organizations: z.array(
    z.object({ id: z.string(), slug: z.string(), name: z.string(), logo: z.optional(z.nullable(z.string())) }),
  ),
});

/** The tokens of a Studio token answer (sign-in or refresh). A refresh that gives no new refresh token keeps the old. */
export function tokensFrom(raw: unknown, now = Date.now(), keepRefresh: string | null = null): StudioTokens | null {
  const t = TokenAnswer.safeParse(raw);
  if (!t.success) return null;
  const life = Math.min(Math.max(t.data.expires_in ?? 3600, 60), 24 * 3600);
  return { a: t.data.access_token, r: t.data.refresh_token ?? keepRefresh, x: now + life * 1000 };
}

/** One sealed string ("<iv>.<ciphertext>"), for the cookie and for KV. */
export async function sealTokens(env: Pick<Env, "SESSION_SECRET">, tokens: StudioTokens) {
  const s = await seal(env, JSON.stringify(tokens));
  return `${s.iv}.${s.enc}`;
}
export async function unsealTokens(env: Pick<Env, "SESSION_SECRET">, sealed: string): Promise<StudioTokens | null> {
  const [iv, enc] = sealed.split(".");
  if (!iv || !enc) return null;
  try {
    const t = Tokens.safeParse(JSON.parse(await unseal(env, enc, iv)));
    return t.success ? t.data : null;
  } catch {
    return null;
  }
}

/** A native app's slot: OAUTH_KV, next to its grant (`gid` is the grant's id in its props and metadata). */
export function grantSlot(env: Pick<Env, "SESSION_SECRET" | "OAUTH_KV">, gid: string): TokenSlot {
  const key = grantTokensKey(gid);
  return {
    async read() {
      const sealed = await env.OAUTH_KV.get(key).catch(() => null);
      return sealed ? unsealTokens(env, sealed) : null;
    },
    async write(tokens) {
      if (!tokens) return env.OAUTH_KV.delete(key).catch(() => {});
      await env.OAUTH_KV.put(key, await sealTokens(env, tokens), { expirationTtl: GRANT_TOKENS_TTL_S }).catch(() => {});
    },
  };
}

// The isolate's memory first, then the data center's Cache API (other isolates). The key is a hash of the email.
const memory = new Map<string, Entry>();
const cacheUrl = async (email: string) => {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email)));
  return `https://studio-orgs.internal/${Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("")}`;
};
export const edgeOrgCache: OrgCache = {
  async get(email) {
    const hit = memory.get(email);
    if (hit) return hit;
    try {
      const r = await caches.default.match(await cacheUrl(email));
      const entry = r ? ((await r.json()) as Entry) : null;
      if (entry) memory.set(email, entry);
      return entry;
    } catch {
      return null;
    }
  },
  async put(email, entry) {
    if (memory.size > 20_000) memory.clear();
    memory.set(email, entry);
    try {
      await caches.default.put(
        await cacheUrl(email),
        Response.json(entry, { headers: { "cache-control": `private, max-age=${ORGS_STALE_MS / 1000}` } }),
      );
    } catch {
      // No Cache API (tests, a preview without a zone): memory only.
    }
  },
};

export type OrgsDeps = {
  /** Studio's origin, no trailing slash. */
  studio: string;
  /** This origin's client id at Studio (the refresh names it). */
  clientId(): Promise<string | null>;
  /** The session's tokens; null = a session with none (an invite link, dev, an older cookie). */
  slot: TokenSlot | null;
  /** False where the answer can't carry a new cookie (a WebSocket upgrade): no refresh there, since Studio rotates
   *  the refresh token and the new one would be lost. An expired token then counts as Studio down. */
  canRefresh?: boolean;
  cache?: OrgCache;
  fetch?: typeof fetch;
  now?: () => number;
};

type Step<T> = { ok: T } | { fail: "dead" | "down" };
const inflight = new Map<string, Promise<OrgsAnswer>>();

/** The person's organizations. At most one Studio read per person and isolate at a time. */
export function orgsFor(deps: OrgsDeps, email: string): Promise<OrgsAnswer> {
  const running = inflight.get(email);
  if (running) return running;
  const p = readOrgs(deps, email).finally(() => inflight.delete(email));
  inflight.set(email, p);
  return p;
}

async function readOrgs(deps: OrgsDeps, email: string): Promise<OrgsAnswer> {
  const cache = deps.cache ?? edgeOrgCache;
  const now = deps.now?.() ?? Date.now();
  const hit = await cache.get(email);
  if (hit && now - hit.at < ORGS_FRESH_MS) return { state: "fresh", orgs: hit.orgs };
  const none: OrgsAnswer = { state: "none", orgs: [] };
  // Studio did not answer: its last answer, for a day.
  const down = (): OrgsAnswer => (hit && now - hit.at < ORGS_STALE_MS ? { state: "stale", orgs: hit.orgs } : none);
  let tokens = deps.slot ? await deps.slot.read() : null;
  if (!deps.slot || !tokens) return none;
  let refreshed = false;
  const renew = (t: StudioTokens) => {
    refreshed = true;
    return renewTokens(deps, deps.slot!, t, now);
  };
  if (ending(tokens, now)) {
    if (deps.canRefresh === false) return down();
    const next = await renew(tokens);
    if ("fail" in next) return next.fail === "down" ? down() : none;
    tokens = next.ok;
  }
  let got = await fetchOrgs(deps, tokens.a);
  // A token that Studio refused before its time: one refresh, then once more.
  if ("fail" in got && got.fail === "dead" && !refreshed && deps.canRefresh !== false) {
    const next = await renew(tokens);
    if ("fail" in next) return next.fail === "down" ? down() : none;
    got = await fetchOrgs(deps, next.ok.a);
  }
  if ("fail" in got) {
    if (got.fail === "dead") await deps.slot.write(null);
    return got.fail === "down" ? down() : none;
  }
  await cache.put(email, { at: now, orgs: got.ok });
  return { state: "fresh", orgs: got.ok };
}

type RefreshDeps = Pick<OrgsDeps, "studio" | "clientId" | "fetch" | "now">;
const ending = (t: StudioTokens, now: number) => t.x <= now + 60_000;

/** The session's access token, renewed first when it is about to end. `renewed`: the slot has new tokens. A null token:
 *  none that works. */
export async function accessToken(deps: RefreshDeps, slot: TokenSlot, tokens: StudioTokens): Promise<{ token: string | null; renewed: boolean }> {
  const now = deps.now?.() ?? Date.now();
  if (!ending(tokens, now)) return { token: tokens.a, renewed: false };
  const next = await renewTokens(deps, slot, tokens, now);
  if ("ok" in next) return { token: next.ok.a, renewed: !ending(next.ok, now) };
  return { token: next.fail === "down" && tokens.x > now ? tokens.a : null, renewed: false };
}

/** New tokens into the slot; refused ones are forgotten. Studio takes a refresh token once and repeats that answer for 30
 *  seconds, but refuses a second request that comes while it makes the answer (two calls that renew at the same time).
 *  So a refused refresh is tried up to three times more, after longer waits. All tries end at 12 seconds, and with the
 *  last wait that is 15: the page gives the whole call 20 (web/features/apps/requests.ts). */
async function renewTokens(deps: RefreshDeps, slot: TokenSlot, t: StudioTokens, now: number): Promise<Step<StudioTokens>> {
  const end = AbortSignal.timeout(12_000);
  let next = await refresh(deps, t, now, end);
  for (const wait of [500, 1_500, 3_000]) {
    if (!t.r || "ok" in next || next.fail === "down") break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    next = await refresh(deps, t, now, end);
  }
  if ("ok" in next) await slot.write(next.ok);
  else if (next.fail === "dead") await slot.write(null);
  return next;
}

async function refresh(deps: RefreshDeps, t: StudioTokens, now: number, end: AbortSignal): Promise<Step<StudioTokens>> {
  if (!t.r) return { fail: "dead" };
  const clientId = await deps.clientId().catch(() => null);
  if (!clientId) return { fail: "down" };
  const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: t.r, client_id: clientId });
  const send = () =>
    (deps.fetch ?? fetch)(`${deps.studio}/api/auth/mcp/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body,
      signal: AbortSignal.any([AbortSignal.timeout(5_000), end]),
    }).catch(() => null);
  // No answer: once more, at once. Studio may have taken the refresh token, and it repeats that answer for 30 seconds.
  const r = (await send()) ?? (await send());
  if (!r || r.status >= 500 || r.status === 429) return { fail: "down" };
  const next = r.ok ? tokensFrom(await r.json().catch(() => null), now, t.r) : null;
  return next ? { ok: next } : { fail: "dead" };
}

async function fetchOrgs(deps: OrgsDeps, access: string): Promise<Step<StudioOrg[]>> {
  const r = await (deps.fetch ?? fetch)(`${deps.studio}/api/_me/organizations`, {
    headers: { authorization: `Bearer ${access}`, accept: "application/json" },
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null);
  if (!r || r.status >= 500 || r.status === 429) return { fail: "down" };
  if (r.status === 401) return { fail: "dead" };
  const parsed = r.ok ? Orgs.safeParse(await r.json().catch(() => null)) : null;
  if (!parsed?.success) return { fail: "down" };
  return { ok: parsed.data.organizations.map((o) => ({ id: o.id, slug: o.slug, name: o.name, logo: o.logo ?? null })) };
}

/** Test hook: forget the isolate's cache and running reads. */
export function forgetOrgs() {
  memory.clear();
  inflight.clear();
}
