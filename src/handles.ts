// One namespace for @handles: a person's (users.handle) and a channel bot's (its seat name in every room it is in) are
// never the same text. D1 `handles` holds one row per key (shared/mention.ts handleKey: case, accents, NFKC, and `.`,
// `_`, `-` read as one), so two writers cannot take one key: each write of users.handle or of a bot's name goes in one
// D1 batch with its INSERT here, and a batch is a transaction. Agents are not here: their full form
// (`<handle>-<agent>`) is derived and per room, checked by shared/refs/collide.ts. Webhooks are not here: no one
// mentions them. Reserved words are in code (shared/mention.ts reservedHandle), not rows.
// Kinds: `person` (owner = email), `bot` (owner = the bot's synthetic email, shared/channelBot.ts), `hold` (a person's
// old key after a change, kept for NAME_KEEP so no one else takes it at once; owner = that person).
import { NAME_KEEP } from "../shared/agentNames";
import { CHANNEL_KIND } from "../shared/channelBot";
import { handleKey, reservedHandle } from "../shared/mention";
import { LIVE_SEAT } from "./liveSeat";

/** What holds a key, as an answer says it: only the kind, never who (no answer tells who exists). */
export type TakenBy = "person" | "bot" | "agent" | "reserved";

export const HANDLES_TABLE = `CREATE TABLE IF NOT EXISTS handles (key TEXT PRIMARY KEY, handle TEXT NOT NULL, kind TEXT NOT NULL, owner TEXT NOT NULL, until INTEGER, created_at INTEGER NOT NULL)`;
/** One live handle per person and per bot (holds are not counted). */
export const HANDLES_OWNER_INDEX = `CREATE UNIQUE INDEX IF NOT EXISTS handles_owner ON handles (kind, owner) WHERE kind != 'hold'`;

/** handleKey in SQL, for a value that is already folded ASCII (users.handle, a seat name): `.` and `_` to `-`, runs
 *  of `-` to one (24 characters at most, so five passes are enough), no `-` at the ends. */
export const sqlKey = (column: string) => {
  let out = `replace(replace(lower(${column}), '.', '-'), '_', '-')`;
  for (let i = 0; i < 5; i++) out = `replace(${out}, '--', '-')`;
  return `trim(${out}, '-')`;
};

// TEMPORARY (unique handles PR): fills `handles` from the data that exists, once. Each run is idempotent (INSERT OR
// IGNORE), so it may run with every schema change until the follow-up PR removes it after it has run in production.
// People first, oldest account first: on a key that two people share (`dex.silva` and `dex-silva`), the older one has
// it. Then the channel bots, each by the name it has in most rooms: a bot whose key a person has gets no row, and keeps
// its name until the one-off rename (scripts/handles-audit.ts).
export const HANDLES_BACKFILL = [
  `INSERT OR IGNORE INTO handles (key, handle, kind, owner, created_at)
   SELECT ${sqlKey("handle")}, handle, 'person', email, coalesce(created_at, 0) FROM users
   WHERE handle IS NOT NULL AND ${sqlKey("handle")} != '' ORDER BY created_at IS NULL, created_at, email`,
  `INSERT OR IGNORE INTO handles (key, handle, kind, owner, created_at)
   SELECT ${sqlKey("name")}, name, 'bot', email, 0 FROM (
     SELECT ra.email, ra.name, count(*) AS n FROM room_agents ra
     WHERE ra.kind = '${CHANNEL_KIND}' AND ${LIVE_SEAT("ra")} AND ra.name IS NOT NULL
     GROUP BY ra.email, ra.name ORDER BY n DESC, ra.email)
   WHERE ${sqlKey("name")} != ''`,
];

type Holder = { kind: string; owner: string };
const holderOf = (db: D1Database, key: string, now: number) =>
  db
    .prepare(
      `SELECT kind, owner FROM handles WHERE key = ? AND (kind != 'hold' OR until > ?)`,
    )
    .bind(key, now)
    .first<Holder>();
const takenBy = (h: Holder | null, fallback: TakenBy = "person"): TakenBy =>
  h?.kind === "bot" ? "bot" : h ? "person" : fallback;

/** Who has `handle`'s key, other than `self` (an email or a bot's email): a reserved word, a person (or their recent
 *  old handle), a bot. A person who has no handle yet and whose email starts with it (`dex@…` for `dex`) counts as
 *  that person: their @ is theirs before it is made (src/profile.ts ensureHandle). A person whose users.handle has
 *  no row counts too (the backfill's loser on a shared key, or a handle an old isolate wrote after the backfill ran).
 *  null = free. */
export async function handleHolder(
  db: D1Database,
  handle: string,
  self?: string,
  now = Date.now(),
): Promise<TakenBy | null> {
  const key = handleKey(handle);
  if (!key || reservedHandle(key)) return "reserved";
  const h = await holderOf(db, key, now);
  if (h && h.owner !== self) return takenBy(h);
  const waiting = await db
    .prepare(
      `SELECT 1 AS x FROM users WHERE email != ?2 AND (
         (handle IS NULL AND instr(email, '@') > 1 AND ${sqlKey("substr(email, 1, instr(email, '@') - 1)")} = ?1)
         OR (handle IS NOT NULL AND ${sqlKey("handle")} = ?1)) LIMIT 1`,
    )
    .bind(key, self ?? "")
    .first();
  return waiting ? "person" : null;
}

/** A person's first handle (ensureHandle): the row and users.handle together, only while users.handle is NULL. true =
 *  theirs now; false = the key is taken (or another write set their handle first: read it again). */
export async function claimFirstHandle(
  db: D1Database,
  email: string,
  handle: string,
  now = Date.now(),
): Promise<boolean> {
  const key = handleKey(handle);
  if (!key) return false;
  try {
    const r = await db.batch([
      db
        .prepare(`DELETE FROM handles WHERE kind = 'hold' AND until <= ?`)
        .bind(now),
      db
        .prepare(
          `INSERT INTO handles (key, handle, kind, owner, created_at) SELECT ?1, ?2, 'person', ?3, ?4 WHERE EXISTS (SELECT 1 FROM users WHERE email = ?3 AND handle IS NULL)`,
        )
        .bind(key, handle, email, now),
      db
        .prepare(
          `UPDATE users SET handle = ?1 WHERE email = ?2 AND handle IS NULL`,
        )
        .bind(handle, email),
    ]);
    return !!r[2]?.meta?.changes;
  } catch {
    return false;
  }
}

/** A person changes their handle: the new key is theirs and the old one is held for NAME_KEEP (only they can take it
 *  back in that time). One batch: if the key is taken, nothing changes. */
export async function changeHandle(
  db: D1Database,
  email: string,
  handle: string,
  now = Date.now(),
): Promise<true | TakenBy> {
  const key = handleKey(handle);
  if (!key || reservedHandle(key)) return "reserved";
  try {
    await db.batch([
      db
        .prepare(
          `DELETE FROM handles WHERE kind = 'hold' AND (until <= ?1 OR (owner = ?2 AND key = ?3))`,
        )
        .bind(now, email, key),
      db
        .prepare(
          `DELETE FROM handles WHERE kind = 'person' AND owner = ? AND key = ?`,
        )
        .bind(email, key),
      db
        .prepare(
          `UPDATE handles SET kind = 'hold', until = ? WHERE kind = 'person' AND owner = ?`,
        )
        .bind(now + NAME_KEEP, email),
      db
        .prepare(
          `INSERT INTO handles (key, handle, kind, owner, created_at) VALUES (?, ?, 'person', ?, ?)`,
        )
        .bind(key, handle, email, now),
      db
        .prepare(`UPDATE users SET handle = ? WHERE email = ?`)
        .bind(handle, email),
    ]);
    return true;
  } catch {
    return takenBy(await holderOf(db, key, now).catch(() => null));
  }
}

/** A channel bot's handle, the same in every room (null = it has none yet: a new bot, or an old one whose name a
 *  person has, until the one-off rename). */
export const botHandle = (db: D1Database, botEmail: string) =>
  db
    .prepare(`SELECT handle FROM handles WHERE kind = 'bot' AND owner = ?`)
    .bind(botEmail)
    .first<{ handle: string }>()
    .then((r) => r?.handle ?? null);

/** Take `handle` for a bot. true = its own now. */
export async function claimBotHandle(
  db: D1Database,
  botEmail: string,
  handle: string,
  now = Date.now(),
): Promise<true | TakenBy> {
  const key = handleKey(handle);
  if (!key || reservedHandle(key)) return "reserved";
  try {
    await db.batch([
      db
        .prepare(`DELETE FROM handles WHERE kind = 'hold' AND until <= ?`)
        .bind(now),
      db
        .prepare(
          `INSERT INTO handles (key, handle, kind, owner, created_at) VALUES (?, ?, 'bot', ?, ?)`,
        )
        .bind(key, handle, botEmail, now),
    ]);
    return true;
  } catch {
    return takenBy(await holderOf(db, key, now).catch(() => null), "bot");
  }
}

/** The bot left its last room: its handle is free again. */
export const releaseBotHandle = (db: D1Database, botEmail: string) =>
  db
    .prepare(`DELETE FROM handles WHERE kind = 'bot' AND owner = ?`)
    .bind(botEmail)
    .run();

/** `base` with a suffix, cut so the whole fits in `max` characters (a seat name is 24 at most). */
export const withSuffix = (base: string, suffix: string, max = 24) =>
  `${base.slice(0, max - suffix.length).replace(/-+$/, "")}${suffix}`;
