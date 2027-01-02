import type { Snippet } from "svelte";
import type { Reading } from "../../lib/cell.svelte";
import type { Occurrence } from "../../lib/event";
import type { DocumentPane } from "../documents/types";
import type { PhoneLayer } from "../phone-bar/layers";

export type RoomSheet = "side" | "doc";
export type RoomLayoutState = {
  pane: DocumentPane;
  sheet: RoomSheet | null;
  /** Phone: the search opened over the room's threads list, so closing it shows that list again, not the chat. */
  overThreads: boolean;
  documentVisible: boolean;
  /** Desktop: the threads bar is closed (B, ◧ or ⌘\): 0 px wide, the chat takes its place. Remembered per browser. */
  sidebarCollapsed: boolean;
  /** Desktop, the bar closed: it shows over the chat for now (hover on ◧ or the room's name, a tap, focus, "/"). */
  sidebarPeek: boolean;
  mobile: boolean;
  closingUnconfirmed: boolean;
  /** The phone doc pane while it is shown or fading out (the threads drawer is a Drawer, not here). */
  presentedSheet: "doc" | null;
  /** Desktop: the column shutting (◫); it stays drawn until its transition ends. */
  columnSliding: "close" | null;
  documentWidth: number;
  documentMaximum: number;
  resizing: boolean;
  active: boolean;
  animationUnavailable: boolean;
};
/** All nodes belong to one mounted RoomLayout. The chat cell is the scroller. */
export type RoomLayoutCells = {
  root: HTMLElement;
  viewport: HTMLElement;
  header: HTMLElement;
  peek: HTMLElement;
  attention: HTMLElement;
  chat: HTMLElement;
  composer: HTMLElement;
  documentToolbar: HTMLElement;
  document: HTMLElement;
  /** The desktop column's content: kept at the column's width and faded while the column slides. */
  documentContent?: HTMLElement;
};
export type RoomLayoutController = {
  readonly state: Reading<RoomLayoutState>;
  /** Each change, in its own tick: the room measures the chat and draws before the page moves. What only draws reads
   *  `state`. */
  readonly changed: Occurrence<RoomLayoutState>;
  /** The phone's bottom bar (web/features/phone-bar): its map, the map's actions or its composer, over the room. */
  readonly layer: Reading<PhoneLayer | null>;
  openLayer(layer: PhoneLayer): void;
  /** Closes every layer, then runs `then`. */
  closeLayer(then?: () => void): void;
  /** Closes the one on top: the actions go back to the map. */
  layerBack(): void;
  /** A view opens over the room (a message's sheet, the emoji, a message that you edit). With the phone's bottom bar,
   *  Back calls `close`. Call what it returns when the view closes. */
  openView(close: () => void): () => void;
  /** A view has an entry in the history. */
  hasView(): boolean;
  read(): RoomLayoutState;
  setPane(
    pane: DocumentPane,
    /** quiet: switch the pane without opening it (a fallback, not you). */
    options?: { open?: boolean; toggle?: boolean; quiet?: boolean },
  ): void;
  toggleDocument(): void;
  /** The app opening the pane on its own (an epic with your tasks): not when you closed it, not in a DM or a group
   *  conversation (`documentHidden`), and not remembered. */
  revealDocument(): void;
  /** The room turned out to be a conversation after the layout started (a group that /api/me listed late): the pane
   *  (the room document column) closes, as a DM's starts closed. Not remembered. */
  concealDocument(): void;
  /** ◧ or ⌘\: closes the threads bar (B) or pins it open again (A), and remembers it. */
  toggleSidebar(): void;
  /** B: shows the bar over the chat. `hover` waits PEEK_OPEN_MS first (model.ts); `now` opens at once (a tap, the
   *  keyboard). Nothing while the bar is open. */
  peekSidebar(when?: "hover" | "now"): void;
  /** The pointer left ◧, the room's name or the bar: it closes after PEEK_GRACE_MS unless it comes back (a new
   *  `peekSidebar`). `now`: at once (Esc, a thread picked). */
  unpeekSidebar(when?: "leave" | "now"): void;
  openSheet(which: RoomSheet): void;
  /** The room's threads list as the page's own view (its address says `?threads=1`), with no history entry of its own,
   *  so Back leaves it as it leaves the page. A phone draws it as its threads panel; a computer's sidebar is the list. */
  showThreads(): void;
  /** Before the first draw, on a phone: the frame draws the phone's cells at once. Without it, the frame draws the
   *  computer's cells first and builds the phone's after the geometry reads the screen. */
  startAsPhone(): void;
  closeSheet(pick?: boolean): void;
  /** Close without Back; true requires the caller's route write to replace. */
  takeSheetEntry(): boolean;
  beforeNavigation(): void;
  /** Sheet-only: FileViewer pop/restore MUST run first. */
  consumePop(): boolean;
  /** FileViewer pending navigation MUST be checked before this queue. */
  deferNavigation(callback: () => void): boolean;
  retryHistory(): void;
  mount(cells: RoomLayoutCells): () => void;
  bindWidthInput(node: HTMLInputElement): () => void;
  /** Additional owned document surface, using the same preferred width. */
  bindDocumentWidth(node: HTMLElement): () => void;
  setViewerGate(gate: {
    deferNavigation(callback: () => void): boolean;
  }): () => void;
  dispose(): void;
};
export type RoomLayoutProps = {
  controller: RoomLayoutController;
  sidebar: Snippet;
  /** Desktop: no sidebar of its own; the app shell draws the list beside it (a DM: AppShell's DM list, the same
   *  instance as on the Inbox, so going between them remounts nothing). */
  noSidebar?: boolean;
  header: Snippet;
  peek: Snippet;
  attention?: Snippet;
  /** Desktop: a stage at the left of the chat (the room's call). With it the chat is a narrow column at the right. */
  stage?: Snippet;
  /** With `stage`: the chat column is hidden and the stage takes its place. */
  stageOnly?: boolean;
  /** With `stage`, in full screen: no sidebar and no top bar, only the stage and the chat column. */
  stageFull?: boolean;
  chat: Snippet;
  composer: Snippet;
  /** One line over the composer while a pane hides the chat (Expand, a phone's doc): what came back after you wrote. */
  focusPeek?: Snippet;
  /** The phone's bottom tab bar, a row under the composer on phones only. */
  tabbar?: Snippet;
  /** The phone's one bar (web/features/phone-bar), in place of the top bar and of `tabbar`. */
  phoneBar?: {
    /** The bar at rest, in the row of `tabbar`. */
    row: Snippet;
    /** A read-only main conversation can still show its room tabs in this row. */
    rowInConversation?: boolean;
    /** The composer is open: it takes the bar's place. */
    composing: boolean;
    /** A conversation: its field, or what has its place, is at the foot, and no bar. */
    talk: boolean;
    /** The composer stays on screen under an open pane, with what it has to say (its slot) and to write from there. */
    writes: boolean;
  };
  documentToolbar: Snippet;
  /** What the panel has: the doc, the files… */
  documentPane: Snippet;
  /** Desktop, no pane open: a card beside the chat with every item of the right panel (wide screens only). */
  idle?: Snippet;
  /** Desktop, the panel open: the column's own header (its chips, expand, ◫), at its top. */
  panelHeader?: Snippet;
  /** Desktop, the panel opened with no item picked: the launcher, in the column's place of the pane. */
  launcher?: Snippet;
  overlay?: Snippet;
  overlayOpen?: boolean;
  /** Exact scroller attachment; cleanup must detach only this same node. */
  onChatSurface?: (node: HTMLElement) => void | (() => void);
  onCells?: (cells: RoomLayoutCells) => void | (() => void);
  labels: {
    documentWidth: string;
    closeDocument: string;
    closeSidebar: string;
    /** The phone's threads panel (the foot bar's Threads). */
    threads: string;
    closeSheet: string;
    historyUnconfirmed: string;
    historyRetry: string;
    animationUnavailable: string;
    /** "Recarregar": the snackbar's button when the room's layout did not start. */
    reload: string;
  };
};
export type RoomLayoutOptions = {
  /** Fixed account/room/connection scope supplied by the data owner. */
  scopeKey: string;
  current(): boolean;
  onDocumentClosed(): void;
  onPane?(pane: DocumentPane): void;
  sidebarCollapsed?: boolean;
  /** The side pane starts closed (a DM: no doc to show). */
  documentHidden?: boolean;
  /** The person has the phone's bottom bar (web/features/phone-bar). */
  phoneBar?(): boolean;
  /** This page is on its way out (application/services.ts `leavingPage`): a phone opens nothing over it. */
  leaving?(): boolean;
  browser?: RoomLayoutBrowser;
};
export type RoomLayoutBrowser = {
  href(): string;
  state(): unknown;
  history: Pick<History, "pushState" | "replaceState" | "back">;
  storage: Pick<Storage, "getItem" | "setItem"> | null;
  schedule(callback: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
  enqueue(callback: () => void): void;
};
