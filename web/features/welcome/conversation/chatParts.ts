// The conversation in the chat's own parts (chat/Message.svelte, chat/Chat.svelte): the room, the bridge and the
// actions they ask for, with no room behind them.
import { isChatChannelId } from "../../../../shared/dm";
import type { Room } from "../../../../shared/room";
import type { MeData } from "../../../../shared/schemas";
import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import {
  createApplicationCopy,
  type ApplicationLanguage,
} from "../../application/copy";
import { welcomeText } from "../copy";
import { DM_ROOM } from "./dmSend";

const roomWith = (
  me: MeData,
  id: string | undefined,
  title: string,
  messages: readonly ChatMessage[],
) =>
  ({
    id,
    me: me.email,
    book: { title, owner: me.email },
    members: [me.email],
    online: [],
    messages,
    typing: {},
    suggestions: [],
    epics: [],
  }) as unknown as Room;
/** The DM's room: your chat channel's id when you have one (its row in the DM list is this conversation), else one of
 *  its shape, so the chat draws it as the channel (no reply, no delete: MessageActions receiveOnly). */
export const dmRoom = (
  me: MeData,
  lang: ApplicationLanguage,
  messages: readonly ChatMessage[],
) =>
  roomWith(
    me,
    me.books.find((b) => isChatChannelId(b.id))?.id ?? DM_ROOM,
    welcomeText(lang, "guide"),
    messages,
  );
export function welcomeBridge(
  me: MeData,
  lang: ApplicationLanguage,
): ChatBridge {
  const locale = lang === "en" ? "en-US" : "pt-BR";
  return {
    t: createApplicationCopy(lang),
    name: (email) => (email === me.email ? me.name || email : email),
    locale,
    avatarVersion: (email) => (email === me.email ? me.avatar : null),
    ago: () => "",
    hhmm: (ts) =>
      new Date(ts).toLocaleTimeString(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    waiting: () => false,
  };
}
/** What a message of the first run asks for. */
export const messageParts = (me: MeData, lang: ApplicationLanguage) => ({
  room: roomWith(me, me.dm, welcomeText(lang, "row"), []),
  bridge: welcomeBridge(me, lang),
});
/** Drawn `still`: the chat never asks these for anything. */
export const NO_ACTIONS = {
  request: async () => ({ ok: true }),
  draftReply: () => {},
  reply: () => {},
  navigate: () => {},
  openFile: () => {},
} as unknown as ChatActions;
