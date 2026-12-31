import { DEFAULT_ORIGIN } from "./host";
import { ConnectionDeleteIdentity, connectionRow, type StoredConnection } from "./connectionRows";
import { Connection, ConnectionsResult } from "../shared/schemas";
import type { ErrorCode } from "../shared/errorCodes";
// MCP connections and apps (Nov 2026, F1 of "MCP apps no deco.chat"): a room links remote MCP servers (Rituals,
// anjo.chat's admin, anything speaking Streamable HTTP) and opens their MCP Apps (tools with `_meta.ui.resourceUri`)
// as a tab of the doc panel.
// - Scope: "room" = every member (and their Claudes) sees it, each signed in with their own account; "me" = only the
//   owner and their Claudes. No pasted tokens: every call carries the caller's identity seal (and, when the server asks,
//   their own OAuth sign-in, or the Studio session of a person for a server that takes Studio's login).
// - The app's HTML (`ui://` resource) is served with a CSP built from the resource's own `_meta.ui.csp` and runs in an
//   iframe of the sandbox proxy (https://<hash>.apps.decocms.com/sandbox.html, repo decocms/sandbox); its tools/call go
//   through the host page to /call here.
// - Agents: MCP tools `connections`, `app_open` (src/agent.ts). No app_call: deco.chat is not an MCP proxy (Gui #2608).
import * as z from "zod/mini";
import { toolList, cachedTools, type Tool } from "./mcpTools";
import type { Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { ConnectionContext } from "../shared/schemas";
import { record } from "../shared/validation";
import type { Ctx, Env } from "./index";
import { authPage } from "./auth-page";
import { checkUrl } from "./reader";
import { findSecret } from "./secrets";
import { bookStub, isMember } from "./rooms";
import { connectionIdentity } from "./connectionIdentity";
import { AuthNeeded, finishAuth, forget, identityJwt, signedInTo, startAuth, tokenFor } from "./mcpauth";
import { ORG_TOOL, orgActivity, OrgRefused } from "./orgActivity";
import { orgDomain } from "./orgDomains";
import { bookOrgStats } from "./rooms";

/** Who is looking: every call carries their identity seal, and their own sign-in when the server wants one. `studio`: the
 *  Studio session of their deco.chat sign-in. An agent has none. */
export type Who = { email: string; room: string; origin: string; studio?: StudioSession };
/** For the servers that take Studio's login (src/auth.ts studioSession): does this one, and the person's token for it. */
export type StudioSession = { takenBy(url: string): Promise<boolean>; token(url: string): Promise<string | null> };

export type Conn = StoredConnection;
// A server's tools as it lists them (external input): checked when listed and again when read back from D1, so the
// public connection answers and the app host only ever see the shape below. Extra keys in annotations/_meta are kept
// (hosts and apps read more than we name). A tool that doesn't fit is dropped, not trusted.
const json = (s: string | null, empty: unknown): unknown => { try { return s ? JSON.parse(s) : empty; } catch { return empty; } };

const MAX_CONNS = 10; // per room
const PROTOCOL = "2025-06-18";
const UI_EXT = "io.modelcontextprotocol/ui";
const MIME_APP = "text/html;profile=mcp-app";

export const canUse = (c: Pick<Conn,"scope"|"owner">, email: string) => c.scope === "room" || c.owner === email;
export const uiOf = (t: Tool) => { const u = t._meta?.ui?.resourceUri ?? t._meta?.["ui/resourceUri"]; return typeof u === "string" && u.startsWith("ui://") ? u : null; };
const modelVisible = (t: Tool) => !t._meta?.ui?.visibility || t._meta.ui.visibility.includes("model");
const toolsOf = (c: Conn): Tool[] => cachedTools(c.tools);
const ctxOf = (c: Conn): Record<string, z.infer<typeof ConnectionContext>> => {
  const all = json(c.ctx, {});
  if (!all || typeof all !== "object" || Array.isArray(all)) return {};
  return Object.fromEntries(Object.entries(all).flatMap(([k, v]) => { const r = ConnectionContext.safeParse(v); return r.success ? [[k, r.data]] : []; }));
};
const firstLine = (s = "") => s.split("\n")[0].slice(0, 200);
/** The apps a member took out of the room's list (tool names), or null: nobody chose yet. */
const hiddenOf = (c: Conn): string[] | null => { const v = json(c.hidden_views, null); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null; };

// The one filter of what a room lists (Hugo, like the pinned views of a deco Studio project). Once a member chose, every
// app shows except the ones they took out, so an app that the server adds later shows by itself. Before anyone chose,
// the old default: the screens, else all. `shown` is only the list: a pin, a doc marker, a link or app_open still opens
// an app that is not shown.
function listed<A extends { tool: string; screen: boolean }>(apps: A[], hidden: string[] | null) {
  const screens = apps.some((a) => a.screen);
  return apps.map((a) => ({ ...a, shown: hidden ? !hidden.includes(a.tool) : !screens || a.screen }));
}
/** What the app and agents get: no token, no raw URL path (it may carry a key). */
export function publicConn(c: Conn, email: string, signed?: Set<string>) {
  const tools = toolsOf(c);
  return Connection.parse({
    id: c.id, title: c.title, host: new URL(c.url).host, scope: c.scope, owner: c.owner, mine: c.owner === email, created_at: c.created_at,
    // Each person signs in on the server when it asks (signed_in tells whether this person already did).
    auth: "identity" as const, signed_in: !!signed?.has(c.url),
    // Screens first: tools with a UI only the app calls (visibility ["app"], e.g. autogui's APP_*) are the views meant to
    // be opened; the rest of the UI tools render a tool result and sit behind "ver todas" in the tab.
    apps: listed(tools.filter(uiOf).map((t) => ({ tool: t.name, title: t.title || t.annotations?.title || t.name, description: firstLine(t.description), screen: !!t._meta?.ui?.visibility && !t._meta.ui.visibility.includes("model") })).sort((a, b) => Number(b.screen) - Number(a.screen)), hiddenOf(c)),
    chosen: hiddenOf(c) !== null,
    tools: tools.filter(modelVisible).map((t) => ({ name: t.name, description: firstLine(t.description), read_only: !!t.annotations?.readOnlyHint, app: !!uiOf(t) })),
    context: ctxOf(c),
  });
}

export async function listConns(env: Env, book: string, email: string) {
  // A connection whose owner left the room stops: nobody keeps using the token of someone who isn't here anymore.
  const r = await env.DB.prepare(`SELECT c.* FROM mcp_connections c JOIN members m ON m.book_id = c.book_id AND m.email = c.owner WHERE c.book_id = ? ORDER BY c.created_at`).bind(book).all();
  return r.results.flatMap((raw) => { const c=connectionRow(raw); if(!c){console.error("connection row unavailable");return [];} return canUse(c,email)?[c]:[]; });
}
export async function getConn(env: Env, book: string, id: string, email: string) {
  const c = await env.DB.prepare(`SELECT c.* FROM mcp_connections c JOIN members m ON m.book_id = c.book_id AND m.email = c.owner WHERE c.id = ? AND c.book_id = ?`).bind(id, book).first();
  if(c===null)return null;
  const parsed=connectionRow(c);
  return parsed && canUse(parsed,email)?parsed:null;
}

// ---- A tiny Streamable HTTP MCP client (JSON or SSE answers). ----
// ponytail: one session per connection per isolate, re-initialized on 404/400; enough for a few calls a minute.
const sessions = new Map<string, string | null>();
let rpcId = 0;
// The identity seal goes as X-Deco-Chat-Identity (public/mcp-identity.txt).
async function post(url: string, token: string | null, body: unknown, session?: string | null, identity?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOL, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(session ? { "mcp-session-id": session } : {}), ...(identity ? { "x-deco-chat-identity": identity } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
    redirect: "manual",
  });
  return r;
}
export async function readMcpAnswer(r: Response, id: number): Promise<unknown> {
  const text = (await r.text()).slice(0, 4_000_000);
  // A server that refuses the identity seal (this person isn't on its list, or it pins another issuer) answers 403: say
  // what to fix instead of a raw status (Gui #3577).
  if (r.status === 403 && /deco\.chat identity/i.test(text)) throw new Error(`${new URL(r.url || "http://servidor").host || "o servidor"} não aceitou a identidade do deco.chat. Quem cuida dele: veja /mcp-identity.txt`);
  if (r.status === 403) throw new Error(`o servidor recusou o acesso: ${text.slice(0, 160)}`);
  if (!r.ok) throw new Error(`servidor MCP respondeu ${r.status}${r.status === 401 ? " (token errado ou faltando)" : ""}: ${text.slice(0, 160)}`);
  const msgs = (r.headers.get("content-type") || "").includes("text/event-stream")
    ? text.split(/\r?\n\r?\n/).map((ev) => ev.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("")).filter(Boolean)
    : [text];
  for (const m of msgs) {
    let j: unknown; try { j = JSON.parse(m); } catch { continue; }
    const replies: unknown[] = Array.isArray(j) ? j : [j];
    for (const x of replies) if (record(x) && x.id === id) {
      if (x.error) throw new Error(`MCP: ${String(record(x.error) ? x.error.message : undefined).slice(0, 200)}`);
      return x.result;
    }
  }
  throw new Error("o servidor MCP não respondeu essa chamada");
}
/** 401: this person has to sign in there (the app shows "Entrar"). A 403 to their Studio session too: that account may not
 *  use the server, and with a sign-in of their own there they can choose another one. */
function needsSignIn(r: Response, url: string, studio: boolean) {
  if (r.status !== 401 && !(studio && r.status === 403)) return;
  const e = new AuthNeeded(new URL(url).host) as AuthNeeded & { wwwAuth?: string | null };
  e.wwwAuth = r.headers.get("www-authenticate");
  r.body?.cancel();
  throw e;
}
async function init(url: string, token: string | null, identity?: string, studio = false) {
  const id = ++rpcId;
  const r = await post(url, token, { jsonrpc: "2.0", id, method: "initialize", params: { protocolVersion: PROTOCOL, capabilities: { extensions: { [UI_EXT]: { mimeTypes: [MIME_APP] } } }, clientInfo: { name: "deco-chat", version: "1" } } }, null, identity);
  needsSignIn(r, url, studio);
  const session = r.headers.get("mcp-session-id");
  const result = await readMcpAnswer(r, id);
  await post(url, token, { jsonrpc: "2.0", method: "notifications/initialized" }, session, identity).then((x) => x.body?.cancel()).catch(() => {});
  return { session, result };
}
/** The person's token for a server: their own sign-in there, else their Studio session when the server takes it. The MCP
 *  session is per person and sign-in: `key` names it. */
async function signedWith(env: Env, c: Pick<Conn, "id" | "url">, who: Who) {
  const own = await tokenFor(env, who.origin, who.email, c.url);
  const studio = own ? null : ((await who.studio?.token(c.url)) ?? null);
  return { token: own ?? studio, key: `${c.id}:${who.email}${studio ? ":studio" : ""}`, studio: !!studio };
}
export async function rpc(env: Env, c: Pick<Conn, "id" | "url">, method: string, params: unknown, who: Who) {
  const { token, key, studio } = await signedWith(env, c, who);
  const identity = await identityJwt(env, who.origin, { email: who.email, room: who.room, aud: c.url });
  for (let attempt = 0; ; attempt++) {
    if (!sessions.has(key)) sessions.set(key, (await init(c.url, token, identity, studio)).session);
    const id = ++rpcId;
    const r = await post(c.url, token, { jsonrpc: "2.0", id, method, params }, sessions.get(key), identity);
    needsSignIn(r, c.url, studio);
    if ((r.status === 404 || r.status === 400) && attempt === 0 && sessions.get(key)) { sessions.delete(key); await r.body?.cancel(); continue; }
    return readMcpAnswer(r, id);
  }
}
async function listTools(env: Env, c: Pick<Conn, "id" | "url">, who: Who) {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) { // ≤5 pages: a server can't make us loop
    const r = await rpc(env, c, "tools/list", cursor ? { cursor } : {}, who);
    if (record(r) && Array.isArray(r.tools)) out.push(...r.tools);
    cursor = record(r) && typeof r.nextCursor === "string" ? r.nextCursor : undefined; if (!cursor) break;
  }
  return toolList(out.slice(0, 200)).map((t) => ({ ...t, description: (t.description ?? "").slice(0, 2000) }));
}

/** One tool on a connection the caller may use. Tools must be on the cached list (refresh to pick up new ones). */
export async function callTool(env: Env, c: Conn, name: string, args: unknown, who: Who) {
  if (!toolsOf(c).some((t) => t.name === name)) throw new Error(`${c.title} não tem a tool ${name}`);
  return rpc(env, c, "tools/call", { name, arguments: args && typeof args === "object" ? args : {} }, who);
}

/** Links a remote MCP server to a room (the app's Conectar MCP, MCP connect_mcp, `deco-chat connect`). Throws a user-facing Error. */
export async function createConn(env: Env, book: string, email: string, b: { url?: unknown; token?: unknown; scope?: unknown; title?: unknown }, wait: (p: Promise<unknown>) => void, track: (env: Env, name: string, o: object) => Promise<unknown>, origin = DEFAULT_ORIGIN, studio?: StudioSession) {
  const raw = String(b.url ?? "").trim();
  // Local dev may point at a loopback MCP (the test server); prod only reaches public hosts.
  const local = env.DEV_EMAIL && /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(raw);
  const ok = local ? { url: raw } : checkUrl(raw);
  if ("error" in ok) throw new Error(`URL: ${ok.error}`);
  // No pasted tokens (Nov 2026): the server sees who calls from the identity seal and signs each person in itself.
  if (b.token) throw new Error("conexões não levam mais token: conecte só a URL; quem usar entra com a própria conta (Entrar em <host> na aba Apps)");
  const n: { n: number } | null = await env.DB.prepare(`SELECT COUNT(*) n FROM mcp_connections WHERE book_id = ?`).bind(book).first();
  if ((n?.n ?? 0) >= MAX_CONNS) throw new Error(`no máximo ${MAX_CONNS} conexões por sala`);
  const cid = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const sealed = { enc: null, iv: null };
  const who: Who = { email, room: book, origin, studio };
  // A server that asks its own sign-in is linked anyway: the tools come after this person signs in (needs_sign_in).
  let result: unknown = null, tools: Tool[] = [], needsAuth = false;
  try {
    const c = { id: cid, url: ok.url };
    const as = (await studio?.takenBy(ok.url)) ? await signedWith(env, c, who) : { token: null, key: `${cid}:${email}`, studio: false };
    const first = await init(ok.url, as.token, await identityJwt(env, origin, { email, room: book, aud: ok.url }), as.studio);
    result = first.result;
    sessions.set(as.key, first.session);
    tools = await listTools(env, c, who);
  } catch (e) {
    if (!(e instanceof AuthNeeded)) throw e;
    needsAuth = true;
  }
  const server = record(result) && record(result.serverInfo) ? result.serverInfo : null;
  const title = String(b.title || server?.title || server?.name || new URL(ok.url).host).slice(0, 60);
  const scope = b.scope === "room" ? "room" : "me"; // "minha" by default (hybrid model, Nov 2026)
  await env.DB.prepare(`INSERT INTO mcp_connections (id, book_id, owner, scope, url, title, enc, iv, tools, ctx, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?)`)
    .bind(cid, book, email, scope, ok.url, title, sealed.enc, sealed.iv, JSON.stringify(tools), Date.now()).run();
  wait(track(env, "mcp_connected", { user: email, dims: { book, host: new URL(ok.url).host, scope, tools: tools.length, apps: tools.filter(uiOf).length } }));
  wait(bookStub(env, book).connsChanged());
  const row = await getConn(env, book, cid, email);
  return row && { ...publicConn(row, email), needs_sign_in: needsAuth };
}
export async function deleteConn(env: Env, book: string, cid: string, email: string) {
  // Cleanup needs only the original owned identity, not executable/display metadata.
  const raw=await env.DB.prepare(`SELECT c.* FROM mcp_connections c JOIN members m ON m.book_id = c.book_id AND m.email = c.owner WHERE c.id = ? AND c.book_id = ?`).bind(cid,book).first();
  const parsed=ConnectionDeleteIdentity.safeParse(raw);
  if(!parsed.success || parsed.data.id!==cid || parsed.data.book_id!==book)throw new Error("conexão não encontrada");
  const x=parsed.data;
  if (x.owner !== email) throw new Error("só quem conectou pode remover");
  await env.DB.prepare(`DELETE FROM mcp_connections WHERE id = ?`).bind(x.id).run();
  for (const k of sessions.keys()) if (k.startsWith(`${x.id}:`)) sessions.delete(k);
  await bookStub(env, book).connsChanged();
}

// ---- The app's HTML with its CSP. ----
const DOMAIN = /^(https?|wss?):\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/i;
const domains = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is string => typeof d === "string" && DOMAIN.test(d)).slice(0, 20) : []);
// frame-src alone also takes `https:` (any https page): an app such as the deco site editor frames a site preview whose
// host no fixed list can know. The other directives keep exact hosts only.
const frameSources = (v: unknown) => [...(Array.isArray(v) && v.includes("https:") ? ["https:"] : []), ...domains(v)].slice(0, 20);
export function cspFor(meta: unknown) {
  const csp = record(meta) && record(meta.ui) && record(meta.ui.csp) ? meta.ui.csp : {};
  const res = domains(csp.resourceDomains).join(" "), conn = domains(csp.connectDomains), frames = frameSources(csp.frameDomains).join(" "), base = domains(csp.baseUriDomains).join(" ");
  const ws = conn.filter((d) => d.startsWith("https://")).map((d) => d.replace(/^https/, "wss"));
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${res}`, `style-src 'unsafe-inline' ${res}`,
    `img-src data: blob: https: ${res}`, `font-src data: ${res}`, `media-src data: blob: ${res}`,
    `connect-src ${[...conn, ...ws].join(" ") || "'none'"}`, `frame-src ${frames || "'none'"}`, `base-uri ${base || "'none'"}`, "form-action 'none'",
  ].map((s) => s.trim()).join("; ");
}
/** The same policy as cspFor, as the _meta.ui.csp object that the sandbox proxy (apps.decocms.com) takes. */
export function cspMetaFor(meta: unknown) {
  const csp = record(meta) && record(meta.ui) && record(meta.ui.csp) ? meta.ui.csp : {};
  return { resourceDomains: domains(csp.resourceDomains), connectDomains: domains(csp.connectDomains), frameDomains: frameSources(csp.frameDomains), baseUriDomains: domains(csp.baseUriDomains) };
}
/** _meta.ui.domain, only as one DNS label under apps.decocms.com (the page keeps it only for that sandbox host). */
export function appDomainFor(meta: unknown) {
  const raw = record(meta) && record(meta.ui) && typeof meta.ui.domain === "string" ? meta.ui.domain.trim().toLowerCase() : "";
  const host = raw.replace(/^https:\/\//, "").replace(/\/$/, "");
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.apps\.decocms\.com$/.test(host) ? host : undefined;
}
export async function appHtml(env: Env, c: Conn, tool: string, who: Who) {
  const t = toolsOf(c).find((x) => x.name === tool);
  const uri = t && uiOf(t);
  if (!uri) throw new Error(`${tool} não é um app`);
  const r = await rpc(env, c, "resources/read", { uri }, who);
  const item: unknown = record(r) && Array.isArray(r.contents) ? r.contents[0] : null;
  if (!record(item)) throw new Error("o servidor não devolveu o HTML do app");
  const html = typeof item.text === "string" ? item.text : typeof item.blob === "string" && item.blob ? new TextDecoder().decode(Uint8Array.from(atob(item.blob), (ch) => ch.charCodeAt(0))) : ""; // raw-text: an MCP resource's text, not a message
  if (!html) throw new Error("HTML do app vazio");
  const csp = cspFor(item._meta).replace(/"/g, "");
  return { html: withCsp(html, csp), tool: t, uri, csp, cspMeta: cspMetaFor(item._meta), domain: appDomainFor(item._meta) ?? appDomainFor(t._meta) };
}
/** Right after the doctype (or first): nothing in the page runs before the policy. Before the doctype = quirks mode. */
function withCsp(html: string, csp: string) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  const dt = html.match(/^\s*<!doctype[^>]*>/i)?.[0] ?? "";
  return `${dt}${meta}\n${html.slice(dt.length)}`;
}

// ---- The built-in app: the company's activity map (src/orgActivity.ts). ----
// Every room lists it for a person with a company email, as if it were a connection: no server, no row, no sign-in.
// Its id has the connection id format (12 hex), so every client that checks ids takes [[app:dec0dec0dec0/org_activity]].
export const ORG_CONN_ID = "dec0dec0dec0";
export function orgConn(origin: string) {
  return Connection.parse({
    id: ORG_CONN_ID, title: "deco.chat", host: new URL(origin).host, scope: "room", owner: "", mine: false, created_at: null,
    auth: "identity", signed_in: true,
    apps: listed([{ tool: ORG_TOOL.name, title: ORG_TOOL.title, description: "Atividade da empresa por sala: mensagens, threads, feitas, pendentes e pessoas.", screen: true }], null), chosen: false,
    tools: [{ name: ORG_TOOL.name, description: firstLine(ORG_TOOL.description), read_only: true, app: true }],
    context: {},
  });
}

// ---- Routes ----
type ConnectionRouteContext = Context<Ctx, "/api/books/:id/connections/:cid/signin">;
export function mountConnections(app: Hono<Ctx>, deps: { isMember: (db: D1Database, id: string, email: string) => Promise<boolean>; track: (env: Env, name: string, o: object) => Promise<unknown> }) {
  const guard = async (c: ConnectionRouteContext) => (await deps.isMember(c.env.DB, c.req.param("id"), c.get("email")) ? null : authPage(c.env, c.req.raw, "connection-error", { status: 403, connectionFailure: "forbidden" }));
  const conn = async (c: ConnectionRouteContext) => getConn(c.env, c.req.param("id"), c.req.param("cid"), c.get("email"));
  const who = (c: ConnectionRouteContext): Who => ({ email: c.get("email"), room: c.req.param("id"), origin: new URL(c.req.url).origin });

  // Sign in on a connection's server (OAuth per person): the browser goes to its consent page and comes back here.
  app.get("/api/books/:id/connections/:cid/signin", async (c) => {
    const no = await guard(c); if (no) return no;
    const x = await conn(c); if (!x) return authPage(c.env, c.req.raw, "connection-error", { status: 404, connectionFailure: "missing" });
    if (!(await c.env.LOGIN_LIMIT.limit({ key: `mcpauth:${c.get("email")}` })).success) return authPage(c.env, c.req.raw, "connection-error", { status: 429, connectionFailure: "rate" });
    try {
      const w = who(c);
      return c.redirect(await startAuth(c.env, w.origin, { email: w.email, book: x.book_id, cid: x.id, resource: x.url, back: `/b/${x.book_id}#app:${x.id}` }));
    } catch { return authPage(c.env, c.req.raw, "connection-error", { status: 400, connectionFailure: "failed" }); }
  });
  app.get("/api/mcp-oauth/callback", async (c) => {
    const q = c.req.query();
    try {
      if (q.error) throw new Error(String(q.error_description || q.error).slice(0, 200));
      const w = { email: c.get("email"), origin: new URL(c.req.url).origin };
      const s = await finishAuth(c.env, w.origin, w.email, String(q.state ?? ""), String(q.code ?? ""));
      // First person in: fetch the tools with their grant, so the connection is usable right away.
      const x = await getConn(c.env, s.book_id, s.conn_id, w.email);
      if (x && toolsOf(x).length === 0) {
        const tools = await listTools(c.env, x, { email: w.email, room: s.book_id, origin: w.origin }).catch(() => null);
        if (tools) { await c.env.DB.prepare(`UPDATE mcp_connections SET tools = ? WHERE id = ?`).bind(JSON.stringify(tools), x.id).run(); await bookStub(c.env, s.book_id).connsChanged(); }
      }
      c.executionCtx.waitUntil(deps.track(c.env, "mcp_signed_in", { user: w.email, dims: { book: s.book_id, host: new URL(s.resource).host } }));
      return c.redirect(s.back);
    } catch { return authPage(c.env, c.req.raw, "connection-error", { status: 400, connectionFailure: "failed" }); }
  });
}

/** The typed routes' side (src/api.ts): the signed-in person's view of a room's connections. Room membership
 *  is checked by the route; a failure is { error, status } (401 + sign_in = sign in on that server first). */
export type ConnFail = { error: string; status: 400 | 401 | 403 | 404 | 429 | 502; sign_in?: true; code?: ErrorCode };
export function connOps(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, email: string, origin: string, track: (env: Env, name: string, o: object) => Promise<unknown>, studio?: StudioSession) {
  const who = (room: string): Who => ({ email, room, origin, studio });
  const fail = (e: unknown, status: 400 | 502 = 502): ConnFail => {
    if (e instanceof HTTPException) throw e; // the answer itself: the browser repeats the request (src/auth.ts studioSession)
    return e instanceof AuthNeeded ? { error: e.message, status: 401, sign_in: true } : { error: e instanceof Error ? e.message : String(e), status };
  };
  const missing: ConnFail = { error: "conexão não encontrada", status: 404 };
  const builtIn: ConnFail = { error: "o app da empresa é do deco.chat: não tem conexão para mudar", status: 400 };
  return {
    async list(room: string) {
      const [signed, conns, org] = await Promise.all([signedInTo(env, email), listConns(env, room, email), orgDomain(env.DB, email)]);
      const connections = await Promise.all(conns.map(async (x) => {
        // Studio did not answer: yes, so that the page asks first. The call finds out.
        const session = !signed.has(x.url) && (await studio?.takenBy(x.url).catch(() => true));
        return { ...publicConn(x, email, signed), ...(session ? { studio_session: true } : {}) };
      }));
      return ConnectionsResult.parse({ connections: [...connections, ...(org ? [orgConn(origin)] : [])] });
    },
    identity(room: string, cid: string) {
      if (cid === ORG_CONN_ID) return Promise.resolve({ direct: false as const, why: "signed_in" as const });
      return connectionIdentity(room, cid, {
        email,
        member: (id) => isMember(env.DB, id, email),
        connection: (id, connectionId) => getConn(env, id, connectionId, email),
        allowed: async () => (await env.AGENT_LIMIT.limit({ key: `ident:${email}` })).success,
        signedIn: async (url) => !!(await env.DB.prepare("SELECT 1 FROM mcp_grants WHERE email = ? AND resource = ?").bind(email, url).first()) || !!(await studio?.takenBy(url)),
        sign: (id, url) => identityJwt(env, origin, { email, room: id, aud: url }),
        track: (id, url) => ctx.waitUntil(track(env, "mcp_identity", { user: email, dims: { book: id, host: new URL(url).host } })),
      });
    },
    async create(room: string, b: { url?: string; scope?: string; title?: string; token?: unknown }) {
      if (!(await env.LOGIN_LIMIT.limit({ key: `mcp:${email}` })).success) return { error: "Muitas tentativas. Espera um minuto.", status: 429 } satisfies ConnFail;
      try { return { ok: true as const, connection: await createConn(env, room, email, b, (p) => ctx.waitUntil(p), track, origin, studio) }; }
      catch (e) { return fail(e, 400); }
    },
    async remove(room: string, cid: string) {
      if (cid === ORG_CONN_ID) return builtIn;
      try { await deleteConn(env, room, cid, email); return { ok: true as const }; }
      catch (e) { return fail(e, 400); }
    },
    async refresh(room: string, cid: string) {
      if (cid === ORG_CONN_ID) return { ok: true as const, connection: orgConn(origin) };
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      try {
        const tools = await listTools(env, x, who(room));
        await env.DB.prepare(`UPDATE mcp_connections SET tools = ? WHERE id = ?`).bind(JSON.stringify(tools), x.id).run();
        return { ok: true as const, connection: publicConn({ ...x, tools: JSON.stringify(tools) }, email) };
      } catch (e) { return fail(e); }
    },
    /** The app's HTML and its CSP. The page sends both to the sandbox proxy on apps.decocms.com. */
    async ui(room: string, cid: string, tool: string) {
      if (cid === ORG_CONN_ID) {
        if (tool !== ORG_TOOL.name) return missing;
        const { MCP_APP_HTML } = await import("./mcp");
        ctx.waitUntil(track(env, "app_open", { user: email, dims: { book: room, host: "deco.chat", tool, via: "app" } }));
        return { html: withCsp(MCP_APP_HTML, cspFor(undefined)), csp: cspMetaFor(undefined), tool: ORG_TOOL };
      }
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      try {
        const a = await appHtml(env, x, tool, who(room));
        ctx.waitUntil(track(env, "app_open", { user: email, dims: { book: x.book_id, host: new URL(x.url).host, tool: a.tool.name, via: "app" } }));
        return { html: a.html, csp: a.cspMeta, ...(a.domain ? { domain: a.domain } : {}), tool: { name: a.tool.name, title: a.tool.title, description: a.tool.description, inputSchema: a.tool.inputSchema, annotations: a.tool.annotations, _meta: a.tool._meta } };
      } catch (e) { return fail(e); }
    },
    /** tools/call from the open app (a person's click), or the host's first call when opening it. */
    async call(room: string, cid: string, name: string, args: unknown) {
      if (!(await env.AGENT_LIMIT.limit({ key: `app:${email}` })).success) return { error: "muitas chamadas no último minuto", status: 429 } satisfies ConnFail;
      if (cid === ORG_CONN_ID) {
        if (name !== ORG_TOOL.name) return missing;
        try {
          const out = await orgActivity(env.DB, email, record(args) ? args : {}, { state: bookOrgStats(env), origin, waitUntil: (p) => ctx.waitUntil(p) });
          ctx.waitUntil(track(env, "org_activity", { user: email, dims: { book: room, via: "app", days: out.days, rooms: out.totals.rooms } }));
          return { result: { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out } };
        } catch (e) { return { error: e instanceof Error ? e.message : String(e), status: e instanceof OrgRefused ? 403 : 502 } satisfies ConnFail; }
      }
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      try {
        const result: unknown = await callTool(env, x, name, args, who(room));
        ctx.waitUntil(track(env, "app_call", { user: email, dims: { book: x.book_id, host: new URL(x.url).host, tool: name, via: "app" } }));
        return { result };
      } catch (e) { return fail(e); }
    },
    /** ui/update-model-context: what the open app says about itself, kept per tool so every Claude in the room reads it. */
    async context(room: string, cid: string, tool: string, text: string) {
      if (cid === ORG_CONN_ID) return { ok: true as const };
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      if (findSecret(text)) return { error: "parece um segredo; não guardei", status: 400, code: "secret" } satisfies ConnFail;
      const c = ctxOf(x);
      c[tool] = { text, by: email, at: Date.now() };
      await env.DB.prepare(`UPDATE mcp_connections SET ctx = ? WHERE id = ?`).bind(JSON.stringify(c), x.id).run();
      return { ok: true as const };
    },
    /** The apps taken out of the room's list (Apps tab › Escolher apps). Any member who sees the connection (the route
     *  checks membership, getConn the scope), as for its context. Unknown names are dropped. */
    // ponytail: the whole list per write, last write wins; a per-app toggle if two members race on it.
    async views(room: string, cid: string, hidden: string[]) {
      if (cid === ORG_CONN_ID) return builtIn;
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      const apps = new Set(toolsOf(x).filter(uiOf).map((t) => t.name));
      const list = [...new Set(hidden)].filter((v) => apps.has(v)), kept = JSON.stringify(list);
      await env.DB.prepare(`UPDATE mcp_connections SET hidden_views = ? WHERE id = ?`).bind(kept, x.id).run();
      ctx.waitUntil(bookStub(env, room).connsChanged());
      ctx.waitUntil(track(env, "mcp_views", { user: email, dims: { book: room, host: new URL(x.url).host, hidden: list.length, apps: apps.size } }));
      return { ok: true as const, connection: publicConn({ ...x, hidden_views: kept }, email) };
    },
    /** Forget this person's sign-in on that connection's server. */
    async signout(room: string, cid: string) {
      if (cid === ORG_CONN_ID) return builtIn;
      const x = await getConn(env, room, cid, email); if (!x) return missing;
      await forget(env, email, x.url);
      sessions.delete(`${x.id}:${email}`);
      return { ok: true as const };
    },
  };
}
export type ConnOps = ReturnType<typeof connOps>;
