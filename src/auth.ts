import { Hono } from "hono";
import * as z from "zod/mini";
import { reqLang } from "./lang";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import type { Context } from "hono";
import type { Env } from "./index";
import type { StudioSession } from "./mcpconn";
import { takesTokensOf } from "./mcpauth";
import { track } from "./track";
import { syncStudioAvatar } from "./studioAvatar";
import { ensureUser } from "./users";
import { DEFAULT_ORIGIN, mailFrom, publicOrigin } from "./host";
import type { AuthFail, AuthServices } from "./api";
import { STUDIO_SESSION_HEADER, type LoginStep } from "../shared/schemas";
import {
  accessToken,
  grantSlot,
  grantTokensKey,
  orgsFor,
  sealTokens,
  tokensFrom,
  unsealTokens,
  type OrgsAnswer,
  type StudioTokens,
  type TokenSlot,
} from "./studioOrgs";
import { seal, unseal } from "./sandbox";

const COOKIE = "vb_session";
const MAX_AGE = 60 * 60 * 24 * 30;
// st: the session's Studio tokens, sealed (src/studioOrgs.ts). Two uses: `GET /api/_me/organizations`, and the person's
// calls to a linked MCP server that takes Studio's login (studioSession).
const SessionPayload = z.object({ email: z.string(), iat: z.number(), st: z.optional(z.string()) });
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// deco Studio is the identity provider (OAuth 2.1 + PKCE, public client: no secret here).
const StudioClient = z.object({ client_id: z.string().check(z.minLength(1)) });
const StudioToken = z.object({
  id_token: z.string().check(z.minLength(1)),
  access_token: z.optional(z.string()),
  refresh_token: z.optional(z.string()),
  expires_in: z.optional(z.number()),
});
// Who signed in. Studio's userinfo (GET /api/auth/mcp/userinfo, Bearer access token) is the source when it answers.
// Before Studio had it (404), the id_token claims were the only source: Studio signs that token with a throwaway key,
// so the signature can't be checked, but it comes straight from Studio's token endpoint over TLS for a PKCE-bound
// code, which OIDC Core 3.1.3.7 accepts in place of the signature. `aud` must be our client.
const studioClaims = {
  email: z.string().check(z.regex(EMAIL_RE)),
  // A Studio account with an unverified email must not become that email here.
  email_verified: z.literal(true),
  name: z.optional(z.nullable(z.string())),
  // userinfo says `picture`; Better Auth's id_token puts the picture in `profile`.
  picture: z.optional(z.nullable(z.string())),
  profile: z.optional(z.nullable(z.string())),
};
const StudioUserinfo = z.object(studioClaims);
const StudioIdToken = z.object({ aud: z.string(), ...studioClaims });
const InvitePayload = z.object({
  e: z.string().check(z.regex(EMAIL_RE)),
  b: z.string().check(z.regex(/^[a-z0-9]+$/)),
  x: z.number(),
});

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

export async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
export const safeEqual = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
};

/** The signed-in session of the cookie, or null. */
async function readSession<E extends { Bindings: Env }>(c: Context<E>): Promise<z.output<typeof SessionPayload> | null> {
  const env = c.env;
  const raw = getCookie(c, COOKIE);
  if (!raw || !env.SESSION_SECRET) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !safeEqual(sig, await hmac(env.SESSION_SECRET, payload))) return null;
  try {
    const parsed = SessionPayload.safeParse(JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))));
    if (!parsed.success) return null;
    const { email, iat } = parsed.data;
    if (Date.now() - iat >= MAX_AGE * 1000) return null;
    // "Sair de todos os aparelhos" sets users.session_after: older cookies stop working (within a minute per server).
    return iat > (await sessionAfter(env, email)) ? parsed.data : null;
  } catch {
    return null;
  }
}
/** When the browser session of this request ends (ms): its start (iat) + MAX_AGE, the same age rule as every request.
 *  Null without a session cookie (a native app's grant has its own token expiry). A long-lived socket (/realtime)
 *  carries it, so the Person DO closes the socket at that time and the app sees the session end (src/person.ts). */
export async function sessionUntil<E extends { Bindings: Env }>(c: Context<E>): Promise<number | null> {
  const session = await readSession(c);
  return session ? session.iat + MAX_AGE * 1000 : null;
}
/** Email of the signed-in user, or null. */
export async function sessionEmail<E extends { Bindings: Env }>(c: Context<E>): Promise<string | null> {
  return (await readSession(c))?.email ?? null;
}
const afterSeen = new Map<string, { after: number; at: number }>();
async function sessionAfter(env: Env, email: string) {
  const hit = afterSeen.get(email);
  if (hit && hit.at > Date.now() - 60_000) return hit.after;
  const row = await env.DB.prepare(`SELECT session_after FROM users WHERE email = ?`).bind(email).first<{ session_after: number | null }>().catch(() => null);
  if (afterSeen.size > 20_000) afterSeen.clear();
  afterSeen.set(email, { after: row?.session_after ?? 0, at: Date.now() });
  return row?.session_after ?? 0;
}

/** A browser cookie bigger than this is not safe in every browser: the Studio tokens stay out of it then. */
const COOKIE_MAX = 3800;
/** Signs the person in. `studio`: the Studio tokens of this sign-in, sealed into the cookie. `iat`: keep the session's
 *  start (a refresh of the Studio tokens rewrites the cookie, and must not make the session longer). */
export async function startSession<E extends { Bindings: Env }>(
  c: Context<E>,
  email: string,
  studio: StudioTokens | null = null,
  iat = Date.now(),
) {
  const st = studio ? await sealTokens(c.env, studio) : undefined;
  let payload = b64url(enc.encode(JSON.stringify({ email: email.toLowerCase(), iat, ...(st ? { st } : {}) })));
  if (payload.length > COOKIE_MAX) payload = b64url(enc.encode(JSON.stringify({ email: email.toLowerCase(), iat })));
  setCookie(c, COOKIE, `${payload}.${await hmac(c.env.SESSION_SECRET, payload)}`, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

// Only follow same-site relative paths after login.
// /authorize?… is the agent-connect consent page (OAuth), reached through login.
const safeNext = (next: string | undefined) => (next && /^\/($|\?|b\/[a-z0-9]+|archived(?:$|\?)|authorize\?|api\/books\/[a-z0-9]+\/files\/[a-z0-9]+$)/.test(next) ? next : "/");

/** The login page for an error or a retry. */
const loginUrl = (query: string) => `/login${query}`;

// Cheap filter in front of email sends; not a security boundary.
const sameOrigin = (c: Context) => {
  const origin = c.req.header("origin");
  return !origin || origin === new URL(c.req.url).origin;
};

/** A native app of the person (OAuth scope "person", src/connect.ts): Authorization: Bearer acts as the session
 *  cookie does. Agent tokens (scope "rooms") never pass here; they act only on /mcp, as agents. */
async function personGrant<E extends { Bindings: Env }>(c: Context<E>): Promise<{ email: string; gid?: string } | null> {
  const token = /^Bearer (\S+)$/.exec(c.req.header("authorization") ?? "")?.[1];
  if (!token) return null;
  const summary = await c.env.OAUTH_PROVIDER.unwrapToken<{ email?: string; person?: true; gid?: string }>(token).catch(() => null);
  const props = summary?.grant.scope.includes("person") && summary.grant.props?.person ? summary.grant.props : undefined;
  const who = props?.email;
  return who && EMAIL_RE.test(who) ? { email: who.toLowerCase(), ...(props.gid ? { gid: props.gid } : {}) } : null;
}
async function personTokenEmail<E extends { Bindings: Env }>(c: Context<E>): Promise<string | null> {
  return (await personGrant(c))?.email ?? null;
}

/** Revoke every native app of the person (grants with scope "person"), this one too; agent grants ("rooms") stay.
 *  A revocation has an immediate effect: the app's next call gets 401. Answers how many it revoked. */
async function revokePersonGrants(env: Pick<Env, "OAUTH_PROVIDER" | "OAUTH_KV">, email: string): Promise<number> {
  const ids: string[] = [],
    gids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.OAUTH_PROVIDER.listUserGrants(email, cursor ? { cursor } : undefined);
    for (const g of page.items)
      if (g.scope.includes("person")) {
        ids.push(g.id); // PERSON_SCOPE, src/connect.ts
        const gid: unknown = g.metadata?.gid;
        if (typeof gid === "string") gids.push(gid);
      }
    cursor = page.cursor;
  } while (cursor);
  for (const id of ids) await env.OAUTH_PROVIDER.revokeGrant(id, email);
  // The Studio tokens of those apps go with them (src/studioOrgs.ts).
  for (const gid of gids) await env.OAUTH_KV.delete(grantTokensKey(gid)).catch(() => {});
  return ids.length;
}

/** Signed-in email; in local dev (DEV_EMAIL) the dev_as cookie picks the identity so two browsers can be two people. */
export async function identify<E extends { Bindings: Env }>(c: Context<E>): Promise<string | null> {
  const email = (await sessionEmail(c)) ?? (await personTokenEmail(c));
  const env = c.env;
  // DEV_EMAIL is local dev only: even if it ever reached production config, it works on loopback alone.
  if (email || !env.DEV_EMAIL || !/^(127\.0\.0\.1|localhost)$/.test(new URL(c.req.url).hostname)) return email;
  const as = getCookie(c, "dev_as");
  return (as && EMAIL_RE.test(as) ? as : env.DEV_EMAIL).toLowerCase();
}

/** Where this request's session keeps its Studio tokens (src/studioOrgs.ts): the session cookie of a browser, or
 *  OAUTH_KV for a native app's grant. Null for a session with none (dev, an invite link, a CLI agent). The same
 *  order as `identify`: the cookie first. */
export async function studioSlot<E extends { Bindings: Env }>(c: Context<E>): Promise<TokenSlot | null> {
  const session = await readSession(c);
  if (session)
    return {
      cookie: true,
      read: async () => (session.st ? unsealTokens(c.env, session.st) : null),
      // The cookie of this response; its start (iat) stays, so a refresh never makes the session longer.
      write: async (tokens) => {
        await startSession(c, session.email, tokens, session.iat);
        session.st = tokens ? await sealTokens(c.env, tokens) : undefined;
      },
    };
  const app = await personGrant(c);
  return app?.gid ? grantSlot(c.env, app.gid) : null;
}

/** The deco organizations of the signed-in person (src/studioOrgs.ts), from this request's session. `canRefresh`:
 *  false when this request's answer can't set a cookie (a WebSocket upgrade). */
export async function orgsForRequest<E extends { Bindings: Env }>(c: Context<E>, email: string, canRefresh = true): Promise<OrgsAnswer> {
  return orgsFor({ ...studioDeps(c), slot: await studioSlot(c), canRefresh }, email).catch((e) => {
    console.warn("studio orgs", String(e));
    return { state: "none", orgs: [] };
  });
}
const studioDeps = <E extends { Bindings: Env }>(c: Context<E>) => ({
  studio: studioOrigin(c.env),
  clientId: () => c.env.OAUTH_KV.get(studioClientKey(new URL(c.req.url).origin)),
});

/** This request's Studio session, for the linked MCP servers that take Studio's login (src/mcpconn.ts): a server on
 *  Studio's exact origin whose own metadata names Studio as its login. src/index.ts gives it to a person's session only,
 *  never to an agent.
 *  Only a request with STUDIO_SESSION_HEADER gets the token. Our page asks the person before an opening that they did not
 *  choose; an older page and the native apps do not ask, and a link to the route itself cannot. They get "Entrar".
 *  Studio takes a refresh token once, and a browser saves the new tokens only when this answer arrives. A slow tool call
 *  must not hold them. So the new cookie goes out before the call, in a 307 to the same address: the browser sends the
 *  request again, with it. A native app's tokens are already saved in KV, so its call goes on. */
export function studioSession<E extends { Bindings: Env }>(c: Context<E>): StudioSession {
  const deps = studioDeps(c);
  const held = async (url: string) => {
    if (new URL(url).origin !== new URL(deps.studio).origin) return null;
    const slot = await studioSlot(c);
    const tokens = await slot?.read();
    return slot && tokens && (await takesTokensOf(c.env, deps.studio, url)) ? { slot, tokens } : null;
  };
  return {
    takenBy: async (url) => !!(await held(url)),
    async token(url) {
      const session = c.req.header(STUDIO_SESSION_HEADER) ? await held(url) : null;
      if (!session) return null;
      const { token, renewed } = await accessToken(deps, session.slot, session.tokens);
      if (!renewed || !session.slot.cookie) return token;
      const { pathname, search } = new URL(c.req.url);
      throw new HTTPException(307, { res: new Response(null, { headers: { location: pathname + search, "cache-control": "no-store" } }) });
    },
  };
}

/** The public auth routes' side (src/api.ts authApi): every check and write, answering a value
 *  or { error, status }. Built per request; the route only validates the body and turns the answer into JSON. */
export function authServices<E extends { Bindings: Env }>(c: Context<E>, deps: Pick<AuthServices, "roomAccess" | "profile" | "agent" | "appLatest">): AuthServices {
  const fail = (error: string, status: AuthFail["status"]): AuthFail => ({ error, status });
  const OK = { ok: true as const };
  return {
    ...deps,
    sameOrigin: sameOrigin(c),
    safeNext,
    loginUrl: (_next, query) => loginUrl(query),
    logout: () => deleteCookie(c, COOKIE, { path: "/" }),
    // The browser (cookie) or a native app (person Bearer token) of the person. The route refuses another origin first,
    // so a cookie from another site never gets here; a native app sends no Origin.
    async logoutAll() {
      const email = (await sessionEmail(c)) ?? (await personTokenEmail(c));
      if (!email) return fail("unauthenticated", 401);
      // The apps first: if the OAuth store fails, the browsers stay signed in and the person can press again.
      let apps: number;
      try {
        apps = await revokePersonGrants(c.env, email);
      } catch (e) {
        console.error("logout-all revoke", String(e));
        return fail("revoke failed", 502);
      }
      // The devices' push registrations too: a signed-out phone or browser must not keep getting this person's messages.
      await c.env.DB.prepare(`DELETE FROM push_subs WHERE email = ?`).bind(email).run();
      await c.env.DB.prepare(`DELETE FROM fcm_tokens WHERE email = ?`).bind(email).run(); // the Android app (src/fcm.ts)
      await c.env.DB.prepare(`UPDATE users SET session_after = ? WHERE email = ?`).bind(Date.now(), email).run();
      afterSeen.delete(email);
      deleteCookie(c, COOKIE, { path: "/" });
      c.executionCtx.waitUntil(track(c.env, "logout_all", { user: email, dims: { apps } }));
      return OK;
    },
  };
}

export const auth = new Hono<{ Bindings: Env }>();

export const studioOrigin = (env: Pick<Env, "STUDIO_ORIGIN">) => (env.STUDIO_ORIGIN || "https://studio.decocms.com").replace(/\/+$/, "");
const studioCallback = (origin: string) => `${origin}/auth/studio/callback`;

/** offline_access: Studio also gives a refresh token, so the session can read the person's organizations after the
 *  first hour (src/studioOrgs.ts). */
const STUDIO_SCOPE = "openid profile email offline_access";
/** v2 (2026-12-18): the client registered with the refresh_token grant. The first client (`studio-client:<origin>`)
 *  had only authorization_code, so Studio gave it no refresh token. */
const studioClientKey = (origin: string) => `studio-client:v2:${origin}`;

/** This origin's client id at Studio. Each origin (production, a branch preview, local dev) registers itself once
 *  (OAuth dynamic client registration, a public client: no secret) and keeps the id in KV. */
export async function studioClient(env: Pick<Env, "OAUTH_KV" | "STUDIO_ORIGIN">, origin: string): Promise<string | null> {
  const key = studioClientKey(origin);
  const known = await env.OAUTH_KV.get(key);
  if (known) return known;
  const res = await fetch(`${studioOrigin(env)}/api/auth/mcp/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "deco chat",
      redirect_uris: [studioCallback(origin)],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: STUDIO_SCOPE,
    }),
  }).then(async (r) => (r.ok ? StudioClient.safeParse(await r.json()) : null)).catch(() => null);
  if (!res?.success) return null;
  await env.OAUTH_KV.put(key, res.data.client_id);
  return res.data.client_id;
}

const sha256 = async (s: string) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

// A native app's own Studio tokens (src/connect.ts, after its consent): the app's grant id, the person and the app's
// redirect, sealed in a short cookie while the browser goes once more through Studio. Each session has its own
// tokens: Studio rotates the refresh token on each use, so two sessions must not share one.
const APP_COOKIE = "vb_app";
const AppHop = z.object({ gid: z.string(), email: z.string(), to: z.string() });
/** The Set-Cookie and the path that send the browser through Studio for a native app's grant. */
export async function studioAppHop(env: Pick<Env, "SESSION_SECRET">, secure: boolean, hop: z.output<typeof AppHop>) {
  const s = await seal(env, JSON.stringify(hop));
  return {
    cookie: `${APP_COOKIE}=${s.iv}.${s.enc}; Path=/auth; Max-Age=600; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
    location: "/auth/studio/start?app=1",
  };
}
async function readAppHop<E extends { Bindings: Env }>(c: Context<E>) {
  const [iv, enc] = (getCookie(c, APP_COOKIE) ?? "").split(".");
  deleteCookie(c, APP_COOKIE, { path: "/auth" });
  if (!iv || !enc) return null;
  try {
    const hop = AppHop.safeParse(JSON.parse(await unseal(c.env, enc, iv)));
    return hop.success ? hop.data : null;
  } catch {
    return null;
  }
}

auth.get("/studio/start", async (c) => {
  const origin = new URL(c.req.url).origin;
  const clientId = await studioClient(c.env, origin);
  const app = c.req.query("app") === "1";
  if (!clientId) {
    // A native app's hop: the app is signed in already; it goes on without Studio tokens.
    const hop = app ? await readAppHop(c) : null;
    return c.redirect(hop ? hop.to : loginUrl("?error=studio&step=client"));
  }
  const state = random(), verifier = random();
  setCookie(c, "vb_oauth", `${state}|${safeNext(c.req.query("next"))}|${verifier}|${app ? "app" : ""}`, { httpOnly: true, secure: true, sameSite: "Lax", path: "/auth", maxAge: 600 });
  const url = new URL(`${studioOrigin(c.env)}/api/auth/mcp/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: studioCallback(origin),
    scope: STUDIO_SCOPE,
    state,
    code_challenge: await sha256(verifier),
    code_challenge_method: "S256",
  }).toString();
  return c.redirect(url.toString());
});

auth.get("/studio/callback", async (c) => {
  const [state, next, verifier, mode] = (getCookie(c, "vb_oauth") ?? "").split("|");
  deleteCookie(c, "vb_oauth", { path: "/auth" });
  // A native app's hop goes back to the app whatever happens here: its sign-in is done already.
  const hop = mode === "app" ? await readAppHop(c) : null;
  // The step that failed goes to the Worker log and to the login page, which says it in a person's words and shows the
  // step under "Ver detalhes" (LoginPage.svelte).
  const fail = (step: LoginStep) => {
    console.warn("studio login failed", { step, app: !!hop });
    return c.redirect(hop ? hop.to : loginUrl(`?error=studio&step=${step}`));
  };
  // The person said no on Studio's consent (OAuth access_denied).
  if (c.req.query("error") === "access_denied") return fail("denied");
  if (!state || !verifier || state !== c.req.query("state") || !c.req.query("code")) return fail("state");
  const origin = new URL(c.req.url).origin, studio = studioOrigin(c.env);
  const clientId = await c.env.OAUTH_KV.get(studioClientKey(origin));
  if (!clientId) return fail("client");
  const tok = await fetch(`${studio}/api/auth/mcp/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: c.req.query("code")!,
      redirect_uri: studioCallback(origin),
      client_id: clientId,
      code_verifier: verifier,
    }),
  }).then(async (r) => (r.ok ? StudioToken.safeParse(await r.json()) : null)).catch(() => null);
  if (!tok?.success) return fail("token");
  const info = (() => {
    try {
      const part = tok.data.id_token.split(".")[1] ?? "";
      const bytes = Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
      return StudioIdToken.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    } catch {
      return null;
    }
  })();
  if (!info?.success) return fail(info?.error.issues.some((i) => i.path[0] === "email_verified") ? "unverified" : "id_token");
  if (info.data.aud !== clientId) return fail("aud");
  let who: z.output<typeof StudioUserinfo> = info.data;
  if (tok.data.access_token) {
    const res = await fetch(`${studio}/api/auth/mcp/userinfo`, {
      headers: { authorization: `Bearer ${tok.data.access_token}`, accept: "application/json" },
    }).catch(() => null);
    // 404: a Studio without userinfo yet; the id_token claims stay. Any other answer must be a valid identity.
    if (res && res.status !== 404) {
      const parsed = res.ok ? StudioUserinfo.safeParse(await res.json().catch(() => null)) : null;
      if (!parsed?.success) return fail(parsed?.error.issues.some((i) => i.path[0] === "email_verified") ? "unverified" : "userinfo");
      who = parsed.data;
    }
  }
  const email = who.email.toLowerCase();
  // Only `GET /api/_me/organizations` uses these (src/studioOrgs.ts).
  const studioTokens = tokensFrom(tok.data);
  if (hop) {
    // The app's grant gets the tokens only for the same person: another Studio account in this browser gives none.
    if (studioTokens && email === hop.email.toLowerCase()) await grantSlot(c.env, hop.gid).write(studioTokens);
    return c.redirect(hop.to);
  }
  await startSession(c, email, studioTokens);
  // Wait only for the row (with its signup event); the login and the collector's copies come after the answer. A failed row does not stop the sign-in: the first page makes it.
  const ready = ensureUser(c.env, email, { name: (who.name || "").trim().slice(0, 60) }).catch((e) => void console.error("ensureUser", String(e)));
  c.executionCtx.waitUntil(ready.then((r) => r?.sent).then(() => track(c.env, "login", { user: email, dims: { method: "studio" } })));
  await ready;
  const picture = who.picture || who.profile;
  if (picture)
    c.executionCtx.waitUntil(
      syncStudioAvatar(c.env, email, picture)
        .then(async (ok) => {
          if (ok) await (await import("./person")).pokeRoommates(c.env, email, { t: "me" });
        })
        .catch(() => {}),
    );
  return c.redirect(safeNext(next));
});

// Magic link in invite emails: signed, 24h, logs in as the invited email only.
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

export async function inviteLink(env: Env, origin: string, email: string, bookId: string) {
  const payload = b64url(enc.encode(JSON.stringify({ e: email, b: bookId, x: Date.now() + INVITE_TTL_MS })));
  return `${origin}/auth/invite?t=${payload}.${await hmac(env.SESSION_SECRET, `invite:${payload}`)}`;
}

auth.get("/invite", async (c) => {
  const [payload, sig] = (c.req.query("t") ?? "").split(".");
  if (!payload || !sig || !safeEqual(sig, await hmac(c.env.SESSION_SECRET, `invite:${payload}`))) return c.redirect("/login");
  let t: z.output<typeof InvitePayload>;
  try {
    const parsed = InvitePayload.safeParse(JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))));
    if (!parsed.success) return c.redirect("/login");
    t = parsed.data;
  } catch {
    return c.redirect("/login");
  }
  const next = `/b/${t.b}`;
  // Expired link: still useful, just log in normally and come back to the book.
  if (!t.x || t.x < Date.now()) return c.redirect(`/login?next=${encodeURIComponent(next)}`);
  // The link signs in only a first-timer, once (security review, Nov 2026): it reached whole accounts, could be
  // forwarded or quoted back in a reply, and swapped the session of whoever was signed in (login CSRF).
  // Someone already signed in goes to the room as they are; an existing account logs in the normal way.
  const current = await sessionEmail(c);
  if (current) return c.redirect(safeNext(next));
  const known = await c.env.DB.prepare(`SELECT 1 FROM users WHERE email = ?`).bind(t.e).first();
  const used = !known && (await c.env.DB.prepare(`INSERT INTO invite_used (sig, ts) VALUES (?, ?) ON CONFLICT DO NOTHING`).bind(sig, Date.now()).run()).meta.changes === 0;
  if (known || used) return c.redirect(`/login?next=${encodeURIComponent(next)}`);
  await startSession(c, t.e);
  const ready = ensureUser(c.env, t.e).catch((e) => void console.error("ensureUser", String(e)));
  c.executionCtx.waitUntil(ready.then((r) => r?.sent).then(() => track(c.env, "login", { user: t.e, dims: { method: "invite" } })));
  await ready;
  return c.redirect(safeNext(next));
});

// Every browser signed in as you (phone, laptop, a stolen cookie) and every native app is signed out; your Claudes' logins are separate.

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

// Every deco.chat email: centered table layout (Gmail/Outlook ignore most CSS), the real logo as a PNG (no SVG in
// mail clients), the app's light tokens (web/styles/tailwind.css): Inter, near-black text and buttons, link blue, a white
// card on the muted background. Gmail drops the Inter link, so the fallback is the app's own (--font-sans): the system
// font (San Francisco, Segoe UI, Roboto) before Helvetica or Arial (Gimenes #5131).
/** `origin`: where the logo and the footer link point (publicOrigin of the Worker that sends it). */
export const emailHtml = (title: string, body: string, origin = DEFAULT_ORIGIN) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet"></head>
<body style="margin:0;padding:0;background:#f5f4f2">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f4f2"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica Neue,Arial,sans-serif;color:#0a0a09;font-size:15px;line-height:1.55">
<tr><td style="padding:0 4px 20px"><a href="${origin}" style="text-decoration:none"><img src="${origin}/email-logo.png" width="128" height="26" alt="deco.chat" style="display:block;border:0;width:128px;height:26px"></a></td></tr>
<tr><td style="background:#ffffff;border-radius:16px;padding:32px 32px 28px;border:1px solid #edecea">
<h1 style="margin:0 0 10px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica Neue,Arial,sans-serif;font-weight:600;font-size:24px;line-height:1.25;color:#0a0a09">${title}</h1>${body}</td></tr>
<tr><td style="padding:18px 4px 0;font-size:12px;color:#676664"><a href="${origin}" style="color:#216bf2;text-decoration:none;font-weight:600">${new URL(origin).host}</a> · pensa junto, a AI organiza</td></tr>
</table></td></tr></table></body></html>`;
