import { flushSync, untrack, type Snippet } from "svelte";
import { roomHasThread } from "../../../../shared/call";
import type { ComposerRest } from "../../composer/types";
import type { ForwardSelection } from "../../forward/selection";
import { closeField, leaveField } from "../../phone-bar/closeField";
import { fieldPlace } from "../../phone-bar/layers";
import type { RoomLayoutCells, RoomLayoutProps } from "../../room-layout/types";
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
 * it (src/flags.ts `phoneBarOn`): the bar takes the place of the top bar and of the foot bar.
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
  /** The layout's cells, once it is up (`Scene.attach`): together, so that none of the two is forgotten. */
  cells: Pick<RoomLayoutCells, "composer" | "chat"> | null = null;
  /** Selection mode of "Encaminhar" in this thread: its bar takes the composer's place, as in WhatsApp. */
  forwarding = $derived.by(() => this.#picks());
  bar = $derived.by(() => this.#hasBar());
  /** The pilot tabs belong to the room's main chat and threads list. */
  tabsPage: "chat" | "threads" | null = $derived.by(() => {
    const { view, layout } = this.#read;
    if (
      !this.bar ||
      this.#kind.conversation ||
      this.#kind.smart ||
      this.#kind.channel ||
      this.forwarding ||
      view?.header.thread !== "main" ||
      layout.sheet === "doc"
    )
      return null;
    return layout.sheet === "side" ? "threads" : "chat";
  });
  /** The composer can open: nothing has its place, and what you write would go. */
  writes = $derived.by(() => this.#canWrite());
  /** In a conversation it is always at the foot, with no layer of its own. Over a pane it opens from the bar. */
  field = $derived.by(() =>
    fieldPlace(
      this.writes,
      this.talk,
      this.#read.layout.sheet,
      this.#read.layer,
    ),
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
    // What took the composer's place (a forward, an archived room) ends its layer too, and so does the conversation: its
    // field has no layer.
    $effect(() => {
      if (read.view && this.#strayLayer)
        untrack(() => room.layout.closeLayer());
    });
    // Closed, the field is not on screen: it does not keep the focus, or a phone's keyboard.
    $effect(() => {
      if (!this.bar || this.field) return;
      const focused = document.activeElement;
      if (
        focused instanceof HTMLTextAreaElement &&
        this.cells?.composer.contains(focused)
      )
        focused.blur();
    });
    $effect(() => this.#waysOut());
  }
  /** No button closes the field: the keyboard, a tap on the conversation, a pull down. */
  #waysOut() {
    const { field } = this,
      { composer, chat } = this.cells ?? {};
    if (!field || !composer || !chat) return;
    const close = () => {
      if (this.#room.current()) this.#room.layout.closeLayer();
    };
    return untrack(() =>
      field === "docked"
        ? leaveField({ composer, chat })
        : closeField({ composer, chat, close }),
    );
  }
  /** A conversation is on screen, with the phone's bar on: no list and no pane is over it. */
  get talk() {
    return this.bar && !this.#read.layout.sheet;
  }
  barRow(row: Snippet): RoomLayoutProps["phoneBar"] {
    if (!this.bar) return undefined;
    return {
      row,
      composing: !!this.field,
      talk: this.talk,
      writes: this.writes,
      rowInConversation: this.tabsPage === "chat" && !this.field,
    };
  }
  restWithTabs(tabs: Snippet): ComposerRest | undefined {
    return this.tabsPage === "chat" && this.field === "docked"
      ? this.#atRest(tabs)
      : this.rest;
  }
  /** The field is open over a pane. */
  get composing() {
    return this.field === "open";
  }
  /** How many messages "Encaminhar" has. */
  get picked() {
    return this.#forward.selection?.ids.length ?? 0;
  }
  get #strayLayer() {
    const { layer } = this.#read;
    if (layer === "compose") return !this.writes || this.field === "docked";
    return layer === "dialog" && !this.writes;
  }
  #picks() {
    const chat = this.#read.view?.chat;
    if (!chat?.actions.forward) return false;
    const { selection } = this.#forward;
    return selection?.room === chat.room.id && selection.thread === chat.thread;
  }
  #hasBar() {
    const { phoneBar, layout, view } = this.#read;
    return phoneBar && layout.mobile && !!view;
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
  #atRest(tabs?: Snippet): ComposerRest {
    const { layout, current } = this.#room;
    return {
      on: !this.field,
      docked: this.field === "docked",
      tabs,
      wake: () => {
        if (current() && this.writes && this.field !== "docked")
          layout.openLayer("compose");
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
    this.cells?.composer
      ?.querySelector<HTMLTextAreaElement>(TEXT_FIELD)
      ?.focus();
  };
}
