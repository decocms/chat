// A public link to one room app (an `apps/<name>.html` file of a room): "Compartilhar" on the app's card. Anyone with
// the link sees the app at chat.decocms.com/s/<token>, signed in or not. The public page never acts as anyone: it has
// no app host, so the app gets no room, no files and no tools (each request answers an error). Only an app that works
// by itself works there. MCP connection apps (src/mcpconn.ts) are not shared.
// One exception (Cecilia, 2026-12-28): the growth app of a report room (apps/growth.html, METRICS_ROOMS). Its link
// reads the session: a signed-in deco person (shared/internalPeople.ts) gets its two tools, deco_chat_growth (counts)
// and deco_chat_external_people (e-mails: members of that report room only, as /api/metrics/external-people). Anyone
// else sees "Entre com sua conta deco" instead of the app. The server checks the link, the app and the person on each
// call; the page sends no flag of its own.
import "server-only";
import type { Context, Hono } from "hono";
import type { Ctx, Env } from "./index";
import { escapeHtml, identify } from "./auth";
import { reqLang } from "./lang";
import { bookStub, fileHeaders, isMember } from "./rooms";
import { track } from "./track";
import {
  GrowthSegment,
  InfraWindow,
  type ExternalPeople,
  type GrowthMetrics,
  type ShareResult,
} from "../shared/schemas";
import type { ShareFail } from "./api";
import { isPrivateRoom } from "../shared/privateRoom";
import { isInternalEmail, parseSince } from "../shared/internalPeople";
import { isReportRoom, sharedGrowth } from "./reports";
import { externalPeople } from "./externalPeople";

/** Kept in the SCHEMA of src/index.ts. One row per link; a revoked link keeps its row with revoked_at. */
export const FILE_SHARES_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS file_shares (token TEXT PRIMARY KEY, book_id TEXT NOT NULL, file_id TEXT NOT NULL, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, revoked_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS file_shares_file ON file_shares (book_id, file_id)`,
];

/** A room app's file name, as src/rooms.ts storeFile writes it. */
const ROOM_APP = /^apps\/([\w.-]{1,60})\.html$/;
/** 32 random bytes, base64url: 43 characters. */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** The app's name for the page title: "apps/retro-2026.html" is "retro-2026". */
const appName = (file: { name: string; type: string } | null) =>
  file?.type === "text/html" ? (ROOM_APP.exec(file.name)?.[1] ?? null) : null;

/** POST /api/share: a member makes (or gets again) their link to a room app. The same person and file get the same live
 *  link. The route is not under /api/books/<room>/, so the owner of a chat channel (receive-only) can share its apps. */
export async function createShare(
  env: Env,
  email: string,
  origin: string,
  book: string,
  fid: string,
  en: boolean,
): Promise<ShareResult | ShareFail> {
  if (!(await isMember(env.DB, book, email)))
    return { error: "forbidden", status: 403 };
  // The apps of a "Sala privada" never get a public link (shared/privateRoom.ts).
  if (await isPrivateRoom(env.DB, book))
    return {
      error: en
        ? "An app of a private room never gets a public link."
        : "Um app de sala privada nunca ganha link público.",
      status: 400,
      code: "private_share",
    };
  if (!(await env.AGENT_LIMIT.limit({ key: `share:${email}` })).success)
    return {
      error: en
        ? "Too many links. Wait a minute."
        : "Muitos links. Espera um minuto.",
      status: 429,
    };
  const file = await bookStub(env, book).liveFile(book, fid);
  if (!file) return { error: "not found", status: 404 };
  if (!appName(file))
    return {
      error: en
        ? "Only a room app (apps/<name>.html) can be shared."
        : "Só um app da sala (apps/<nome>.html) pode ser compartilhado.",
      status: 400,
    };
  const kept = await env.DB.prepare(
    `SELECT token FROM file_shares WHERE book_id = ? AND file_id = ? AND created_by = ? AND revoked_at IS NULL`,
  )
    .bind(book, fid, email)
    .first<{ token: string }>();
  const token = kept?.token ?? newToken();
  if (!kept)
    await env.DB.prepare(
      `INSERT INTO file_shares (token, book_id, file_id, created_by, created_at) VALUES (?, ?, ?, ?, ?)`,
    )
      .bind(token, book, fid, email, Date.now())
      .run();
  return { url: `${origin}/s/${token}`, token };
}

/** GET /api/share?book=&fid=: your live link to a room app, or null (none yet, or not your room). For the
 *  "Privado / Público" select in the app's top bar: it shows the state and never makes a link. */
export async function findShare(
  env: Env,
  email: string,
  origin: string,
  book: string,
  fid: string,
): Promise<ShareResult | null> {
  if (!(await isMember(env.DB, book, email))) return null;
  const row = await env.DB.prepare(
    `SELECT token FROM file_shares WHERE book_id = ? AND file_id = ? AND created_by = ? AND revoked_at IS NULL`,
  )
    .bind(book, fid, email)
    .first<{ token: string }>();
  return row ? { url: `${origin}/s/${row.token}`, token: row.token } : null;
}

/** DELETE /api/share/:token: the person who made the link, or the room's owner, turns it off for good. Anyone else, and
 *  a link that is unknown or already off, gets the same 404. */
export async function revokeShare(
  env: Env,
  email: string,
  token: string,
): Promise<{ book: string } | ShareFail> {
  const row = TOKEN.test(token)
    ? await env.DB.prepare(
        `SELECT s.book_id, s.created_by, b.owner FROM file_shares s LEFT JOIN books b ON b.id = s.book_id WHERE s.token = ? AND s.revoked_at IS NULL`,
      )
        .bind(token)
        .first<{ book_id: string; created_by: string; owner: string | null }>()
    : null;
  if (!row || (row.created_by !== email && row.owner !== email))
    return { error: "not found", status: 404 };
  await env.DB.prepare(
    `UPDATE file_shares SET revoked_at = ? WHERE token = ? AND revoked_at IS NULL`,
  )
    .bind(Date.now(), token)
    .run();
  return { book: row.book_id };
}

/** What a public link shows, or null (404): a live link, in a room that is not deleted, made by a person who is still
 *  a member, to a room app that is still in the room. */
async function sharedApp(env: Env, token: string) {
  if (!TOKEN.test(token)) return null;
  const row = await env.DB.prepare(
    `SELECT s.book_id, s.file_id, s.created_by FROM file_shares s JOIN books b ON b.id = s.book_id WHERE s.token = ? AND s.revoked_at IS NULL AND b.deleted_at IS NULL AND coalesce(b.private, 0) = 0`,
  )
    .bind(token)
    .first<{ book_id: string; file_id: string; created_by: string }>();
  if (!row || !(await isMember(env.DB, row.book_id, row.created_by)))
    return null;
  const name = appName(
    await bookStub(env, row.book_id).liveFile(row.book_id, row.file_id),
  );
  return name ? { book: row.book_id, file: row.file_id, name } : null;
}

/** The growth app (apps/growth.html) of a report room: the one shared app whose link reads numbers. */
const isGrowthApp = (env: Env, shared: { book: string; name: string }) =>
  shared.name === "growth" && isReportRoom(env, shared.book);

/** Who opens the growth app's link: a deco person, nobody (signed out), or a person from outside deco. The session is
 *  the one of every request (src/auth.ts identify): the cookie, else a native app's token. */
type Viewer =
  | { kind: "deco"; email: string }
  | { kind: "signed_out" }
  | { kind: "outside"; email: string };
async function viewer(c: Context<Ctx>): Promise<Viewer> {
  const email = await identify(c);
  if (!email) return { kind: "signed_out" };
  return (await isInternalEmail(c.env.DB, email))
    ? { kind: "deco", email }
    : { kind: "outside", email };
}

const signInText = (en: boolean) =>
  en
    ? "Sign in with your deco account to see the numbers."
    : "Entre com sua conta deco pra ver os números.";

const PUBLIC_HEADERS = {
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow",
};

/** A small page with a title, a line and one action (a link, or a form that posts). Every text is escaped here. */
function card(en: boolean, title: string, text: string, action: string) {
  return `<!doctype html><html lang="${en ? "en" : "pt-BR"}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escapeHtml(title)} · deco.chat</title><style>html{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}main{max-width:360px}img{width:64px;height:64px;border-radius:16px}h1{font-size:22px;margin:20px 0 8px}p{margin:0 0 24px;opacity:.7}a,button{display:inline-block;padding:10px 18px;border:0;border-radius:999px;background:#d0ec1a;color:#07401a;font:600 16px system-ui,sans-serif;text-decoration:none;cursor:pointer}</style><body><main><img src="/icon-192.png" alt=""><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p>${action}</main></body></html>`;
}

function missing(c: Context<Ctx>) {
  const en = reqLang(c.req.raw) === "en";
  const [title, text, home] = en
    ? [
        "Oops, nothing here yet",
        "This link is private now, or the app was removed.",
        "Go to deco.chat",
      ]
    : [
        "Ops, nada aqui ainda",
        "Este link ficou privado ou o app foi removido.",
        "Ir para o deco.chat",
      ];
  return c.html(card(en, title, text, `<a href="/">${home}</a>`), 404, {
    ...PUBLIC_HEADERS,
    "cache-control": "no-store",
  });
}

/** The growth app's link for a person who is not a deco person: sign in, and come back to the same link. Signed in
 *  with another account: sign out first (POST /auth/logout, the consent page's "Not you?"), or Studio signs the same
 *  account in again. */
function signIn(
  c: Context<Ctx>,
  token: string,
  who: Exclude<Viewer, { kind: "deco" }>,
) {
  const en = reqLang(c.req.raw) === "en";
  const next = `/s/${token}`;
  const text =
    who.kind === "outside"
      ? en
        ? `You are signed in as ${who.email}, which is not a deco account. This report is only for people at deco.`
        : `Você entrou como ${who.email}, que não é uma conta da deco. Este relatório é só pra quem é da deco.`
      : en
        ? "This report is only for people at deco."
        : "Este relatório é só pra quem é da deco.";
  const action =
    who.kind === "outside"
      ? `<form method="post" action="/auth/logout"><input type="hidden" name="next" value="${next}"><button type="submit">${en ? "Sign in with another account" : "Entrar com outra conta"}</button></form>`
      : `<a href="/login?next=${encodeURIComponent(next)}">${en ? "Sign in with deco" : "Entrar com a deco"}</a>`;
  return c.html(card(en, signInText(en), text, action), 200, {
    ...PUBLIC_HEADERS,
    "cache-control": "no-store",
    "content-security-policy":
      "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "x-frame-options": "DENY",
  });
}

/** The page around the app: its name, the link card (never the room's name, messages or ids), the app in a sandboxed
 *  frame, and one line that says where it comes from. Its script answers the app's JSON-RPC requests: the handshake
 *  (ui/initialize, ping) succeeds, so an app that waits for it still draws; every other request is an error. `growth`
 *  (the growth app, for a deco person): deco_chat_growth and deco_chat_external_people go to /s/<token>/growth and
 *  /s/<token>/external-people, which check everything again. */
function hostPage(
  origin: string,
  token: string,
  name: string,
  en: boolean,
  nonce: string,
  growth: boolean,
) {
  const title = escapeHtml(name);
  const via = en ? "Shared via deco.chat" : "Compartilhado via deco.chat";
  const refused = JSON.stringify(
    en
      ? "Not available in a shared link."
      : "Indisponível num link compartilhado.",
  ).replace(/</g, "\\u003c");
  const failed = JSON.stringify(
    en ? "Could not reach deco.chat." : "Não deu pra falar com o deco.chat.",
  ).replace(/</g, "\\u003c");
  // The token matches TOKEN (letters, digits, - and _): safe in a script.
  const tools = growth
    ? `var T=${JSON.stringify(token)};function call(d){var p=d.params||{},n=p.name,a=p.arguments||{},q=new URLSearchParams(),path;if(n==="deco_chat_growth"){path="growth";q.set("days",String(a.days===7||a.days===14?a.days:30));if(a.segment==="external")q.set("segment","external")}else if(n==="deco_chat_external_people")path="external-people";else return null;if(typeof a.since==="string"&&/^\\d{4}-\\d{2}-\\d{2}$/.test(a.since))q.set("since",a.since);return fetch("/s/"+T+"/"+path+"?"+q,{credentials:"same-origin",cache:"no-store"}).then(function(r){return r.json().then(function(b){return r.ok?{content:[{type:"text",text:JSON.stringify(b)}],structuredContent:b}:{isError:true,content:[{type:"text",text:String((b&&b.error)||r.status)}]}})}).catch(function(){return{isError:true,content:[{type:"text",text:${failed}}]}})}`
    : "function call(){return null}";
  const image = `${origin}/og.png?v=3`;
  return `<!doctype html><html lang="${en ? "en" : "pt-BR"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="description" content="${via}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="deco.chat">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${via}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:image" content="${image}">
<style>html,body{margin:0;height:100%;color-scheme:light dark}body{display:flex;flex-direction:column}iframe{flex:1;width:100%;border:0}footer{padding:6px 12px;text-align:center;font:12px system-ui,sans-serif;opacity:.7}footer a{color:inherit}</style>
</head><body><iframe id="app" src="/s/${token}/raw" sandbox="allow-scripts" referrerpolicy="no-referrer" title="${title}"></iframe><footer><a href="/" target="_blank" rel="noopener noreferrer">${via}</a></footer>
<script nonce="${nonce}">${tools};addEventListener("message",function(e){var f=document.getElementById("app"),d=e.data,s=e.source,c;if(!f||s!==f.contentWindow||!d||d.jsonrpc!=="2.0"||typeof d.method!=="string"||d.id==null)return;if(d.method==="tools/call"&&(c=call(d))){c.then(function(x){s.postMessage({jsonrpc:"2.0",id:d.id,result:x},"*")});return}var r={jsonrpc:"2.0",id:d.id};if(d.method==="ui/initialize")r.result={protocolVersion:(d.params&&d.params.protocolVersion)||"2026-01-26",hostInfo:{name:"deco.chat",version:"shared-link"},hostCapabilities:{},hostContext:{}};else if(d.method==="ping")r.result={};else r.error={code:-32601,message:${refused}};e.source.postMessage(r,"*")});</script>
</body></html>`;
}

/** The public routes. Mounted before the session middleware of src/index.ts: they read no cookie but the language. */
export function mountPublicShares(app: Hono<Ctx>) {
  app.get("/s/:token", async (c) => {
    const token = c.req.param("token");
    const shared = await sharedApp(c.env, token);
    if (!shared) return missing(c);
    const growth = isGrowthApp(c.env, shared);
    const who = growth ? await viewer(c) : null;
    c.executionCtx.waitUntil(
      track(c.env, "app_share_viewed", {
        dims: {
          book: shared.book,
          file: shared.file,
          ...(who ? { viewer: who.kind } : {}),
        },
      }),
    );
    if (who && who.kind !== "deco") return signIn(c, token, who);
    const nonce = newToken();
    return c.html(
      hostPage(
        new URL(c.req.url).origin,
        token,
        shared.name,
        reqLang(c.req.raw) === "en",
        nonce,
        growth,
      ),
      200,
      {
        ...PUBLIC_HEADERS,
        "cache-control": "no-store",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-src 'self'; img-src 'self';${growth ? " connect-src 'self';" : ""} base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        "x-frame-options": "DENY",
      },
    );
  });
  // The growth app's two tools, for its page above. Each call checks the link, the app and the person again.
  const noStore = { ...PUBLIC_HEADERS, "cache-control": "no-store" };
  const growthCall = async (c: Context<Ctx>) => {
    const en = reqLang(c.req.raw) === "en";
    const shared = await sharedApp(c.env, c.req.param("token") ?? "");
    if (!shared || !isGrowthApp(c.env, shared))
      return { fail: c.json({ error: "not found" }, 404, noStore) };
    const who = await viewer(c);
    if (who.kind !== "deco")
      return {
        fail: c.json(
          { error: signInText(en), code: who.kind },
          who.kind === "signed_out" ? 401 : 403,
          noStore,
        ),
      };
    const since = parseSince(c.req.query("since"));
    if (since === undefined)
      return {
        fail: c.json(
          { error: "since must be a date (YYYY-MM-DD)" },
          400,
          noStore,
        ),
      };
    return { shared, email: who.email, since, en };
  };
  app.get("/s/:token/growth", async (c) => {
    const r = await growthCall(c);
    if ("fail" in r) return r.fail;
    const days = InfraWindow.safeParse(Number(c.req.query("days") ?? 30));
    const segment = GrowthSegment.safeParse(c.req.query("segment") || "all");
    if (!days.success || !segment.success)
      return c.json(
        { error: "days must be 7, 14 or 30; segment all or external" },
        400,
        noStore,
      );
    const value = await sharedGrowth(
      c.env,
      days.data,
      { segment: segment.data, since: r.since },
      (p) => c.executionCtx.waitUntil(p),
    );
    return c.json(value satisfies GrowthMetrics, 200, noStore);
  });
  // E-mails: only the members of the report room, as GET /api/metrics/external-people (not every deco person).
  app.get("/s/:token/external-people", async (c) => {
    const r = await growthCall(c);
    if ("fail" in r) return r.fail;
    if (!(await isMember(c.env.DB, r.shared.book, r.email)))
      return c.json(
        {
          error: r.en
            ? "Only the members of the report room see the external people."
            : "Só quem é membro da sala de relatório vê as pessoas externas.",
          code: "not_member",
        },
        403,
        noStore,
      );
    return c.json(
      (await externalPeople(c.env, r.since)) satisfies ExternalPeople,
      200,
      noStore,
    );
  });
  // The app's HTML as stored, with the sandbox CSP of every room file (src/fileHeaders.ts): an opaque origin, no
  // network, framed only by the page above. No app host bootstrap (shared/appDocument.ts): nothing to talk to.
  app.get("/s/:token/raw", async (c) => {
    const shared = await sharedApp(c.env, c.req.param("token"));
    const obj =
      shared && (await c.env.FILES.get(`${shared.book}/${shared.file}`));
    if (!shared || !obj || obj.httpMetadata?.contentType !== "text/html")
      return c.text("not found", 404, {
        ...PUBLIC_HEADERS,
        "cache-control": "no-store",
      });
    const headers = new Headers(
      fileHeaders("text/html", `${shared.name}.html`),
    );
    for (const [k, v] of Object.entries(PUBLIC_HEADERS)) headers.set(k, v);
    headers.set("cache-control", "private, max-age=60");
    headers.delete("vary");
    return new Response(obj.body, { headers });
  });
}
