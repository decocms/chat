// The priority of the background work, from what the person does. The open thread is not here: it has its own lane.
import type { ListRow } from "./types";
export type Ranked = Pick<ListRow, "key" | "unread" | "waiting" | "activity">;
/** 1 = it waits for you or has news, 0 = the rest. */
export const tierOf = (row: Ranked) => (row.waiting || row.unread ? 1 : 0);
/** Sort order: the most important first, then the most recent. The key breaks a tie, so every tab agrees. */
export const rank = (a: Ranked, b: Ranked) =>
  tierOf(b) - tierOf(a) ||
  b.activity - a.activity ||
  (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
