import {
  arrangeList,
  type ListFilter,
  type ListRowFacts,
} from "../../list-pills/model";
import {
  keepOpen,
  openPlace,
  threadFacts,
  type OpenPlace,
  type ThreadInboxRow,
} from "../threadInbox";

/** A DM or a group in the list: its caller draws it. */
export type ConversationLine = {
  key: string;
  at: number;
  unread: boolean;
  /** Its red number. */
  red?: number;
  /** The pills' facts of the conversation (list-pills/model.ts conversationFacts). */
  facts?: ListRowFacts;
};
export type ListRead = {
  threads: readonly ThreadInboxRow[];
  conversations: readonly ConversationLine[];
  filter: ListFilter;
  /** The row open beside the list. */
  selected: string | null;
  /** The rows keep the order drawn last. */
  holding: boolean;
};

const threadLine = (row: ThreadInboxRow) => ({
  kind: "thread" as const,
  key: row.key,
  row,
  at: row.item.ts,
  unread: row.strong,
  red: row.badge?.count ?? 0,
  facts: threadFacts(row),
});
const conversationLine = (item: ConversationLine) => ({
  kind: "conversation" as const,
  ...item,
  red: item.red ?? 0,
  facts: item.facts ?? {
    at: item.at,
    unread: item.unread || (item.red ?? 0) > 0,
    waitsOnYou: (item.red ?? 0) > 0,
    open: false,
  },
});
export type Line = ReturnType<typeof threadLine | typeof conversationLine>;

/** Newest first, through the pill's filter (list-pills/model.ts arrangeList). The open row is never left out, and keeps
 *  its place. */
export const arranged = (read: ListRead, opened: OpenPlace): Line[] =>
  keepOpen(
    arrangeList<Line>(
      [
        ...read.threads.map(threadLine),
        ...read.conversations.map(conversationLine),
      ],
      read.filter,
      (line) => line.facts,
      (line) => line.key === read.selected,
    ),
    opened,
  );
/** The lines in the order they had (`held`); a line that was not drawn goes to its place. */
export function inHeldOrder(lines: Line[], held: ReadonlyMap<string, number>) {
  const kept = lines
    .filter((line) => held.has(line.key))
    .sort((a, b) => held.get(a.key)! - held.get(b.key)!);
  let next = 0;
  return lines.map((line) => (held.has(line.key) ? kept[next++]! : line));
}

/** Each line's place, by key. */
export const placesOf = (lines: readonly Line[]): ReadonlyMap<string, number> =>
  new Map(lines.map((line, index) => [line.key, index]));
