// The one place that makes a `users` row. A first sign-in reaches it from several requests at once (the Studio callback,
// the picture's copy, the first pages): D1 lets one INSERT make the row, and only that caller counts the `signup`.
import type { Env } from "./index";
import { track } from "./track";

/** A new users.uid in SQL: 13 random bytes as 26 lowercase hex (shared/inline/urls.ts UID_RE), set on insert. */
const USER_UID = "lower(hex(randomblob(13)))";

/** The person's row, made now when there is none. `name` fills an empty name and never replaces one. */
export async function ensureUser(
  env: Pick<Env, "DB">,
  email: string,
  opts: { name?: string } = {},
): Promise<{ uid: string | null; created: boolean }> {
  email = email.toLowerCase();
  const name = opts.name || null;
  const [made, , row] = await env.DB.batch<{ uid: string | null }>([
    env.DB.prepare(
      `INSERT INTO users (email, created_at, name, uid) VALUES (?, ?, ?, ${USER_UID}) ON CONFLICT (email) DO NOTHING RETURNING uid`,
    ).bind(email, Date.now(), name),
    env.DB.prepare(
      `UPDATE users SET name = ?1 WHERE email = ?2 AND name IS NULL AND ?1 IS NOT NULL`,
    ).bind(name, email),
    env.DB.prepare(`SELECT uid FROM users WHERE email = ?`).bind(email),
  ]);
  const created = !!made?.results.length;
  if (created) await track(env, "signup", { user: email });
  return { uid: row?.results[0]?.uid ?? null, created };
}

const known = new Set<string>();
/** ensureUser for each signed-in request: once per isolate and person, and again after a failure. Never throws. */
export async function seeUser(env: Pick<Env, "DB">, email: string) {
  if (known.has(email)) return;
  known.add(email);
  await ensureUser(env, email).catch(() => known.delete(email));
}
