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

/** The one line that a push or an email says for a Sala privada: no author, no room title, no text. */
export const privateNotice = (en: boolean) =>
  en ? "New message in a private room" : "Nova mensagem em uma sala privada";

/** The text columns of the shared tables (D1) that the Book and the router copy out of a room, and that stay empty for
 *  a Sala privada: only the references (room, thread, message ids) are kept. The titles of the room and its threads
 *  stay, so the room list and the Inbox can name them. */
const REDACTED: readonly (readonly [
  table: string,
  columns: readonly string[],
  also?: string,
])[] = [
  // A thread's (e…) or a broadcast's (c…) wait keeps its marker ("doing|1/3", "ack|"): state, never a message.
  ["waits", ["text"], "substr(NEW.ref, 1, 1) NOT IN ('e', 'c')"],
  ["digest_items", ["text", "author"]],
  ["for_you", ["last_text"]], // raw-text: a column name, emptied
  ["router_log", ["text"]],
  ["router_cases", ["text", "recent", "memory"]],
  ["router_feedback", ["text", "recent", "memory"]],
  ["upload_links", ["message"]],
  ["agent_issues", ["what"]],
];

/** D1 triggers that empty those columns right after a write in a Sala privada, whichever code wrote them (also code
 *  added later), and books.last_text and books.summary. */
export const PRIVATE_REDACT_TRIGGERS = [
  ...REDACTED.flatMap(([table, columns, also]) => {
    const when = `(${columns.map((c) => `coalesce(NEW.${c}, '') != ''`).join(" OR ")})${also ? ` AND ${also}` : ""} AND ${PRIVATE_SQL("NEW.book_id")} = 1`;
    const body = `BEGIN UPDATE ${table} SET ${columns.map((c) => `${c} = ''`).join(", ")} WHERE rowid = NEW.rowid; END`;
    return [
      `CREATE TRIGGER IF NOT EXISTS private_redact_${table}_i AFTER INSERT ON ${table} WHEN ${when} ${body}`,
      `CREATE TRIGGER IF NOT EXISTS private_redact_${table}_u AFTER UPDATE OF ${columns.join(", ")} ON ${table} WHEN ${when} ${body}`,
    ];
  }),
  // raw-text: the trigger empties the columns, it reads no text
  `CREATE TRIGGER IF NOT EXISTS private_redact_books_u AFTER UPDATE OF last_text, summary ON books WHEN NEW.private = 1 AND (NEW.last_text IS NOT NULL OR NEW.summary IS NOT NULL) BEGIN UPDATE books SET last_text = NULL, summary = NULL WHERE id = NEW.id; END`,
];
