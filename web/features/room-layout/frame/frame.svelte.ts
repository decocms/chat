import { untrack } from "svelte";
import { holdNotice } from "../../snackbar/store";
import { paneFocus } from "../focus";
import { threadsBox } from "../threadsBox";
import type {
  RoomLayoutController,
  RoomLayoutProps,
  RoomLayoutState,
} from "../types";
import { arrange } from "./arrange";
import { FrameCells } from "./cells.svelte";
import { ThreadsPeek } from "./peek.svelte";

/** What the frame reads from the stores. */
type Read = {
  readonly view: RoomLayoutState;
  readonly expanded: boolean;
  /** The app shell's list beside this room is closed. */
  readonly listClosed: boolean;
};
/** True from the first time that `now` is. */
class Once {
  was = $state(false);
  constructor(now: () => boolean) {
    $effect(() => {
      if (now()) this.was = true;
    });
  }
}
/** The room's frame: how its parts stand now, the cells that the geometry moves, and the threads that peek. */
export class RoomFrame {
  cells = new FrameCells();
  peek: ThreadsPeek;
  /** Heights in px. */
  attentionHeight = $state.raw(0);
  composerHeight = $state.raw(0);
  barHeight = $state.raw(0);
  now = $derived.by(() =>
    arrange(this.#read.view, this.#props, {
      expanded: this.#read.expanded,
      banner: !!this.attentionHeight,
    }),
  );
  #props: RoomLayoutProps;
  /** The one that this frame was made for (RoomLayout's key): the props can already have the next room's. */
  #owner: RoomLayoutController;
  #read: Read;
  #threads: Once;
  #document: Once;
  #column: Once;
  constructor(props: RoomLayoutProps, read: Read) {
    this.#props = props;
    this.#owner = untrack(() => props.controller);
    this.#read = read;
    this.#notices();
    // Beside the app shell's list, its box is this room's: its ◫ gives the room its width back (the pane's maximum).
    // This room's effects run before the shell's: the kept choice is read first, or an old one would be written over it.
    threadsBox.sync();
    $effect(() => {
      const { mobile, active, sidebarCollapsed } = read.view;
      if (!props.noSidebar || mobile || !active) return;
      if (read.listClosed !== sidebarCollapsed)
        untrack(() => this.#owner.toggleSidebar());
    });
    this.#threads = new Once(() => this.now.threadsShown);
    this.#document = new Once(() => this.#documentRequested);
    this.#column = new Once(() => !!read.view.columnSliding);
    this.#endExpand();
    this.peek = new ThreadsPeek(this.#owner, {
      now: () => this.now,
      active: () => read.view.active,
      root: () => this.cells.root,
    });
    $effect(() => this.cells.start(this.#owner, props));
  }
  /** The browser did not confirm the page's change, or the layout did not start: the app's snackbar, until it is solved
   *  (warnings pass 2), not a box of its own. */
  #notices() {
    const props = this.#props,
      read = this.#read;
    $effect(() => {
      if (!read.view.closingUnconfirmed) return;
      return untrack(() =>
        holdNotice(props.labels.historyUnconfirmed, {
          label: props.labels.historyRetry,
          run: () => this.#owner.retryHistory(),
        }),
      );
    });
    $effect(() => {
      if (!read.view.animationUnavailable) return;
      return untrack(() =>
        holdNotice(props.labels.animationUnavailable, {
          label: props.labels.reload,
          run: () => location.reload(),
        }),
      );
    });
  }
  /** Another pane (or none) ends Expand: it belongs to the pane that asked for it. */
  #endExpand() {
    let focused = untrack(() => this.#read.view.pane);
    $effect(() => {
      const { pane } = this.#read.view;
      if (pane === focused) return;
      focused = pane;
      paneFocus.set(false);
    });
  }
  /** What the panel has: the doc, the files… */
  get pane() {
    return this.#props.document;
  }
  get #documentRequested() {
    return this.now.docLive || this.now.docPresented;
  }
  /** A phone keeps its threads panel once it opened. */
  get threadsDrawn() {
    const { threadsShown } = this.now;
    return threadsShown || (this.#threads.was && this.#read.view.active);
  }
  /** A phone builds the sheet's content when it first opens, then keeps its state. The cells around it are always
   *  there: the geometry reads them. */
  get documentDrawn() {
    return this.#document.was || this.#documentRequested;
  }
  /** The column has opened or shut once: from then on the card fades in when it comes back (not on the first draw). */
  get columnMoved() {
    return this.#column.was;
  }
  /** What the phone's bar takes at the foot, in px. */
  get foot() {
    return this.now.phoneBar ? this.composerHeight + this.barHeight : undefined;
  }
}
