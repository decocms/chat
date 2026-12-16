// A company's custom emoji (shared/customEmoji.ts): D1 `custom_emoji` lists them, R2 keeps each picture at
// `emoji/<company domain>/<name>`. Anyone with an email of the company (orgDomain, aliases too) adds one and removes
// any: the company has no admin. Only D1 and the bucket here, so the rules run in bun tests.
import { customEmojiKey, customEmojiNameProblem } from "../shared/customEmoji";
import { EMOJI } from "../shared/emoji";
import type { CustomEmoji } from "../shared/schemas";
import { putAvatar, type PictureStore } from "./avatarStore";
import { orgDomain } from "./orgDomains";

export const CUSTOM_EMOJI_SCHEMA = `CREATE TABLE IF NOT EXISTS custom_emoji (org TEXT NOT NULL, name TEXT NOT NULL, added_by TEXT NOT NULL, added_at INTEGER NOT NULL, PRIMARY KEY (org, name))`;

export const customEmojiObject = (org: string, name: string) =>
  `emoji/${org}/${name}`;

type Row = { org: string; name: string; added_by: string; added_at: number };
const view = (r: Row): CustomEmoji => ({
  name: r.name,
  key: customEmojiKey(r.org, r.name),
  added_by: r.added_by,
  added_at: r.added_at,
});

/** Your company's custom emoji, by name. `org` null: a free email provider has no company and no custom emoji. */
export async function listCustomEmoji(db: D1Database, email: string) {
  const org = await orgDomain(db, email);
  if (!org) return { org, emoji: [] };
  const rows = await db
    .prepare(`SELECT * FROM custom_emoji WHERE org = ? ORDER BY name`)
    .bind(org)
    .all<Row>();
  return { org, emoji: rows.results.map(view) };
}

/** One custom emoji of your company by its name, or null. */
export async function findCustomEmoji(
  db: D1Database,
  email: string,
  name: string,
) {
  const org = await orgDomain(db, email);
  if (!org) return null;
  const row = await db
    .prepare(`SELECT * FROM custom_emoji WHERE org = ? AND name = ?`)
    .bind(org, name)
    .first<Row>();
  return row ? view(row) : null;
}

/** Adds a custom emoji to your company. The picture is already checked (src/avatarStore.ts avatarProblem). A name in
 *  use is refused: a picture changes by remove and add, never under a reaction that people already see. */
export async function addCustomEmoji(
  store: { DB: D1Database; FILES: PictureStore },
  email: string,
  name: string,
  img: { type: string; body: ArrayBuffer },
  now = Date.now(),
): Promise<CustomEmoji | { error: string; status: 400 | 409 }> {
  const org = await orgDomain(store.DB, email);
  if (!org)
    return {
      error: "Sign in with a company email to add custom emoji.",
      status: 400,
    };
  const problem = customEmojiNameProblem(name);
  if (problem) return { error: problem, status: 400 };
  const added = await store.DB.prepare(
    `INSERT INTO custom_emoji (org, name, added_by, added_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
  )
    .bind(org, name, email, now)
    .run();
  if (!added.meta.changes)
    return { error: `:${name}: is already in use.`, status: 409 };
  try {
    await putAvatar(store.FILES, customEmojiObject(org, name), img);
  } catch (error) {
    await store.DB.prepare(
      `DELETE FROM custom_emoji WHERE org = ? AND name = ?`,
    )
      .bind(org, name)
      .run();
    throw error;
  }
  return view({ org, name, added_by: email, added_at: now });
}

/** Removes a custom emoji of your company. The reactions with it stay and show its `:name:`. False: no such emoji. */
export async function removeCustomEmoji(
  store: { DB: D1Database; FILES: PictureStore },
  email: string,
  name: string,
) {
  const org = await orgDomain(store.DB, email);
  if (!org) return false;
  // The picture first: while the row is still there, nobody can add the name again, so this never deletes the
  // picture of a new emoji with the same name. A failed row delete leaves an emoji that shows its :name:; remove again.
  await store.FILES.delete(customEmojiObject(org, name));
  const gone = await store.DB.prepare(
    `DELETE FROM custom_emoji WHERE org = ? AND name = ?`,
  )
    .bind(org, name)
    .run();
  return !!gone.meta.changes;
}

/** The company still has this custom emoji: a new reaction with it is allowed (src/book.ts react). */
export async function customEmojiExists(
  db: D1Database,
  emoji: { org: string; name: string },
) {
  return !!(await db
    .prepare(`SELECT 1 AS x FROM custom_emoji WHERE org = ? AND name = ?`)
    .bind(emoji.org, emoji.name)
    .first());
}

/** What an agent's `react` sends to the room: an emoji or a custom key as it is, a `:shortcode:` (shared/emoji.ts) as
 *  its emoji, and any other `:name:` as the custom emoji of its human's company. */
export async function reactionOf(
  db: D1Database,
  email: string,
  text: string,
): Promise<string | { error: string }> {
  text = text.trim();
  const name = /^:([a-z0-9_+-]{1,32}):$/.exec(text)?.[1];
  if (!name) return text;
  if (Object.hasOwn(EMOJI, name)) return EMOJI[name as keyof typeof EMOJI];
  const found = await findCustomEmoji(db, email, name);
  return found
    ? found.key
    : {
        error: `No emoji :${name}:, standard or custom of your human's company. Send the emoji itself, like 👍.`,
      };
}
