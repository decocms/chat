// The one place that makes a `users` row. A first sign-in reaches it from several requests at once (the Studio callback,
// the picture's copy, the first pages): D1 lets one INSERT make the row, and the same transaction writes its `signup`
// event, so each account has exactly one.
import type { Env } from "./index";
import { emitOtelLog } from "./track";

/** A new users.uid: 13 random bytes as 26 lowercase hex (shared/inline/urls.ts UID_RE). */
const newUid = () => Array.from(crypto.getRandomValues(new Uint8Array(13)), (b) => b.toString(16).padStart(2, "0")).join("");

type UserEnv = Pick<Env, "DB"> & Partial<Pick<Env, "OTEL_ENDPOINT" | "OTEL_AUTH_TOKEN" | "DECO_ENV_NAME">>;

/** The person's row, made now when there is none. `name` fills an empty name and never replaces one. `sent`: the
 *  signup's copy to the collector, which can take seconds: keep it in waitUntil, never before an answer. */
export async function ensureUser(
  env: UserEnv,
  email: string,
  opts: { name?: string } = {},
): Promise<{ uid: string | null; created: boolean; sent: Promise<void> }> {
  email = email.toLowerCase();
  const name = opts.name || null, uid = newUid(), now = Date.now();
  const rows = await env.DB.batch<{ uid: string | null }>([
    env.DB.prepare(`INSERT INTO users (email, created_at, name, uid) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING`).bind(email, now, name, uid),
    // Only when the row is the one made above: its uid is ours.
    env.DB.prepare(`INSERT INTO events (name, user, ts) SELECT 'signup', email, ?2 FROM users WHERE email = ?1 AND uid = ?3`).bind(email, now, uid),
    // The event's product row, as track() writes it for the others (src/productData.ts).
    env.DB.prepare(`INSERT INTO person_last (email, what, ts) SELECT email, 'seen', ?2 FROM users WHERE email = ?1 AND uid = ?3
      ON CONFLICT (email, what) DO UPDATE SET ts = max(ts, excluded.ts)`).bind(email, now, uid),
    env.DB.prepare(`UPDATE users SET name = ?1 WHERE email = ?2 AND name IS NULL AND ?1 IS NOT NULL`).bind(name, email),
    env.DB.prepare(`SELECT uid FROM users WHERE email = ?`).bind(email),
  ]);
  const kept = rows.at(-1)?.results[0]?.uid ?? null;
  const created = kept === uid;
  return { uid: kept, created, sent: created ? emitOtelLog(env, "signup", email) : Promise.resolve() };
}

const known = new Set<string>();
/** ensureUser for each signed-in request: once per isolate and person, and again after a failure. Never throws. */
export async function seeUser(env: UserEnv, email: string) {
  if (known.has(email)) return;
  known.add(email);
  await ensureUser(env, email).then((r) => r.sent, () => void known.delete(email));
}
