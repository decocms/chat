import type { RoomLayoutProps, RoomLayoutState } from "../types";

type Given = Pick<
  RoomLayoutProps,
  | "noSidebar"
  | "overlayOpen"
  | "tabbar"
  | "phoneBar"
  | "idle"
  | "stage"
  | "stageOnly"
  | "stageFull"
>;
type Seen = {
  /** Expand was asked for (../focus.ts). */
  expanded: boolean;
  /** A banner or the thread's files stand between the top bar and the chat. */
  banner: boolean;
};

/** The threads: a computer's box beside the chat, or a phone's panel in the chat's place. */
function threads(view: RoomLayoutState, { noSidebar }: Given) {
  const bar = !view.mobile && !noSidebar,
    closed = bar && view.sidebarCollapsed;
  return {
    threadsBar: bar,
    // Desktop, the threads bar closed (B): 0 px wide, and over the chat while it peeks (hover on ◧ or the room's name,
    // a tap, the keyboard). The rest of the room does not move (Pamela's mock "J evoluída").
    closedBar: closed,
    peeking: closed && view.sidebarPeek,
    // A phone keeps the threads panel under the thread it opened, so Back finds its rows, its scroll and its pill.
    threadsShown: view.active && view.sheet === "side",
  };
}

/** What a phone has at its foot, and what an open pane leaves free there. */
function foot(view: RoomLayoutState, { tabbar, phoneBar }: Given) {
  // The phone room's bottom bar: a sixth grid row, absent on desktop.
  const tabs = view.mobile && (!!tabbar || !!phoneBar);
  // The phone's bottom bar (web/features/phone-bar) is in that row, and it takes the place of the top bar too. It
  // floats: the chat and the threads go on behind it, and `--phone-bar` is the room that their end keeps free for it,
  // with the composer's row (what waits for you, or the open composer). A pane ends above it. Where you can write, an
  // open pane leaves the composer's row free: its slot shows there, and you write from the pane.
  const bar = view.mobile ? phoneBar : undefined,
    rowInConversation = !!bar?.rowInConversation,
    doc = view.sheet === "doc",
    // The room's search on a phone with the bar: its field is at the top with its own way back, and no bar is at the foot.
    searching = !!bar && doc && view.pane === "search",
    // Phone: the doc leaves the composer's row free, so the same message box stays under it (Gui #11950).
    overComposer = view.mobile && view.pane === "doc" && !tabs;
  return {
    tabs,
    phoneBar: !!bar,
    writes: !!bar?.writes,
    composing: !!bar?.composing,
    talk: !!bar?.talk,
    rowInConversation,
    searching,
    /** The row at the foot is drawn: a conversation has its field there, and the open composer takes its place. */
    bar:
      tabs &&
      !searching &&
      !bar?.composing &&
      (!bar?.talk || rowInConversation),
    underPane: !!bar?.writes && doc,
    overComposer,
    /** The doc is open now, and the message box is under it. */
    underDoc: overComposer && doc,
  };
}

/** The pane: a computer's column, or a phone's sheet. */
function pane(view: RoomLayoutState, { overlayOpen, idle, stage }: Given) {
  const desktop = !view.mobile,
    sliding = view.columnSliding,
    // A column that slides shut stays drawn until it is gone, so the chat widens with it.
    columnShown = view.documentVisible || (desktop && sliding === "close"),
    // Desktop, no pane open: the card with the panel's items sits inside the chat's surface, at its top right, under
    // the top bar (Valls, mock 1-so-chat). The surface and the bar run over its column.
    cardAvailable = !!idle && desktop && !overlayOpen && !stage;
  return {
    docPresented: view.presentedSheet === "doc",
    docLive: desktop || view.sheet === "doc",
    columnShown,
    // Desktop: one frame (sidebar, chat and the open pane on one surface, hairlines between them); with the pane open
    // the top bar runs across chat and pane. The panel open is always a column of its own, the launcher too (◫ with no
    // tab, Valls): its header (+, ◫) and the panes as colored tiles in its middle. With the panel closed and no tab,
    // the card beside the chat lists them.
    split: desktop && columnShown && !overlayOpen,
    carded: cardAvailable && !columnShown,
    // Keep the card's minimum column width during the slide on rooms that show it.
    reserveCardWidth: cardAvailable && sliding !== null,
  };
}

/** How the room stands now: which parts show, and what each one leaves to the others. */
export function arrange(view: RoomLayoutState, given: Given, seen: Seen) {
  const { mobile, sheet } = view,
    overlay = !!given.overlayOpen,
    column = pane(view, given),
    // Expand: the pane fills the room and the composer floats over its foot.
    focus = seen.expanded && column.split,
    // The call's stage takes the left of the chat column; the chat cells keep a fixed column at its right.
    staged = !mobile && !!given.stage;
  return {
    ...threads(view, given),
    ...foot(view, given),
    ...column,
    mobile,
    overlay,
    focus,
    staged,
    stageOnly: staged && !!given.stageOnly,
    /** Only the pane, or only the stage: no threads and no top bar. */
    bare: focus || (staged && !!given.stageFull),
    /** A phone's sheet is over the chat. */
    sheeted: mobile && !!sheet,
    // Desktop: the chat scrolls under the top bar, which is glass (Gimenes and Pamela, deco.chat thread de6d4ae9, mock
    // "B"). Only when nothing is between them: a banner or the thread's files keep the chat under themselves. The
    // scroll length is the same both ways (the bar's height moves from the cell to its padding), so nothing moves on a
    // change.
    under: !mobile && !given.stage && !focus && !overlay && !seen.banner,
  };
}
export type Arrangement = ReturnType<typeof arrange>;
