// The position of an Inbox page (GET /api/inbox/threads): the last row's (ts, book_id, thread), in the list's order,
// newest first. The Worker writes and reads it (src/forYou.ts); the web compares two of them, to know which rows a page
// covers (web/features/application/inbox.ts). Other clients send it back as it came.
export type ForYouCursor = { ts: number; book: string; thread: string };
export const encodeCursor = (c: ForYouCursor) =>
  btoa(JSON.stringify([c.ts, c.book, c.thread]))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export function decodeCursor(
  text: string | null | undefined,
): ForYouCursor | null {
  if (!text || text.length > 200) return null;
  try {
    const value: unknown = JSON.parse(
      atob(text.replace(/-/g, "+").replace(/_/g, "/")),
    );
    if (
      Array.isArray(value) &&
      typeof value[0] === "number" &&
      Number.isFinite(value[0]) &&
      typeof value[1] === "string" &&
      typeof value[2] === "string"
    )
      return { ts: value[0], book: value[1], thread: value[2] };
  } catch {}
  return null;
}
/** The place `a` comes after `b` in the list: the order of FOR_YOU_PAGE_SQL. */
export const cursorAfter = (a: ForYouCursor, b: ForYouCursor) =>
  a.ts !== b.ts
    ? a.ts < b.ts
    : a.book !== b.book
      ? a.book < b.book
      : a.thread < b.thread;
