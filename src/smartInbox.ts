// The smart Inbox: one private room per person, where they and their agents go through what waits for them. An ordinary
// room (chat, threads, a doc), but nobody else is ever in it: shared/dm.ts closedRoom refuses each way in, and isMember
// (src/rooms.ts) asks for the owner. It is the one conversation "chat" (Pamela, #1379): chat's notices are written here
// (src/chatChannel.ts), and once it has a line, /api/me lists it as the pinned "chat" (src/services.ts).
import { isChatChannelId, isSmartInboxId } from "../shared/dm";
import { briefDay } from "../shared/inboxBrief";
import { dmId } from "./dm";
import type { Env } from "./index";
import { bookStub, deleteRoom } from "./rooms";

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

/** Their smart Inbox, made when it is missing, in their language: where chat's notices go (src/chatChannel.ts). */
export async function inboxRoomOf(env: Env, email: string): Promise<string> {
  const me = email.toLowerCase();
  const lang = (
    await env.DB.prepare(`SELECT lang FROM users WHERE email = ?`)
      .bind(me)
      .first<{ lang: string | null }>()
  )?.lang;
  return smartInboxRoom(env, me, !!lang?.startsWith("en"));
}

/** One person's legacy chat channel against their smart Inbox: how many messages it has, how many the Inbox already
 *  holds, how many the move copies (or copied). */
export type ChannelMove = {
  email: string;
  channel: string;
  inbox: string | null;
  total: number;
  held: number;
  copy: number;
  copied?: number;
  /** Copies already there (the old mirror's) that lack their message's files, and how many got them. */
  attach: number;
  attached?: number;
};

/**
 * The one-time move of the legacy chat channels into the smart Inboxes (Gimenes, deco.chat msg 3122: "ter somente o
 * Inbox, mover as mensagens para lá"). Every chat message of each `ch…` room goes into its owner's smart Inbox, oldest
 * first, with its time and files (the bytes copied in R2 under the Inbox, same file id). A message already there (the
 * old mirror's copy, or an earlier run) is skipped by its client_id, so running it again copies nothing. `dry`: counts
 * only, nothing is made or written (a person with no Inbox yet shows inbox null). The channel rooms stay as they are.
 */
export async function moveChannels(
  env: Env,
  dry: boolean,
): Promise<ChannelMove[]> {
  const rows = await env.DB.prepare(
    `SELECT id, owner FROM books WHERE id GLOB 'ch*' AND owner IS NOT NULL ORDER BY created_at`,
  ).all<{ id: string; owner: string }>();
  const out: ChannelMove[] = [];
  for (const row of rows.results) {
    if (!isChatChannelId(row.id)) continue;
    const email = row.owner.toLowerCase();
    const items = await bookStub(env, row.id).channelExport(row.id);
    const found = await env.DB.prepare(
      `SELECT b.id FROM members m JOIN books b ON b.id = m.book_id WHERE m.email = ?1 AND b.owner = ?1 AND b.id GLOB 'si*'`,
    )
      .bind(email)
      .first<{ id: string }>();
    const inbox =
      found && isSmartInboxId(found.id)
        ? found.id
        : dry
          ? null
          : await inboxRoomOf(env, email);
    const heldFiles = new Map(
      (inbox ? await bookStub(env, inbox).noticesHeld(inbox) : []).map((n) => [
        n.id,
        new Set(n.files),
      ]),
    );
    const held = new Set(heldFiles.keys());
    const todo = items.filter(
      (item) => !held.has(item.id) && (item.text.trim() || item.files.length), // raw-text: empty notices are not copied
    );
    // The old mirror's copy of a message with files had only a link to the channel: its files go onto that copy.
    const bare = items
      .filter((item) => held.has(item.id))
      .map((item) => ({
        id: item.id,
        files: item.files.filter((f) => !heldFiles.get(item.id)!.has(f.id)),
      }))
      .filter((item) => item.files.length);
    const move: ChannelMove = {
      email,
      channel: row.id,
      inbox,
      total: items.length,
      held: items.filter((item) => held.has(item.id)).length,
      copy: todo.length,
      attach: bare.length,
    };
    if (!dry && inbox && (todo.length || bare.length)) {
      for (const f of [...todo, ...bare].flatMap((item) => item.files)) {
        const to = `${inbox}/${f.id}`;
        if (await env.FILES.head(to)) continue;
        const obj = await env.FILES.get(`${row.id}/${f.id}`);
        if (!obj) continue;
        await env.FILES.put(to, await obj.arrayBuffer(), {
          httpMetadata: obj.httpMetadata,
          customMetadata: obj.customMetadata,
        });
      }
      if (todo.length)
        move.copied = await bookStub(env, inbox).importNotices(inbox, todo);
      if (bare.length)
        move.attached = await bookStub(env, inbox).attachNoticeFiles(
          inbox,
          bare,
        );
    }
    out.push(move);
  }
  return out;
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

/** One legacy channel at its deletion: whether its owner's Inbox holds every message, each with the same files. */
export type ChannelDelete = {
  email: string;
  channel: string;
  total: number;
  covered: number;
  deleted: boolean;
};

/**
 * Deletes the legacy chat channels once their Inboxes hold them (Gimenes, deco.chat msg 3219, after the move). A channel
 * is deleted only when every message with text or files has its copy in the owner's Inbox (client_id
 * CHAT_NOTICE_PREFIX + its id) with the same files; one that is not covered stays. The deletion is the app's own
 * (deleteRoom: the room marked deleted, its members, waits and seats gone, the Book closed). `dry`: the check only.
 */
export async function deleteChannels(
  env: Env,
  dry: boolean,
): Promise<ChannelDelete[]> {
  const rows = await env.DB.prepare(
    `SELECT id, owner FROM books WHERE id GLOB 'ch*' AND owner IS NOT NULL AND deleted_at IS NULL ORDER BY created_at`,
  ).all<{ id: string; owner: string }>();
  const out: ChannelDelete[] = [];
  for (const row of rows.results) {
    if (!isChatChannelId(row.id)) continue;
    const email = row.owner.toLowerCase();
    const items = (await bookStub(env, row.id).channelExport(row.id)).filter(
      (item) => item.text.trim() || item.files.length, // raw-text: empty notices were never copied
    );
    const found = await env.DB.prepare(
      `SELECT b.id FROM members m JOIN books b ON b.id = m.book_id WHERE m.email = ?1 AND b.owner = ?1 AND b.id GLOB 'si*'`,
    )
      .bind(email)
      .first<{ id: string }>();
    const held = new Map(
      (found && isSmartInboxId(found.id)
        ? await bookStub(env, found.id).noticesHeld(found.id)
        : []
      ).map((n) => [n.id, new Set(n.files)]),
    );
    let covered = 0;
    for (const item of items) {
      const files = held.get(item.id);
      if (!files || !item.files.every((f) => files.has(f.id))) continue;
      // The bytes too: each file is served from the Inbox's own storage, not the channel's.
      const stored = await Promise.all(
        item.files.map((f) => env.FILES.head(`${found!.id}/${f.id}`)),
      );
      if (stored.every(Boolean)) covered++;
    }
    const done = covered === items.length;
    const deleted =
      done && !dry
        ? "ok" in (await deleteRoom(env, row.id, email, false, true))
        : false;
    out.push({ email, channel: row.id, total: items.length, covered, deleted });
  }
  return out;
}
