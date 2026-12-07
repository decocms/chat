// Incoming webhooks, one per thread (Discord style): `POST /hooks/<id>/<token>` writes one line into the thread, no
// session. Write-only: nothing here reads a room. D1 holds them (table thread_hooks, src/index.ts SCHEMA) because the
// public route knows only the id, not the room. The token is stored twice: its sha256 (the lookup, compared in constant
// time) and sealed with the vault key (seal, src/sandbox.ts) so a member can see the URL again. Rotate = a new token.
// The post is stored by Book.hookPost: the creator's email, kind "agent", agent_kind "webhook", quiet (docs/architecture.md).
import * as z from "zod/mini";
import type { Context } from "hono";
import { ClientIdSchema } from "../shared/commands";
import { type Hook, HookPostBody } from "../shared/schemas";
import { safeEqual } from "./auth";
import { bookStub } from "./rooms";
import { RequestBytesError, requestBytes } from "./requestBytes";
import { findSecret } from "./secrets";
import { seal, unseal } from "./sandbox";
import { track } from "./track";
import type { Ctx, Env } from "./index";

const MAX_BODY = 16 * 1024;
const MAX_PER_THREAD = 10;
const NAME_MAX = 40;
const ID_RE = /^[0-9a-f]{16}$/;
/** Names a webhook may not take: they would read as the room's own @vibe. Another name that looks like a person's is
 *  allowed: the "Webhook" badge tells them apart. */
const RESERVED = /^@?(vibe|ai)$/i;

type Row = {
  id: string;
  book_id: string;
  thread: string;
  name: string;
  token_hash: string;
  enc: string;
  iv: string;
  created_by: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
};
export type HookFail = { error: string; status: 400 | 403 | 404 };

const hex = (u: ArrayBuffer) => [...new Uint8Array(u)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer as ArrayBuffer);
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** The management side (session auth: the route checked that the person is a member of the room). */
export function hookOps(env: Env, email: string, origin: string) {
  const out = async (r: Row): Promise<Hook> => ({
    id: r.id,
    name: r.name,
    thread: r.thread,
    url: `${origin}/hooks/${r.id}/${await unseal(env, r.enc, r.iv)}`,
    created_by: r.created_by,
    created_at: r.created_at,
    last_used_at: r.last_used_at,
  });
  const find = (room: string, thread: string, id: string) =>
    env.DB.prepare(`SELECT * FROM thread_hooks WHERE id = ? AND book_id = ? AND thread = ? AND revoked_at IS NULL`)
      .bind(id, room, thread)
      .first<Row>();
  const missing: HookFail = { error: "webhook not found", status: 404 };
  return {
    async list(room: string, thread: string) {
      const { results } = await env.DB.prepare(
        `SELECT * FROM thread_hooks WHERE book_id = ? AND thread = ? AND revoked_at IS NULL ORDER BY created_at`,
      )
        .bind(room, thread)
        .all<Row>();
      return { hooks: await Promise.all(results.map(out)) };
    },
    async create(room: string, thread: string, rawName: string): Promise<Hook | HookFail> {
      const name = rawName.replace(/\s+/g, " ").trim();
      if (!name || name.length > NAME_MAX) return { error: `name: 1 to ${NAME_MAX} characters`, status: 400 };
      if (RESERVED.test(name)) return { error: "this name is reserved", status: 400 };
      if (!(await bookStub(env, room).threadExists(room, thread))) return { error: "thread not found", status: 404 };
      const n = await env.DB.prepare(`SELECT count(*) AS n FROM thread_hooks WHERE book_id = ? AND thread = ? AND revoked_at IS NULL`)
        .bind(room, thread)
        .first<{ n: number }>();
      if ((n?.n ?? 0) >= MAX_PER_THREAD) return { error: `at most ${MAX_PER_THREAD} webhooks on a thread`, status: 400 };
      const token = newToken();
      const sealed = await seal(env, token);
      const row: Row = {
        id: randomHex(8),
        book_id: room,
        thread,
        name,
        token_hash: await sha(token),
        enc: sealed.enc,
        iv: sealed.iv,
        created_by: email,
        created_at: Date.now(),
        last_used_at: null,
        revoked_at: null,
      };
      await env.DB.prepare(
        `INSERT INTO thread_hooks (id, book_id, thread, name, token_hash, enc, iv, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(row.id, room, thread, name, row.token_hash, row.enc, row.iv, email, row.created_at)
        .run();
      await track(env, "hook_created", { user: email, dims: { book: room } });
      return out(row);
    },
    async rotate(room: string, thread: string, id: string): Promise<Hook | HookFail> {
      const row = await find(room, thread, id);
      if (!row) return missing;
      const token = newToken();
      const sealed = await seal(env, token);
      const next = { ...row, token_hash: await sha(token), enc: sealed.enc, iv: sealed.iv };
      await env.DB.prepare(`UPDATE thread_hooks SET token_hash = ?, enc = ?, iv = ? WHERE id = ?`).bind(next.token_hash, next.enc, next.iv, id).run();
      return out(next);
    },
    async revoke(room: string, thread: string, id: string): Promise<{ ok: true } | HookFail> {
      if (!(await find(room, thread, id))) return missing;
      await env.DB.prepare(`UPDATE thread_hooks SET revoked_at = ? WHERE id = ?`).bind(Date.now(), id).run();
      return { ok: true };
    },
  };
}

/** `POST /hooks/:id/:token`, or `POST /hooks/:id` with `Authorization: Bearer <token>`. Public: the token is the key. */
export async function hookRoute(c: Context<Ctx>) {
  const headers = { "referrer-policy": "no-referrer", "cache-control": "no-store" };
  const fail = (error: string, status: 400 | 404 | 409 | 410 | 413 | 422 | 429, extra: Record<string, string> = {}) =>
    c.json({ error }, status, { ...headers, ...extra });
  const id = c.req.param("id") ?? "";
  const bearer = /^Bearer (\S+)$/.exec(c.req.header("authorization") ?? "")?.[1];
  const token = c.req.param("token") ?? bearer ?? "";
  const row = ID_RE.test(id)
    ? await c.env.DB.prepare(`SELECT * FROM thread_hooks WHERE id = ?`).bind(id).first<Row>()
    : null;
  // Unknown id, wrong token, revoked and rotated-away: one answer, so nobody learns which.
  if (!row || row.revoked_at || !token || !safeEqual(await sha(token), row.token_hash)) return fail("not found", 404);
  if (!(await c.env.AGENT_LIMIT.limit({ key: `hook:${id}` })).success) return fail("rate limited", 429, { "retry-after": "60" });
  let raw: ArrayBuffer;
  try {
    raw = await requestBytes(c.req.raw, MAX_BODY);
  } catch (e) {
    if (e instanceof RequestBytesError) return e.reason === "limit" ? fail(`body over ${MAX_BODY} bytes`, 413) : fail("a JSON body is needed", 400);
    throw e;
  }
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return fail("body must be JSON", 400);
  }
  const body = HookPostBody.safeParse(json);
  if (!body.success) return fail('body: {"text": string}', 400);
  const { text, client_id } = body.data;
  if (!text.trim()) return fail('body: {"text": string}', 400);
  const clientId = client_id ?? c.req.header("idempotency-key");
  if (clientId !== undefined && !z.safeParse(ClientIdSchema, clientId).success) return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret(text);
  if (secret) return fail(`blocked: looks like a secret (${secret}). Never post secrets in a room.`, 422);
  const posted = await bookStub(c.env, row.book_id).hookPost(row.book_id, row.created_by, row.name, row.thread, text, clientId ? `hook:${id}:${clientId}` : undefined);
  if ("gone" in posted) return fail("this thread no longer exists", 410);
  if (!posted.ok) return fail(posted.error, posted.error === "empty message" ? 400 : 409);
  c.executionCtx.waitUntil(
    Promise.all([
      c.env.DB.prepare(`UPDATE thread_hooks SET last_used_at = ? WHERE id = ?`).bind(Date.now(), id).run(),
      track(c.env, "hook_posted", { user: row.created_by, dims: { book: row.book_id } }),
    ]),
  );
  return c.json({ ok: true, id: posted.id, ...("repeat" in posted ? { repeat: true } : {}) }, 200, headers);
}
