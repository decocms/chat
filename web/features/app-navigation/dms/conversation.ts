import type { MeResult } from "../../../../shared/schemas";
import type { RoomRow } from "../../../../shared/state/select";
import { homeText, type HomeLanguage } from "../../home/copy";
import type { ConversationEntry, GroupEntry } from "../../home/model";
import { dmInbox } from "../../room-sidebar/inbox";

export const conversationRoom = (conversation: ConversationEntry) =>
  "dm" in conversation ? conversation.dm.room : conversation.group.room;

/** The person has the app open. You are always online to yourself: this page is connected. */
export const isOnline = (
  conversation: ConversationEntry,
  online: Readonly<Record<string, boolean>>,
) =>
  "dm" in conversation &&
  (conversation.dm.self || online[conversation.dm.email] === true);

/** The row's last line and number. */
export function conversationLine(
  conversation: ConversationEntry,
  me: MeResult | null | undefined,
  row: RoomRow | null,
) {
  const room = conversationRoom(conversation);
  return dmInbox(
    // The chat channel: who wrote is implied, as in any DM.
    "dm" in conversation && conversation.dm.email === "ai"
      ? { ...room, last_by: null }
      : room,
    me?.email ?? "",
    {
      count: row?.red ?? 0,
      waits: (me?.waits ?? []).filter((wait) => wait.book_id === room.id),
    },
    row?.newCount ?? null,
    "group" in conversation,
  );
}

/** The dot on a person's picture, with its words. The "chat" has none. */
export const presenceOf = (
  email: string,
  title: string,
  online: boolean,
  lang: HomeLanguage,
) =>
  email === "ai"
    ? null
    : {
        online,
        label: `${title} · ${homeText(lang, online ? "online" : "offline")}`,
      };

/** The two faces of a group, and its words: "Grupo com Ana, Beto". */
export const groupSubject = (group: GroupEntry, lang: HomeLanguage) => ({
  kind: "group" as const,
  people: group.others,
  label: homeText(lang, "groupWith", {
    names: group.others.map((person) => person.name).join(", "),
  }),
});
