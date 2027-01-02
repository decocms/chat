import { isChatChannelId, isSmartInboxId } from "../../../../shared/dm";
import { isConversationRoom } from "../../home/model";
import { fromList, type OpenedRoom } from "./openRoom";
import type { RoomSceneProps, SceneRead } from "./types";

/** What this room is, and which frame it is drawn in. */
export class RoomKind {
  #room: OpenedRoom;
  #props: RoomSceneProps;
  #read: SceneRead;
  /** The smart Inbox (approved mock v5): on a computer, drawn in the home's frame as a DM is (the
   *  shell's sidebar, Conversas | DMs, and your agents' box over your name), with its doc "Hoje" open beside the chat.
   *  Only its owner gets in (src/smartInbox.ts): the room's id says it, also before /api/me answers. */
  readonly smart: boolean;
  /** The chat channel (src/chatChannel.ts): nobody writes there, so a line takes the composer's place. */
  readonly channel: boolean;
  /** A DM, or a group conversation (MeBook.group): drawn with a DM's layout, no room sidebar, the pane closed. */
  conversation = $derived.by(() => isConversationRoom(this.me, this.#room.id));
  /** Drawn beside the Home's list. */
  beside = $derived.by(
    () =>
      !!this.#props.presentation.list &&
      fromList(this.#read.app.route) &&
      !this.#read.layout.mobile,
  );
  /** The app shell draws the list beside it: the room has no sidebar of its own. */
  noSidebar = $derived.by(() => this.conversation || this.beside || this.smart);
  /** Phone, a room's thread: RoomHeader draws the thread's bar at the foot (A, Gimenes df22340d msg 2985); the layout's
   *  tab-bar row keeps its place, so the composer sits right on it (the row hides while the keyboard is open,
   *  watchKeyboard). A room's main chat has the bar too (Gimenes, df22340d msg 3328), not the smart Inbox's main or the
   *  chat channel's. */
  threadBarSpace = $derived.by(() => {
    const { view } = this.#read;
    if (!view || this.conversation) return false;
    return view.header.thread !== "main" || (!this.smart && !this.channel);
  });
  constructor(props: RoomSceneProps, room: OpenedRoom, read: SceneRead) {
    this.#props = props;
    this.#room = room;
    this.#read = read;
    this.smart = isSmartInboxId(room.id);
    this.channel = isChatChannelId(room.id);
  }
  get me() {
    return this.#room.services.personal.state.current.me;
  }
  get lang() {
    return this.#room.services.language === "en" ? "en" : "pt";
  }
  /** You are in the room: it is not one that you only look at. */
  get member() {
    const room = this.#read.view?.sidebar.room;
    return !!room && room.members.includes(room.me);
  }
}
