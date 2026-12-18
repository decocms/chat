// The smart Inbox: one private room per person, where they and their agents go through what waits for them. An ordinary
// room (chat, threads, a doc), but nobody else is ever in it: shared/dm.ts closedRoom refuses each way in, and isMember
// (src/rooms.ts) asks for the owner. It is in no list of rooms: the app opens it from its own button.
import { isSmartInboxId } from "../shared/dm";
import { briefDay } from "../shared/inboxBrief";
import { dmId } from "./dm";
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
  const id = await smartInboxRoom(env, email.toLowerCase(), en);
  ctx?.waitUntil(
    bookStub(env, id)
      .smartReview(id, email.toLowerCase(), en)
      .catch(() => {}),
  );
  return id;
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
