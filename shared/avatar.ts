import { CHANNEL_KIND, channelBotId } from "./channelBot";
import { WEBHOOK_KIND } from "./webhookBot";

/** Who a picture belongs to: emails compare trimmed and lowercased (`Ana@X.com` is `ana@x.com`), as the server stores
 *  them; also the seed of the face drawn without a picture. */
export const avatarKey = (email: string) => email.trim().toLowerCase();
/** A person's picture (src/index.ts `/api/avatar/:email`) at the version that keeps a changed one from being cached;
 *  undefined without a version: the face their email draws is shown instead. The one place this URL is built. */
export const avatarUrl = (email: string, version: number | null | undefined) =>
  version
    ? `/api/avatar/${encodeURIComponent(avatarKey(email))}?v=${version}`
    : undefined;

const withVersion = (path: string, v: number | null | undefined) =>
  v ? `${path}?v=${v}` : path;
/** A webhook bot's picture (src/index.ts `/api/books/:room/hook-avatar/:agent`). */
export const hookAvatarUrl = (room: string, agent: string, v?: number | null) =>
  withVersion(
    `/api/books/${encodeURIComponent(room)}/hook-avatar/${encodeURIComponent(agent)}`,
    v,
  );
/** A channel bot's one picture (src/index.ts `/api/books/:room/bot-avatar/:bot`). */
export const channelBotAvatarUrl = (
  room: string,
  bot: string,
  v?: number | null,
) =>
  withVersion(
    `/api/books/${encodeURIComponent(room)}/bot-avatar/${encodeURIComponent(bot)}`,
    v,
  );
/** A room's icon (src/index.ts `/api/books/:room/icon`) at its version; undefined without one: the marble its title
 *  draws is shown instead. The one place this URL is built. */
export const roomIconUrl = (room: string, v: number | null | undefined) =>
  v ? `/api/books/${encodeURIComponent(room)}/icon?v=${v}` : undefined;
/** A room's icon version from the first list that has the room: your rooms (/api/me `books`) first, then the rooms
 *  open to your company (a room opened from "Da sua empresa" before you join it, or just joined, before /api/me
 *  reloads). Null when no list has it. */
export const knownRoomIcon = (
  room: string,
  ...lists: (readonly { id: string; icon?: number | null }[] | undefined)[]
): number | null => {
  for (const list of lists) {
    const found = list?.find((entry) => entry.id === room);
    if (found) return found.icon ?? null;
  }
  return null;
};
/** An agent's picture (src/index.ts `/api/books/:room/agent-avatar/:agent`), by its `a_…` id; the version it has in the
 *  room's roster keeps a changed one from being cached. */
export const agentAvatarUrl = (
  room: string,
  agent: string,
  v?: number | null,
) =>
  withVersion(
    `/api/books/${encodeURIComponent(room)}/agent-avatar/${encodeURIComponent(agent)}`,
    v,
  );
/** The one place that says where a bot's line gets its picture: a webhook's by its agent id, a channel bot's by the id in
 *  its email; null (no picture to ask for) draws the bot's default tile. The chat, its quotes and the search use it. */
export const botAvatarUrl = (
  room: string,
  m: { agent_kind?: string | null; agent_id?: string | null; author: string },
  v?: number | null,
) =>
  m.agent_kind === WEBHOOK_KIND && m.agent_id
    ? hookAvatarUrl(room, m.agent_id, v)
    : m.agent_kind === CHANNEL_KIND && channelBotId(m.author)
      ? channelBotAvatarUrl(room, channelBotId(m.author)!, v)
      : null;
