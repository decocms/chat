// Incoming webhooks, one per thread (Discord style): `POST /hooks/<id>/<token>` writes one line into the thread, no
// session. Each hook is a BOT: a real `agents` + `room_agents` row (kind "webhook", no machine, switch off, owned by
// its own synthetic email hook-<id>@webhook.invalid, no person), and the post goes through the same Book.agentPost as any agent's, with the bot's agent_id, name
// and kind, quiet (docs/agents_deliberate_decisions.md). D1 holds thread_hooks (src/index.ts SCHEMA): it only links
// hook -> thread -> bot and keeps the token, because the public route knows the id, not the room. The token is stored
// twice: its sha256 (the lookup, compared in constant time) and sealed with the vault key (seal, src/sandbox.ts) so a
// member can see the URL again. Rotate = a new token. Revoke = the bot leaves the room (removed_at) and the hook is marked.
// The bot's picture is in R2 (FILES hook-avatars/<room>/<agent_id>), served by GET /api/books/:id/hook-avatar/:agent.
import * as z from "zod/mini";
import type { Context } from "hono";
import { ClientIdSchema } from "../shared/commands";
import { WEBHOOK_KIND, webhookBotEmail } from "../shared/webhookBot";
import {
  AVATAR_TYPES,
  type Hook,
  type HookFail,
  HookPostBody,
} from "../shared/schemas";
import { removeAgent, renameAgent, type AdminDb } from "./agentAdmin";
import { createRoomAgent, type AgentDb } from "./agentEntity";
import { LIVE_SEAT } from "./liveSeat";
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
 *  allowed: the "BOT" tag tells them apart. */
export const RESERVED = /^@?(vibe|ai)$/i;
const AVATAR_MAX = 256_000;
/** The first bytes of the image types allowed (no SVG): the declared type must match the content. */
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  "image/png": (b) =>
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (x, i) => b[i] === x,
    ),
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) =>
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50,
};
/** The bot's @name in the room (AGENT_NAME in src/agentAdmin.ts): the hook name, lowercased, letters, digits and "-". */
export const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^[^a-z]+/, "")
    .slice(0, 24)
    .replace(/-+$/, "") || "webhook";
/** The R2 key of a bot's picture. */
const avatarKey = (room: string, agent: string) =>
  `hook-avatars/${room}/${agent}`;

type Row = {
  id: string;
  book_id: string;
  thread: string;
  name: string;
  agent_id: string;
  avatar: number | null;
  token_hash: string;
  enc: string;
  iv: string;
  created_by: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
};

export const hex = (u: ArrayBuffer) =>
  [...new Uint8Array(u)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sha = async (s: string) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
export const randomHex = (bytes: number) =>
  hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer as ArrayBuffer);
export const newToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** A hook whose bot is still in the room (a bot removed from the room, by revoke or in the agents pane, is a dead hook). */
const LIVE = `FROM thread_hooks h JOIN room_agents ra ON ra.agent_id = h.agent_id AND ${LIVE_SEAT("ra")} WHERE h.revoked_at IS NULL`;

/** The management side (session auth: the route checked that the person is a member of the room). */
export function hookOps(env: Env, email: string, origin: string) {
  const out = async (r: Row): Promise<Hook> => ({
    id: r.id,
    name: r.name,
    thread: r.thread,
    url: `${origin}/hooks/${r.id}/${await unseal(env, r.enc, r.iv)}`,
    avatar_url: r.avatar
      ? `/api/books/${r.book_id}/hook-avatar/${r.agent_id}?v=${r.avatar}`
      : null,
    created_by: r.created_by,
    created_at: r.created_at,
    last_used_at: r.last_used_at,
  });
  const find = (room: string, thread: string, id: string) =>
    env.DB.prepare(
      `SELECT h.* ${LIVE} AND h.id = ? AND h.book_id = ? AND h.thread = ?`,
    )
      .bind(id, room, thread)
      .first<Row>();
  const missing: HookFail = { error: "webhook not found", status: 404 };
  const checkName = (rawName: string): { name: string } | HookFail => {
    const name = rawName.replace(/\s+/g, " ").trim();
    if (!name || name.length > NAME_MAX)
      return { error: `name: 1 to ${NAME_MAX} characters`, status: 400 };
    if (RESERVED.test(name) || RESERVED.test(slug(name)))
      return { error: "this name is reserved", status: 400 };
    return { name };
  };
  return {
    async list(room: string, thread: string) {
      const { results } = await env.DB.prepare(
        `SELECT h.* ${LIVE} AND h.book_id = ? AND h.thread = ? ORDER BY h.created_at`,
      )
        .bind(room, thread)
        .all<Row>();
      return { hooks: await Promise.all(results.map(out)) };
    },
    async create(
      room: string,
      thread: string,
      rawName: string,
    ): Promise<Hook | HookFail> {
      const checked = checkName(rawName);
      if ("status" in checked) return checked;
      const { name } = checked;
      const id = randomHex(8);
      if (!(await bookStub(env, room).threadExists(room, thread)))
        return { error: "thread not found", status: 404 };
      const n = await env.DB.prepare(
        `SELECT count(*) AS n ${LIVE} AND h.book_id = ? AND h.thread = ?`,
      )
        .bind(room, thread)
        .first<{ n: number }>();
      if ((n?.n ?? 0) >= MAX_PER_THREAD)
        return {
          error: `at most ${MAX_PER_THREAD} webhooks on a thread`,
          status: 400,
        };
      // The bot: a real agent of the room, with no machine and its switch off (nothing runs it, nothing is delivered to it).
      const bot = await createRoomAgent(env.DB as unknown as AgentDb, {
        email: webhookBotEmail(id),
        book: room,
        name: slug(name),
        kind: WEBHOOK_KIND,
        machine: null,
        on: false,
      });
      if (!bot)
        return { error: "could not make the webhook's bot", status: 400 };
      const token = newToken();
      const sealed = await seal(env, token);
      const row: Row = {
        id,
        book_id: room,
        thread,
        name,
        agent_id: bot.id,
        avatar: null,
        token_hash: await sha(token),
        enc: sealed.enc,
        iv: sealed.iv,
        created_by: email,
        created_at: Date.now(),
        last_used_at: null,
        revoked_at: null,
      };
      await env.DB.prepare(
        `INSERT INTO thread_hooks (id, book_id, thread, name, agent_id, token_hash, enc, iv, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          row.id,
          room,
          thread,
          name,
          bot.id,
          row.token_hash,
          row.enc,
          row.iv,
          email,
          row.created_at,
        )
        .run();
      // The cap above is check-then-act: creates at the same time can all pass it. Count again after the insert: one that
      // sees more than the cap undoes itself (at worst two racers both undo; the cap never breaks).
      const rank = await env.DB.prepare(
        `SELECT count(*) AS n ${LIVE} AND h.book_id = ? AND h.thread = ?`,
      )
        .bind(room, thread)
        .first<{ n: number }>();
      if ((rank?.n ?? 0) > MAX_PER_THREAD) {
        await removeAgent(
          env.DB as unknown as AdminDb,
          webhookBotEmail(id),
          room,
          bot.id,
        );
        await env.DB.prepare(`DELETE FROM thread_hooks WHERE id = ?`)
          .bind(id)
          .run();
        return {
          error: `at most ${MAX_PER_THREAD} webhooks on a thread`,
          status: 400,
        };
      }
      // thread: main (the room's own conversation) or an epic, to see where people put webhooks.
      await track(env, "hook_created", {
        user: email,
        dims: { book: room, thread: thread === "main" ? "main" : "epic" },
      });
      return out(row);
    },
    /** A new name. The bot's @name follows when the new one is free (the name drawn on a line is the hook's). */
    async rename(
      room: string,
      thread: string,
      id: string,
      rawName: string,
    ): Promise<Hook | HookFail> {
      const row = await find(room, thread, id);
      if (!row) return missing;
      const checked = checkName(rawName);
      if ("status" in checked) return checked;
      const botRow = await env.DB.prepare(
        `SELECT id FROM room_agents ra WHERE ra.agent_id = ? AND ${LIVE_SEAT("ra")}`,
      )
        .bind(row.agent_id)
        .first<{ id: string }>();
      if (botRow)
        await renameAgent(
          env.DB as unknown as AdminDb,
          webhookBotEmail(id),
          room,
          row.agent_id,
          slug(checked.name),
        );
      await env.DB.prepare(`UPDATE thread_hooks SET name = ? WHERE id = ?`)
        .bind(checked.name, id)
        .run();
      return out({ ...row, name: checked.name });
    },
    /** The bot's picture (png, jpeg or webp, up to 256 KB, our own store only), or `null` to clear it. */
    async setAvatar(
      room: string,
      thread: string,
      id: string,
      img: { type: string; body: ArrayBuffer } | null,
    ): Promise<Hook | HookFail> {
      const row = await find(room, thread, id);
      if (!row) return missing;
      let avatar: number | null = null;
      if (img) {
        if (!AVATAR_TYPES.includes(img.type))
          return { error: "Use a PNG, JPEG or WebP image.", status: 415 };
        if (!img.body.byteLength || img.body.byteLength > AVATAR_MAX)
          return { error: "Image empty or over 256 KB.", status: 413 };
        if (
          !MAGIC[img.type]!(
            new Uint8Array(img.body, 0, Math.min(12, img.body.byteLength)),
          )
        )
          return { error: "The image does not match its type.", status: 415 };
        await env.FILES.put(avatarKey(room, row.agent_id), img.body, {
          httpMetadata: { contentType: img.type },
        });
        avatar = Date.now();
      } else await env.FILES.delete(avatarKey(room, row.agent_id));
      await env.DB.prepare(`UPDATE thread_hooks SET avatar = ? WHERE id = ?`)
        .bind(avatar, id)
        .run();
      return out({ ...row, avatar });
    },
    async rotate(
      room: string,
      thread: string,
      id: string,
    ): Promise<Hook | HookFail> {
      const row = await find(room, thread, id);
      if (!row) return missing;
      const token = newToken();
      const sealed = await seal(env, token);
      const next = {
        ...row,
        token_hash: await sha(token),
        enc: sealed.enc,
        iv: sealed.iv,
      };
      await env.DB.prepare(
        `UPDATE thread_hooks SET token_hash = ?, enc = ?, iv = ? WHERE id = ?`,
      )
        .bind(next.token_hash, next.enc, next.iv, id)
        .run();
      return out(next);
    },
    /** Revoke = the bot leaves the room (soft delete, removed_at) and the hook is marked. Any member may. */
    async revoke(
      room: string,
      thread: string,
      id: string,
    ): Promise<{ ok: true } | HookFail> {
      const row = await find(room, thread, id);
      if (!row) return missing;
      await removeAgent(
        env.DB as unknown as AdminDb,
        webhookBotEmail(id),
        room,
        row.agent_id,
      );
      await env.DB.prepare(
        `UPDATE thread_hooks SET revoked_at = ? WHERE id = ?`,
      )
        .bind(Date.now(), id)
        .run();
      await env.FILES.delete(avatarKey(room, row.agent_id));
      return { ok: true };
    },
  };
}

/** `POST /hooks/:id/:token`, or `POST /hooks/:id` with `Authorization: Bearer <token>`. Public: the token is the key. */
export async function hookRoute(c: Context<Ctx>) {
  const headers = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  };
  const fail = (
    error: string,
    status: 400 | 404 | 409 | 410 | 413 | 422 | 429,
    extra: Record<string, string> = {},
  ) => c.json({ error }, status, { ...headers, ...extra });
  const id = c.req.param("id") ?? "";
  const bearer = /^Bearer (\S+)$/.exec(
    c.req.header("authorization") ?? "",
  )?.[1];
  const token = c.req.param("token") ?? bearer ?? "";
  const row = ID_RE.test(id)
    ? await c.env.DB.prepare(`SELECT h.* ${LIVE} AND h.id = ?`)
        .bind(id)
        .first<Row>()
    : null;
  // Unknown id, wrong token, revoked, rotated-away and bot gone: one answer, so nobody learns which.
  if (!row || !token || !safeEqual(await sha(token), row.token_hash))
    return fail("not found", 404);
  if (!(await c.env.AGENT_LIMIT.limit({ key: `hook:${id}` })).success)
    return fail("rate limited", 429, { "retry-after": "60" });
  let raw: ArrayBuffer;
  try {
    raw = await requestBytes(c.req.raw, MAX_BODY);
  } catch (e) {
    if (e instanceof RequestBytesError)
      return e.reason === "limit"
        ? fail(`body over ${MAX_BODY} bytes`, 413)
        : fail("a JSON body is needed", 400);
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
  if (clientId !== undefined && !z.safeParse(ClientIdSchema, clientId).success)
    return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret(text);
  if (secret)
    return fail(
      `blocked: looks like a secret (${secret}). Never post secrets in a room.`,
      422,
    );
  // The same path as any agent's post, as the hook's bot. No "@" survives as a mention (a zero-width space), so nothing
  // links, mails or wakes; quiet: no unread, push, wake or streak.
  const posted = await bookStub(c.env, row.book_id).agentPost(
    row.book_id,
    webhookBotEmail(id),
    text.replaceAll("@", "@\u200b"),
    row.thread,
    [],
    "",
    false,
    false,
    undefined,
    undefined,
    undefined,
    undefined,
    clientId ? `hook:${id}:${clientId}` : undefined,
    row.name,
    WEBHOOK_KIND,
    false,
    false,
    row.agent_id,
    undefined,
    true,
  );
  if (!posted.ok) {
    if (posted.error?.startsWith("unknown thread"))
      return fail("this thread no longer exists", 410);
    return fail(
      posted.error ?? "not posted",
      posted.error === "empty message" ? 400 : 409,
    );
  }
  c.executionCtx.waitUntil(
    Promise.all([
      c.env.DB.prepare(`UPDATE thread_hooks SET last_used_at = ? WHERE id = ?`)
        .bind(Date.now(), id)
        .run(),
      track(c.env, "hook_posted", {
        user: row.created_by,
        dims: { book: row.book_id },
      }),
    ]),
  );
  return c.json(
    {
      ok: true,
      id: posted.id,
      ...("repeat" in posted ? { repeat: true } : {}),
    },
    200,
    headers,
  );
}
