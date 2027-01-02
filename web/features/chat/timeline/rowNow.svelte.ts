import type { ChatMessage } from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import { rowKey } from "../../composer/outbox";
import { newDay } from "../model";
import { kept } from "./kept";
import { followed, isMessageRow } from "./rows";
import type { ChatView } from "./view.svelte";

export type RowProps = {
  message: ChatMessage;
  before: ChatMessage | undefined;
  next: ChatMessage | undefined;
  view: Pick<ChatView, "rows" | "presence">;
  room: Room;
};

const sending = (row: ChatMessage | undefined) =>
  row?.outgoing?.status === "sending";

/** What the room says about one row, in plain values: an event that changes none of them stops here, and the message is
 *  not drawn again. */
export function createChatRow(props: () => RowProps) {
  const key = () => rowKey(props().message, props().room.me);
  function rowNow() {
    const { message, before, next, room, view } = props(),
      { rows, presence } = view;
    return {
      arriving: rows.arriving(key()),
      isMessage: isMessageRow(room, message, rows.replies),
      previous: followed(room, before, message, rows.replies),
      startsDay: newDay(before, message),
      typing: room.typing[message.id],
      footer: presence.footers.get(message.id),
      line: presence.hasLine(key()),
      chipMotion: rows.chips.get(message.id),
      // Of your messages on their way, only the last one says so.
      quiet: sending(message) && sending(next),
      answered: rows.answered.has(message.id),
    };
  }
  const now = $derived.by(kept(rowNow));
  return {
    get now() {
      return now;
    },
    fresh: (face: string) => props().view.presence.isFresh(key(), face),
    /** The motion of the row ended. */
    settle: () => props().view.rows.settle(key()),
  };
}
