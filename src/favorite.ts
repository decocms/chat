// The star on a room (members.favorite_at, per person). Only SQL text: src/api.ts imports it, and the browser's API
// types read src/api.ts, so this file imports nothing from the Worker.

/** POST /api/books/:id/favorite. ?1 is 1 to star and 0 to take the star away, ?2 the time now, ?3 your email, ?4 the
 *  room. A new star gets a time after your last star, so Favoritos keeps the order of the stars. A repeated star keeps
 *  its time: the room does not move in Favoritos (cubic, #831). */
export const FAVORITE_SQL = `UPDATE members SET favorite_at = CASE WHEN ?1 THEN coalesce(favorite_at,
    max(?2, (SELECT coalesce(max(favorite_at), 0) + 1 FROM members WHERE email = ?3)))
    ELSE NULL END WHERE book_id = ?4 AND email = ?3`;
