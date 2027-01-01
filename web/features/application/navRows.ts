import type { MeResult } from "../../../shared/schemas";
import { roomRows } from "../../../shared/state/select";
import type { Facts } from "../../../shared/state/types";
import type { ComposerDrafts } from "../composer/drafts";
import { conversationEntries } from "../home/model";
import { conversationFacts } from "../list-pills/model";
import type { ThreadInboxRow } from "./threadInbox";

/** Your DMs and group conversations, the DM list's rows (the state module's `roomRows`: "Você" too, like any other,
 *  once something was written there), each drawn by ConversationRow. `open`: the one beside the list. */
export function conversationItems(
  facts: Facts,
  me: MeResult | null,
  open: string | null,
) {
  const entries = conversationEntries(me);
  return roomRows(facts, "dms", open).flatMap((row) => {
    const conversation = entries.get(row.room.id);
    return conversation
      ? [
          {
            key: `dm:${row.room.id}`,
            roomId: row.room.id,
            at: row.at,
            conversation,
            open: open === row.room.id,
            unread: row.unread,
            red: row.red,
            facts: conversationFacts(row),
          },
        ]
      : [];
  });
}
export type ConversationItem = ReturnType<typeof conversationItems>[number];

/** The rows' unsent drafts on this device (composer/drafts.ts `unsent`, the room sidebar's source), by row key. The
 *  thread open beside the list has its composer in view: no mark. */
export function unsentDrafts(
  drafts: ComposerDrafts,
  me: string,
  rows: readonly ThreadInboxRow[],
  open: string | null,
) {
  const out = new Map<string, string>();
  const byRoom = new Map<string, Map<string, string>>();
  for (const row of rows) {
    if (row.key === open) continue;
    const room = row.item.book_id;
    let found = byRoom.get(room);
    if (!found) byRoom.set(room, (found = drafts.unsent(me, room)));
    const text = found.get(row.item.thread);
    if (text) out.set(row.key, text);
  }
  return out;
}
