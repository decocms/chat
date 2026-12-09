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
import { channelBotEmail, CHANNEL_KIND } from "../shared/channelBot";
import { isDmId } from "../shared/dm";
import type { Bot, BotFail, InstalledBot } from "../shared/schemas";
import { removeAgent, type AdminDb } from "./agentAdmin";
import { createRoomAgent, type AgentDb } from "./agentEntity";
import { safeEqual } from "./auth";
import { LIVE_SEAT } from "./liveSeat";
import { newToken, randomHex, RESERVED, sha, slug } from "./hooks";
import { checkUrl } from "./reader";
import { seal } from "./sandbox";
import { track } from "./track";
import type { Env } from "./index";

export const BOT_ID = /^[0-9a-f]{16}$/;
const MAX_PER_ROOM = 10;
const NAME_MAX = 40;

export type BotRec = {
  hash: string;
  url: string;
  sig_enc: string;
  sig_iv: string;
  created_by: string;
  created_at: number;
  gen: number;
};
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

const LIVE = `FROM room_agents ra WHERE ra.kind = '${CHANNEL_KIND}' AND ${LIVE_SEAT("ra")}`;
type Seat = { agent_id: string; name: string; email: string };

/** The management side (session auth: the route checked that the person is a member of the room). Any member may
 *  install and uninstall, like a webhook (Jonas, thread 27ee4743, msg 10261). */
export function botOps(env: Env, email: string) {
  const db = env.DB as unknown as AgentDb;
  const out = (s: Seat, r: BotRec, id: string): Bot => ({
    id,
    agent_id: s.agent_id,
    name: s.name,
    url: r.url,
    created_by: r.created_by,
    created_at: r.created_at,
  });
  return {
    async list(room: string): Promise<{ bots: Bot[] }> {
      const { results } = await env.DB.prepare(
        `SELECT ra.agent_id, ra.name, ra.email ${LIVE} AND ra.book_id = ? ORDER BY ra.name`,
      )
        .bind(room)
        .all<Seat>();
      const bots: Bot[] = [];
      for (const s of results) {
        const id = /^bot-([0-9a-f]{16})@/.exec(s.email)?.[1];
        const r = id ? await getBot(env, id) : null;
        if (id && r) bots.push(out(s, r, id));
      }
      return { bots };
    },
    async install(
      room: string,
      body: { name: string; url?: string; bot_id?: string; token?: string },
    ): Promise<InstalledBot | BotFail> {
      // A DM is for two people: nothing outside reads it (the bot gets only public lines of a room).
      if (isDmId(room))
        return { error: "a direct message cannot have a bot", status: 400 };
      const name = body.name.replace(/\s+/g, " ").trim();
      if (!name || name.length > NAME_MAX)
        return { error: `name: 1 to ${NAME_MAX} characters`, status: 400 };
      if (RESERVED.test(name) || RESERVED.test(slug(name)))
        return { error: "this name is reserved", status: 400 };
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
        // One more room for a bot that exists: only its token proves you hold it (a member of the room is not enough).
        const known = await getBot(env, body.bot_id);
        if (
          !known ||
          !body.token ||
          !safeEqual(await sha(body.token), known.hash)
        )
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
        const checked = checkBotUrl(body.url ?? "");
        if ("error" in checked)
          return { error: `url: ${checked.error}`, status: 400 };
        id = randomHex(8);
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
      // The seat: a real agent of the room, no machine, on. Nothing runs it: the events go out by src/channelOut.ts.
      const seat = await createRoomAgent(db, {
        email: channelBotEmail(id),
        book: room,
        name: slug(name),
        kind: CHANNEL_KIND,
        machine: null,
        on: true,
      });
      if (!seat) return { error: "could not make the bot's seat", status: 400 };
      if (!body.bot_id) await env.OAUTH_KV.put(botKey(id), JSON.stringify(rec));
      await track(env, "channel_bot_installed", {
        user: email,
        dims: { book: room, new: !body.bot_id },
      });
      return {
        ...out(
          { agent_id: seat.id, name: seat.name, email: seat.email },
          rec,
          id,
        ),
        token,
        signing_secret: secret,
      };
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
      if (!left?.n) await env.OAUTH_KV.delete(botKey(id));
      await track(env, "channel_bot_removed", {
        user: email,
        dims: { book: room },
      });
      return { ok: true };
    },
  };
}
