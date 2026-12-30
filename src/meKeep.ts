// What /api/me keeps between reads when only room activity changed (src/person.ts, src/services.ts meFor).
// A poke is a new cache generation ("gen"): the next /api/me reads D1 again. Most pokes are room activity (a message,
// an unread, a read, a ✻, a wait): they never change who is in your rooms. Those keep the structure of the last
// answer, the people you share rooms with and each room's member list, and the next read takes them from it instead of
// reading them again (the two costliest reads of meFor). A poke that may change them (a join, a leave, a profile) is a
// new structure generation ("pgen") too, and drops it.
// A separate file so `bun test` can run it without `cloudflare:workers`.

/** What a PUT of a fresh answer does in the Person DO.
 *  - "fresh": no poke since its read began: it is the cached answer (a hit until the next poke).
 *  - "structure": only activity pokes since its read began: it is no hit, but its people and member lists are as
 *    fresh as a new read's, so it is kept for them (stale). In a busy room pokes come faster than a read, so without
 *    this the answer never landed and every read was full.
 *  - "drop": a structure poke since its read began, or a newer answer is kept already. */
export function putKind(
  read: { gen: number; pgen: number | null },
  now: { gen: number; pgen: number },
  kept: { stale?: true; gen?: number } | undefined,
): "fresh" | "structure" | "drop" {
  if (read.gen === now.gen) return "fresh";
  if (read.pgen === null || read.pgen !== now.pgen || read.gen > now.gen) return "drop";
  if (!kept) return "structure";
  // A kept answer that is a hit, or a structure read at a newer generation than this one, stays.
  return kept.stale && (kept.gen ?? -1) < read.gen ? "structure" : "drop";
}

/** Each room's member list in a kept answer (`books[].members`, the comma list meFor reads). */
export function keptMembers(body: unknown): Map<string, string | null> | null {
  const books = (body as { books?: unknown } | null)?.books;
  if (!Array.isArray(books)) return null;
  const out = new Map<string, string | null>();
  for (const b of books) {
    const { id, members } = (b ?? {}) as { id?: unknown; members?: unknown };
    if (typeof id === "string" && (typeof members === "string" || members === null)) out.set(id, members);
  }
  return out;
}

/** The member lists of the rooms a kept answer does not list (?1: a JSON array of room ids), by the members key. */
export const MEMBERS_OF_SQL = `SELECT book_id, group_concat(email) AS members FROM members WHERE book_id IN (SELECT value FROM json_each(?1)) GROUP BY book_id`;
