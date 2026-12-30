import "server-only";

/** One D1 statement of a ✓ in the Inbox, scoped to the signed-in person. */
export type ResolveStatement = { query: string; binds: (string | number)[] };
export type ResolveItem = { book_id: string; ref: string; thread?: string };

/** What a ✓ deletes (POST /api/waits/resolve and resolve-many).
 *
 *  - A wait (m, a, b, r, t, u) is deleted by its ref; a held @mention (d<msg>) leaves digest_items.
 *  - An ask (m<msg>) also takes its held @mention: the Inbox hides a mention while the message has a wait, so a mention
 *    left behind came back as a new row once the wait was gone (Valls, 2/12).
 *  - With `thread` (the Inbox's row is the whole thread), a message ref also takes every older ask, answer and held
 *    @mention of that thread: the waits list is capped (rooms.ts waitsFor, 60 rows), so the app never had the older
 *    ones, and they surfaced as the thread's row again after it was resolved.
 *  - What is unread for you (u<thread>) is the room's to clear (resolvedReads): no D1 statement here.
 *  - A broadcast's wait (c<task>) goes only when its task is done: the ✓ does that in the room, no D1 statement here. */
export function resolveStatements(email: string, item: ResolveItem): ResolveStatement[] {
  const kind = item.ref[0];
  // A broadcast's wait (c<task>) is its room's: the ✓ marks it done there (POST /api/waits/resolve, Book.broadcastCheck).
  if (kind === "u" || kind === "c") return [];
  const id = /^[mabrd]\d+$/.test(item.ref) ? Number(item.ref.slice(1)) : NaN;
  if (item.thread && Number.isSafeInteger(id) && (kind === "m" || kind === "d"))
    return [
      {
        query: `DELETE FROM waits WHERE book_id = ? AND email = ? AND thread = ? AND (ref = ? OR (ref LIKE 'm%' AND CAST(substr(ref, 2) AS INTEGER) <= ?))`,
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

/** The conversations a ✓ reads (each once): a u<thread> wait, or the Inbox's whole-thread row (`thread`). The room
 *  reads them (Book.readThreadFor), the one writer of what is unread for you (thread_reads.ping_id): a D1 delete alone
 *  would leave the room counting it unread, and its next message would not come back. */
export function resolvedReads(items: readonly ResolveItem[]): { book_id: string; thread: string }[] {
  const out = new Map<string, { book_id: string; thread: string }>();
  for (const item of items) {
    const thread = item.ref.startsWith("u") ? item.ref.slice(1) : item.thread;
    if (thread) out.set(`${item.book_id}/${thread}`, { book_id: item.book_id, thread });
  }
  return [...out.values()];
}
