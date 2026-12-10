// Incoming webhooks, one per thread (Discord style): `POST /hooks/<id>/<token>` writes one line into the thread, no
// session. Each hook is a BOT: a real `agents` + `room_agents` row (kind "webhook", no machine, switch off, owned by
// its own synthetic email hook-<id>@webhook.invalid, no person), and the post goes through the same Book.agentPost as any agent's, with the bot's agent_id, name
// and kind (docs/agents_deliberate_decisions.md). The line never wakes an agent. A member sets what it does for people
// (`notify`: silent, unread or push, at most HOOK_NOTIFY_PER_HOUR notifying lines an hour) and which people it may
// @mention (`mentions`). The body may carry a native card with links and local state only (hookCard). D1 holds thread_hooks (src/index.ts SCHEMA): it only links
// hook -> thread -> bot and keeps the token, because the public route knows the id, not the room. The token is stored
// twice: its sha256 (the lookup, compared in constant time) and sealed with the vault key (seal, src/sandbox.ts) so a
// member can see the URL again. Rotate = a new token. Revoke = the bot leaves the room (removed_at) and the hook is marked.
// The bot's picture is in R2 (FILES hook-avatars/<room>/<agent_id>), served by GET /api/books/:id/hook-avatar/:agent.
import * as z from "zod/mini";
import type { Context } from "hono";
import { ClientIdSchema } from "../shared/commands";
import {
  HOOK_MENTIONS_MAX,
  HOOK_MENTIONS_PER_POST,
  hookNotifyOf,
  WEBHOOK_KIND,
  webhookBotEmail,
} from "../shared/webhookBot";
import {
  AVATAR_TYPES,
  type Hook,
  type HookFail,
  HookPostBody,
  type PatchHookBody,
} from "../shared/schemas";
import { type Card, cardOf, cardText } from "../shared/card";
import { link } from "../shared/inline/mention";
import { parseRefs } from "../shared/refs/parse";
import { foldHandle } from "../shared/mention";
import { publicOrigin } from "./host";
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

/** 32 KB: room for a card and its state (cardOf allows 20 KB of state). */
const MAX_BODY = 32 * 1024;
const MAX_PER_THREAD = 10;
const NAME_MAX = 40;
const ID_RE = /^[0-9a-f]{16}$/;
/** Names a webhook may not take: they would read as the room's own @vibe. Another name that looks like a person's is
 *  allowed: the "BOT" tag tells them apart. */
export const RESERVED = /^@?(vibe|ai)$/i;
export const AVATAR_MAX = 256_000;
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
export const avatarKey = (room: string, agent: string) =>
  `hook-avatars/${room}/${agent}`;
/** The picture's URL on our own origin (the GET route in src/index.ts), versioned so a new picture bypasses the cache. */
export const avatarUrl = (room: string, agent: string, v: number) =>
  `/api/books/${room}/hook-avatar/${agent}?v=${v}`;
/** Why a picture is refused (type, size, content), or null. Shared by the webhook's and the channel bot's `setAvatar`. */
export function avatarProblem(img: {
  type: string;
  body: ArrayBuffer;
}): { error: string; status: 413 | 415 } | null {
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
  return null;
}

type Row = {
  id: string;
  book_id: string;
  thread: string;
  name: string;
  agent_id: string;
  avatar: number | null;
  /** shared/webhookBot.ts HOOK_NOTIFY; NULL = silent (rows from before the column). */
  notify: string | null;
  /** JSON array of the emails that its lines may @mention; NULL = none. */
  mentions: string | null;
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

const mentionsOf = (raw: string | null): string[] => {
  try {
    const v: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
};
/** Handles that read as "everyone": never a mention of a webhook, whoever has the handle. */
const EVERYONE = /^(all|everyone|here|room|sala|todos)$/i;

/** A webhook's text with its mentions decided: `@handle` of a person in `people` (the hook's allowed list, still members
 *  now) becomes a mention link to that person's uid, at most HOOK_MENTIONS_PER_POST people; every other `@` gets a
 *  zero-width space, so it links, mails and wakes no one (agents, @vibe, @todos, emails, people not on the list). A
 *  caller's own mention link (`[@x](…/u/…)` or `…/a/…`) is broken too. Nothing in code becomes a mention. */
export function hookText(
  text: string,
  people: { handle: string; uid: string }[],
  origin: string,
) {
  const byKey = new Map(
    people
      .filter((p) => !EVERYONE.test(p.handle))
      .map((p) => [foldHandle(p.handle), p]),
  );
  // Text that is no kept mention: each "@" gets a zero-width space after it, and one right after "[" also gets one
  // before it, so a caller's `[@x](…)` is no mention link either.
  const inert = (part: string) =>
    part.replaceAll("[@", "[\u200b@").replaceAll("@", "@\u200b");
  const kept = new Set<string>();
  let out = "",
    at = 0;
  // parseRefs (shared/refs) owns the tag grammar: not after a letter or digit (an email), not in code, not a link label.
  for (const tag of parseRefs(text)) {
    const person = byKey.get(tag.key);
    if (
      !person ||
      (!kept.has(person.uid) && kept.size >= HOOK_MENTIONS_PER_POST)
    )
      continue;
    kept.add(person.uid);
    out +=
      inert(text.slice(at, tag.start)) +
      link("person", person.uid, person.handle, origin);
    at = tag.end;
  }
  return { text: out + inert(text.slice(at)), mentioned: [...kept] };
}

const LINK_OK = /^(https?:\/\/\S+|#m\d{1,9}|#e[a-z0-9]{4,16})$/i;
/** A card a webhook may post: cardOf's card, with only what needs no room access and posts nothing as a person. A
 *  Button must have a `setState` action (a Button with no action, or `reply`, posts as the person who clicks; `callTool`
 *  calls a tool); a LinkButton goes to an http(s) URL, a message (#m) or a thread (#e); no Image (it must be a file of
 *  the room) and no `state.$file` (it reads a file of the room). Throws a message the caller can act on. */
export function hookCard(raw: unknown, room: string): Card {
  const card = cardOf(raw, room);
  if (card.state && Object.hasOwn(card.state, "$file"))
    throw new Error("state.$file reads a room file; a webhook card cannot");
  for (const [id, el] of Object.entries(card.elements)) {
    if (el.type === "Image")
      throw new Error(
        `${id}: an Image must be a file of the room; a webhook card cannot have one`,
      );
    if (el.type === "Button") {
      const action = el.dyn ? el.dyn.action : el.props.action;
      if (
        !action ||
        typeof action !== "object" ||
        Array.isArray(action) ||
        Object.keys(action).join() !== "setState"
      )
        throw new Error(
          `${id}: a webhook's Button may only have a {setState} action (reply and callTool are refused); use a LinkButton for a link`,
        );
    }
    if (el.type === "LinkButton") {
      const url = String((el.dyn ? el.dyn.url : el.props.url) ?? "");
      if (!LINK_OK.test(url))
        throw new Error(
          `${id}: a webhook's LinkButton.url must be http(s), #m<message id> or #e<thread id>`,
        );
    }
  }
  return card;
}

/** The management side (session auth: the route checked that the person is a member of the room). */
export function hookOps(env: Env, email: string, origin: string) {
  const out = async (r: Row): Promise<Hook> => ({
    id: r.id,
    name: r.name,
    thread: r.thread,
    url: `${origin}/hooks/${r.id}/${await unseal(env, r.enc, r.iv)}`,
    avatar_url: r.avatar ? avatarUrl(r.book_id, r.agent_id, r.avatar) : null,
    created_by: r.created_by,
    created_at: r.created_at,
    last_used_at: r.last_used_at,
    notify: hookNotifyOf(r.notify),
    allowed_mentions: mentionsOf(r.mentions),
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
  const ops = {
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
        notify: null,
        mentions: null,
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
    /** A member's change (PATCH): the name (rename), the notify level, the allowed mentions. Each mention is the email of
     *  a person of the room now (members; never an agent or a bot, which are in no `members`), at most HOOK_MENTIONS_MAX. */
    async update(
      room: string,
      thread: string,
      id: string,
      patch: PatchHookBody,
    ): Promise<Hook | HookFail> {
      if (
        patch.name === undefined &&
        patch.notify === undefined &&
        patch.allowed_mentions === undefined
      )
        return {
          error: "send name, notify or allowed_mentions",
          status: 400,
        };
      let row = await find(room, thread, id);
      if (!row) return missing;
      let mentions: string[] | undefined;
      if (patch.allowed_mentions) {
        mentions = [...new Set(patch.allowed_mentions.map((e) => e.trim()))];
        if (mentions.length > HOOK_MENTIONS_MAX)
          return {
            error: `allowed_mentions: at most ${HOOK_MENTIONS_MAX} people`,
            status: 400,
          };
        const { results } = await env.DB.prepare(
          `SELECT email FROM members WHERE book_id = ? AND email IN (SELECT value FROM json_each(?))`,
        )
          .bind(room, JSON.stringify(mentions))
          .all<{ email: string }>();
        const members = new Set(results.map((r) => r.email));
        const stranger = mentions.find((e) => !members.has(e));
        if (stranger !== undefined)
          return {
            error: `allowed_mentions: ${stranger} is not a person of this room`,
            status: 400,
          };
      }
      if (patch.name !== undefined) {
        const renamed = await ops.rename(room, thread, id, patch.name);
        if ("status" in renamed) return renamed;
        row = { ...row, name: renamed.name };
      }
      const next: Row = {
        ...row,
        notify: patch.notify ?? row.notify,
        mentions: mentions ? JSON.stringify(mentions) : row.mentions,
      };
      if (patch.notify !== undefined || mentions)
        await env.DB.prepare(
          `UPDATE thread_hooks SET notify = ?, mentions = ? WHERE id = ?`,
        )
          .bind(next.notify, next.mentions, id)
          .run();
      if (patch.notify !== undefined || mentions)
        await track(env, "hook_settings", {
          user: email,
          dims: {
            book: room,
            notify: hookNotifyOf(next.notify),
            mentions: mentionsOf(next.mentions).length,
          },
        });
      return out(next);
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
        const bad = avatarProblem(img);
        if (bad) return bad;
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
  return ops;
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
  const usage = 'body: {"text": string} and/or {"card": {root, elements}}';
  if (!body.success) return fail(usage, 400);
  const { client_id } = body.data;
  const text = body.data.text ?? ""; // raw-text: the caller's input, before it is stored
  // A webhook cannot read answers, and the buttons of choices post as the person who clicks.
  if (body.data.choices !== undefined)
    return fail(
      "choices are not allowed in a webhook post; use a card with LinkButtons",
      400,
    );
  let card: Card | undefined;
  if (body.data.card !== undefined)
    try {
      card = hookCard(body.data.card, row.book_id);
    } catch (e) {
      return fail(`card: ${e instanceof Error ? e.message : String(e)}`, 400);
    }
  if (!text.trim() && !card) return fail(usage, 400);
  const clientId = client_id ?? c.req.header("idempotency-key");
  if (clientId !== undefined && !z.safeParse(ClientIdSchema, clientId).success)
    return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret([text, card ? cardText(card) : ""].join("\n"));
  if (secret)
    return fail(
      `blocked: looks like a secret (${secret}). Never post secrets in a room.`,
      422,
    );
  // The allowed mentions that are still people of the room now, with a @handle and a uid (the mention link's id).
  const allowed = mentionsOf(row.mentions);
  const people = allowed.length
    ? (
        await c.env.DB.prepare(
          `SELECT u.handle, u.uid FROM members m JOIN users u ON u.email = m.email WHERE m.book_id = ? AND m.email IN (SELECT value FROM json_each(?)) AND u.handle IS NOT NULL AND u.uid IS NOT NULL`,
        )
          .bind(row.book_id, JSON.stringify(allowed))
          .all<{ handle: string; uid: string }>()
      ).results
    : [];
  // The same path as any agent's post, as the hook's bot. Only an allowed person's @handle survives as a mention; every
  // other "@" gets a zero-width space, so it links, mails and wakes no one. `notify` is the member's setting, never the
  // caller's; the Book stores the line silent above the hourly cap and never wakes an agent for it.
  const posted = await bookStub(c.env, row.book_id).agentPost(
    row.book_id,
    webhookBotEmail(id),
    hookText(text, people, publicOrigin(c.env)).text, // raw-text: the input to store, not a stored message
    row.thread,
    [],
    "",
    false,
    false,
    undefined,
    undefined,
    card,
    undefined,
    clientId ? `hook:${id}:${clientId}` : undefined,
    row.name,
    WEBHOOK_KIND,
    false,
    false,
    row.agent_id,
    undefined,
    { notify: hookNotifyOf(row.notify) },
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
      ...("notify" in posted ? { notify: posted.notify } : {}),
    },
    200,
    headers,
  );
}
