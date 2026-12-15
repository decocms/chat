// The smart Inbox: one private room per person, where they and their agents go through what waits for them. An ordinary
// room (chat, threads, a doc), but nobody else is ever in it: shared/dm.ts closedRoom refuses each way in, and isMember
// (src/rooms.ts) asks for the owner. It is in no list of rooms: the app opens it from its own button.
import { isSmartInboxId } from "../shared/dm";
import { dmId } from "./dm";
import { smartInboxOn } from "./flags";
import type { Env } from "./index";
import { bookStub } from "./rooms";

/** Opens your smart Inbox and returns its room; null without the flag. The id comes from your email and the secret, as
 *  a DM's does, so two tabs at once write the same rows. A room made under an older secret is found by its row. */
export async function openSmartInbox(
  env: Env,
  email: string,
  en: boolean,
): Promise<string | null> {
  if (!(await smartInboxOn(env, email))) return null;
  const me = email.toLowerCase();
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
