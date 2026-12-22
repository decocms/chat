import type { Room, Message } from "../../../shared/room";
import type { MeResult } from "../../../shared/schemas";
import { fold } from "../composer/model";
import type { ComposerColleague, ComposerRoom } from "../composer/types";
import {
  CHANNEL_NAME,
  corporateDomain,
  isChatChannelId,
} from "../../../shared/dm";
import { newestVersion, personVersion } from "../home/model";
import type { AgentsResult } from "../../../shared/schemas";
import { rosterAll } from "../../../shared/callable";
import { agentTagOf } from "../../../shared/refs";
import { WEBHOOK_KIND } from "../../../shared/webhookBot";
import { rosterAgents } from "../chat/model";
import { callableAgents } from "../agents/model";
export function roomMessages(room: Room): Message[] {
  if (!room.origins?.length) return [...room.messages];
  const loaded = new Set(room.messages.map((message) => message.id));
  return [
    ...room.messages,
    ...room.origins.filter((origin) => !loaded.has(origin.id)),
  ];
}
export function roomName(room: Room, me: MeResult | null, email: string) {
  return email === "ai"
    ? "chat"
    : room.names?.[email] ||
        (me?.email === email
          ? me.name
          : me?.friends.find((friend) => friend.email === email)?.name) ||
        email.split("@")[0]!;
}
/** The version of someone's picture in a room (a person's Avatar draws it): yours is always `me.avatar`, so your face
 *  matches the home's; anyone else's is the newest the room or your home knows (versions are timestamps). */
export function roomAvatarVersion(
  room: Room | null | undefined,
  me: MeResult | null,
  email: string,
) {
  return me?.email === email
    ? me.avatar
    : newestVersion([room?.avatars?.[email], personVersion(me, email)]);
}
/** A DM's other person: yourself only in your own DM ("Você", every member is you); undefined while the other one
 *  isn't known (the caller draws its non-person fallback); null in a room. The chat channel's is always chat
 *  (src/chatChannel.ts), also before the room's members are in. */
export const dmPeer = (room: Room) =>
  isChatChannelId(room.id)
    ? "ai"
    : room.book.dm
      ? (room.members.find((email) => email !== room.me) ??
        (room.members.length ? room.me : undefined))
      : null;
export function roomMention(room: Room, me: MeResult | null, handle: string) {
  const key = fold(handle);
  if (key === "vibe" || key === "ai") return "ai";
  return (
    room.members.find((email) => {
      const local = email.split("@")[0]!;
      const display =
        room.names?.[email] ||
        (me?.email === email
          ? me.name
          : me?.friends.find((friend) => friend.email === email)?.name) ||
        "";
      return [
        fold(display.split(/\s+/)[0] || ""),
        fold(local.split(/[._+-]/)[0]!),
        fold(local),
      ]
        .filter(Boolean)
        .includes(key);
    }) ?? null
  );
}
/** The people `@` can bring into a room: your /api/me people with your company email domain (a free provider has
 *  none), so no one outside your company is ever offered. */
export function mentionColleagues(
  me: Pick<MeResult, "email" | "people"> | null | undefined,
): ComposerColleague[] {
  const domain = me ? corporateDomain(me.email) : null;
  if (!me || !domain) return [];
  return me.people
    .filter(
      (person) =>
        person.email !== me.email && corporateDomain(person.email) === domain,
    )
    .map((person) => ({
      email: person.email,
      name: person.name,
      handle: person.handle ?? null,
    }));
}
/** The rooms `#` suggests in the composer: your rooms (not DMs), the ones you opened last first. */
export function mentionRooms(books: MeResult["books"]): ComposerRoom[] {
  const seen = (book: MeResult["books"][number]) =>
    book.opened_at ?? book.updated_at ?? 0;
  return books
    .filter((book) => !book.dm && !!book.title?.trim())
    .sort((a, b) => seen(b) - seen(a))
    .map((book) => ({
      id: book.id,
      title: book.title ?? "",
      icon: book.icon ?? 0,
    }));
}
/** A room's agents read (AgentsResult) as the chat and the composer use it: the roster by id and by full form (the
 *  chat's chips), the composer's @ list (your agents here that are on, by @name, #290; then every other person's live
 *  agent in the roster, by its full form, refs plan) and its tint by full form (your sandboxes have no seat in the
 *  roster, so theirs are added with no id). The room view and Nova thread's composer read the same. */
export function composerAgents(
  data: AgentsResult | null,
  account: string,
  handles: Readonly<Record<string, string>> = {},
) {
  const roster = rosterAgents(rosterAll(data), handles);
  const own = data ? callableAgents(data, account) : [];
  const agentsByFull = {
    ...roster.agentsByFull,
    ...Object.fromEntries(
      own
        .filter((a) => a.sandbox)
        .map((a) => [agentTagOf(a.name, a.email, handles), ""]),
    ),
  };
  const agents = data
    ? [
        ...own,
        ...(data.roster ?? []).filter(
          (r) => r.email !== account && !!r.agent_id && r.kind !== WEBHOOK_KIND,
        ),
      ]
    : [];
  return { roster, agents, agentsByFull };
}
