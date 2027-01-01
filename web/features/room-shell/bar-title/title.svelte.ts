import { CALL_THREAD } from "../../../../shared/call";
import { localTimes } from "../../chat/time";
import { isGroupBook } from "../../room-scope/groupBook";
import { dmPeer } from "../../room-scope/model";
import { suggestionAt, threadTitle } from "../../room-sidebar/model";
import { canRenameThread } from "../../room-sidebar/threadActions";
import type { RoomBarTitleProps } from "../RoomBarTitle.svelte";

/** What the bar names: a thread, a room, a person (a DM) or a group. */
export class BarTitle {
  #props: RoomBarTitleProps;
  #peer = $derived.by(() => dmPeer(this.#props.room));
  #open = $derived.by(() => {
    const { room, thread } = this.#props;
    return {
      epic: room.epics.find((item) => item.id === thread),
      suggestion: suggestionAt(room, thread),
    };
  });
  /** The epic as drawn: a rename in flight shows at once (RoomMutations). */
  #drawn = $derived.by(() => this.epic && this.#props.owner.drawn(this.epic));
  text = $derived.by(() => {
    const { room, thread, vb } = this.#props;
    if (thread === "main" || this.person || this.group) return room.book.title;
    if (thread === CALL_THREAD) return vb.t("Chat da call");
    if (this.#drawn) return localTimes(this.#drawn.title);
    return threadTitle(room, thread) ?? vb.t("Sala principal");
  });
  renamable = $derived.by(
    () => !!this.epic && canRenameThread(this.#props.room, this.#props.thread),
  );
  constructor(props: RoomBarTitleProps) {
    this.#props = props;
  }
  get #room() {
    return this.#props.room;
  }
  get #main() {
    return this.#props.thread === "main";
  }
  get epic() {
    return this.#open.epic;
  }
  get suggestion() {
    return this.#open.suggestion;
  }
  get #own() {
    return !this.epic && !this.suggestion;
  }
  /** A DM's own conversation is the person. */
  get person() {
    return this.#own ? this.#peer : null;
  }
  /** A group conversation's own conversation is its people, like a DM's person (book.group, from /api/me). */
  get group() {
    return (
      this.#own &&
      !this.#room.book.dm &&
      isGroupBook(this.#room.book) &&
      this.#main
    );
  }
  get #inRoom() {
    return !this.#room.book.dm && !isGroupBook(this.#room.book);
  }
  /** The room's name is a link before the title. A DM or a group conversation is the room already: no name before it. */
  get crumb() {
    return this.#inRoom && !this.#main;
  }
  /** The title is the room's own name. */
  get isRoom() {
    return this.#inRoom && this.#main;
  }
  /** The main thread has messages that you did not read, while another thread is open. */
  get mainUnread() {
    return !this.#main && !!this.#room.unread?.includes("main");
  }
}
