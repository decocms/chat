// The rail's active rooms (web/features/app-navigation/railActivity.ts, and the desktop app's rail): two facts per room
// of /api/me that only the server knows. Your agent is on in the room (`agent_on`), and when you last wrote there
// (`posted_at`, members.posted_at). Only SQL text, like src/favorite.ts.
import { LIVE_SEAT } from "./liveSeat";

/** members.posted_at: when the person last wrote a message in the room (ms). Read by every uncached /api/me, so
 *  src/index.ts checks the column before it marks the schema (CHECKED_COLUMNS). */
export const POSTED_AT_ALTER = `ALTER TABLE members ADD COLUMN posted_at INTEGER`;
export const POSTED_AT_PROBE = `SELECT posted_at FROM members LIMIT 0`;

/** A person wrote in the room (Book.touch): ?1 the time, ?2 the room, ?3 their email. */
export const POSTED_SQL = `UPDATE members SET posted_at = ?1 WHERE book_id = ?2 AND email = ?3`;

/** /api/me's room row (books `b`, your members row `m`): 1 when one of your live seats in the room is switched on
 *  (room_agents.on_, any kind of agent), else 0. The index room_agents_name_live (email, book_id) answers it. */
export const AGENT_ON_SQL = `coalesce((SELECT max(ra.on_) FROM room_agents ra WHERE ra.email = m.email AND ra.book_id = b.id AND ${LIVE_SEAT("ra")}), 0)`;
