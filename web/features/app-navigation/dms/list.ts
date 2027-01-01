import type { MeResult } from "../../../../shared/schemas";
import { roomRows } from "../../../../shared/state/select";
import type { Facts } from "../../../../shared/state/types";
import { conversationEntries, type ConversationEntry } from "../../home/model";

/** The DMs and groups as every list has them (the state module's `roomRows`: which ones, their order, bold). `flat`:
 *  "Você" is among them; else it is its own row on top (`you`: it opens before anything was written there). */
export function dmList(
  me: MeResult | null,
  facts: Facts,
  current: string | null,
  flat: boolean,
) {
  const entries = conversationEntries(me);
  const isYou = (entry: ConversationEntry) => "dm" in entry && entry.dm.self;
  const rows = roomRows(facts, "dms", current).flatMap((row) => {
    const conversation = entries.get(row.room.id);
    return conversation && (flat || !isYou(conversation))
      ? [{ conversation, id: row.room.id }]
      : [];
  });
  const you = flat ? undefined : [...entries.values()].find(isYou);
  return { you, rows };
}

/** The order of the rows, as one value: a new one slides them. */
export const listOrder = (rows: readonly { id: string }[]) =>
  rows.map((row) => row.id).join();

/** The phone's row that is the open place; none in a room. */
export function phonePlace(nav: { roomId?: string | null; inbox: boolean }) {
  if (nav.roomId) return null;
  return nav.inbox ? "inbox" : "home";
}
