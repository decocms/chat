import type { Bot } from "../../../shared/schemas";

/** What a bot's card says about it (Gimenes, msg 12290): its creator's display name (never an email) and when. */
export type BotInfo = { by: string | null; at: number };

/** The card's line for one bot of the room's list (GET /api/books/:id/bots), by its id; null when it is not there. */
export const botInfoOf = (
  bots: readonly Pick<Bot, "id" | "created_by_name" | "created_at">[],
  id: string,
): BotInfo | null => {
  const b = bots.find((x) => x.id === id);
  return b ? { by: b.created_by_name ?? null, at: b.created_at } : null;
};
