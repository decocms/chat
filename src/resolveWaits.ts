import "server-only";

/** One D1 statement of a ✓ in the Inbox, scoped to the signed-in person. */
export type ResolveStatement = { query: string; binds: (string | number)[] };
export type ResolveItem = { book_id: string; ref: string; thread?: string };

/** What a ✓ deletes (POST /api/waits/resolve and resolve-many).
 *
 *  - A wait (m, a, b, r, t) is deleted by its ref; a held @mention (d<msg>) leaves digest_items.
 *  - An ask (m<msg>) also takes its held @mention: the Inbox hides a mention while the message has a wait, so a mention
 *    left behind came back as a new row once the wait was gone (Valls, 2/12).
 *  - With `thread` (the Inbox's row is the whole thread), a message ref also takes every older ask, answer and held
 *    @mention of that thread: the waits list is capped (rooms.ts waitsFor, 60 rows), so the app never had the older
 *    ones, and they surfaced as the thread's row again after it was resolved. */
export function resolveStatements(email: string, item: ResolveItem): ResolveStatement[] {
  const kind = item.ref[0];
  const id = /^[mabrd]\d+$/.test(item.ref) ? Number(item.ref.slice(1)) : NaN;
  if (item.thread && Number.isSafeInteger(id) && (kind === "m" || kind === "r" || kind === "d"))
    return [
      {
        query: `DELETE FROM waits WHERE book_id = ? AND email = ? AND thread = ? AND (ref = ? OR ((ref LIKE 'm%' OR ref LIKE 'r%') AND CAST(substr(ref, 2) AS INTEGER) <= ?))`,
        binds: [item.book_id, email, item.thread, item.ref, id],
      },
      {
        query: `DELETE FROM digest_items WHERE book_id = ? AND email = ? AND thread = ? AND msg_id <= ?`,
        binds: [item.book_id, email, item.thread, id],
      },
    ];
  if (kind === "d")
    return [{ query: `DELETE FROM digest_items WHERE book_id = ? AND msg_id = ? AND email = ?`, binds: [item.book_id, id, email] }];
  const wait = { query: `DELETE FROM waits WHERE book_id = ? AND ref = ? AND email = ?`, binds: [item.book_id, item.ref, email] };
  return kind === "m"
    ? [wait, { query: `DELETE FROM digest_items WHERE book_id = ? AND msg_id = ? AND email = ?`, binds: [item.book_id, id, email] }]
    : [wait];
}

/** What reading one thread up to a message deletes (POST /api/books/:id/read with a thread): the asks and mentions
 *  (m) and answers (r) that waited on you in that thread for a message up to `upTo`, and the held @mentions there. Your
 *  Claude's open questions (a) and ⏸ blocks (b) stay: reading is not answering them. Open threads (e) and tasks in
 *  review (t) stay too: they are work, not messages. */
export function threadReadStatements(email: string, bookId: string, thread: string, upTo: number): ResolveStatement[] {
  return [
    {
      query: `DELETE FROM waits WHERE book_id = ? AND email = ? AND thread = ? AND (ref LIKE 'm%' OR ref LIKE 'r%') AND CAST(substr(ref, 2) AS INTEGER) <= ?`,
      binds: [bookId, email, thread, upTo],
    },
    {
      query: `DELETE FROM digest_items WHERE book_id = ? AND email = ? AND thread = ? AND msg_id <= ?`,
      binds: [bookId, email, thread, upTo],
    },
  ];
}
