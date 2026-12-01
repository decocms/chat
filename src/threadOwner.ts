// Who owns a thread when it is made (Gimenes, Dec 2026: "Pedro created the thread, so its owner is him, not me").
// One rule, in SQL, so the insert, the triggers that guard it and the migration of old rows cannot disagree:
//
// - A thread owned by a person belongs to the person who wrote the message it starts from (`epics.from_msg`). An
//   agent's message is its human's (`messages.author` is the human's email, `kind = 'agent'`).
// - An agent's line that links a request in another thread (the line a sibling thread starts from, and the lines in
//   main from #343) is the request's: the owner is the request's author.
// - A message with no person (@vibe, author "ai") gives no owner: then the person who made the thread owns it.
//
// After the thread exists, only an explicit change (`update_thread` owner, the thread bar's owner menu, both through
// `Book.setEpicOwner`) can change the owner. It sets `epics.owner_set = 1`, and the guard lets that row go.

/** The owner that the message with id `from` gives a thread: a lowercase email, or NULL (no person wrote it). */
export const originOwnerSql = (from: string) =>
  `(SELECT CASE
      WHEN m.kind = 'agent' AND r.thread IS NOT NULL AND r.thread != m.thread AND r.author LIKE '%@%' THEN lower(r.author)
      WHEN m.author LIKE '%@%' THEN lower(m.author)
    END FROM messages m LEFT JOIN messages r ON r.id = m.reply_to WHERE m.id = ${from})`;

/** A thread's owner that is not its origin's person (NULL = no owner is always allowed: a backlog thread). */
const wrongOwner = (row: "NEW") =>
  `${row}.owner IS NOT NULL AND ${originOwnerSql(`${row}.from_msg`)} IS NOT NULL AND lower(${row}.owner) != ${originOwnerSql(`${row}.from_msg`)}`;

const REFUSED =
  "a thread is owned by the person who wrote the message it starts from (epics.from_msg); change it later with setEpicOwner";

/** The guards. No write can make a thread with another person's owner, or move it there without `owner_set = 1`. */
export const THREAD_OWNER_TRIGGERS_SQL = `
  CREATE TRIGGER IF NOT EXISTS epics_owner_insert BEFORE INSERT ON epics WHEN ${wrongOwner("NEW")}
    BEGIN SELECT RAISE(ABORT, '${REFUSED}'); END;
  CREATE TRIGGER IF NOT EXISTS epics_owner_update BEFORE UPDATE OF owner, from_msg ON epics WHEN coalesce(NEW.owner_set, 0) = 0 AND ${wrongOwner("NEW")}
    BEGIN SELECT RAISE(ABORT, '${REFUSED}'); END;
`;

/** The migration (once per room): each thread whose owner is a person other than its origin's person, and that no
 *  explicit change chose (`owner_set`), gets its origin's person. A thread with no owner keeps none. */
export const FIX_THREAD_OWNERS_SQL = `UPDATE epics SET owner = ${originOwnerSql("epics.from_msg")}
  WHERE owner IS NOT NULL AND coalesce(owner_set, 0) = 0 AND ${originOwnerSql("epics.from_msg")} IS NOT NULL
    AND lower(owner) != ${originOwnerSql("epics.from_msg")}
  RETURNING id`;
