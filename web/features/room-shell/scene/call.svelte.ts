import { tick, untrack } from "svelte";
import type { SendRoomCommand } from "../../../../shared/commands";
import { isRecorder, roomHasThread } from "../../../../shared/call";
import type { LiveCall } from "../../call/hub";
import { joinsByItself, type CallView } from "../../call/session";
import { createStageNav } from "../../call/stageNav";
import { roomAvatarVersion } from "../../room-scope/model";
import type { RoomKind } from "./kind.svelte";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** What the call says: this room's session, and the call that I am in, here or in another room. */
export type CallRead = {
  readonly view: CallView;
  readonly live: LiveCall | null;
};
/**
 * The room's call (voice and screen). Threads, panes and pins keep it on. In the call, the stage is on show until a click
 * elsewhere (a thread, a pane, a pin) closes it: the call goes on (the voices keep playing) and the sidebar's call panel
 * or the top bar's green phone open it again.
 */
export class RoomCall {
  #room: OpenedRoom;
  #kind: RoomKind;
  #read: SceneRead;
  #call: CallRead;
  /** The stage shows the call's own thread beside it (room.callThread): opening it goes there once (stageNav.ts). */
  #nav = createStageNav();
  #open = $state(false);
  /** The chat column beside the stage: the person can hide it, so the call has all the width. */
  chatHidden = $state(false);
  cameraOpen = $state(false);
  /** What opening the stage changed in the layout (the doc beside the chat closes, so the stage has the room's
   *  width), to put it back when the stage closes. */
  #closedPane = false;
  /** I am in this room's call, or joining it. */
  on = $derived.by(() => this.#call.view.phase !== "idle");
  /** Where the call is: the room (a DM: the person). */
  title = $derived.by(() => this.#data?.book.title ?? "");
  /** The stage is on show. */
  staged = $derived.by(() => this.on && this.#open);
  /** In the call, with its stage closed. */
  aside = $derived.by(() => this.on && !this.#open);
  /** The call I am in is in another room: the sidebar's panel shows it. */
  elsewhere = $derived.by(() => {
    const { live } = this.#call;
    return live && live.room !== this.#room.id ? live : null;
  });
  /** "Iniciar call" shows while the room has no call. With a call on, the stage or its one-line bar has the controls. */
  idle = $derived.by(() => {
    const { peers } = this;
    return (
      !!peers &&
      !peers.some((peer) => !isRecorder(peer.email)) &&
      this.#call.view.phase === "idle"
    );
  });
  /** The top bar's call button: the room has calls, and the stage is not on show (it has its own controls). In the
   *  call with the stage closed, it opens the stage again. */
  inBar = $derived.by(() => !!this.peers && !this.staged && !this.idle);
  constructor(
    room: OpenedRoom,
    kind: RoomKind,
    read: SceneRead,
    call: CallRead,
  ) {
    this.#room = room;
    this.#kind = kind;
    this.#read = read;
    this.#call = call;
    $effect(() => this.#hear());
    this.#followCall();
    this.#takeStage();
    $effect(() => this.#followThread());
    this.#followPanes();
    $effect(() => room.hub.retitle(room.id, this.title));
  }
  get session() {
    return this.#room.call;
  }
  get #data() {
    return this.#read.view?.header.room;
  }
  get peers() {
    return this.#data?.call;
  }
  /** "Iniciar call", while there is none. */
  get start() {
    return this.idle ? this.#join : undefined;
  }
  /** "Call sem gravar": only where the room's calls are recorded. */
  get startPlain() {
    return this.idle && this.#data?.callRecorded ? this.#joinPlain : undefined;
  }
  #join = () => this.session.join();
  #joinPlain = () => this.session.join(false, false);
  send: SendRoomCommand = (command) =>
    untrack(() => this.#read.view)?.decisions.send(command) ?? false;
  /** A person's first name. */
  name = (email: string) =>
    (this.#data?.names?.[email] ?? email.split("@")[0] ?? "").split(/\s+/)[0] ??
    "";
  avatar = (email: string) =>
    roomAvatarVersion(this.#data, this.#kind.me, email);
  openStage = () => {
    const { layout } = this.#room;
    if (!this.#open && !layout.read().mobile) {
      this.#closedPane = layout.read().documentVisible;
      if (this.#closedPane) layout.toggleDocument();
    }
    this.#open = true;
    this.#nav.opened();
  };
  closeStage = () => {
    const { layout } = this.#room;
    this.#open = false;
    this.#nav.closed();
    this.chatHidden = false;
    // The stage in full screen (CallStage) leaves it with the stage.
    if (document.fullscreenElement) void document.exitFullscreen();
    if (this.#closedPane && !layout.read().documentVisible)
      layout.toggleDocument();
    this.#closedPane = false;
  };
  toggleChat = () => {
    this.chatHidden = !this.chatHidden;
  };
  /** The panel's click. The call of another room: back to that room, whose view opens the stage. */
  openLive = () => this.#openLive(false);
  openLiveCamera = () => this.#openLive(true);
  #openLive(camera: boolean) {
    const { elsewhere } = this;
    if (!elsewhere) {
      this.openStage();
      if (camera) this.cameraOpen = true;
      return;
    }
    this.#room.hub.openStage(elsewhere.room, camera);
    this.#room.services.actions.navigate(`/b/${elsewhere.room}`);
  }
  /** Who is in the room's call. Opening a room never joins its call: a click does (Entrar na call, Iniciar call,
   *  Atender; a DM's call rings). The call I am in hears the room from its own socket (hub.ts): the room's view, which
   *  may show a saved room for a moment, does not tell it who is in it. */
  #hear() {
    const { peers } = this,
      me = this.#data?.me;
    untrack(() => {
      const { hub, call } = this.#room;
      if (!hub.isLive(call)) call.setPeers(peers, me);
      // The room's recorder is not a person: its page joins by itself, to record (joinsByItself).
      if (me && joinsByItself(me, peers, call.state.peek())) call.join(true);
    });
  }
  /** Joining opens the stage; leaving closes it. A view that opens on a call already on (I came back from another
   *  screen) opens the stage only when a click asked for it (hub.openStage, `#takeStage`). */
  #followCall() {
    let was = untrack(() => this.on);
    $effect(() => {
      const now = this.on;
      untrack(() => {
        if (now && !was) this.openStage();
        if (!now && was) this.closeStage();
        was = now;
      });
    });
  }
  /** The stage asked for from another screen (the call's panel, Atender): opened once the room is up and this view's
   *  first look at its thread and panes is done. Opened before, that first look took it for a move away and closed it
   *  (Jonas, 2026-11-25: the panel brought him back to the room's chat). */
  #takeStage() {
    $effect(() => {
      if (!this.#data || !this.on) return;
      void tick().then(() => {
        if (!this.#room.active || !this.on) return;
        const asked = this.#room.hub.takeStage(this.#room.id);
        if (!asked) return;
        this.openStage();
        if (asked.camera) this.cameraOpen = true;
      });
    });
  }
  /** Another thread (the sidebar, a link, Back) closes the stage; the call's own thread keeps it. The call's thread
   *  is a normal thread (a room's call has one, a DM's is the conversation): with the stage closed it stays open as
   *  any other, so nothing ever sends the person back to it. */
  #followThread() {
    const room = this.#data,
      thread = this.#read.view?.header.thread ?? "",
      { staged } = this;
    untrack(() => {
      const move = this.#nav.see(
        thread,
        room?.callThread,
        staged,
        (id) => !!room && roomHasThread(room, id),
      );
      if (move && "close" in move) this.closeStage();
      else if (move) this.#room.owner.actions.setThread(move.go);
    });
  }
  /** A pane that opens (doc, files, apps, people, a pinned file) closes the stage too. */
  #followPanes() {
    let lastShown = false,
      lastPane = "";
    $effect(() => {
      const { layout } = this.#read,
        { pane } = layout,
        shown = layout.mobile ? layout.sheet === "doc" : layout.documentVisible,
        { staged } = this;
      untrack(() => {
        const opened = shown && (!lastShown || pane !== lastPane);
        lastShown = shown;
        lastPane = pane;
        if (staged && opened) this.closeStage();
      });
    });
  }
}
