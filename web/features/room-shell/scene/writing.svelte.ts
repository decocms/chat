import { flushSync, untrack } from "svelte";
import { roomHasThread } from "../../../../shared/call";
import type { ComposerRest } from "../../composer/types";
import type { ForwardSelection } from "../../forward/selection";
import { threadTitle } from "../../room-sidebar/model";
import type { RoomArchive } from "./archive.svelte";
import type { RoomKind } from "./kind.svelte";
import type { OpenedRoom } from "./openRoom";
import type { SceneRead } from "./types";

/** The messages picked for "Encaminhar", in any thread. */
export type ForwardRead = { readonly selection: ForwardSelection | null };
const TEXT_FIELD = "[data-composer-field] textarea";

/**
 * Where you write, and the phone's one bar at the bottom (web/features/phone-bar) that opens it, for the people who have
 * it (src/flags.ts `phoneBarOn`): the bar takes the place of the top bar and of the foot bar. The smart Inbox's main
 * keeps the home's tabs (AppShell).
 */
export class RoomWriting {
  #room: OpenedRoom;
  #kind: RoomKind;
  #archive: RoomArchive;
  #read: SceneRead;
  #forward: ForwardRead;
  /** The smart Inbox's field is there (SmartComposer). */
  smartWrites = $state(false);
  /** A voice message waits in the composer. */
  recording = $state(false);
  /** The composer's slot has something that waits for you. */
  waits = $state(false);
  /** The composer's cell, once the layout is up. */
  cell: HTMLElement | null = null;
  /** Selection mode of "Encaminhar" in this thread: its bar takes the composer's place, as in WhatsApp. */
  forwarding = $derived.by(() => this.#picks());
  bar = $derived.by(() => this.#hasBar());
  /** The composer can open: nothing has its place, and what you write would go. */
  writes = $derived.by(() => this.#canWrite());
  composing = $derived.by(
    () => this.writes && this.#layered && this.#read.layout.sheet !== "side",
  );
  rest: ComposerRest | undefined = $derived.by(() =>
    this.bar ? this.#atRest() : undefined,
  );
  /** A phone's sheet covers the composer; the doc's leaves it on screen when there is no foot bar (RoomLayoutFrame). */
  covered = $derived.by(() => {
    const { sheet } = this.#read.layout;
    if (this.bar) return sheet === "side" || (sheet === "doc" && !this.writes);
    return !!sheet && (sheet !== "doc" || this.#kind.threadBarSpace);
  });
  /** Over a pane the conversation is not on screen: the field says where the message goes. */
  paneTarget = $derived.by(() => {
    const { view, layout } = this.#read;
    if (!this.composing || layout.sheet !== "doc" || !view?.composer) return;
    const { room, thread } = view.composer;
    const epic = room.epics.find((item) => item.id === thread);
    const name = epic
      ? view.header.owner.drawn(epic).title
      : thread === "main"
        ? room.book.title
        : threadTitle(room, thread);
    return name
      ? this.#room.services.t("Mensagem em {name}…", { name })
      : undefined;
  });
  constructor(
    room: OpenedRoom,
    kind: RoomKind,
    archive: RoomArchive,
    read: SceneRead,
    forward: ForwardRead,
  ) {
    this.#room = room;
    this.#kind = kind;
    this.#archive = archive;
    this.#read = read;
    this.#forward = forward;
    // What took the composer's place (a forward, an archived room) ends its layer too.
    $effect(() => {
      if (read.view && this.#layered && !this.writes)
        untrack(() => room.layout.closeLayer());
    });
    // Closed, the field is not on screen: it does not keep the focus, or a phone's keyboard.
    $effect(() => {
      if (!this.bar || this.composing) return;
      const focused = document.activeElement;
      if (
        focused instanceof HTMLTextAreaElement &&
        this.cell?.contains(focused)
      )
        focused.blur();
    });
  }
  /** How many messages "Encaminhar" has. */
  get picked() {
    return this.#forward.selection?.ids.length ?? 0;
  }
  get #layered() {
    const { layer } = this.#read;
    return layer === "compose" || layer === "dialog";
  }
  #picks() {
    const chat = this.#read.view?.chat;
    if (!chat?.actions.forward) return false;
    const { selection } = this.#forward;
    return selection?.room === chat.room.id && selection.thread === chat.thread;
  }
  #hasBar() {
    const { phoneBar, layout, view } = this.#read;
    if (!phoneBar || !layout.mobile || !view) return false;
    return !(this.#kind.smart && view.header.thread === "main");
  }
  #canWrite() {
    const { view } = this.#read,
      composer = view?.composer;
    if (!this.bar || !composer || composer.hidden) return false;
    if (this.forwarding || this.#archive.on || this.#kind.channel) return false;
    if (this.#kind.smart && view.trigger && !this.smartWrites) return false;
    const { room, thread } = composer;
    return room.members.includes(room.me) && roomHasThread(room, thread);
  }
  #atRest(): ComposerRest {
    const { layout, current } = this.#room;
    return {
      on: !this.composing,
      wake: () => {
        if (current() && this.writes) layout.openLayer("compose");
      },
      close: () => {
        if (current()) layout.closeLayer();
      },
      onvoice: (waiting) => {
        this.recording = waiting;
      },
      onwaiting: (waiting) => {
        this.waits = waiting;
      },
      dialog: this.#read.layer === "dialog",
      ondialog: (open) => {
        if (!current()) return;
        if (open) layout.openLayer("dialog");
        else if (untrack(() => this.#read.layer) === "dialog")
          layout.layerBack();
      },
    };
  }
  /** The pencil: the field takes the focus in the tap itself, or an iPhone opens no keyboard. */
  compose = () => {
    if (!this.#room.current()) return;
    flushSync(() => this.#room.layout.openLayer("compose"));
    this.cell?.querySelector<HTMLTextAreaElement>(TEXT_FIELD)?.focus();
  };
}
