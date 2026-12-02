// One `legacy_use` event per kind, person and UTC day: the paths that still accept the old vibebook names
// (shared/legacy.ts). A listener calls every ≤50 s, so the event can never be one row per request:
// - per isolate, a key that was recorded today is skipped without a D1 call;
// - in D1, the insert happens only when no row for the same kind, person, dims and day is there.
// Only low-cardinality dims (kind, v, client). The person is the `user` column, as in every other event.
import { CLI_FALLBACKS, LEGACY_CLI_MIN, LEGACY_CLIENTS, LEGACY_EVENT, OLD_CLI, OLD_EMBED_GLOBAL, OLD_HEADER_PREFIX, OLD_HOST, OLD_NAME, OLD_NPM_PACKAGE, OLD_UI_PREFIX, type LegacyClient, type LegacyKind } from "../shared/legacy";
import type { Env } from "./index";

export type LegacyUse = { kind: LegacyKind; v?: string; client?: LegacyClient };
export type LegacyWho = { user?: string | null; visitor?: string | null };

const seen = new Set<string>();
let seenDay = "";

/** Midnight UTC of `now`, in ms. */
const dayStart = (now: number) => now - (now % 86_400_000);

/** Records `use` for `who` at most once a day. Never throws; a failed insert is only logged. */
export async function recordLegacy(env: Pick<Env, "DB">, use: LegacyUse, who: LegacyWho, now = Date.now()): Promise<void> {
  const id = who.user || who.visitor;
  if (!id) return;
  const day = new Date(dayStart(now)).toISOString().slice(0, 10);
  if (day !== seenDay || seen.size > 20_000) {
    seen.clear();
    seenDay = day;
  }
  const key = `${use.kind}|${use.v ?? ""}|${use.client ?? ""}|${id}`;
  if (seen.has(key)) return;
  seen.add(key);
  // Always in this order: the D1 check compares the JSON text.
  const dims = JSON.stringify({ kind: use.kind, ...(use.v ? { v: use.v } : {}), ...(use.client ? { client: use.client } : {}) });
  try {
    await env.DB.prepare(
      `INSERT INTO events (name, visitor, user, dims, ts) SELECT ?1, ?2, ?3, ?4, ?5
       WHERE NOT EXISTS (SELECT 1 FROM events WHERE name = ?1 AND ts >= ?6 AND ts < ?6 + 86400000 AND coalesce(user, visitor) = ?7 AND dims = ?4)`,
    )
      .bind(LEGACY_EVENT, who.user ? null : (who.visitor ?? null), who.user ?? null, dims, now, dayStart(now), id)
      .run();
  } catch (error) {
    seen.delete(key);
    console.error("legacy track failed", { kind: use.kind, error: String(error) });
  }
}

/** For tests: forget what this isolate recorded. */
export const forgetLegacy = () => seen.clear();

/** `a` < `b` for "x.y.z" versions. */
export const older = (a: string, b: string) => {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
};

/** A header that the CLI sends: `x-deco-chat-<name>` from CLI 1.8.1, `x-vibebook-<name>` before (Gimenes #5948).
 *  Both are read until the old CLIs are gone. */
export const cliHeader = (request: Request, name: string) =>
  request.headers.get(`x-deco-chat-${name}`) ?? request.headers.get(`${OLD_HEADER_PREFIX}${name}`);

/** The headers that only the CLI sends (cliHeader). */
const CLI_HEADERS = ["machine", "context", "usage", "limits", "role"];

/** What one agent MCP request says about the CLI that sent it, or null for a request with no CLI header (a direct
 *  MCP client, claude mcp add, sends none). `oldHeaders`: it sent x-vibebook-* (CLI before 1.8.1). `version`: its
 *  x-deco-chat-cli (from 1.10.1), else null. `said`: the fallbacks in x-deco-chat-legacy. */
export function cliClient(headers: Headers): { oldHeaders: boolean; version: string | null; said: Set<string> } | null {
  const oldHeaders = CLI_HEADERS.some((h) => headers.has(`${OLD_HEADER_PREFIX}${h}`));
  if (!oldHeaders && !CLI_HEADERS.some((h) => headers.has(`x-deco-chat-${h}`))) return null;
  const version = headers.get("x-deco-chat-cli")?.match(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/)?.[0] ?? null;
  const said = new Set((headers.get("x-deco-chat-legacy") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return { oldHeaders, version, said };
}

/** The old names in one agent MCP request from the CLI (src/agent.ts). Only requests with a CLI header count. */
export function legacyFromCli(headers: Headers): LegacyUse[] {
  const cli = cliClient(headers);
  if (!cli) return [];
  const out: LegacyUse[] = [];
  if (cli.oldHeaders) out.push({ kind: "header" });
  if (!cli.version) out.push({ kind: "cli_old", v: cli.oldHeaders ? "pre-1.8.1" : `pre-${LEGACY_CLI_MIN}` });
  else if (older(cli.version, LEGACY_CLI_MIN)) out.push({ kind: "cli_old", v: cli.version.split(".").slice(0, 2).join(".") });
  for (const [flag, kind] of Object.entries(CLI_FALLBACKS)) if (cli.said.has(flag)) out.push({ kind });
  return out;
}

/** A host of the old site. The Worker has no route for it today; this counts it if one is added or proxied. */
export const isOldHost = (host: string) => host === OLD_HOST || host.endsWith(`.${OLD_HOST}`);

/** The admin MCP's old resource URIs (until Nov 2026): a host that kept them from an older tools/list still reads them. */
export const newUiUri = (uri: unknown) => (typeof uri === "string" && uri.startsWith(OLD_UI_PREFIX) ? `ui://deco-chat/${uri.slice(OLD_UI_PREFIX.length)}` : uri);

/** A 403 of an MCP server that refused the identity seal. Servers that check the old header name say "vibebook identity". */
export const refusedIdentity = (text: string) => new RegExp(`(${OLD_NAME}|deco\\.chat) identity`, "i").test(text);

/** The part of the embed bridge (src/embed.ts) that keeps window.vibebook as the old name of window.decoChat: embeds in
 *  old messages call it. Its first read sends one log notification (logger "deco-chat", data "legacy:embed_global"),
 *  so the host can count it (web/features/apps/bridge.ts). It runs inside the bridge, where `s` posts and `api` is the
 *  object. */
export const LEGACY_EMBED_GLOBAL_JS = `let old=0;Object.defineProperty(window,${JSON.stringify(OLD_EMBED_GLOBAL)},{configurable:true,get:()=>{if(!old){old=1;s({method:"notifications/message",params:{level:"info",logger:"deco-chat",data:"legacy:embed_global"}})}return api},set:(v)=>Object.defineProperty(window,${JSON.stringify(OLD_EMBED_GLOBAL)},{value:v,writable:true,configurable:true})});`;

/** The default title of a room made before Nov 2026. A room with it still counts as untitled (src/book.ts), and
 *  "novo vibebook ..." still starts a room (src/start-room.ts). */
export const LEGACY_DEFAULT_TITLE = "Novo vibebook";

// ---- old names that stay readable ----

/** HKDF salts. They must never change: a new salt is a new key, and the sealed rows (freestyle keys, the identity
 *  seal's signing key) would stop opening. Only the name of the constant says that they are old. */
export const LEGACY_IDENTITY_SALT = "vibebook";
export const LEGACY_FREESTYLE_SALT = "vibebook-freestyle";

/** The setup files in a sandbox that was set up before Nov 2026 (src/sandbox.ts reads both names). */
export const LEGACY_SANDBOX_FILES = {
  done: ".vibebook-setup-done",
  log: "vibebook-setup.log",
  env: ".vibebook-env",
  start: ".vibebook-start",
  /** In /tmp. */
  script: "vibebook-setup.sh",
} as const;

/** The old freestyle.sh metadata keys of a sandbox VM. Nothing here reads them; a person can filter by them in
 *  freestyle.sh. */
export const legacySandboxMetadata = (room: string, agent: string) => ({ vibebook_room: room, vibebook_agent: agent });

/** The CLI that a Studio sandbox installs (src/studioSandbox.ts): the old npm package, which publish-cli.yml publishes
 *  with the same build, and its old command. */
export const LEGACY_STUDIO_PACKAGE = OLD_NPM_PACKAGE;
export const LEGACY_STUDIO_COMMAND = OLD_CLI;

/** The OAuth client name of a sandbox's CLI login. Grants made before Nov 2026 have the old one. */
export const SANDBOX_CLIENT = "deco-chat sandbox";
export const SANDBOX_CLIENTS = [SANDBOX_CLIENT, "vibebook sandbox"] as const;

/** The client name in the person-wide agent id (`c_<email>|<client>`, src/agent.ts). A new login of the CLI or of a
 *  sandbox registers the new client name; the id keeps the old one, so the agent and its read cursor stay the same. */
const OLD_CLIENT_NAMES: Record<string, string> = { "deco-chat CLI": "vibebook CLI", [SANDBOX_CLIENT]: "vibebook sandbox" };
export const agentIdClient = (client: string) => OLD_CLIENT_NAMES[client] ?? client;

/** The coarse client of a request, for the deprecated routes (never the raw User-Agent):
 *  - `cli`: a CLI header (x-deco-chat-cli, x-deco-chat-machine, x-vibebook-*), or a Bun, Node or Deno User-Agent;
 *  - `android`: OkHttp's default User-Agent (`okhttp/5.x`): decocms/chat-android sets none of its own;
 *  - `ios`: URLSession's default (`<app>/<build> CFNetwork/x Darwin/y`): decocms/chat-ios sets none of its own;
 *  - `web`: a browser (`Mozilla/5.0 ...`), also a phone's browser or the installed PWA;
 *  - `desktop`: no User-Agent at all: decocms/chat-desktop's sockets (tungstenite) send none;
 *  - `other`: anything else.
 *  A client can say what it is with `x-deco-chat-client` (one of LEGACY_CLIENTS); it wins over the User-Agent. */
export function legacyClient(headers: Headers): LegacyClient {
  const said = headers.get("x-deco-chat-client")?.trim().toLowerCase();
  if (said && (LEGACY_CLIENTS as readonly string[]).includes(said)) return said as LegacyClient;
  if (headers.has("x-deco-chat-cli") || cliClient(headers)) return "cli";
  const ua = headers.get("user-agent")?.trim() ?? "";
  if (!ua) return "desktop";
  if (/^okhttp\//i.test(ua)) return "android";
  if (/^Mozilla\//.test(ua)) return "web";
  if (/\bCFNetwork\/|\bDarwin\//.test(ua)) return "ios";
  if (/^(Bun|node|Deno|undici)\b/i.test(ua)) return "cli";
  return "other";
}

/** The deprecated routes (docs/content-rpc.md, "The old routes"): who opened one, at most once a day per person,
 *  route, v and client. v: the route's variant (`room`, `call` or `peek` on /ws/:id, none on /ws-me), or for a CLI
 *  its version (`cli <major.minor>`, or `cli old`). client: legacyClient. The person is a hash (visitor), not the
 *  email. Never throws. */
export async function recordOldRoute(env: Pick<Env, "DB" | "SESSION_SECRET">, kind: "route_ws_room" | "route_ws_me", request: Request, email: string, variant?: "room" | "call" | "peek") {
  // The CLI's major.minor only (the header is the caller's: a full version would make a row per forged value).
  const cli = request.headers.get("x-deco-chat-cli")?.match(/^(\d{1,2})\.(\d{1,3})\.\d{1,4}$/);
  const client = legacyClient(request.headers);
  // A CLI without a version header (an old one, or one known only by its runtime's User-Agent) is `cli old`.
  const v = cli ? `cli ${cli[1]}.${cli[2]}` : client === "cli" ? "cli old" : variant;
  if (!env.SESSION_SECRET) return;
  // Keyed with the Worker's secret: the hash of a known address can't be computed outside.
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SESSION_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`old-route:${email.toLowerCase()}`));
  const visitor = [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await recordLegacy(env, { kind, v, client }, { visitor });
}
