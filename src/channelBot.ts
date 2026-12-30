// Channel bots: an outside system (Slack, Discord, a service) talks to the agents of a room. A bot is the same kind of
// entity as the CLI agent (`agents` + `room_agents`, no machine) but with an identity of its own: the synthetic email
// bot-<id>@channel.invalid (shared/channelBot.ts), one per bot, the same in every room it is installed in, and in no
// room's `members`. It has no owner and no person's OAuth grant. Its own token (here) lets it answer; the signed events
// that go out to it are in src/channelOut.ts.
//
// No table: the bot's record is one OAUTH_KV key, `bot:<id>`. It holds the sha256 of the token (the lookup, compared in
// constant time; the token itself is shown once and not kept), the URL events go to, the signing secret sealed with the
// vault key (it must come back to sign), who made it and when. KV is eventually consistent (about 60 s), so the strong
// cut is in D1: every call checks that the bot still has a live seat in the room asked for (a removed seat = no access,
// at once). Uninstall = the seat is removed; the key goes when the bot's last seat does.
import { channelBotAvatarUrl } from "../shared/avatar";
import { avatarProblem, putAvatar } from "./avatarStore";
import { THREAD_KILLED } from "../shared/threadKill";
import {
  botIdInAuthority,
  channelBotEmail,
  CHANNEL_KIND,
  fillBotId,
} from "../shared/channelBot";
import {
  CHANNEL_REFUSED,
  isChatChannelId,
  isDmId,
  isSmartInboxId,
} from "../shared/dm";
import * as z from "zod/mini";
import type { Context } from "hono";
import { ClientIdSchema } from "../shared/commands";
import {
  BotAckBody,
  BotImageMeta,
  BotPostBody,
  BotReadQuery,
  BotThreadBody,
  type Bot,
  type BotFail,
  type BotReadResult,
  type BotTestResult,
  type InstalledBot,
  type MyBotsResult,
} from "../shared/schemas";
import { removeAgent, type AdminDb } from "./agentAdmin";
import { createRoomAgent, type AgentDb } from "./agentEntity";
import { safeEqual } from "./auth";
import { LIVE_SEAT } from "./liveSeat";
import { newToken, randomHex, sha, slug } from "./hooks";
import {
  botHandle,
  claimBotHandle,
  handleHolder,
  releaseBotHandle,
  withSuffix,
} from "./handles";
import { namesRoom, type NamesDb } from "./refsNames";
import { agentClashes, type NamesRoom } from "../shared/refs";
import { mentionWho } from "../shared/mention";
import { bookStub, rolloutRpc, storeFile } from "./rooms";
import { RequestBytesError, requestBytes } from "./requestBytes";
import { findSecret } from "./secrets";
import { checkUrl } from "./reader";
import { seal, unseal } from "./sandbox";
import { deliver } from "./channelOut";
import { publicOrigin } from "./host";
import { track } from "./track";
import { imageMagic } from "./botImage";
import { personOf } from "./botRead";
import { CodedError } from "../shared/errorCodes";
import { isPrivateRoom } from "../shared/privateRoom";
import type { Ctx, Env } from "./index";

export const BOT_ID = /^[0-9a-f]{16}$/;
const MAX_PER_ROOM = 10;
const NAME_MAX = 40;
const MAX_BODY = 16 * 1024;
/** Largest image a bot posts: a screenshot of a page needs far less than the room's 10 MB. */
const MAX_BOT_IMAGE = 5 * 1024 * 1024;

export type BotRec = {
  hash: string;
  url: string;
  sig_enc: string;
  sig_iv: string;
  created_by: string;
  created_at: number;
  gen: number;
  /** The version of the bot's one picture (R2 bot-avatars/<id>), shared by every room where it is installed. */
  avatar?: number;
};
const avatarKey = (id: string) => `bot-avatars/${id}`;
/** The picture's URL: by bot id, under the room asked, so the route can check that the bot is seated there. */
const botAvatarUrl = channelBotAvatarUrl;
export const botKey = (id: string) => `bot:${id}`;
export async function getBot(
  env: Pick<Env, "OAUTH_KV">,
  id: string,
): Promise<BotRec | null> {
  if (!BOT_ID.test(id)) return null;
  const raw = await env.OAUTH_KV.get(botKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BotRec;
  } catch {
    return null;
  }
}

/** Where events go: https on port 443 only, a public name (checkUrl: no IP literal, no localhost or internal suffix, no
 *  credentials). The name is resolved again at each delivery (src/channelOut.ts). */
export function checkBotUrl(raw: string): { url: string } | { error: string } {
  const ok = checkUrl(raw);
  if ("error" in ok) return ok;
  const u = new URL(ok.url);
  if (u.protocol !== "https:") return { error: "https only" };
  if (u.port && u.port !== "443") return { error: "port 443 only" };
  return ok;
}

/** The @handle a bot gets when it is installed in `room` (src/handles.ts, one namespace with the people):
 *  - a bot that has one keeps it in every room; it fails only if an agent here has that full form;
 *  - else `wanted`, the name's slug, if no one has it and it reads as no agent or person of this room;
 *  - a person has it: the person keeps it and the bot takes `<wanted>-bot` (or `-bot-2`…), and `asked` says so;
 *  - a bot or an agent has it: 409 `handle_taken`, with the first free `-bot` name as `suggestion`.
 *  `claimed`: this call took the row (undo it if the seat is not made). */
export async function pickBotHandle(
  db: D1Database,
  botEmail: string,
  wanted: string,
  here: NamesRoom,
): Promise<
  { handle: string; claimed: boolean; asked?: string } | (BotFail & { status: 409 })
> {
  const inRoom = (h: string) =>
    agentClashes(here, { email: botEmail, name: h }).length > 0;
  const own = await botHandle(db, botEmail).catch(() => null);
  if (own)
    return inRoom(own)
      ? { error: "handle_taken", status: 409, taken_by: "agent", handle: own }
      : { handle: own, claimed: false };
  // A member of this room whose email reads as the name (dex@… with the handle `dex-silva`) has it here too: the
  // resolver gives them `@dex` before a bot (shared/refs/resolve.ts resolveTag), so the bot takes `-bot`.
  const people = {
    members: here.people.map((p) => p.email),
    handles: Object.fromEntries(
      here.people.flatMap((p) => (p.handle ? [[p.email, p.handle]] : [])),
    ),
  };
  const why = async (h: string) =>
    (await handleHolder(db, h, botEmail)) ??
    (mentionWho(h, people, { from: 1 }) ? "person" : null) ??
    (inRoom(h) ? "agent" : null);
  const free = async () => {
    for (let i = 1; i <= 5; i++) {
      const h = withSuffix(wanted, i === 1 ? "-bot" : `-bot-${i}`);
      if (!(await why(h))) return h;
    }
    return undefined;
  };
  let taken = await why(wanted);
  if (!taken) {
    const r = await claimBotHandle(db, botEmail, wanted);
    if (r === true) return { handle: wanted, claimed: true };
    taken = r;
  }
  if (taken !== "person") {
    const suggestion = taken === "reserved" ? undefined : await free();
    return {
      error: "handle_taken",
      status: 409,
      taken_by: taken,
      handle: wanted,
      ...(suggestion ? { suggestion } : {}),
    };
  }
  // The person keeps their @ (Viktor, 2026-12-17): the bot is `<name>-bot`.
  for (let i = 1; i <= 5; i++) {
    const h = withSuffix(wanted, i === 1 ? "-bot" : `-bot-${i}`);
    if (await why(h)) continue;
    if ((await claimBotHandle(db, botEmail, h)) === true)
      return { handle: h, claimed: true, asked: wanted };
  }
  return {
    error: "handle_taken",
    status: 409,
    taken_by: "person",
    handle: wanted,
  };
}

const NO_READ = "no one let this bot read the room";
const LIVE = `FROM room_agents ra WHERE ra.kind = '${CHANNEL_KIND}' AND ${LIVE_SEAT("ra")}`;
type Seat = {
  agent_id: string;
  name: string;
  email: string;
  on_: number;
  reads: number | null;
};

/** The management side (session auth: the route checked that the person is a member of the room). Any member may
 *  install and uninstall, like a webhook (Jonas, thread 27ee4743, msg 10261). */
export function botOps(env: Env, email: string) {
  const db = env.DB as unknown as AgentDb;
  const out = (room: string, s: Seat, r: BotRec, id: string): Bot => ({
    id,
    agent_id: s.agent_id,
    name: s.name,
    url: r.url,
    created_by: r.created_by,
    created_at: r.created_at,
    status: s.on_ === 1 ? "active" : "paused",
    avatar_url: r.avatar ? botAvatarUrl(room, id, r.avatar) : null,
    ...(s.reads ? { reads: true } : {}),
  });
  const seatOf = (room: string, id: string) =>
    env.DB.prepare(
      `SELECT ra.agent_id, ra.name, ra.email, ra.on_, ra.reads ${LIVE} AND ra.book_id = ? AND ra.email = ?`,
    )
      .bind(room, channelBotEmail(id))
      .first<Seat>();
  /** A Sala privada is read only by who its owner lets in: no bot reads it (the room never changes kind). */
  const unreadable = async (room: string): Promise<BotFail | null> =>
    (await isPrivateRoom(env.DB, room))
      ? { error: "a bot cannot read a private room", status: 403 }
      : null;
  /** The person lets the bot read this room (`botMessagesRoute`), until it is removed from it. */
  const letRead = async (room: string, id: string, agentId: string) => {
    await env.DB.prepare(
      `UPDATE room_agents SET reads = 1 WHERE agent_id = ? AND ${LIVE_SEAT()}`,
    )
      .bind(agentId)
      .run();
    await track(env, "channel_bot_read_allowed", {
      user: email,
      dims: { book: room, bot: id },
    });
  };
  /** Switch the seat on and zero the room's failure count. */
  const resume = async (room: string, s: Seat) => {
    await env.DB.prepare(
      `UPDATE room_agents SET on_ = 1, off_reason = NULL, off_at = NULL WHERE agent_id = ? AND ${LIVE_SEAT()}`,
    )
      .bind(s.agent_id)
      .run();
    await bookStub(env, room).botResume(
      room,
      /^bot-([0-9a-f]{16})@/.exec(s.email)![1]!,
    );
    s.on_ = 1;
  };
  /** One bot, many rooms: a rotation or a picture change reaches every room, so with 2 or more live seats only the
   *  bot's creator, or someone who proves the token (`x-bot-token`), may do it. With one seat any member may, as
   *  before, but for a new token of a bot that `reads` the room: who has it reads the room, also after they leave it.
   *  Returns the 403 to answer, or null. */
  const mayChange = async (
    id: string,
    rec: BotRec,
    token: string | undefined,
    reads = false,
  ): Promise<BotFail | null> => {
    const n = await env.DB.prepare(
      `SELECT count(*) AS n ${LIVE} AND ra.email = ?`,
    )
      .bind(channelBotEmail(id))
      .first<{ n: number }>();
    if ((n?.n ?? 0) < 2 && !reads) return null;
    if (email.toLowerCase() === rec.created_by.toLowerCase()) return null;
    if (token && safeEqual(await sha(token), rec.hash)) return null;
    return {
      error: `this bot ${reads ? "reads the room" : "is in more than one room"}: only the person who created it, or someone with its token, can do this`,
      status: 403,
    };
  };
  return {
    async list(room: string): Promise<{ bots: Bot[] }> {
      const { results } = await env.DB.prepare(
        `SELECT ra.agent_id, ra.name, ra.email, ra.on_, ra.reads ${LIVE} AND ra.book_id = ? ORDER BY ra.name`,
      )
        .bind(room)
        .all<Seat>();
      const bots: Bot[] = [];
      for (const s of results) {
        const id = /^bot-([0-9a-f]{16})@/.exec(s.email)?.[1];
        const r = id ? await getBot(env, id) : null;
        if (id && r) bots.push(out(room, s, r, id));
      }
      // Who made each one, by display name (the bot's card, Gimenes msg 12290): users.name, else their @handle.
      const by = [...new Set(bots.map((b) => b.created_by))];
      const names = new Map<string, string | null>();
      if (by.length) {
        const { results: users } = await env.DB.prepare(
          `SELECT email, name, handle FROM users WHERE email IN (${by.map(() => "?").join(",")})`,
        )
          .bind(...by)
          .all<{ email: string; name: string | null; handle: string | null }>();
        for (const u of users)
          names.set(u.email, u.name?.trim() || u.handle || null);
      }
      return {
        bots: bots.map((b) => ({
          ...b,
          created_by_name: names.get(b.created_by) ?? null,
        })),
      };
    },
    /** The bots you can add to another room: live seats in rooms where you are a member (not archived by you, never a
     *  DM), grouped by bot. Only what the seat shows (name, picture, per-room title and state): the url, the secret and
     *  the token never leave the record. */
    async mine(): Promise<MyBotsResult> {
      const { results } = await env.DB.prepare(
        `SELECT ra.book_id, ra.name, ra.email, ra.on_, b.title ${LIVE.replace("room_agents ra", "room_agents ra JOIN members m ON m.book_id = ra.book_id JOIN books b ON b.id = ra.book_id")} AND m.email = ? AND m.archived_at IS NULL AND b.archived_at IS NULL AND b.dm IS NULL ORDER BY ra.name, b.title`,
      )
        .bind(email)
        .all<{
          book_id: string;
          name: string;
          email: string;
          on_: number;
          title: string;
        }>();
      const byId = new Map<string, MyBotsResult["bots"][number]>();
      for (const r of results) {
        const id = /^bot-([0-9a-f]{16})@/.exec(r.email)?.[1];
        if (!id) continue;
        let b = byId.get(id);
        if (!b) {
          const rec = await getBot(env, id);
          if (!rec) continue;
          b = {
            id,
            name: r.name,
            avatar_url: rec.avatar
              ? botAvatarUrl(r.book_id, id, rec.avatar)
              : null,
            rooms: [],
          };
          byId.set(id, b);
        }
        b.rooms.push({
          room: r.book_id,
          title: r.title,
          status: r.on_ === 1 ? "active" : "paused",
        });
      }
      return { bots: [...byId.values()] };
    },
    async install(
      room: string,
      body: {
        name: string;
        url?: string;
        bot_id?: string;
        token?: string;
        from_room?: string;
        reads?: boolean;
      },
    ): Promise<InstalledBot | BotFail> {
      // A DM is for two people: nothing outside reads it (the bot gets only public lines of a room).
      if (isDmId(room))
        return { error: "a direct message cannot have a bot", status: 400 };
      if (isChatChannelId(room)) return { error: CHANNEL_REFUSED, status: 400 };
      if (isSmartInboxId(room))
        return { error: "a smart Inbox cannot have a bot", status: 400 };
      const name = body.name.replace(/\s+/g, " ").trim();
      if (!name || name.length > NAME_MAX)
        return { error: `name: 1 to ${NAME_MAX} characters`, status: 400 };
      const no = body.reads ? await unreadable(room) : null;
      if (no) return no;
      const n = await env.DB.prepare(
        `SELECT count(*) AS n ${LIVE} AND ra.book_id = ?`,
      )
        .bind(room)
        .first<{ n: number }>();
      if ((n?.n ?? 0) >= MAX_PER_ROOM)
        return { error: `at most ${MAX_PER_ROOM} bots in a room`, status: 400 };
      let id: string,
        rec: BotRec,
        token: string | undefined,
        secret: string | undefined;
      if (body.bot_id) {
        // One more room for a bot that exists. Proof of ownership: its token, or `from_room`, a room (not a DM) where
        // you are a member and the bot has a live seat. Being a member of this room is not enough. Every miss is the
        // same 404, so nobody can probe which ids exist.
        const known = await getBot(env, body.bot_id);
        const byToken =
          !!known &&
          !!body.token &&
          safeEqual(await sha(body.token), known.hash);
        const from = body.from_room;
        const byRoom =
          !!known &&
          !byToken &&
          !!from &&
          /^[\w-]{1,64}$/.test(from) &&
          !isDmId(from) &&
          !!(await env.DB.prepare(
            `SELECT 1 AS x FROM members m WHERE m.book_id = ? AND m.email = ? AND EXISTS (SELECT 1 ${LIVE} AND ra.book_id = m.book_id AND ra.email = ?)`,
          )
            .bind(from, email, channelBotEmail(body.bot_id))
            .first());
        if (!known || !(byToken || byRoom))
          return { error: "bot not found", status: 404 };
        const here = await env.DB.prepare(
          `SELECT 1 AS x ${LIVE} AND ra.book_id = ? AND ra.email = ?`,
        )
          .bind(room, channelBotEmail(body.bot_id))
          .first();
        if (here)
          return { error: "this bot is already in this room", status: 409 };
        id = body.bot_id;
        rec = known;
      } else {
        const raw = body.url ?? "";
        if (botIdInAuthority(raw))
          return {
            error: "url: {bot_id} only in the path or the query, not the host",
            status: 400,
          };
        id = randomHex(8);
        // The id is known only now: fill it in, then check the URL that will be stored and called.
        const checked = checkBotUrl(fillBotId(raw, id));
        if ("error" in checked)
          return { error: `url: ${checked.error}`, status: 400 };
        token = newToken();
        secret = newToken();
        const sealed = await seal(env, secret);
        rec = {
          hash: await sha(token),
          url: checked.url,
          sig_enc: sealed.enc,
          sig_iv: sealed.iv,
          created_by: email,
          created_at: Date.now(),
          gen: 1,
        };
      }
      // Its @handle, one for the bot in every room (src/handles.ts): a bot that has one keeps it; otherwise the name's.
      const picked = await pickBotHandle(
        env.DB,
        channelBotEmail(id),
        slug(name),
        await namesRoom(env.DB as unknown as NamesDb, room),
      );
      if ("error" in picked) return picked;
      // The seat: a real agent of the room, no machine, on. Nothing runs it: the events go out by src/channelOut.ts.
      const seat = await createRoomAgent(db, {
        email: channelBotEmail(id),
        book: room,
        name: picked.handle,
        kind: CHANNEL_KIND,
        machine: null,
        on: true,
        exact: true,
      });
      if (!seat) {
        if (picked.claimed)
          await releaseBotHandle(env.DB, channelBotEmail(id)).catch(() => {});
        return { error: "could not make the bot's seat", status: 400 };
      }
      if (!body.bot_id) await env.OAUTH_KV.put(botKey(id), JSON.stringify(rec));
      else if (!(await getBot(env, id))) {
        // A concurrent uninstall of the last seat deleted the record after we read it: no seat without a record.
        await removeAgent(
          env.DB as unknown as AdminDb,
          seat.email,
          room,
          seat.id,
        );
        return { error: "bot not found", status: 404 };
      }
      if (body.reads) await letRead(room, id, seat.id);
      await track(env, "channel_bot_installed", {
        user: email,
        dims: { book: room, new: !body.bot_id },
      });
      return {
        ...out(
          room,
          {
            agent_id: seat.id,
            name: seat.name,
            email: seat.email,
            on_: 1,
            reads: body.reads ? 1 : null,
          },
          rec,
          id,
        ),
        token,
        signing_secret: secret,
        ...(picked.asked ? { asked: picked.asked } : {}),
      };
    },
    /** A new token. The old one stops at once (the key is rewritten; KV can take up to a minute to show it at another
     *  edge). The new one comes in this answer only, and only its sha256 is kept. */
    async rotateToken(
      room: string,
      id: string,
      proof?: string,
    ): Promise<InstalledBot | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      const no = await mayChange(id, rec, proof, !!seat.reads);
      if (no) return no;
      const token = newToken();
      const next = { ...rec, hash: await sha(token), gen: rec.gen + 1 };
      await env.OAUTH_KV.put(botKey(id), JSON.stringify(next));
      await track(env, "channel_bot_rotated", {
        user: email,
        dims: { book: room, what: "token" },
      });
      return { ...out(room, seat, next, id), token };
    },
    /** A new signing secret, sealed. The next delivery (a retry too) is signed with it: the old one stops at once. */
    async rotateSecret(
      room: string,
      id: string,
      proof?: string,
    ): Promise<InstalledBot | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      const no = await mayChange(id, rec, proof);
      if (no) return no;
      const secret = newToken();
      const sealed = await seal(env, secret);
      const next = {
        ...rec,
        sig_enc: sealed.enc,
        sig_iv: sealed.iv,
        gen: rec.gen + 1,
      };
      await env.OAUTH_KV.put(botKey(id), JSON.stringify(next));
      await track(env, "channel_bot_rotated", {
        user: email,
        dims: { book: room, what: "secret" },
      });
      return { ...out(room, seat, next, id), signing_secret: secret };
    },
    /** Let a bot that is already in the room read it. */
    async allowRead(room: string, id: string): Promise<Bot | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      const no = await unreadable(room);
      if (no) return no;
      if (!seat.reads) await letRead(room, id, seat.agent_id);
      return out(room, { ...seat, reads: 1 }, rec, id);
    },
    /** Switch a paused bot on again in this room. */
    async resume(room: string, id: string): Promise<Bot | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      await resume(room, seat);
      await track(env, "channel_bot_resumed", {
        user: email,
        dims: { book: room, by: "action" },
      });
      return out(room, seat, rec, id);
    },
    /** One signed `installed` event, after the bot gets a seat in a room, so it can say hello there. Best effort: no
     *  retry, and a failure never undoes the install (the route runs it after answering). */
    async announce(
      room: string,
      id: string,
    ): Promise<{ ok: boolean; why?: string }> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { ok: false, why: "gone" };
      if (!(await env.AGENT_LIMIT.limit({ key: `botout:${id}` })).success)
        return { ok: false, why: "limit" };
      const eventId = crypto.randomUUID();
      const r = await deliver(
        rec,
        await unseal(env, rec.sig_enc, rec.sig_iv),
        eventId,
        JSON.stringify({
          event_id: eventId,
          type: "installed",
          room,
          agent_id: seat.agent_id,
        }),
      );
      return { ok: r.ok, why: r.why };
    },
    /** One signed `test` event, now, with no retry. If it is acked and the bot was paused, the bot is on again. */
    async test(room: string, id: string): Promise<BotTestResult | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      if (!(await env.AGENT_LIMIT.limit({ key: `botout:${id}` })).success)
        return { error: "rate limited", status: 429 };
      const eventId = crypto.randomUUID();
      const r = await deliver(
        rec,
        await unseal(env, rec.sig_enc, rec.sig_iv),
        eventId,
        JSON.stringify({
          event_id: eventId,
          type: "test",
          room,
          agent_id: seat.agent_id,
        }),
      );
      const wasPaused = seat.on_ !== 1;
      if (r.ok && wasPaused) {
        await resume(room, seat);
        await track(env, "channel_bot_resumed", {
          user: email,
          dims: { book: room, by: "test" },
        });
      }
      return {
        ok: r.ok,
        status: r.status,
        why: r.why,
        bot: out(room, seat, rec, id),
      };
    },
    /** The bot's one picture (png, jpeg or webp, up to 256 KB), or `null` to clear it. With one seat any member of
     *  its room may change it; with more, `mayChange`. The change shows in every room of the bot. Same checks as a webhook's picture
     *  (src/hooks.ts); only the version is kept, in the bot's key. */
    async setAvatar(
      room: string,
      id: string,
      img: { type: string; body: ArrayBuffer } | null,
      proof?: string,
    ): Promise<Bot | BotFail> {
      const seat = BOT_ID.test(id) ? await seatOf(room, id) : null;
      const rec = seat ? await getBot(env, id) : null;
      if (!seat || !rec) return { error: "bot not found", status: 404 };
      const no = await mayChange(id, rec, proof);
      if (no) return no;
      const next = { ...rec };
      if (img) {
        const bad = avatarProblem(img);
        if (bad) return bad;
        next.avatar = await putAvatar(env.FILES, avatarKey(id), img);
      } else {
        await env.FILES.delete(avatarKey(id));
        delete next.avatar;
      }
      await env.OAUTH_KV.put(botKey(id), JSON.stringify(next));
      await track(env, "channel_bot_avatar", {
        user: email,
        dims: { book: room, set: !!img },
      });
      return out(room, seat, next, id);
    },
    /** Uninstall from this room: the seat is removed (soft delete). The key goes with the bot's last seat. */
    async uninstall(room: string, id: string): Promise<{ ok: true } | BotFail> {
      if (!BOT_ID.test(id)) return { error: "bot not found", status: 404 };
      const seat = await env.DB.prepare(
        `SELECT ra.agent_id ${LIVE} AND ra.book_id = ? AND ra.email = ?`,
      )
        .bind(room, channelBotEmail(id))
        .first<{ agent_id: string }>();
      if (!seat) return { error: "bot not found", status: 404 };
      await removeAgent(
        env.DB as unknown as AdminDb,
        channelBotEmail(id),
        room,
        seat.agent_id,
      );
      const left = await env.DB.prepare(
        `SELECT count(*) AS n ${LIVE} AND ra.email = ?`,
      )
        .bind(channelBotEmail(id))
        .first<{ n: number }>();
      if (!left?.n) {
        await env.OAUTH_KV.delete(botKey(id));
        await env.FILES.delete(avatarKey(id));
        await releaseBotHandle(env.DB, channelBotEmail(id)).catch(() => {});
      }
      await track(env, "channel_bot_removed", {
        user: email,
        dims: { book: room },
      });
      return { ok: true };
    },
  };
}

/** `POST /bot/:id/rooms/:room/post` with `Authorization: Bearer <token>` (never in the URL: it would reach the logs).
 *  Public: the token is the key. The bot answers as itself, in a room where it has a live seat, through the same
 *  Book.agentPost as any agent's. Not quiet: its line is unread and push like any line, and counts as an
 *  agent's in a loop of agents (src/agentRun.ts). It may @mention people like any line. It wakes no agent (Book.wakePlan: a final empty wake for every
 *  seat, whoever it names) and sends no event to a bot (src/channelOut.ts), so a mention of an agent or a bot is only
 *  text: a loop between a bot and an agent has no first step. */
/** The bot behind the Bearer token and its live seat in `room`, or nulls. Unknown bot, wrong token, no live seat in this
 *  room (never installed, uninstalled, a DM) and a rotated key: one answer, so nobody learns which. The seat is read from
 *  D1, so an uninstall cuts at once, KV or not. */
async function botSeat(c: Context<Ctx>, id: string, room: string) {
  const token =
    /^Bearer (\S+)$/.exec(c.req.header("authorization") ?? "")?.[1] ?? "";
  const rec = await getBot(c.env, id);
  const seat =
    rec &&
    token &&
    safeEqual(await sha(token), rec.hash) &&
    /^[\w-]{1,64}$/.test(room) &&
    !isDmId(room)
      ? await c.env.DB.prepare(
          `SELECT ra.agent_id, ra.name, ra.reads ${LIVE} AND ra.book_id = ? AND ra.email = ?`,
        )
          .bind(room, channelBotEmail(id))
          .first<{ agent_id: string; name: string; reads: number | null }>()
      : null;
  return { rec, seat };
}

/** GET /bot/<id>/rooms/<room>/messages?thread=&before=&limit= -> what people and agents say in the room, the newest line
 *  first (which lines, and what of them: src/botRead.ts), and the room's name. Same Bearer token and live-seat check as
 *  the post (one 404 for all), then what a member allowed (`letRead`): without it, 403. Its rate is the one of the app's
 *  own calls: a system that shows the room to its people reads as often as they do. */
export async function botMessagesRoute(c: Context<Ctx>) {
  const headers = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  };
  const fail = (
    error: string,
    status: 400 | 403 | 404 | 429 | 503,
    extra: Record<string, string> = {},
  ) => c.json({ error }, status, { ...headers, ...extra });
  const id = c.req.param("id") ?? "",
    room = c.req.param("room") ?? "";
  const { seat } = await botSeat(c, id, room);
  if (!seat) return fail("not found", 404);
  if (!seat.reads) return fail(NO_READ, 403);
  const q = BotReadQuery.safeParse(c.req.query());
  if (!q.success)
    return fail(
      "query: thread (main or an id), before (a message's id), limit (1 to 100)",
      400,
    );
  const rate = c.env.RPC_LIMIT ?? c.env.AGENT_LIMIT;
  if (!(await rate.limit({ key: `botread:${id}` })).success)
    return fail("rate limited", 429, { "retry-after": "60" });
  const [book, page] = await Promise.all([
    c.env.DB.prepare(
      `SELECT title FROM books WHERE id = ? AND deleted_at IS NULL`,
    )
      .bind(room)
      .first<{ title: string }>(),
    rolloutRpc("botMessages", room, () =>
      bookStub(c.env, room).botMessages(room, q.data),
    ),
  ]);
  if (!book) return fail("not found", 404);
  if (!page) return fail("try again", 503, { "retry-after": "10" });
  c.executionCtx.waitUntil(
    track(c.env, "channel_bot_read", {
      dims: { book: room, bot: id, n: page.messages.length },
    }),
  );
  return c.json(
    {
      room: { id: room, title: book.title },
      ...page,
    } satisfies BotReadResult,
    200,
    headers,
  );
}

/** GET /bot/<id>/rooms/<room>/members?domains=a.com,b.com -> `{all_match}`: whether the room has at least one person and
 *  every person has an email at one of those domains (no person at all, only bots and webhooks: false). Same Bearer
 *  token and live-seat check as the post (one 404 for all), its own rate key.
 *  With `author_of=<message id>` -> `{author_match}`: the same about the one person who wrote that line, themself or with
 *  their agent (a bot's, a webhook's or @vibe's line: false). Only for a line the bot may read: 403 when it does not
 *  read the room, 404 for any other line.
 *  It answers a yes or a no and never an email, a name or a count: a bot that must answer only inside one company
 *  learns that, not who is in the room. Bots and webhooks (`*.invalid` addresses) are not readers and are skipped. */
export async function botMembersRoute(c: Context<Ctx>) {
  const headers = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  };
  const id = c.req.param("id") ?? "",
    room = c.req.param("room") ?? "";
  const { seat } = await botSeat(c, id, room);
  if (!seat) return c.json({ error: "not found" }, 404, headers);
  const domains = (c.req.query("domains") ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (
    !domains.length ||
    domains.length > 30 ||
    !domains.every((d) => /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/.test(d))
  )
    return c.json(
      { error: "domains: 1 to 30 domains, comma separated" },
      400,
      headers,
    );
  if (!(await c.env.AGENT_LIMIT.limit({ key: `botmembers:${id}` })).success)
    return c.json({ error: "rate limited" }, 429, {
      ...headers,
      "retry-after": "60",
    });
  const matches = (email: string) =>
    domains.some((d) => email.toLowerCase().endsWith(`@${d}`));
  const line = c.req.query("author_of");
  if (line !== undefined) {
    if (!seat.reads) return c.json({ error: NO_READ }, 403, headers);
    const author = await rolloutRpc("botLineAuthor", room, () =>
      bookStub(c.env, room).botLineAuthor(room, Number(line) || 0),
    );
    if (author === undefined)
      return c.json({ error: "try again" }, 503, {
        ...headers,
        "retry-after": "10",
      });
    if (author === null)
      return c.json({ error: "author_of: not found" }, 404, headers);
    const person = personOf(author);
    return c.json({ author_match: !!person && matches(person) }, 200, headers);
  }
  const { results } = await c.env.DB.prepare(
    `SELECT email FROM members WHERE book_id = ?`,
  )
    .bind(room)
    .all<{ email: string }>();
  const people = results
    .map((r) => r.email.toLowerCase())
    .filter((e) => !e.endsWith(".invalid"));
  return c.json(
    { all_match: people.length > 0 && people.every(matches) },
    200,
    headers,
  );
}

/** POST /bot/<id>/rooms/<room>/ack {message_id, status}: the agents' ack (agentAck) for a bot, by its token. */
export async function botAckRoute(c: Context<Ctx>) {
  const id = c.req.param("id") ?? "",
    room = c.req.param("room") ?? "";
  const { seat } = await botSeat(c, id, room);
  const body = BotAckBody.safeParse(await c.req.json().catch(() => null));
  if (!seat) return c.json({ error: "not found" }, 404);
  if (!body.success)
    return c.json(
      { error: "body: {message_id, status: doing | done | idle}" },
      400,
    );
  if (!(await c.env.AGENT_LIMIT.limit({ key: `bot:${id}` })).success)
    return c.json({ error: "rate limited" }, 429);
  const stub = bookStub(c.env, room);
  if (!(await stub.publicLine(room, body.data.message_id)))
    return c.json({ error: "message_id: not found" }, 404);
  const r = (await stub.agentAck(
    room,
    seat.agent_id,
    channelBotEmail(id),
    seat.name,
    body.data.message_id,
    body.data.status,
    "",
    {
      name: seat.name,
      kind: CHANNEL_KIND,
      id: seat.agent_id,
    },
  )) as { ok?: boolean; error?: string };
  return r?.ok === false
    ? c.json({ error: r.error }, 409)
    : c.json({ ok: true });
}

/** A bot's line, the one way both routes write: as the bot (its email, seat name, agent id), kind channel. */
function postAsBot(
  stub: ReturnType<typeof bookStub>,
  room: string,
  id: string,
  seat: { name: string; agent_id: string },
  text: string,
  thread: string,
  replyTo: number | undefined,
  clientId: string | undefined,
  fileIds: string[] = [],
) {
  return stub.agentPost(
    room,
    channelBotEmail(id),
    text,
    thread,
    fileIds,
    "",
    false,
    false,
    replyTo,
    undefined,
    undefined,
    undefined,
    clientId ? `bot:${id}:${clientId}` : undefined,
    seat.name,
    CHANNEL_KIND,
    false,
    false,
    seat.agent_id,
    undefined,
  );
}

/** Longest thread title kept (agentEpic and createEpic cut at 200): longer is refused, never cut in silence. */
const THREAD_TITLE_MAX = 200;

/**
 * A channel bot opens a thread from one of its own lines in main: `POST /bot/<id>/rooms/<room>/thread` with the same
 * Authorization and checks as its post, and `{from_message_id, title, why?, text?, client_id?}`. Once per line: the
 * thread it already opened from that line is returned as it is (`created: false`, `done` when a person closed it) and
 * costs no rate; only making a new one goes through its own rate key (`botthread:<id>`) and BOT_THREADS_PER_HOUR new
 * threads an hour in the room (Book.botThread). The thread starts under that line (Book.agentEpic, as an agent's
 * start_thread), with no task owner. `text` is the bot's first line: posted while the bot has no line in the thread
 * yet, so a retry posts it when the first call couldn't (and never twice). When it can't be posted the answer says so
 * (409/410 `text_not_posted`) with the thread; a seat removed meanwhile is the same 404 as any. Answers
 * `{ok, thread, url, link, created, done, id?}`.
 */
export async function botThreadRoute(c: Context<Ctx>) {
  const headers = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  };
  const fail = (
    error: string,
    status: 400 | 403 | 404 | 409 | 410 | 413 | 422 | 429,
    extra: Record<string, string> = {},
    more: Record<string, unknown> = {},
  ) => c.json({ error, ...more }, status, { ...headers, ...extra });
  const id = c.req.param("id") ?? "";
  const room = c.req.param("room") ?? "";
  const { rec, seat } = await botSeat(c, id, room);
  if (!rec || !seat) return fail("not found", 404);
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
  const body = BotThreadBody.safeParse(json);
  const shape = `body: {"from_message_id": number, "title": string (1-${THREAD_TITLE_MAX}), "why"?: string, "text"?: string, "client_id"?: string}`;
  // raw-text: the bot's own input, before it is stored (linkText runs in agentPost)
  if (
    !body.success ||
    !body.data.title.trim() ||
    body.data.title.trim().length > THREAD_TITLE_MAX
  )
    return fail(shape, 400);
  const { from_message_id, title, why, text, client_id } = body.data;
  const clientId = client_id ?? c.req.header("idempotency-key");
  if (clientId !== undefined && !z.safeParse(ClientIdSchema, clientId).success)
    return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret([title, why ?? "", text ?? ""].join("\n"));
  if (secret)
    return fail(
      `blocked: looks like a secret (${secret}). Never post secrets in a room.`,
      422,
    );
  const stub = bookStub(c.env, room);
  const open = (create: boolean) =>
    stub.botThread(
      room,
      channelBotEmail(id),
      title.trim(),
      why ?? "",
      from_message_id,
      seat.name,
      create,
    );
  // The thread it already has costs nothing; only making one spends the bot's thread rate.
  let opened = await open(false);
  if (!opened.ok && opened.code === "absent") {
    if (!(await c.env.AGENT_LIMIT.limit({ key: `botthread:${id}` })).success)
      return fail("rate limited", 429, { "retry-after": "60" });
    opened = await open(true);
  }
  if (!opened.ok) {
    const status = {
      not_found: 404,
      not_own: 403,
      not_main: 422,
      killed: 410,
      taken: 409,
      absent: 409,
      limit: 429,
      failed: 409,
    } as const;
    return fail(
      opened.code === "killed"
        ? "this line's thread was killed by a person in the room"
        : opened.error,
      status[opened.code],
      opened.code === "limit" ? { "retry-after": "600" } : {},
      {
        code: opened.code,
        ...(opened.thread ? { thread: opened.thread, link: `#e${opened.thread}` } : {}),
      },
    );
  }
  const origin = publicOrigin(c.env);
  const where = {
    thread: opened.thread,
    url: `${origin}/b/${room}?t=${encodeURIComponent(opened.thread)}`,
    link: `#e${opened.thread}`,
    created: opened.created,
    done: opened.done,
  };
  // The first line goes while the bot has none in the thread: a retry after a first line that didn't go posts it, a
  // retry after one that did posts nothing. The seat is read again: removed meanwhile, nothing more is written.
  let posted: number | undefined;
  if (opened.bot_lines === 0 && text?.trim()) {
    const still = await botSeat(c, id, room);
    if (!still.rec || !still.seat) return fail("not found", 404);
    const line = await postAsBot(
      stub,
      room,
      id,
      seat,
      text,
      opened.thread,
      undefined,
      clientId,
    );
    if (!line.ok) {
      const gone =
        line.error === THREAD_KILLED || line.error?.startsWith("unknown thread");
      return fail(
        `the thread was opened but its first line was not posted: ${line.error ?? "not posted"}`,
        gone ? 410 : 409,
        {},
        { ok: false, code: "text_not_posted", ...where },
      );
    }
    if (typeof line.id === "number") posted = line.id;
  }
  c.executionCtx.waitUntil(
    track(c.env, "channel_bot_thread", {
      dims: { book: room, created: opened.created ? "yes" : "no" },
    }),
  );
  return c.json(
    { ok: true, ...where, ...(posted !== undefined ? { id: posted } : {}) },
    200,
    headers,
  );
}

export async function botPostRoute(c: Context<Ctx>) {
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
  const room = c.req.param("room") ?? "";
  const { rec, seat } = await botSeat(c, id, room);
  if (!rec || !seat) return fail("not found", 404);
  if (!(await c.env.AGENT_LIMIT.limit({ key: `bot:${id}` })).success)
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
  const body = BotPostBody.safeParse(json);
  const shape =
    'body: {"text": string, "thread"?: string, "reply_to"?: number, "client_id"?: string}';
  // raw-text: the bot's own input, before it is stored (linkText runs in agentPost)
  if (!body.success || !body.data.text.trim()) return fail(shape, 400);
  const { text, thread, reply_to, client_id } = body.data;
  const clientId = client_id ?? c.req.header("idempotency-key");
  if (clientId !== undefined && !z.safeParse(ClientIdSchema, clientId).success)
    return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret(text);
  if (secret)
    return fail(
      `blocked: looks like a secret (${secret}). Never post secrets in a room.`,
      422,
    );
  const stub = bookStub(c.env, room);
  // It answers public lines only: a reply to a private line, a line for one person or a line that is not in the room is a 404.
  if (reply_to !== undefined && !(await stub.publicLine(room, reply_to)))
    return fail("reply_to: not found", 404);
  const posted = await postAsBot(
    stub,
    room,
    id,
    seat,
    text,
    thread ?? "",
    reply_to,
    clientId,
  );

  if (!posted.ok) {
    if (posted.error?.startsWith("unknown thread"))
      return fail("this thread no longer exists", 410);
    if (posted.error === THREAD_KILLED)
      return fail("this thread was killed by a person in the room", 410);
    return fail(
      posted.error ?? "not posted",
      posted.error === "empty message" ? 400 : 409,
    );
  }
  c.executionCtx.waitUntil(
    track(c.env, "channel_bot_posted", { dims: { book: room } }),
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

/** The bot's picture for `GET /api/books/:room/bot-avatar/:id` (the route checked that the caller is a member of the
 *  room): only if the bot has a live seat in that room, so it is not an open read. */
export async function botAvatar(env: Env, room: string, id: string) {
  if (!BOT_ID.test(id)) return null;
  const seat = await env.DB.prepare(
    `SELECT 1 AS x ${LIVE} AND ra.book_id = ? AND ra.email = ?`,
  )
    .bind(room, channelBotEmail(id))
    .first();
  return seat ? env.FILES.get(avatarKey(id)) : null;
}

/**
 * A channel bot posts an image (a screenshot, a chart): `POST /bot/<id>/rooms/<room>/image` with the same
 * `Authorization`, seat check and `AGENT_LIMIT` key as its post, and a `multipart/form-data` body: `file` (PNG, JPEG or
 * WebP, at most 5 MB, the bytes must match the type) and an optional `meta` field, the JSON
 * `{text?, thread?, reply_to?, client_id?}` of a post (`text` is the caption, it may be empty). The file is stored as
 * the bot's (`storeFile`: the room's size limit and `UPLOAD_LIMIT`) and posted as one line with it, the way an agent's
 * upload is (src/index.ts `/api/upload/:token`). A retry with the same `client_id` answers the first line before any
 * file is stored.
 */
export async function botImageRoute(c: Context<Ctx>) {
  const headers = {
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  };
  const fail = (
    error: string,
    status: 400 | 404 | 409 | 410 | 413 | 415 | 422 | 429,
    extra: Record<string, string> = {},
  ) => c.json({ error }, status, { ...headers, ...extra });
  const id = c.req.param("id") ?? "";
  const room = c.req.param("room") ?? "";
  const { rec, seat } = await botSeat(c, id, room);
  if (!rec || !seat) return fail("not found", 404);
  if (!(await c.env.AGENT_LIMIT.limit({ key: `bot:${id}` })).success)
    return fail("rate limited", 429, { "retry-after": "60" });
  const shape =
    'multipart/form-data: "file" (PNG, JPEG or WebP, at most 5 MB) and "meta"?: {"text"?: string, "thread"?: string, "reply_to"?: number, "client_id"?: string}';
  // Read with a bound first (a chunked body has no Content-Length), then parsed from the bytes in hand.
  let raw: ArrayBuffer;
  try {
    raw = await requestBytes(c.req.raw, MAX_BOT_IMAGE + MAX_BODY);
  } catch (e) {
    if (e instanceof RequestBytesError)
      return e.reason === "limit"
        ? fail(`body over ${MAX_BOT_IMAGE + MAX_BODY} bytes`, 413)
        : fail(shape, 400);
    throw e;
  }
  let form: FormData;
  try {
    form = await new Response(raw, {
      headers: { "content-type": c.req.header("content-type") ?? "" },
    }).formData();
  } catch {
    return fail(shape, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(shape, 400);
  if (!file.size || file.size > MAX_BOT_IMAGE)
    return fail(`file: 1 to ${MAX_BOT_IMAGE} bytes`, 413);
  const metaRaw = form.get("meta") ?? "{}";
  if (typeof metaRaw !== "string" || metaRaw.length > MAX_BODY)
    return fail(shape, 400);
  let metaJson: unknown;
  try {
    metaJson = JSON.parse(metaRaw);
  } catch {
    return fail(shape, 400);
  }
  const meta = BotImageMeta.safeParse(metaJson);
  if (!meta.success) return fail(shape, 400);
  const { thread, reply_to } = meta.data;
  // The usual retry header, for a client that sends no client_id in meta.
  const client_id = meta.data.client_id ?? c.req.header("idempotency-key");
  // raw-text: the bot's own caption, before it is stored (linkText runs in agentPost)
  const text = meta.data.text ?? "";
  if (
    client_id !== undefined &&
    !z.safeParse(ClientIdSchema, client_id).success
  )
    return fail("client_id: 8 to 64 characters of A-Z a-z 0-9 _ -", 400);
  const secret = findSecret(text);
  if (secret)
    return fail(
      `blocked: looks like a secret (${secret}). Never post secrets in a room.`,
      422,
    );
  const stub = bookStub(c.env, room);
  if (reply_to !== undefined && !(await stub.publicLine(room, reply_to)))
    return fail("reply_to: not found", 404);
  const email = channelBotEmail(id);
  const clientKey = client_id ? `bot:${id}:${client_id}` : undefined;
  // A retry of a line already in the room: its answer, before a second copy of the file is stored.
  if (clientKey) {
    const repeat = await stub.agentRepeatLinked(room, email, clientKey, text);
    if (repeat)
      return repeat.ok
        ? c.json({ ok: true, id: repeat.id, repeat: true }, 200, headers)
        : fail(repeat.error, 409);
  }
  // A thread that is gone: refused before the file is stored, after the repeat check (a retry of a line already posted there still gets its answer) (agentPost would refuse the line after).
  if (thread && thread !== "main" && !(await stub.threadExists(room, thread)))
    return fail("this thread no longer exists", 410);
  const bytes = await file.arrayBuffer();
  const type = imageMagic(
    new Uint8Array(bytes, 0, Math.min(16, bytes.byteLength)),
  );
  if (!type || type !== file.type)
    return fail(
      "file: only PNG, JPEG or WebP, and its type must match its bytes",
      415,
    );
  let stored: Awaited<ReturnType<typeof storeFile>>;
  try {
    stored = await storeFile(
      c.env,
      room,
      email,
      type,
      bytes,
      file.name,
      undefined,
      true,
      false,
    );
  } catch (e) {
    if (e instanceof CodedError) {
      if (e.code === "file_too_big") return fail(e.message, 413);
      if (e.code === "rate_limited")
        return fail(e.message, 429, { "retry-after": "60" });
      return fail(e.message, 409);
    }
    throw e;
  }
  // The file reaches the tabs after its line, posted or not (storeFile announce=false), as an agent's upload does.
  const announce = (msg?: { id: number; thread: string }) =>
    rolloutRpc("announceFiles", room, () =>
      stub.announceFiles(room, [stored.id], msg),
    );
  let posted: Awaited<ReturnType<typeof postAsBot>>;
  try {
    posted = await postAsBot(
      stub,
      room,
      id,
      seat,
      text,
      thread ?? "",
      reply_to,
      client_id,
      [stored.id],
    );
  } catch (error) {
    await announce();
    throw error;
  }
  const ok =
    posted.ok === true && "id" in posted && typeof posted.id === "number";
  // With reply_to and no thread, agentPost picks the thread (the replied line's, or one opened from it): no hint then,
  // and the app finds the line by the file it carries (web/features/apps/uploadMessage.ts).
  const known = thread || (reply_to === undefined ? "main" : undefined);
  await announce(
    ok && known ? { id: posted.id as number, thread: known } : undefined,
  );
  if (!posted.ok) {
    const error = "error" in posted ? posted.error : undefined;
    if (error?.startsWith("unknown thread"))
      return fail("this thread no longer exists", 410);
    if (error === THREAD_KILLED)
      return fail("this thread was killed by a person in the room", 410);
    return fail(error ?? "not posted", 409);
  }
  c.executionCtx.waitUntil(
    track(c.env, "channel_bot_posted", { dims: { book: room, image: true } }),
  );
  return c.json(
    {
      ok: true,
      id: "id" in posted ? posted.id : undefined,
      ...("repeat" in posted ? { repeat: true } : {}),
      file: { name: stored.name, size: stored.size },
    },
    200,
    headers,
  );
}
