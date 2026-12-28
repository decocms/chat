// "Sala privada" (Gui, 2026-12-28): a room for sensitive subjects (HR, legal, finance), like a browser's private window.
// It is chosen when the room is made and never changes (books.private = 1). It is not in the search of anybody
// outside the room, an agent reads it only where its own seat is on, and a person comes in only by an invite of the
// owner that the owner confirmed in the app by typing the room's name. The rules are on the server: an older client
// cannot open a way in. It is not end-to-end encrypted: the operators of deco.chat still have technical access.
// Browser-safe: no Worker types.

/** The part of D1 that isPrivateRoom reads (so the rule runs in bun tests and in the Book). */
type FirstDb = {
  prepare(sql: string): {
    bind(...values: unknown[]): { first<T>(): Promise<T | null> };
  };
};

/** SQL: 1 when the room with id expression `id` (`b.id`, `?1`) is a Sala privada, else 0. */
export const PRIVATE_SQL = (id: string) =>
  `coalesce((SELECT p_b.private FROM books p_b WHERE p_b.id = ${id}), 0)`;

/** True when the room is a Sala privada. The one place that answers it from D1. */
export const isPrivateRoom = async (db: FirstDb, id: string) =>
  !!(await db
    .prepare(`SELECT 1 AS x FROM books WHERE id = ? AND private = 1`)
    .bind(id)
    .first<{ x: number }>());

/** Why an invite into a Sala privada is refused: only its owner invites, from the app, after typing its name. */
export const PRIVATE_INVITE_REFUSED =
  "this is a private room: only its owner invites people, in the app, after confirming the room's name";

/** The words the owner types match the room's name: the same letters, case and accents aside. An empty name never
 *  matches. */
export const confirmsRoomName = (typed: string, title: string) => {
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  return !!fold(title) && fold(typed) === fold(title);
};
