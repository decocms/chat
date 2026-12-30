// The rail's active rooms (web/features/app-navigation/railActivity.ts, and the desktop app's rail): the one fact per
// room of /api/me that only the server knows, your agent is on in the room (`agent_on`). Only SQL text, like
// src/favorite.ts.
import { LIVE_SEAT } from "./liveSeat";

/** /api/me's room row (books `b`, your members row `m`): 1 when one of your live seats in the room is switched on
 *  (room_agents.on_, any kind of agent), else 0. The index room_agents_name_live (email, book_id) answers it. */
export const AGENT_ON_SQL = `coalesce((SELECT max(ra.on_) FROM room_agents ra WHERE ra.email = m.email AND ra.book_id = b.id AND ${LIVE_SEAT("ra")}), 0)`;
