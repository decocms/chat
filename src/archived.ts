// The queries of the Archive: per person (members.archived_at) and for everyone (books.archived_at, "Arquivar sala").
// Only SQL text: src/api.ts imports it, and the browser's API types read src/api.ts, so this file imports nothing from
// the Worker.

/** GET /api/archived: your archived rooms and DMs, newest first. A DM is named after the other person (their name,
 *  else their email; ?2 for "Você"), not with the pair title its row keeps. `dm` is 1 for a DM, `group` for a group
 *  conversation (books.grp, titled like a room). `icon`: the room's picture version (null = none). */
export const ARCHIVED_SQL = `SELECT b.id, b.folder, b.summary, b.icon, b.updated_at, m.archived_at, (b.dm IS NOT NULL OR b.id GLOB 'ch*') AS dm, b.grp IS NOT NULL AS "group",
    CASE WHEN b.dm IS NULL THEN b.title ELSE coalesce(
      (SELECT coalesce(u.name, p.email) FROM members p LEFT JOIN users u ON u.email = p.email WHERE p.book_id = b.id AND p.email != m.email),
      ?2) END AS title,
    (SELECT group_concat(email) FROM members m2 WHERE m2.book_id = b.id) AS members
  FROM books b JOIN members m ON m.book_id = b.id
  WHERE m.email = ?1 AND m.archived_at IS NOT NULL AND b.archived_at IS NULL ORDER BY m.archived_at DESC`;

/** GET /api/archived's rooms archived for everyone (books.archived_at), newest first: the rooms where you are a member
 *  (?1 = your email), and every room open to your company domain (?2, null = none), member or not. `member` tells
 *  them apart. A deleted room is never here. */
export const ARCHIVED_FOR_ALL_SQL = `SELECT b.id, b.title, b.folder, b.summary, b.updated_at, b.archived_at, b.archived_by, b.icon, b.org,
    (SELECT u.name FROM users u WHERE u.email = b.archived_by) AS archived_by_name,
    EXISTS (SELECT 1 FROM members x WHERE x.book_id = b.id AND x.email = ?1) AS member,
    (SELECT group_concat(email) FROM members m2 WHERE m2.book_id = b.id) AS members
  FROM books b
  WHERE b.archived_at IS NOT NULL AND b.deleted_at IS NULL AND b.dm IS NULL
    AND (b.org = ?2 OR EXISTS (SELECT 1 FROM members x WHERE x.book_id = b.id AND x.email = ?1))
  ORDER BY b.archived_at DESC LIMIT 200`;

/** /api/me's count of your archived conversations (?1 = your email): DMs with a message, and group conversations
 *  (books.grp). The DM list shows "Arquivadas" only when there is one. */
export const ARCHIVED_DMS_SQL = `SELECT count(*) FROM members m JOIN books b ON b.id = m.book_id
  WHERE m.email = ?1 AND m.archived_at IS NOT NULL AND ((b.dm IS NOT NULL AND b.last_msg_id IS NOT NULL) OR b.id GLOB 'ch*' OR b.grp = 1)`;
