import { isChatChannelId } from "../../../../shared/dm";
import { canKillThread } from "../../../../shared/threadKill";
import type { RoomLayoutState } from "../../room-layout/types";
import { isGroupBook } from "../../room-scope/groupBook";
import { dmPeer } from "../../room-scope/model";
import { canRenameThread } from "../../room-sidebar/threadActions";
import type { RoomHeaderProps } from "./types";
import type { userCenterCount } from "../../user-center/count";

/** What the bar reads from the stores. */
export type HeaderRead = {
  readonly layout: RoomLayoutState;
  /** The app speaks English. */
  readonly en: boolean;
  /** The Inbox's box (AppShell) is closed. */
  readonly listClosed: boolean;
  /** What this browser can offer: to install, to turn the notifications on. */
  readonly pwa: Parameters<typeof userCenterCount>[0]["pwa"];
};
/** Where you are: which room and thread, on which screen, and what the bar has there. */
export class HeaderPlace {
  #props: RoomHeaderProps;
  #read: HeaderRead;
  /** A DM's face stands for it, the same as in your DM list. */
  peer = $derived.by(() => dmPeer(this.room));
  /** A group conversation (book.group, from /api/me): a DM's bar. It has no Doc and no Equipe either (its room document
   *  column never opens on its own), its members' names under its title, and no presence or "Ligar para" (a DM's). */
  group = $derived.by(() => !this.room.book.dm && isGroupBook(this.room.book));
  /** The open thread's epic. */
  epic = $derived.by(() =>
    this.room.epics.find((item) => item.id === this.thread),
  );
  /** Phone, and a computer with no hover (a tablet): the open thread is renamed from ⋮ (with hover: the pencil after the
   *  title, RoomBarTitle). A member, in an epic. */
  renamable = $derived.by(
    () => !!this.epic && canRenameThread(this.room, this.thread),
  );
  /** Phone: "Deletar thread" in ⋮ for the open thread, only for the people who can (shared/threadKill.ts). */
  killable = $derived.by(
    () => !!this.epic && canKillThread(this.epic, this.room.me),
  );
  constructor(props: RoomHeaderProps, read: HeaderRead) {
    this.#props = props;
    this.#read = read;
  }
  get room() {
    return this.#props.header.room;
  }
  get thread() {
    return this.#props.header.thread;
  }
  get mobile() {
    return this.#read.layout.mobile;
  }
  /** The smart Inbox. */
  get solo() {
    return !!this.#props.solo;
  }
  get main() {
    return this.thread === "main";
  }
  /** A DM, or a group conversation. */
  get conversation() {
    return !!this.room.book.dm || this.group;
  }
  /** The chat channel (src/chatChannel.ts) is receive-only. */
  get channel() {
    return isChatChannelId(this.room.id);
  }
  /** The smart Inbox's main thread is the conversation "chat" (mock chat-inbox-v3): your Inbox, with chat's notices and
   *  news and a summary that only you see. */
  get soloMain() {
    return this.solo && this.main;
  }
  /** A thread of a room. */
  get inThread() {
    return !this.conversation && !this.main;
  }
  /** Desktop, a room with its threads bar (not a DM, a group, the smart Inbox or a thread beside the Inbox's list)
   *  closed: ◧ closes the bar (B) or pins it open again (A); with the bar closed, a pointer resting on ◧ or the room's
   *  name shows it over the chat (Pamela's mock "J evoluída", deco.chat b1e9be13fb69 thread 1cc52090). */
  get barClosed() {
    const { mobile, sidebarCollapsed } = this.#read.layout;
    return !mobile && !this.#besideList && sidebarCollapsed;
  }
  get #besideList() {
    return !!this.#props.list || this.solo || this.conversation;
  }
  /** A computer, the page beside the Inbox's list (a thread from it, the Inbox's own chat, a DM or a group): the bar
   *  names the Inbox first. */
  get inbox() {
    return !this.mobile && this.#besideList;
  }
  /** The Inbox's box (AppShell) is closed beside it. */
  get listClosed() {
    return this.inbox && this.#read.listClosed;
  }
  /** Phone: the foot bar instead of the tabs, Chat always the main item (back to the conversation). The top bar has ←,
   *  the title (the room over the thread's title), Busca and ⋮ (Gimenes, df22340d msgs 2985, 3279). A room's thread has
   *  it (from a room or the smart Inbox), and the room's main chat too (msg 3328). Not a DM, a group, the
   *  smart Inbox's main (its home has the tabs) or the chat channel's. */
  get footBar() {
    if (!this.mobile || this.#props.bare || this.conversation) return false;
    return !this.main || (!this.solo && !this.channel);
  }
  /** The foot bar's Threads goes to the room's threads list (msg 3364) in a room, not in the smart Inbox, a DM or a
   *  group. */
  get roomThreads() {
    return !this.solo && !this.conversation && !this.channel;
  }
}
