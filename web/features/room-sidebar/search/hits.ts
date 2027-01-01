import type { Room } from "../../../../shared/room";
import type { RoomSearchResult } from "../../../../shared/schemas";
import type { SidebarBridge } from "../../../app/sidebar";
import { isBot } from "../../chat/model";
import {
  matchesQuery,
  mergeHits,
  searchActive,
  searchLoaded,
  type SearchFilter,
} from "../../chat/roomSearch";
import type { InboxRow } from "../inbox";

/** A message that the sidebar's search lists: one that the room has loaded, or one of the server's. */
export type Hit = {
  id: number;
  thread: string;
  author: string;
  ts: number;
  text: string;
  kind?: string | null;
  agent_name?: string | null;
  agent_kind?: string | null;
  deleted?: number | null;
  files?: readonly { name: string }[] | null;
};
export type SearchRoom = Pick<Room, "id" | "me" | "messages" | "epics"> & {
  book: Pick<Room["book"], "title">;
};
export type SearchWords = Pick<SidebarBridge, "t" | "name" | "ago">;

export const serverHits = (page: RoomSearchResult): Hit[] =>
  page.messages.map((message) => ({
    id: message.id,
    thread: message.thread,
    author: message.author,
    ts: message.ts,
    text: message.snippet,
    kind: message.by_agent ? "agent" : null,
    agent_name: message.agent_name,
    agent_kind: message.agent_kind,
    files: message.files,
  }));

/** The threads whose title matches, the newest first. None with a person: a person has no titles. */
export const threadsFound = (
  threads: readonly InboxRow[],
  filter: SearchFilter,
) =>
  filter.text && !filter.person
    ? threads
        .filter((row) => matchesQuery(row.epic.title, filter.text))
        .sort((a, b) => b.at - a.at)
    : [];

/** The loaded messages that match and the server's pages, newest first. */
export const messagesFound = (
  loaded: readonly Hit[],
  filter: SearchFilter,
  pages: { hits: readonly Hit[]; more: boolean },
) =>
  searchActive(filter)
    ? mergeHits(searchLoaded(loaded, filter), pages.hits, pages.more)
    : [];

export const trimmed = ({ text, person }: SearchFilter): SearchFilter => ({
  text: text.trim(),
  person,
});

export function hitAuthor(hit: Hit, me: string, vb: SearchWords) {
  if (hit.author === me && hit.kind !== "agent") return vb.t("Você");
  return isBot(hit) ? hit.agent_name || vb.t("Webhook") : vb.name(hit.author);
}
/** What a row shows: the text, or the names of the files of a message without text. */
export const hitLine = (hit: Hit) =>
  hit.text || (hit.files ?? []).map((file) => file.name).join(", ");

export const threadName = (room: SearchRoom, id: string) =>
  room.epics.find((epic) => epic.id === id)?.title ??
  (id === "main" ? room.book.title : id);
