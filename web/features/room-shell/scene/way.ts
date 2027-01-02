import { untrack } from "svelte";
import { openNewThread } from "../../app-navigation/newThreadLauncher";
import { paneFocus } from "../../room-layout/focus";
import type { RoomLayoutCells } from "../../room-layout/types";
import { attachRoomEdgeBack } from "../edgeBack";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** The ways out of what is on screen: Back, the edge swipe, the chat under a pane, a new thread. */
export class RoomWay {
  #room: OpenedRoom;
  #read: SceneRead;
  constructor(room: OpenedRoom, read: SceneRead) {
    this.#room = room;
    this.#read = read;
  }
  /** The room now, for a press. */
  get #view() {
    return untrack(() => this.#read.view);
  }
  back = (expectedThread: string) => {
    const view = this.#view,
      { layout, services, current } = this.#room;
    if (!current() || !view || view.header.thread !== expectedThread) return;
    if (untrack(() => this.#read.layer) || layout.hasView()) {
      layout.layerBack();
      return;
    }
    // Phones have no bottom bar (#3738): Back first leaves the doc sheet, back to the chat.
    const { mobile, sheet } = layout.read();
    if (mobile && sheet === "doc") {
      layout.closeSheet();
      return;
    }
    // The page before, when it is in the app (the threads list you came from, the Inbox); else the parent: from a
    // thread, the room's threads list in this entry's place (Gui #1512, Gimenes msg 4096); from the main chat, the Home
    // (navigation/back.ts, Gimenes df22340d).
    services.actions.back(() => {
      if (expectedThread === "main") services.actions.home();
      else
        services.actions.navigate(
          { roomId: view.header.room.id, threads: true },
          true,
        );
    });
  };
  /** From the line over the composer while a pane hides the chat: the chat of the thread that the composer writes to. */
  showChat = () => {
    const view = this.#view,
      { layout, owner, current } = this.#room;
    if (!current() || !view?.composer) return;
    const { thread } = view.composer;
    paneFocus.set(false);
    if (thread !== view.header.thread) owner.actions.setThread(thread);
    else if (layout.read().mobile) layout.closeSheet();
  };
  newThread = () => {
    const sidebar = this.#view?.sidebar;
    if (!this.#room.current() || !sidebar) return;
    openNewThread({
      mode: "room",
      room: sidebar.room.id,
      title: sidebar.room.book.title,
      known: sidebar.room,
      run: sidebar.request,
      onopen: sidebar.onopen,
    });
  };
  /** A swipe from the screen's edge is Back. */
  edge(cells: RoomLayoutCells) {
    const win = cells.root.ownerDocument.defaultView;
    return attachRoomEdgeBack(cells.root, {
      current: this.#room.current,
      mobile: () => this.#room.layout.read().mobile,
      standalone: () =>
        !!win &&
        (win.matchMedia("(display-mode: standalone)").matches ||
          ("standalone" in win.navigator && win.navigator.standalone === true)),
      target: () => this.#view?.header.thread ?? "",
      back: this.back,
    });
  }
}
