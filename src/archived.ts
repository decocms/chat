// The queries of the Archive (members.archived_at, per person). Only SQL text: src/api.ts imports it, and the
// browser's API types read src/api.ts, so this file imports nothing from the Worker.

/** GET /api/archived: your archived rooms and DMs, newest first. A DM is named after the other person (their name,
 *  else their email; ?2 for "Você"), not with the pair title its row keeps. `dm` is 1 for a DM, `group` for a group
 *  conversation (books.grp, titled like a room). */
export const ARCHIVED_SQL = `SELECT b.id, b.folder, b.summary, b.updated_at, m.archived_at, (b.dm IS NOT NULL OR b.id GLOB 'ch*') AS dm, b.grp IS NOT NULL AS "group",
    CASE WHEN b.dm IS NULL THEN b.title ELSE coalesce(
      (SELECT coalesce(u.name, p.email) FROM members p LEFT JOIN users u ON u.email = p.email WHERE p.book_id = b.id AND p.email != m.email),
      ?2) END AS title,
    (SELECT group_concat(email) FROM members m2 WHERE m2.book_id = b.id) AS members
  FROM books b JOIN members m ON m.book_id = b.id
  WHERE m.email = ?1 AND m.archived_at IS NOT NULL ORDER BY m.archived_at DESC`;

/** /api/me's count of your archived conversations (?1 = your email): DMs with a message, and group conversations
 *  (books.grp). The DM list shows "Arquivadas" only when there is one. */
export const ARCHIVED_DMS_SQL = `SELECT count(*) FROM members m JOIN books b ON b.id = m.book_id
  WHERE m.email = ?1 AND m.archived_at IS NOT NULL AND ((b.dm IS NOT NULL AND b.last_msg_id IS NOT NULL) OR b.id GLOB 'ch*' OR b.grp = 1)`;
