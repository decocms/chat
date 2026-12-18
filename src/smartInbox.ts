// The smart Inbox: one private room per person, where they and their agents go through what waits for them. An ordinary
// room (chat, threads, a doc), but nobody else is ever in it: shared/dm.ts closedRoom refuses each way in, and isMember
// (src/rooms.ts) asks for the owner. It is in no list of rooms: the app opens it from its own button.
import { isChatChannelId, isSmartInboxId } from "../shared/dm";
import { briefDay } from "../shared/inboxBrief";
import { dmId } from "./dm";
import { officialInboxChatOn } from "./flags";
import { publicOrigin } from "./host";
import type { Env } from "./index";
import { bookStub } from "./rooms";

/** Opens your smart Inbox and returns its room, made on the first open (everyone has it since 2026-12-15: no room is
 *  made for a person who never opens it). With `ctx`, each open also runs Book.smartReview: chat's summary of the day
 *  (Book.inboxBrief, no agent needed: posted once a day, kept current on later opens) and, when an agent of yours is
 *  on in the room, the day's review by your agents (at most once a day). */
export async function openSmartInbox(
  env: Env,
  email: string,
  en: boolean,
  ctx?: { waitUntil(p: Promise<unknown>): void },
): Promise<string> {
  const owner = email.toLowerCase();
  const id = await smartInboxRoom(env, owner, en);
  if (ctx) {
    const review = () => bookStub(env, id).smartReview(id, owner, en);
    ctx.waitUntil(
      (officialInboxChatOn(env, owner)
        ? mirrorChannel(env, owner, id, en)
            .catch((e) => console.error("chat mirror", String(e)))
            .then(review)
        : review()
      ).catch(() => {}),
    );
  }
  return id;
}

/** How many of the chat channel's latest messages a smart Inbox copies on its first open: older news stays in the
 *  channel. */
export const MIRROR_FIRST = 3;

/**
 * The Inbox is one conversation, "chat" (Pamela, 2026-12-17, mock chat-inbox-v3): chat's official notices, the
 * summary of the day and the threads you follow. The notices are written in the chat channel (src/chatChannel.ts, the
 * admin route, the native apps read it there); this copies the ones the smart Inbox does not have yet into it, as
 * chat's quiet lines (Book.chatMirror). It runs on each open of the smart Inbox and after each send to the channel.
 * No room is made here: no channel or no smart Inbox yet, nothing to copy. `si`: the smart Inbox, when the caller
 * knows it. Returns how many it copied.
 */
export async function mirrorChannel(
  env: Env,
  email: string,
  si?: string,
  en?: boolean,
): Promise<number> {
  const me = email.toLowerCase();
  if (!officialInboxChatOn(env, me)) return 0;
  const rows = await env.DB.prepare(
    `SELECT b.id FROM members m JOIN books b ON b.id = m.book_id WHERE m.email = ?1 AND b.owner = ?1 AND (b.id GLOB 'ch*' OR b.id GLOB 'si*')`,
  )
    .bind(me)
    .all<{ id: string }>();
  const ids = rows.results.map((r) => r.id);
  const channel = ids.find(isChatChannelId);
  const inbox = ids.find((id) => isSmartInboxId(id) && (!si || si === id));
  if (!channel || !inbox) return 0;
  const lang =
    en ??
    (
      await env.DB.prepare(`SELECT lang FROM users WHERE email = ?`)
        .bind(me)
        .first<{ lang: string | null }>()
    )?.lang?.startsWith("en") ??
    false;
  const target = bookStub(env, inbox);
  const mark = await target.chatMirrorMark(inbox);
  const items = await bookStub(env, channel).channelSince(
    channel,
    mark,
    mark ? 20 : MIRROR_FIRST,
  );
  if (!items.length) return 0;
  return target.chatMirror(inbox, channel, items, publicOrigin(env), lang);
}

/** The id comes from your email and the secret, as a DM's does, so two tabs at once write the same rows. A room made
 *  under an older secret is found by its row. */
async function smartInboxRoom(
  env: Env,
  me: string,
  en: boolean,
): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT b.id FROM members m JOIN books b ON b.id = m.book_id WHERE m.email = ?1 AND b.owner = ?1 AND b.id GLOB 'si*'`,
  )
    .bind(me)
    .first<{ id: string }>();
  if (row && isSmartInboxId(row.id)) return row.id;
  // No email is "smart-inbox": this id is never a DM's.
  const id = "si" + (await dmId(env, me, "smart-inbox")).slice(2);
  // The doc first: a failure here leaves no room behind, and the next open tries again.
  await bookStub(env, id).seedDoc(id, en ? "# Today\n" : "# Hoje\n");
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO books (id, title, folder, summary, owner, created_at, updated_at) VALUES (?, ?, NULL, '', ?, ?, ?)`,
    ).bind(id, en ? "Smart Inbox" : "Inbox inteligente", me, now, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO members (book_id, email) VALUES (?, ?)`,
    ).bind(id, me),
  ]);
  return id;
}

/** The day of the daily review, in São Paulo as the catch-up e-mail's (the server has no time zone of the person; it
 *  was UTC until 2026-12-17, so a review woke again at 21h): "2026-12-15". */
export const reviewDay = briefDay;

/** What opening the smart Inbox does about the day's review (Book.smartReview):
 *  - "done": the room already asked for today's review (the marker), or an agent already posted here today (São Paulo);
 *  - "no_agent": no agent of the owner is on here: nothing wakes (chat's summary, Book.inboxBrief, needs none), and the
 *    line under the composer offers to switch one on (SmartReviewHint). The marker is not set, so a later open the
 *    same day, with an agent, wakes it;
 *  - "wake": post the owner's "Revisão do dia" that @-names their agents here. The router wakes an agent called by
 *    name with a fixed rule (src/router-rule.ts), no model; the first agent that acks it takes it. At most once a day
 *    a room. */
export function reviewDue(input: {
  day: string;
  marker: string | null;
  reviewed: boolean;
  linked: number;
}): "done" | "no_agent" | "wake" {
  if (input.marker === input.day || input.reviewed) return "done";
  return input.linked ? "wake" : "no_agent";
}
