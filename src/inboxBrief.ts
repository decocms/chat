// The smart Inbox's summary of the day (shared/inboxBrief.ts): the reads behind it. D1 only (the waits of the catch-up
// e-mail and the open for_you rows of the Inbox), plus one call to each room of a stuck thread (at most
// BRIEF_MAX.stuck + 3) to find who you wait on there. No model. Book.inboxBrief posts it.
import {
  BRIEF_MAX,
  classifyBrief,
  type InboxBrief,
} from "../shared/inboxBrief";
import {
  FOR_YOU_READ_SQL,
  FOR_YOU_OPEN_MAX,
  inboxThread,
  type ForYouRow,
} from "./forYou";
import type { Env } from "./index";
import { bookStub, waitsFor } from "./rooms";

/** Who a stuck thread waits on, as found before: key → `${ts}|${email}` (the thread's last time, so a new line asks
 *  again). The Book keeps it, so an open of the Inbox asks no room twice for the same line. */
export type WhoCache = Record<string, string>;

export async function buildBrief(
  env: Env,
  email: string,
  now = Date.now(),
  snoozed: Readonly<Record<string, number>> = {},
  cache: WhoCache = {},
  kept: Readonly<Record<string, number>> = {},
): Promise<{ brief: InboxBrief; cache: WhoCache }> {
  const db = env.DB;
  const [waits, open, me] = await Promise.all([
    waitsFor(db, email),
    db
      .prepare(FOR_YOU_READ_SQL)
      .bind(email, 0, FOR_YOU_OPEN_MAX)
      .all<ForYouRow>()
      .then((r) => r.results),
    db
      .prepare(`SELECT name FROM users WHERE email = ?`)
      .bind(email)
      .first<{ name: string | null }>(),
  ]);
  const brief = classifyBrief({
    me: email,
    name: me?.name ?? null,
    waits,
    threads: open.map(inboxThread),
    now,
    snoozed,
    kept,
  });
  // The person each stuck thread waits on: the last other person who wrote there. None (only you wrote): not stuck.
  const candidates = brief.stuck.slice(0, BRIEF_MAX.stuck + 3);
  const next: WhoCache = {};
  const found = await Promise.all(
    candidates.map(async (s) => {
      const known = cache[s.key];
      if (known?.startsWith(`${s.since}|`)) {
        next[s.key] = known;
        return known.slice(String(s.since).length + 1) || null;
      }
      const who = await bookStub(env, s.book)
        .briefWho(s.book, s.thread, email)
        .catch(() => null);
      next[s.key] = `${s.since}|${who ?? ""}`;
      return who;
    }),
  );
  const emails = [...new Set(found.filter((e): e is string => !!e))];
  const people = emails.length
    ? (
        await db
          .prepare(
            `SELECT email, name, handle FROM users WHERE email IN (${emails.map(() => "?").join(",")})`,
          )
          .bind(...emails)
          .all<{ email: string; name: string | null; handle: string | null }>()
      ).results
    : [];
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const stuck = candidates
    .map((s, i) => {
      const email = found[i];
      if (!email) return null;
      const p = byEmail.get(email);
      const name = (p?.name?.trim() || email.split("@")[0] || email).split(
        /\s+/,
      )[0]!;
      return {
        ...s,
        who: { email, name, ...(p?.handle ? { handle: p.handle } : {}) },
      };
    })
    .filter((s) => s !== null)
    .slice(0, BRIEF_MAX.stuck);
  return {
    brief: { ...brief, stuck, total: { ...brief.total, stuck: stuck.length } },
    cache: next,
  };
}
