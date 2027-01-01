import type { Room } from "../../../../shared/room";
import type { TriageThreadResult } from "../../../../shared/schemas";
import type { Translate } from "../../../lib/translate";
import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import { foldMessages, newDay } from "../../chat/model";
import { rowKey, withOutbox, type OutboxItem } from "../../composer/outbox";
import type { BriefRow } from "../brief";
import type { TriageRoom } from "../triageReply";

/** The Inbox's bridge with the names of the thread's room: nothing waits, no roster of the Inbox's agents. */
export const bridgeOf = (
  vb: ChatBridge,
  names: Record<string, string>,
): ChatBridge => ({
  ...vb,
  name: (email) => names[email] ?? vb.name(email),
  knownNames: { ...vb.knownNames, ...names },
  agentsById: undefined,
  agentsByFull: undefined,
  waiting: () => false,
  typingNote: undefined,
  unreadIn: undefined,
});

/** The thread's room as the message rows read it: its id (files, avatars), you, and these messages (quotes). */
const roomOf = (row: BriefRow, me: string, messages: ChatMessage[]) =>
  ({
    id: row.book,
    me,
    book: { title: row.room, owner: "" },
    members: [],
    online: [],
    messages,
    typing: {},
    acks: [],
    suggestions: [],
    epics: [],
  }) as unknown as Room;

/** One message of the preview, with what it needs of its neighbours. */
function lineOf(messages: readonly ChatMessage[], at: number, me: string) {
  const message = messages[at]!,
    before = messages[at - 1],
    day = newDay(before, message);
  return {
    key: rowKey(message, me),
    message,
    /** It starts a day. */
    day,
    previous: day || before?.system ? undefined : before,
    quiet:
      !!message.outgoing && messages[at + 1]?.outgoing?.status === "sending",
  };
}

/** The thread of an item as the room draws it (chat/model.ts foldMessages: a run of system lines is one line), with
 *  your messages on their way at its end. null: there is no message to draw. */
export function threadOf(
  row: BriefRow,
  got: TriageThreadResult | null | undefined,
  room: TriageRoom | null | undefined,
  outbox: readonly OutboxItem[],
  vb: ChatBridge,
) {
  if (!got?.messages.length && !outbox.length) return null;
  const me = got?.me ?? room?.room.me ?? "";
  const messages = withOutbox(
    got ? foldMessages(got.messages) : [],
    outbox,
    me,
  );
  return {
    more: !!got?.more,
    lines: messages.map((_, at) => lineOf(messages, at, me)),
    room: roomOf(row, me, messages),
    vb: bridgeOf(vb, { ...room?.room.names, ...got?.names }),
  };
}

/** Read-only: what a message would do in the room opens the thread instead. */
export const stillActions = (t: Translate, open: () => void): ChatActions => ({
  request: async () => ({ ok: false, error: t("Abra a thread para agir.") }),
  draftReply: open,
  reply: open,
  navigate: open,
  openFile: open,
  openThread: open,
});
