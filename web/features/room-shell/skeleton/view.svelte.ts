import { isChatChannelId, isSmartInboxId } from "../../../../shared/dm";
import type { BrowserApplicationServices } from "../../application/browser";
import { reviewRow, stoppedRow } from "../../composer/slotRows";
import { homeText } from "../../home/copy";
import { isConversationRoom, roomIcon, switcherDms } from "../../home/model";
import { createRoomLayoutBrowser } from "../../room-layout/browser";
import { roomDocumentOpen, roomThreadsOpen } from "../../room-layout/preview";
import { restingPane } from "../../room-layout/restingPane";
import { reviewJumps } from "../../waits/doneAction";
import type { RoomSkeletonProps } from "../RoomSkeleton.svelte";

type Given = {
  readonly props: RoomSkeletonProps;
  /** This person has the phone's one bar at the bottom. */
  readonly phoneBar: boolean;
  /** The Home's list is closed. */
  readonly listClosed: boolean;
};
/** What is known of a room before its state lands: from the URL, the home's list and what this browser keeps. */
export class RoomSkeletonView {
  services: BrowserApplicationServices;
  #given: Given;
  #browser = typeof window === "undefined" ? undefined : window;
  /** The threads bar as the room will open it: closed (B) draws no bar, the chat takes its place. */
  threadsOpen = roomThreadsOpen(this.#browser);
  #savedPane = restingPane(
    this.#browser ? createRoomLayoutBrowser(this.#browser).storage : null,
  );
  room = $derived.by(() =>
    this.#props.roomId
      ? this.#me?.books.find((book) => book.id === this.#props.roomId)
      : undefined,
  );
  /** A DM's (or a group conversation's): your DM list is already known, and drawn for real, so it stays put. */
  dm = $derived.by(
    () =>
      !!this.#props.roomId && isConversationRoom(this.#me, this.#props.roomId),
  );
  /** A DM: the other person's face (you in "Você"), the same entry your DM list draws. */
  peer = $derived.by(() =>
    this.dm
      ? switcherDms(this.#me).find(
          (entry) => entry.room.id === this.#props.roomId,
        )
      : undefined,
  );
  /** The row of the composer's slot as the thread will open with it. A mention has none: the thread is read as it opens
   *  (shared state's `read`). A question has none either: its thread is not drawn as a picture (keptThread.ts). */
  waitingRow = $derived.by(() => {
    if (!this.#props.kept) return null;
    const waits = (this.#me?.waits ?? []).filter(
      (wait) =>
        wait.book_id === this.#props.roomId && wait.thread === this.thread,
    );
    const stuck = waits.find((wait) => wait.ref.startsWith("b"));
    if (stuck) return stoppedRow(this.t, { note: stuck.text, done: () => {} });
    const jumps = reviewJumps(waits);
    return jumps.length ? reviewRow(jumps, 0, this.t) : null;
  });
  constructor(given: Given) {
    this.#given = given;
    this.services = given.props.services;
  }
  get #props() {
    return this.#given.props;
  }
  get #me() {
    return this.services.personal.state.current.me;
  }
  t = (text: string, vars?: Record<string, string | number>) =>
    this.services.t(text, vars);
  get lang() {
    return this.services.language === "en" ? "en" : "pt";
  }
  get thread() {
    return this.#props.thread ?? "main";
  }
  get main() {
    return this.thread === "main";
  }
  get beside() {
    return !!this.#props.beside;
  }
  /** The picture that slides in on a phone: nothing of the computer's frame is built for it. */
  get picture() {
    return !!this.#props.kept || !!this.#props.panel;
  }
  /** The chat channel is receive-only: no call and no composer, as the room will open. */
  get channel() {
    return !!this.#props.roomId && isChatChannelId(this.#props.roomId);
  }
  get solo() {
    return !!this.#props.roomId && isSmartInboxId(this.#props.roomId);
  }
  /** The smart Inbox's own chat. */
  get soloMain() {
    return this.solo && this.main;
  }
  /** The app shell draws what is at the left (the DM list, or the Home's list): this is the right half. */
  get half() {
    return this.dm || this.beside || this.solo;
  }
  /** Phone: a room's main thread reads its icon and name, like RoomHeader. */
  get roomMain() {
    return this.main && !this.dm;
  }
  /** Phone: the one bar at the bottom (RoomScene's barOn). */
  get barOn() {
    return this.#given.phoneBar;
  }
  /** The main chat and the room's threads page share the pilot tabs. */
  get roomTabs() {
    return this.barOn && this.roomMain && this.roomBar && !this.channel;
  }
  get icon() {
    return this.room ? roomIcon(this.room) : undefined;
  }
  get member() {
    return (
      !!this.#me && !!this.room?.members?.split(",").includes(this.#me.email)
    );
  }
  /** A DM is named after the other person (yours reads "Você"/"You" in the app's language), as its header will be:
   *  the row's own title is the pair's ("Gui · Ana", src/dm.ts). */
  get title() {
    if (!this.peer) return this.room?.title ?? "";
    return this.peer.self
      ? homeText(this.services.language, "you")
      : this.peer.name;
  }
  /** The pane as the room will open it (Gimenes #3938). The smart Inbox only has its doc. */
  get documentOpen() {
    return !this.dm && !this.beside && roomDocumentOpen(this.#browser);
  }
  get documentPane() {
    return this.solo ? "doc" : this.#savedPane;
  }
  get listClosed() {
    return this.half ? this.#given.listClosed : !this.threadsOpen;
  }
  /** A room's bar (not a DM, a group conversation or the smart Inbox): the room's actions and the invite. */
  get roomBar() {
    return !this.dm && !this.solo;
  }
  /** Phone: a thread of a room (the smart Inbox's too): the room's name over the thread's title (the top
   *  bar's PhoneThreadName). */
  get phoneThread() {
    return !this.dm && !this.main;
  }
  /** Phone: the room's foot bar, the same in its main chat and its threads (RoomHeader's footBar): not a DM, a group,
   *  the smart Inbox's main or the chat channel's. Its panes leave the top bar. */
  get phoneFoot() {
    return (
      !this.barOn && !this.dm && (!this.main || (!this.solo && !this.channel))
    );
  }
  /** As RoomHeader's roomThreads: the smart Inbox and the chat channel have no threads list. */
  get phoneThreads() {
    return !this.solo && !this.channel;
  }
}
