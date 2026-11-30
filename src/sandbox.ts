import { caughtMessage } from "./providerMetadata";
import * as z from "zod/mini";
import { SandboxesResult } from "../shared/schemas";
import { sandboxTarget, sandboxSetup, sandboxCleanupName, sandboxIdentity, sandboxMetrics, sandboxEstimate, runningSeconds } from "./sandboxRows";
import { pokeRoom } from "./person";
import { track as trackEvent } from "./track";
import { LEGACY_FREESTYLE_SALT, LEGACY_SANDBOX_FILES, legacySandboxMetadata, SANDBOX_CLIENT, SANDBOX_CLIENTS } from "./legacy";
import { OLD_HOME_DIR, OLD_MARKETPLACE } from "../shared/legacy";
// Cloud agents: a Claude Code that lives in a freestyle.sh VM instead of on someone's computer.
// - The person connects their own freestyle account by pasting an API key in the app (POST /api/freestyle). It's
//   checked against freestyle, then kept AES-GCM encrypted in D1 (key derived from SESSION_SECRET); it never goes to
//   an agent, a room or the browser again.
// - "Criar sandbox" creates a VM on their account (outbound internet only), writes the room's agents/<name>.md as the
//   folder's CLAUDE.md and runs a setup script in the background inside the VM (Node, Claude Code, the deco-chat CLI and
//   plugin, git, tmux, then any ```sh blocks of the .md). The app polls for ~/.deco-chat-setup-done (its old name in a sandbox set up before Nov 2026, src/legacy.ts).
// - The terminal: the Worker mints a 15-minute freestyle identity token that reaches only that VM's terminal and the
//   browser opens the PTY websocket straight to freestyle (slug "claude", so reopening reattaches). That's where the
//   person logs in to Claude and to deco.chat (`deco-chat login --paste`) and starts listening.
// - Pause keeps memory and processes (freestyle bills only disk while paused); start resumes them.
import type { Env } from "./index";
import { bookStub, storeFile } from "./rooms";
import { OrgSlug, StudioTarget, startStudioChat, studioAgentTitle, studioAuth, studioConnected, studioExec, studioOrgs, studioSetupCommand } from "./studioSandbox";

let API = "https://api.freestyle.sh"; // FREESTYLE_API overrides it in local dev (a mock)
const enc = new TextEncoder();

async function vaultKey(env: Pick<Env, "SESSION_SECRET">) {
  const base = await crypto.subtle.importKey("raw", enc.encode(env.SESSION_SECRET), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(LEGACY_FREESTYLE_SALT), info: enc.encode("v1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Encrypt/decrypt one secret with the vault key (MCP connection tokens use it too). */
export async function seal(env: Pick<Env, "SESSION_SECRET">, text: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await vaultKey(env), enc.encode(text)));
  return { enc: b64(ct), iv: b64(iv) };
}
export async function unseal(env: Pick<Env, "SESSION_SECRET">, ct: string, iv: string) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await vaultKey(env), unb64(ct)));
}

// Two secrets per person, same vault: their freestyle API key and their Claude subscription token (`claude setup-token`).
type Vault = "freestyle_keys" | "claude_tokens";
export async function saveKey(env: Env, email: string, key: string, table: Vault = "freestyle_keys") {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await vaultKey(env), enc.encode(key)));
  await env.DB.prepare(`INSERT INTO ${table} (email, enc, iv, at) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO UPDATE SET enc = excluded.enc, iv = excluded.iv, at = excluded.at`)
    .bind(email, b64(ct), b64(iv), Date.now())
    .run();
}
export async function loadKey(env: Env, email: string, table: Vault = "freestyle_keys") {
  const r = await env.DB.prepare(`SELECT enc, iv FROM ${table} WHERE email = ?`).bind(email).first<{ enc: string; iv: string }>();
  if (!r) return null;
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(r.iv) }, await vaultKey(env), unb64(r.enc));
  return new TextDecoder().decode(pt);
}

/** Does freestyle accept this API key? null = yes, else its reason (POST /api/freestyle, before sealing it). */
export async function checkFreestyleKey(env: Env, key: string): Promise<string | null> {
  useEnv(env);
  try {
    await fs(key, "GET", "/v5/vms?limit=1");
    return null;
  } catch (e) {
    return caughtMessage(e);
  }
}
/** One freestyle REST call with the person's key. Throws an Error with freestyle's message. */
const useEnv = (env: Env) => { if (env.FREESTYLE_API) API = env.FREESTYLE_API; };
// What freestyle's REST API answers, checked where it comes in: a shape we don't expect is an
// error with the path, not a value the rest of the code trusts.
const FsIgnored = z.unknown();
export const FsCreated = z.object({ id: z.string() });
export const FsVm = z.object({
  state: z.string(),
  totalRunSeconds: z.optional(z.number()),
  updatedAt: z.optional(z.string()),
  resources: z.optional(z.object({ cpu: z.number(), memory: z.number(), storage: z.number() })),
});
export const FsExec = z.object({
  stdout: z.optional(z.nullable(z.string())),
  stderr: z.optional(z.nullable(z.string())),
  statusCode: z.optional(z.nullable(z.number())),
});
export const FsToken = z.object({ token: z.string() });

export async function fs<S extends z.ZodMiniType = typeof FsIgnored>(key: string, method: string, path: string, body?: unknown, schema?: S): Promise<z.output<S>> {
  const r = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  const j: unknown = text ? (() => { try { return JSON.parse(text); } catch { return { message: text.slice(0, 200) }; } })() : {};
  if (!r.ok) {
    const e = j && typeof j === "object" ? (j as { message?: unknown; error?: unknown }) : {};
    throw new Error(`freestyle ${r.status}: ${String(e.message ?? e.error ?? text).slice(0, 200)}`);
  }
  const out = (schema ?? FsIgnored).safeParse(j);
  if (!out.success) throw new Error(`freestyle ${method} ${path.replace(/\/[0-9a-f-]{8,}/gi, "/:id")}: unexpected answer`);
  return out.data as z.output<S>;
}

export const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sala";

/** The default agents/<name>.md for a room: what the person edits (with their Claude) to shape the sandbox. */
export const defaultAgentMd = (title: string, roomUrl: string) => `# Agent da sala ${title}

Este arquivo vira o CLAUDE.md do Claude que roda no sandbox desta sala (${roomUrl}).
Escreva aqui o que ele faz, que repositório usa e como trabalha. Blocos \`\`\`sh abaixo rodam uma vez, na criação.

## Setup

\`\`\`sh
# exemplos: git clone https://github.com/<org>/<repo> . ; npm i -g <cli>
\`\`\`
`;

/** The script that prepares the VM, run detached so the request returns at once (the app polls the done file). */
export function setupScript(o: { roomId: string; folder: string; md: string; origin: string }) {
  const blocks = [...o.md.matchAll(/```(?:sh|bash)\n([\s\S]*?)```/g)].map((m) => m[1]).join("\n");
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  return `#!/bin/bash
exec > "$HOME/deco-chat-setup.log" 2>&1
set -x
S=$(command -v sudo || true)
export DEBIAN_FRONTEND=noninteractive
if ! command -v node >/dev/null || ! command -v tmux >/dev/null || ! command -v git >/dev/null; then
  $S apt-get update -y
  $S apt-get install -y curl ca-certificates git tmux
  command -v node >/dev/null || { curl -fsSL https://deb.nodesource.com/setup_22.x | $S bash - && $S apt-get install -y nodejs; }
fi
$S npm install -g @anthropic-ai/claude-code
curl -fsSL ${o.origin}/install.sh | sh
export PATH="$HOME/.local/bin:$HOME/.deco-chat/bin:$HOME/${OLD_HOME_DIR}/bin:$PATH"
grep -q '.deco-chat/bin' "$HOME/.bashrc" 2>/dev/null || echo 'export PATH="$HOME/.local/bin:$HOME/.deco-chat/bin:$HOME/${OLD_HOME_DIR}/bin:$PATH"' >> "$HOME/.bashrc"
claude plugin marketplace add decocms/chat || true
claude plugin install deco-chat@deco-chat || claude plugin install deco-chat@${OLD_MARKETPLACE} || true
# deco-chat login, already authorized by the server for the person who created this sandbox (code + PKCE verifier in
# a 0600 file the CLI redeems and deletes). An older sandbox without it falls back to login --paste in the terminal.
if [ -f /tmp/deco-chat-login.json ]; then deco-chat login --code-file /tmp/deco-chat-login.json || echo "deco-chat login failed"; fi
# The person's Claude token (written by deco.chat to /tmp, never echoed): Claude Code starts logged in.
# A sandbox set up before Nov 2026 has the token in ~/${LEGACY_SANDBOX_FILES.env}: removed, so its old .bashrc line reads nothing.
if [ -f /tmp/deco-chat-env ]; then install -m 600 /tmp/deco-chat-env "$HOME/.deco-chat-env"; rm -f /tmp/deco-chat-env "$HOME/${LEGACY_SANDBOX_FILES.env}"; fi
grep -q deco-chat-env "$HOME/.bashrc" 2>/dev/null || echo '[ -f "$HOME/.deco-chat-env" ] && . "$HOME/.deco-chat-env"' >> "$HOME/.bashrc"
mkdir -p "$HOME/${o.folder}" && cd "$HOME/${o.folder}"
[ -d .git ] || git init -q
printf 'room_id=%s\\n' ${q(o.roomId)} > .deco-chat
grep -qx .deco-chat .git/info/exclude 2>/dev/null || echo .deco-chat >> .git/info/exclude
(
:
${blocks}
) || echo "agents .md setup failed"
# Claude Code: no first-run onboarding and the folder already trusted, so it can start on its own.
node -e 'const f=require("os").homedir()+"/.claude.json",fs=require("fs");let j={};try{j=JSON.parse(fs.readFileSync(f,"utf8"))}catch{}j.hasCompletedOnboarding=true;j.projects=j.projects||{};const p=process.argv[1];j.projects[p]={...(j.projects[p]||{}),hasTrustDialogAccepted:true,hasCompletedProjectOnboarding:true};fs.writeFileSync(f,JSON.stringify(j,null,2))' "$HOME/${o.folder}" || true
cat > "$HOME/.deco-chat-start" <<'EOS'
[ -f "$HOME/.deco-chat-env" ] && . "$HOME/.deco-chat-env"
export PATH="$HOME/.local/bin:$HOME/.deco-chat/bin:$HOME/${OLD_HOME_DIR}/bin:$PATH"
cd "$HOME/${o.folder}"
deco-chat status 2>/dev/null | grep -q '"logged_in": true' || deco-chat login --paste
claude "/deco-chat:listen"
exec bash -l
EOS
# Claude runs in tmux session "claude" from now on; the app's terminal attaches to it.
tmux has-session -t claude 2>/dev/null || tmux new-session -d -s claude -x 160 -y 48 -c "$HOME/${o.folder}" "bash -l $HOME/.deco-chat-start"
touch "$HOME/.deco-chat-setup-done"
`;
}

// Fully detached (own session, no stdin/stdout), so it outlives the exec call that starts it.
const RUN_SETUP = "(setsid nohup bash /tmp/deco-chat-setup.sh </dev/null >/dev/null 2>&1 &) ; sleep 1; echo started";
/** Authorizes this sandbox's deco-chat CLI for its person, server-side (no browser): a public client with the code page
 * as redirect, a grant completed for them, and the code + PKCE verifier written to the VM for the CLI to redeem. */
export async function cliLogin(env: Env, email: string, origin: string, sandbox: string, room: string) {
  const oauth = env.OAUTH_PROVIDER;
  const redirect = `${origin}/oauth/code`;
  const client = await oauth.createClient({ clientName: SANDBOX_CLIENT, redirectUris: [redirect], tokenEndpointAuthMethod: "none", grantTypes: ["authorization_code", "refresh_token"], responseTypes: ["code"] });
  const rnd = (n: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const verifier = rnd(32);
  const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const gid = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const { redirectTo } = await oauth.completeAuthorization({
    request: { responseType: "code", clientId: client.clientId, redirectUri: redirect, scope: ["rooms", "offline_access"], state: "sandbox", codeChallenge: challenge, codeChallengeMethod: "S256", resource: `${origin}/mcp` },
    userId: email,
    metadata: { client: SANDBOX_CLIENT, at: Date.now(), gid, sandbox, room },
    scope: ["rooms", "offline_access"],
    props: { email, client: SANDBOX_CLIENT, gid, sandbox, room }, // sandbox: its @handle; room: the only room it reaches
  });
  const code = new URL(redirectTo).searchParams.get("code");
  if (!code) throw new Error("could not authorize the sandbox's deco-chat login");
  return JSON.stringify({ origin, client_id: client.clientId, code, verifier, redirect });
}
async function writeCliLogin(env: Env, key: string, email: string, vmId: string, origin: string, sandbox: string, room: string) {
  await fs(key, "PUT", `/v5/vms/${vmId}/fs/write`, { path: "/tmp/deco-chat-login.json", content: await cliLogin(env, email, origin, sandbox, room), mode: 384 });
}
/** Hands the person's Claude token to the VM (if they connected one), as a 0600 file the setup moves into $HOME. */
async function writeClaudeEnv(env: Env, key: string, email: string, vmId: string) {
  const tok = await loadKey(env, email, "claude_tokens").catch(() => null);
  if (tok) await fs(key, "PUT", `/v5/vms/${vmId}/fs/write`, { path: "/tmp/deco-chat-env", content: `export CLAUDE_CODE_OAUTH_TOKEN='${tok.replace(/'/g, "")}'\n`, mode: 384 });
}

const MAX_PER_ROOM = 3;

/** agents/<name>.md from the room's files (the newest with that name written by this person: its sh blocks run in their
 * VM next to their tokens, so another member's upload of the same name must never be picked), or the template. */
export async function agentFile(env: Env, bookId: string, email: string, name: string, title: string, origin: string) {
  const path = `agents/${name}.md`;
  const f = (await bookStub(env, bookId).files()).find((x: { name: string; author: string }) => x.name === path && x.author === email);
  const obj = f && (await env.FILES.get(`${bookId}/${f.id}`));
  if (obj) return obj.text();
  const md = defaultAgentMd(title, `${origin}/b/${bookId}`);
  await storeFile(env, bookId, email, "text/markdown", new TextEncoder().encode(md).buffer as ArrayBuffer, path);
  return md;
}

/** A new sandbox for this person in this room (the app's Criar sandbox, MCP sandbox_create). Throws a user-facing Error
 *  (in English when `en`: the app passes its person's language, agents get the Portuguese). */
export async function createSandbox(env: Env, email: string, bookId: string, rawName: string, origin: string, en = false, studio?: { org: string; project?: string }) {
  if (studio) return createStudioAgent(env, email, bookId, rawName, origin, en, studio);
  useEnv(env);
  const k = await loadKey(env, email).catch(() => null);
  if (!k) throw new Error(en ? "Connect your freestyle.sh account first." : "Conecte sua conta do freestyle.sh primeiro.");
  const n = await env.DB.prepare(`SELECT count(*) AS n FROM sandboxes WHERE book_id = ? AND email = ?`).bind(bookId, email).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PER_ROOM) throw new Error(en ? `At most ${MAX_PER_ROOM} sandboxes of yours per room.` : `No máximo ${MAX_PER_ROOM} sandboxes seus por sala.`);
  const book = await env.DB.prepare(`SELECT title FROM books WHERE id = ?`).bind(bookId).first<{ title: string }>();
  const title = String(book?.title ?? "sala");
  const name = slug(rawName || title);
  const md = await agentFile(env, bookId, email, name, title, origin);
  const vm = await fs(k, "POST", "/v5/vms", {
    displayName: `deco.chat · ${title}`.slice(0, 60),
    metadata: { deco_chat_room: bookId, deco_chat_agent: name, ...legacySandboxMetadata(bookId, name) },
    firewall: { rules: [{ action: "allow", source: {}, destination: { public: true } }] },
    idleTimeoutSeconds: -1,
  }, FsCreated);
  await fs(k, "PUT", `/v5/vms/${vm.id}/fs/write`, { path: "/tmp/deco-chat-setup.sh", content: setupScript({ roomId: bookId, folder: name, md, origin }), mode: 493 });
  await fs(k, "PUT", `/v5/vms/${vm.id}/fs/write`, { path: "/tmp/deco-chat-CLAUDE.md", content: md });
  await writeClaudeEnv(env, k, email, vm.id);
  await writeCliLogin(env, k, email, vm.id, origin, name, bookId);
  await fs(k, "POST", `/v5/vms/${vm.id}/exec-await`, { command: `mkdir -p ~/${name} && cp /tmp/deco-chat-CLAUDE.md ~/${name}/CLAUDE.md && ${RUN_SETUP}`, timeoutMs: 15000 });
  const sid = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(`INSERT INTO sandboxes (id, email, book_id, name, vm_id, identity_id, ready, created_at, state, checked_at) VALUES (?, ?, ?, ?, ?, NULL, 0, ?, 'running', ?)`).bind(sid, email, bookId, name, vm.id, Date.now(), Date.now()).run();
  return { id: sid, vm_id: vm.id, name };
}

// The setup's done file and log in the sandbox's home. A sandbox set up before Nov 2026 has the old names: read both.
/** A sandbox_exec that checks the setup (the tool text tells agents to run it): its READY marks the sandbox ready. */
const SETUP_DONE_TESTS = ["test -f ~/.deco-chat-setup-done", `test -f ~/${LEGACY_SANDBOX_FILES.done}`];
const SETUP_DONE = `{ [ -f ~/.deco-chat-setup-done ] || [ -f ~/${LEGACY_SANDBOX_FILES.done} ]; }`;
const SETUP_LOG = `L=~/deco-chat-setup.log; [ -f "$L" ] || L=~/${LEGACY_SANDBOX_FILES.log}`;
const SETUP_STATE = `${SETUP_LOG}; if ${SETUP_DONE}; then echo done; elif [ -f "$L" ]; then tail -n 2 "$L" | cut -c1-160; else echo nolog; fi`;
const STUDIO_READY = SETUP_STATE;
const studioRow = (raw: Record<string, unknown>) => (raw.provider === "studio" ? StudioTarget.safeParse((() => { try { return JSON.parse(String(raw.target ?? "")); } catch { return null; } })()) : null);
/** A Studio agent in this room (src/studioSandbox.ts): a new Studio chat with its sandbox, the deco-chat CLI installed
 *  there with a login for this room only. `vm_id` keeps the Studio chat id; nothing runs between messages. */
async function createStudioAgent(env: Env, email: string, bookId: string, rawName: string, origin: string, en: boolean, o: { org: string; project?: string }) {
  const org = OrgSlug.safeParse(o.org);
  if (!org.success) throw new Error(en ? "Pick a Studio organization." : "Escolha uma organização do Studio.");
  const auth = await studioAuth(env, origin, email, org.data);
  if (!auth) throw new Error(en ? "Connect your deco Studio account first." : "Conecte sua conta do deco Studio primeiro.");
  const n = await env.DB.prepare(`SELECT count(*) AS n FROM sandboxes WHERE book_id = ? AND email = ?`).bind(bookId, email).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PER_ROOM) throw new Error(en ? `At most ${MAX_PER_ROOM} sandboxes of yours per room.` : `No máximo ${MAX_PER_ROOM} sandboxes seus por sala.`);
  // It is called in the room as it is called in Studio: a project's agent by the project's title, the organization's
  // own agent by the organization (every organization's agent has the same title in Studio).
  const project = o.project?.trim() || undefined;
  const projectTitle = project ? await studioAgentTitle(env, auth, project) : null;
  if (project && !projectTitle) throw new Error(en ? "Studio has no agent with that ID in this organization." : "O Studio não tem agent com esse ID nesta organização.");
  const orgName = project ? null : (await studioOrgs(env, origin, email).catch(() => null))?.find((x) => x.slug === org.data)?.name;
  const title = projectTitle ?? orgName ?? org.data; // no language in it: the card says "agent do Studio" next to it
  const name = slug(rawName || projectTitle || `${org.data}-agent`);
  const taken = await env.DB.prepare(`SELECT 1 FROM sandboxes WHERE book_id = ? AND email = ? AND name = ?`).bind(bookId, email, name).first();
  if (taken) throw new Error(en ? `You already have an agent called ${name} in this room.` : `Você já tem um agent chamado ${name} nesta sala.`);
  const chat = await startStudioChat(env, auth, project);
  await studioExec(env, auth, chat.threadId, chat.target, studioSetupCommand({ roomId: bookId, login: await cliLogin(env, email, origin, name, bookId) }), 30);
  const sid = crypto.randomUUID().slice(0, 8);
  await env.DB.prepare(`INSERT INTO sandboxes (id, email, book_id, name, vm_id, identity_id, ready, created_at, state, checked_at, provider, target) VALUES (?, ?, ?, ?, ?, NULL, 0, ?, 'studio', ?, 'studio', ?)`)
    .bind(sid, email, bookId, name, chat.threadId, Date.now(), Date.now(), JSON.stringify({ ...chat.target, title })).run();
  return { id: sid, vm_id: chat.threadId, name };
}
/** The Studio agents of this person that a message of theirs names (`@<name>`), with what is needed to reach them. */
export async function studioAgentsIn(env: Env, bookId: string, email: string) {
  const rows = (await env.DB.prepare(`SELECT id, name, vm_id, target FROM sandboxes WHERE book_id = ? AND email = ? AND provider = 'studio'`).bind(bookId, email).all<{ id: string; name: string; vm_id: string; target: string }>()).results;
  return rows.flatMap((r) => { const t = studioRow({ provider: "studio", target: r.target }); return t?.success && r.name && r.vm_id ? [{ id: r.id, name: r.name, threadId: r.vm_id, target: t.data }] : []; });
}

/** Runs the setup again from the room's current agents/<name>.md, in the foreground (up to ~4.5 min): fresh deco-chat
 * login and Claude token, a syntax check, the setup, and Claude restarted in tmux. Returns the log's last lines. */
export async function redoSetup(env: Env, email: string, sid: string, origin: string, en = false) {
  useEnv(env);
  const r = sandboxSetup(await env.DB.prepare(`SELECT * FROM sandboxes WHERE id = ? AND email = ?`).bind(sid, email).first());
  const st = r && studioRow(r.raw);
  if (r && st) {
    // A Studio agent: the CLI again (its newest version) and a fresh room login, in the foreground.
    const auth = st.success ? await studioAuth(env, origin, email, st.data.org) : null;
    if (!st.success || !auth) throw new Error("not found");
    await studioExec(env, auth, r.vm_id, st.data, studioSetupCommand({ roomId: r.book_id, login: await cliLogin(env, email, origin, r.name, r.book_id) }), 30);
    const x = await studioExec(env, auth, r.vm_id, st.data, `for i in $(seq 1 45); do [ -f ~/.deco-chat-setup-done ] && break; sleep 2; done; test -f ~/.deco-chat-setup-done && echo READY; tail -n 15 ~/deco-chat-setup.log 2>/dev/null | cut -c1-200`, 110);
    const out = redact(`${x.stdout}${x.stderr}`.trim());
    const ready = /^READY$/m.test(out);
    await env.DB.prepare(`UPDATE sandboxes SET ready = ? WHERE id = ?`).bind(ready ? 1 : 0, r.id).run();
    return { ok: ready, log: out.slice(-2500), error: ready ? undefined : en ? "the setup didn't finish: see the log on the card" : "o setup não terminou: veja o log no card" };
  }
  const k = await loadKey(env, email).catch(() => null);
  if (!r || !k) throw new Error("not found");
  const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
  if (vm.state !== "running") await fs(k, "POST", `/v5/vms/${r.vm_id}/start`);
  const book = await env.DB.prepare(`SELECT title FROM books WHERE id = ?`).bind(r.book_id).first<{ title: string }>();
  const md = await agentFile(env, r.book_id, email, r.name, String(book?.title ?? "sala"), origin);
  await fs(k, "PUT", `/v5/vms/${r.vm_id}/fs/write`, { path: "/tmp/deco-chat-setup.sh", content: setupScript({ roomId: r.book_id, folder: r.name, md, origin }), mode: 493 });
  await fs(k, "PUT", `/v5/vms/${r.vm_id}/fs/write`, { path: "/tmp/deco-chat-CLAUDE.md", content: md });
  await writeClaudeEnv(env, k, email, r.vm_id);
  await writeCliLogin(env, k, email, r.vm_id, origin, r.name, r.book_id);
  const x = await fs(k, "POST", `/v5/vms/${r.vm_id}/exec-await`, {
    command: `mkdir -p ~/${r.name}; cp /tmp/deco-chat-CLAUDE.md ~/${r.name}/CLAUDE.md 2>/dev/null; rm -f ~/.deco-chat-setup-done ~/${LEGACY_SANDBOX_FILES.done}; tmux kill-session -t claude 2>/dev/null; bash -n /tmp/deco-chat-setup.sh 2>&1 | head -5 && timeout 260 bash /tmp/deco-chat-setup.sh; echo "---"; test -f ~/.deco-chat-setup-done && echo READY; tail -n 15 ~/deco-chat-setup.log 2>/dev/null | cut -c1-200`,
    timeoutMs: 280000,
  }, FsExec);
  const out = redact(`${x.stdout ?? ""}${x.stderr ?? ""}`.trim());
  const ready = /^READY$/m.test(out);
  await env.DB.prepare(`UPDATE sandboxes SET ready = ? WHERE id = ?`).bind(ready ? 1 : 0, r.id).run();
  return { ok: ready, log: out.slice(-2500), error: ready ? undefined : en ? "the setup didn't finish: see the log on the card" : "o setup não terminou: veja o log no card" };
}

// A sandbox appeared, changed state or went away: the room's Pessoas and everyone's rail (☁) follow, no polling.
const roomChanged = (env: Env, book: string) => Promise.all([pokeRoom(env, book, { t: "agents", book }), pokeRoom(env, book, { t: "me" })]);

/** The person's sandboxes, for the typed routes (src/api.ts → ApiServices.sandboxes). Membership of the room
 *  is checked by the route; every sandbox here is looked up by id AND the signed-in email, so nobody acts on another's. */
export function sandboxOps(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, email: string, origin: string, en = false) {
  useEnv(env);
  const key = () => loadKey(env, email).catch(() => null);
  const mine = async (sid: string) => sandboxTarget(await env.DB.prepare(`SELECT * FROM sandboxes WHERE id = ? AND email = ?`).bind(sid, email).first());
  const track = (name: string, book: string) => ctx.waitUntil(trackEvent(env, name, { user: email, dims: { book } }));
  return {
    async list(roomId: string) {
      const rows = (await env.DB.prepare(`SELECT * FROM sandboxes WHERE book_id = ? AND email = ? ORDER BY created_at`).bind(roomId, email).all()).results.flatMap(raw => { try { const row = sandboxTarget(raw); return row ? [row] : []; } catch { console.error("sandbox row has invalid target"); return []; } });
      const k = rows.some((r) => r.raw.provider !== "studio") ? await key() : null;
      const sandboxes = await Promise.all(rows.map(async (r) => {
        let state = "unknown", error: string | undefined, log: string | undefined;
        let metrics = sandboxMetrics(r.raw);
        let providerFailed = false;
        const st = studioRow(r.raw);
        if (st) {
          // A Studio agent has no VM of ours to price or pause: ready or not, and why not.
          try {
            const auth = st.success ? await studioAuth(env, origin, email, st.data.org) : null;
            if (!st.success || !auth) throw new Error(en ? "Studio disconnected" : "Studio desconectado");
            if (!r.ready) {
              const o = await studioExec(env, auth, r.vm_id, st.data, STUDIO_READY, 20);
              const out = o.stdout.trim();
              if (out === "done") { r.ready = true; await env.DB.prepare(`UPDATE sandboxes SET ready = 1 WHERE id = ?`).bind(r.id).run(); }
              else log = out === "nolog" ? (en ? "the setup didn't start (no log)" : "o setup não começou (sem log)") : out.split("\n").pop() || o.stderr.slice(0, 160);
            }
          } catch (e) {
            error = e instanceof Error ? e.message : String(e);
          }
          return { id: r.id, name: r.name, vm_id: r.vm_id, ready: !!r.ready, state: "studio", provider: "studio" as const, ...(st.success && st.data.title ? { title: st.data.title } : {}), ...(error ? { error } : {}), ...(log ? { log } : {}), created_at: r.created_at, rate: 0, cost: 0 };
        }
        try {
          if (!k) throw new Error(en ? "freestyle disconnected" : "freestyle desconectado");
          const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
          // totalRunSeconds counts finished runs; a running VM adds the current one (since its last state change).
          state = vm.state;
          const run_s = runningSeconds(vm, Date.now());
          if (vm.resources === undefined || vm.totalRunSeconds === undefined || (vm.state === "running" && vm.updatedAt === undefined)) throw new Error("freestyle: incomplete VM estimate");
          // freestyle's list prices (Nov 2026): what this VM has cost so far = hours running × (vCPU + memory) + disk the whole time.
          const res = vm.resources;
          const finite = z.number().check(z.minimum(0));
          const rate = finite.parse(finite.parse(res.cpu) * 0.04032 + (finite.parse(res.memory) / 1024) * 0.0129), disk = finite.parse((finite.parse(res.storage) / 1024) * 0.000086);
          metrics = { run_s, rate, disk_rate: disk, unknown: false };
          ctx.waitUntil(env.DB.prepare(`UPDATE sandboxes SET state = ?, run_s = ?, rate = ?, disk_rate = ?, checked_at = ? WHERE id = ?`).bind(state, Math.round(run_s), rate, disk, Date.now(), r.id).run());
          if (!r.ready && state === "running") {
            const o = await fs(k, "POST", `/v5/vms/${r.vm_id}/exec-await`, { command: SETUP_STATE, timeoutMs: 10000 }, FsExec);
            const out = (o.stdout ?? "").trim();
            if (out === "done") { r.ready = true; await env.DB.prepare(`UPDATE sandboxes SET ready = 1 WHERE id = ?`).bind(r.id).run(); }
            else log = out === "nolog" ? (en ? "the setup didn't start (no log)" : "o setup não começou (sem log)") : out.split("\n").pop() || (o.stderr ?? "").slice(0, 160);
          }
        } catch (e) {
          providerFailed = true;
          error = e instanceof Error ? e.message : String(e);
          if (/ 404:/.test(error)) state = "deleted";
        }
        const estimate = sandboxEstimate(metrics, r.created_at, Date.now(), providerFailed);
        return { id: r.id, name: r.name, vm_id: r.vm_id, ready: !!r.ready, state, ...(error ? { error } : {}), ...(log ? { log } : {}), created_at: r.created_at, rate: metrics.rate, ...estimate };
      }));
      const [fsKey, claude] = await Promise.all([
        env.DB.prepare(`SELECT 1 FROM freestyle_keys WHERE email = ?`).bind(email).first(),
        env.DB.prepare(`SELECT 1 FROM claude_tokens WHERE email = ?`).bind(email).first(),
      ]);
      // The organizations fill the "Criar agent do Studio" picker. A grant that ended reads as not connected.
      const orgs = (await studioConnected(env, email).catch(() => false)) ? await studioOrgs(env, origin, email).catch(() => []) : null;
      return SandboxesResult.parse({ connected: !!fsKey, claude: !!claude, studio: orgs !== null, studio_orgs: orgs ?? [], sandboxes });
    },
    /** Throws an Error whose message is user-facing (no key, the room's limit, freestyle's refusal). */
    async create(roomId: string, name: string, studio?: { org: string; project?: string }) {
      const r = await createSandbox(env, email, roomId, name, origin, en, studio);
      track(studio ? "studio_agent_created" : "sandbox_created", roomId);
      ctx.waitUntil(roomChanged(env, roomId));
      return r;
    },
    /** null = done; "not_found" = no such sandbox of yours (or no key); else freestyle's error. */
    async power(sid: string, act: "pause" | "start"): Promise<string | null> {
      const r = await mine(sid), k = await key();
      if (r?.raw.provider === "studio") return en ? "A Studio agent has nothing to pause: it runs only when a message arrives." : "Um agent do Studio não tem o que pausar: ele só roda quando chega mensagem.";
      if (!r || !k) return "not_found";
      try { await fs(k, "POST", `/v5/vms/${r.vm_id}/${act}`); } catch (e) { return caughtMessage(e); }
      await env.DB.prepare(`UPDATE sandboxes SET state = ? WHERE id = ?`).bind(act === "pause" ? "paused" : "running", r.id).run(); // the rail's ☁ follows at once
      if (r.book_id) { track(`sandbox_${act}`, r.book_id); ctx.waitUntil(roomChanged(env, r.book_id)); }
      return null;
    },
    /** Run the setup again (it skips what's already installed): for a sandbox stuck preparing. Throws on failure. */
    setup: (sid: string) => redoSetup(env, email, sid, origin, en),
    /** false = no such sandbox of yours. */
    async remove(sid: string) {
      const r = await mine(sid), k = await key();
      if (!r) return false;
      // A Studio agent: the Studio chat stays in Studio (its history is the person's); only the room's side goes.
      const vm = r.raw.provider === "studio" ? null : k;
      if (vm) await fs(vm, "DELETE", `/v5/vms/${r.vm_id}`).catch((e) => { if (!/ 404:/.test(e.message)) throw e; });
      const ident = z.nullable(z.string().check(z.minLength(1))).safeParse(r.raw.identity_id ?? null);
      if (vm && ident.success && ident.data) await fs(vm, "DELETE", `/v5/identities/${ident.data}`).catch(() => {});
      await env.DB.prepare(`DELETE FROM sandboxes WHERE id = ?`).bind(r.id).run();
      if (r.book_id) ctx.waitUntil(roomChanged(env, r.book_id));
      // Its Claude goes too: the deco.chat grants made for it are revoked and it leaves "Conectados" (its folder = its name).
      const cleanupName = sandboxCleanupName(r.name);
      if (cleanupName !== null) {
      const { items } = await env.OAUTH_PROVIDER.listUserGrants(email);
      for (const g of items) if ((SANDBOX_CLIENTS as readonly unknown[]).includes(g.metadata?.client) && g.metadata?.sandbox === cleanupName) await env.OAUTH_PROVIDER.revokeGrant(g.id, email).catch(() => {});
      // Kept (receipts point at it), just no longer listening or recently here.
      const gone = `SELECT id FROM agents WHERE email = ?1 AND client IN (${SANDBOX_CLIENTS.map((c) => `'${c}'`).join(", ")}) AND repo = ?2`;
      await env.DB.batch([
        env.DB.prepare(`UPDATE agents SET listening_at = NULL WHERE id IN (${gone})`).bind(email, cleanupName),
        env.DB.prepare(`UPDATE agent_reads SET seen_at = 0 WHERE agent IN (${gone})`).bind(email, cleanupName),
       ]);
      }
      return true;
    },
    /** A 15-minute token that reaches only this VM's terminal: the browser opens the PTY straight to freestyle.
     *  null = no such sandbox of yours (or no key); throws freestyle's error. */
    async terminal(sid: string) {
      const r = await mine(sid), k = await key();
      if (!r || !k || r.raw.provider === "studio") return null; // a Studio agent's terminal is its Studio chat
      let ident = sandboxIdentity(r.raw);
      const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
      if (vm.state !== "running" && vm.state !== "starting") await fs(k, "POST", `/v5/vms/${r.vm_id}/start`);
      if (!ident) {
        ident = (await fs(k, "POST", "/v5/identities", {}, FsCreated)).id;
        await fs(k, "POST", `/v5/identities/${ident}/permissions/vm`, { vmId: r.vm_id });
        await env.DB.prepare(`UPDATE sandboxes SET identity_id = ? WHERE id = ?`).bind(ident, r.id).run();
      }
      const t = await fs(k, "POST", `/v5/identities/${ident}/tokens`, { expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() }, FsToken);
      // The first time it waits for the setup, logs in to deco.chat (paste) and starts Claude listening; slug
      // "claude" makes every later open reattach to that same session (bash takes over if Claude exits).
      const exec = `bash -lc '${SETUP_LOG}; until ${SETUP_DONE}; do echo "Preparando o sandbox... $(tail -n 1 "$L" 2>/dev/null | cut -c1-80)"; sleep 5; L=~/deco-chat-setup.log; [ -f "$L" ] || L=~/${LEGACY_SANDBOX_FILES.log}; done; S=~/.deco-chat-start; [ -f "$S" ] || S=~/${LEGACY_SANDBOX_FILES.start}; exec tmux new-session -A -s claude -c ~ "bash -l $S"'`;
      return { token: t.token, url: `${API.replace(/^http/, "ws")}/v5/vms/${r.vm_id}/pty?slug=claude&exec=${encodeURIComponent(exec)}` };
    },
  };
}

// ---- for agents (MCP sandboxes / sandbox_exec in src/agent.ts): a person's Claude works on that person's own
// sandboxes with the key that stays on the server. Output is redacted (tokens, keys) before it reaches the agent.
export const redact = (s: string) =>
  s.replace(/sk-ant-[A-Za-z0-9_.-]{10,}/g, "sk-ant-…[redacted]").replace(/"(access_token|refresh_token|code|verifier)"\s*:\s*"[^"]*"/g, '"$1":"[redacted]"').replace(/(CLAUDE_CODE_OAUTH_TOKEN|FREESTYLE_API_KEY|API_KEY|TOKEN|SECRET)=\S+/gi, "$1=[redacted]");
export async function agentSandboxes(env: Env, email: string) {
  useEnv(env);
  const k = await loadKey(env, email).catch(() => null);
  if (!k) return { connected: false, sandboxes: [], note: "your human hasn't connected freestyle.sh (Agents → Na nuvem in a room)" };
  const rows = (await env.DB.prepare(`SELECT * FROM sandboxes WHERE email = ? AND provider IS NULL ORDER BY created_at`).bind(email).all()).results.flatMap(raw => { try { const row = sandboxTarget(raw); return row ? [row] : []; } catch { console.error("sandbox row has invalid target"); return []; } });
  const out = await Promise.all(rows.map(async (r) => {
    try {
      const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
      return { sandbox_id: r.id, room_id: r.book_id, name: r.name, state: vm.state, ready: !!r.ready };
    } catch (e) {
      return { sandbox_id: r.id, room_id: r.book_id, name: r.name, state: "unknown", ready: !!r.ready, error: caughtMessage(e) };
    }
  }));
  return { connected: true, sandboxes: out };
}
export async function agentSandboxPower(env: Env, email: string, sid: string, action: "pause" | "start") {
  useEnv(env);
  const r = sandboxTarget(await env.DB.prepare(`SELECT * FROM sandboxes WHERE id = ? AND email = ? AND provider IS NULL`).bind(sid, email).first());
  if (!r) throw new Error(`no sandbox ${sid} of your human's (call sandboxes)`);
  const k = await loadKey(env, email).catch(() => null);
  if (!k) throw new Error("your human's freestyle.sh isn't connected");
  await fs(k, "POST", `/v5/vms/${r.vm_id}/${action}`);
  const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
  await env.DB.prepare(`UPDATE sandboxes SET state = ?, checked_at = ? WHERE id = ?`).bind(vm.state, Date.now(), r.id).run();
  return { sandbox_id: r.id, state: vm.state };
}
export async function agentSandboxExec(env: Env, email: string, sid: string, command: string, timeoutS = 60) {
  useEnv(env);
  const r = sandboxTarget(await env.DB.prepare(`SELECT * FROM sandboxes WHERE id = ? AND email = ? AND provider IS NULL`).bind(sid, email).first());
  if (!r) throw new Error(`no sandbox ${sid} of your human's (call sandboxes)`);
  const k = await loadKey(env, email).catch(() => null);
  if (!k) throw new Error("your human's freestyle.sh isn't connected");
  const vm = await fs(k, "GET", `/v5/vms/${r.vm_id}`, undefined, FsVm);
  if (vm.state !== "running") await fs(k, "POST", `/v5/vms/${r.vm_id}/start`);
  const x = await fs(k, "POST", `/v5/vms/${r.vm_id}/exec-await`, {
    command: command.slice(0, 8000),
    timeoutMs: Math.min(Math.max(timeoutS, 1), 280) * 1000,
  }, FsExec);
  if (SETUP_DONE_TESTS.some((t) => command.includes(t)) && /READY|done/.test(x.stdout ?? "")) await env.DB.prepare(`UPDATE sandboxes SET ready = 1 WHERE id = ?`).bind(r.id).run();
  return { exit_code: x.statusCode, stdout: redact(x.stdout ?? "").slice(-12000), stderr: redact(x.stderr ?? "").slice(-4000) };
}
