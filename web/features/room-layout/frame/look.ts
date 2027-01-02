import type { ClassValue } from "svelte/elements";
import { COMPOSER_SLOT } from "../../composer/shape";
import {
  PILL_CARD,
  PILL_CLEAR,
  PILL_FOOT,
  PILL_FOOT_CARD,
  PILL_SOLID,
} from "../../phone-bar/look";
import type { Arrangement } from "./arrange";

/** The chat's cells beside the call's stage: a column of their own at the right, or none. */
const beside = ({ staged, stageOnly }: Arrangement) =>
  staged &&
  (stageOnly ? "hidden" : "w-96 justify-self-end border-l border-border");

export const ROOM =
  "relative h-full min-h-0 w-full min-w-0 overflow-hidden font-sans text-sm text-foreground";

export const gridClass = (
  { mobile, tabs }: Arrangement,
  resizing: boolean,
): ClassValue => [
  "relative grid w-full min-w-0 animate-room-viewport grid-rows-[auto_auto_auto_minmax(0,1fr)_auto] overflow-hidden [container-type:size] [container-name:room-layout]",
  tabs && "grid-rows-[auto_auto_auto_minmax(0,1fr)_auto_auto]!",
  mobile
    ? "grid-cols-[0_minmax(0,1fr)_0] [&_input]:text-[16px] [&_textarea]:text-[17px] [&_select]:text-[16px]"
    : "grid-cols-[auto_minmax(0,1fr)_auto]",
  resizing && "cursor-col-resize select-none",
];

/** A phone's threads, in the chat's place. */
export const threadsPanelClass = ({
  phoneBar,
  tabs,
  threadsShown,
}: Arrangement): ClassValue => [
  "z-20 col-start-2 row-start-3 flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background",
  !threadsShown && "invisible",
  phoneBar
    ? "row-end-7"
    : tabs
      ? "row-end-6"
      : "row-end-6 pb-[env(safe-area-inset-bottom)]",
  // The bar's pencil is this list's "Nova thread".
  phoneBar && "[&_[data-room-fab]]:hidden",
];

/** A computer's threads. */
export const threadsBoxClass = ({
  bare,
  closedBar,
  peeking,
}: Arrangement): ClassValue => [
  // A box under the top bar, as the side panel's card (SidePanelCard; Pamela, deco.chat thread a2bc8406, mock
  // "sidebar-box"): the top bar runs over its column, and ◫ in its top row closes it.
  "min-h-0 min-w-0 w-room-sidebar flex-col overflow-hidden overflow-x-clip rounded-xl border border-border bg-background text-sidebar-foreground",
  peeking
    ? "z-40 col-start-1 col-end-3 row-start-2 row-end-6 mt-2 mb-4 ml-2 justify-self-start shadow-lg animate-in duration-150 fade-in slide-in-from-left-2 motion-reduce:animate-none"
    : "relative z-10 col-start-1 row-start-2 row-end-6 mt-2 mr-2 mb-4 ml-2",
  closedBar && !peeking ? "hidden" : "flex",
  bare && "hidden!",
];

export const surfaceClass = (
  { carded, overlay, split }: Arrangement,
  noSidebar: boolean | undefined,
): ClassValue => [
  "pointer-events-none col-start-1 row-start-1 row-end-6 my-2 mr-2 bg-background",
  // Beside the app shell's list (the Inbox, a DM, a group), that surface's right half: its corners are the shell's.
  // Its edge too: this room's own bg-sidebar covers the shell surface's ring, so it draws the ring on its top, right
  // and bottom (the left one falls outside the room and is cut; the list's border-r is that side), as a room's surface
  // and the desktop app have it (Pamela, deco.chat thread fec75e0e).
  noSidebar
    ? "rounded-r-surface shadow-edge in-data-list-beside:ml-px in-data-list-beside:rounded-surface"
    : "ml-px rounded-surface shadow-edge",
  split || overlay || carded ? "col-end-4" : "col-end-3",
];

const wideHeader = ({
  bare,
  carded,
  overlay,
  split,
  threadsBar,
}: Arrangement): ClassValue => [
  "mt-2 flex h-room-header items-center border-b border-border pr-3",
  // Glass, and solid where the browser has no blur. It clips the place's glow (PlacePill). The blur is on this cell:
  // on a layer inside it, Chrome did not blur the chat.
  "overflow-clip bg-background backdrop-blur-[18px] backdrop-saturate-180 supports-backdrop-filter:bg-background/62",
  // A room switch: a layer of its own, or the chat's layer would be drawn over it. Solid and with no blur: the browser
  // puts the blur on the layer, and it would blur the next room's bar.
  "vt-room:bg-background vt-room:backdrop-filter-none vt-room:[view-transition-name:room-bar]",
  // Inside the surface's edge (`ml-px`, data-room-surface); the content starts 20px from the frame.
  threadsBar
    ? "ml-px rounded-tl-surface pl-4.75"
    : "pl-5 in-data-list-beside:ml-px in-data-list-beside:rounded-tl-surface in-data-list-beside:pl-4.75",
  // With the panel open the bar ends at the panel's column, its bottom border meeting the column's divider (Valls, msg
  // 444). Only one margin class at a time: two would leave it to the CSS order.
  overlay || (carded && !split) ? "col-end-4" : "col-end-3",
  split ? "mr-0" : "mr-2 rounded-tr-surface",
  bare && "hidden!",
];
export const headerClass = (now: Arrangement): ClassValue => [
  // data-quiet-bar: the panel's ✕ was just clicked; no hover until the pointer moves (RoomScene's closePanel).
  "relative z-30 row-start-1 min-w-0 [[data-quiet-bar]_&]:pointer-events-none",
  // Desktop: over the threads box's column too (thread a2bc8406), and over the shell's list beside this room.
  now.threadsBar
    ? "col-start-1"
    : now.mobile
      ? "col-start-2"
      : "col-start-2 in-data-list-beside:col-start-1",
  now.phoneBar
    ? "bg-background pt-[env(safe-area-inset-top)]"
    : now.mobile
      ? "max-h-[20cqh] overflow-y-auto overscroll-contain border-b border-border bg-background px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3"
      : wideHeader(now),
];

export const stageClass = ({
  focus,
  overlay,
  stageOnly,
}: Arrangement): ClassValue => [
  "col-start-2 row-start-3 row-end-6 mb-2 min-h-0 min-w-0",
  stageOnly ? "mr-2" : "mr-96",
  (overlay || focus) && "hidden",
];

export const attentionClass = (now: Arrangement): ClassValue => [
  "col-start-2 row-start-3 min-w-0",
  now.mobile
    ? "max-h-[30cqh] overflow-y-auto overscroll-contain"
    : // With the pane open its border is the edge: the banner runs up to it.
      now.split
      ? "px-2"
      : "mr-2 px-2",
  beside(now),
  // Under a list or a pane the row at the top is not drawn: its 52px stay free, so the conversation does not move.
  now.phoneBar && !now.talk && !now.searching && "mt-13",
  (now.overlay || now.focus) && "hidden",
];

export const chatClass = (now: Arrangement): ClassValue =>
  now.overlay || now.focus
    ? "hidden"
    : [
        // A column, so the timeline can sit at its foot (Chat.svelte, `mt-auto`): a short chat is next to the composer.
        "col-start-2 flex min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain px-4",
        // Under the bar: scroll-padding is how far the bar covers it (chat-viewport/surface.ts `coveredTop`).
        now.under
          ? "row-start-1 row-end-5 mt-2 scroll-pt-room-header pt-room-header"
          : now.phoneBar
            ? // Its layers (the ↓ button, the day) stay under the composer's row and the bar.
              ["isolate row-start-4 row-end-7", PILL_CLEAR]
            : "row-start-4",
        now.under && !now.split && !now.carded && "rounded-tr-surface",
        // Its own layer in a room switch, so the conversation lifts in (browser.viewTransition).
        "vt-room:[view-transition-name:room-chat]",
        // Full width as in Discord and Slack, with 24px gutters (16px on mobile) lined up with the composer and the cards above.
        !now.mobile && (now.staged ? "mr-2 px-4" : "mr-2 px-6"),
        beside(now),
      ];

/** The composer's row with the phone's bottom bar. */
const barComposer = ({
  composing,
  rowInConversation,
  searching,
  talk,
  underPane,
  writes,
}: Arrangement): ClassValue => [
  // Over a pane, so the @ list that opens upwards shows. Open, it carries the home-bar inset.
  underPane && "relative z-30 bg-background",
  // Around what floats here, the conversation is to touch.
  "pointer-events-none [&>*]:pointer-events-auto",
  !writes && PILL_CARD,
  rowInConversation && "has-[[data-archived-composer]]:pb-2",
  (composing || (talk && !rowInConversation)) && [
    PILL_FOOT,
    "[:root[data-keyboard]_&]:pb-2",
  ],
  talk && PILL_SOLID,
  searching && !composing && PILL_FOOT_CARD,
];
function rowComposer(now: Arrangement): ClassValue {
  if (now.phoneBar) return barComposer(now);
  // The bar under it carries the home-bar inset.
  if (now.tabs) return "";
  if (now.mobile)
    return [
      "pb-[env(safe-area-inset-bottom)]",
      // Over the doc, so the @ list that opens upwards shows.
      now.overComposer && "relative z-30",
    ];
  // No overflow-hidden: it clipped the @ mention list, which opens above the composer. The composer itself takes the
  // rounded corners.
  return [
    "mb-2 rounded-br-surface [&>[data-composer]]:rounded-br-surface",
    COMPOSER_SLOT,
    beside(now),
  ];
}
export const composerClass = (now: Arrangement): ClassValue =>
  now.overlay
    ? "hidden"
    : now.focus
      ? // Floating over the pane's foot, as a card: you keep prompting while you look.
        "pointer-events-none absolute inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-6 [&>[data-composer]]:pointer-events-auto [&>[data-composer]]:w-full [&>[data-composer]]:max-w-[720px] [&>[data-composer]]:bg-transparent [&>[data-composer]]:p-0 [&_[data-composer-field]]:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.14)] [&_[data-composer-field]:focus-within]:shadow-[inset_0_0_0_1px_var(--vb-input),0_4px_16px_-6px_rgb(0_0_0/0.14)]"
      : ["col-start-2 row-start-5 min-w-0", rowComposer(now)];

export const sideCardClass = (
  { carded }: Arrangement,
  columnMoved: boolean,
): ClassValue => [
  "z-10 col-start-3 row-start-2 row-end-6 mt-4 mr-6 hidden w-60 self-start @6xl:block",
  !carded && "invisible",
  carded &&
    columnMoved &&
    "animate-in duration-150 [--tw-enter-opacity:0] motion-reduce:animate-none",
];

const PHONE_PANE =
  "col-start-2 row-start-3 z-20 h-full w-full animate-room-pane";
/** Where the pane is, and how wide. */
function paneClass(now: Arrangement, collapsed: boolean): ClassValue {
  // A tab, not a floor: it fills the space between the header and the bar.
  if (now.tabs) return [PHONE_PANE, now.writes ? "row-end-5" : "row-end-6"];
  // Phones: the pane takes the chat's place (under the top bar and the files strip), not a drawer.
  if (now.mobile)
    return [
      PHONE_PANE,
      now.overComposer
        ? "row-end-5"
        : "row-end-6 pb-[env(safe-area-inset-bottom)]",
    ];
  // The column's width (geometry.ts seeks it). ◫ does not animate it: the column fades and slides in and out instead.
  const width = collapsed
    ? "animate-room-document-width-closed"
    : "animate-room-document-width";
  return now.focus
    ? // The width animation stays (a new one would start unseeked and come back narrow); the !important width wins over it.
      [
        "col-start-1 col-end-4 row-start-1 row-end-6 m-2 ml-px w-auto! rounded-surface",
        width,
      ]
    : // A column of its own, from the top of the room to its foot, beside the chat (Valls, mock 6-coluna-ref): its
      // header (the panel's chips, expand, ◫) lines up with the room's top bar, which ends at its left border.
      [
        "col-start-3 row-start-1 row-end-6 my-2 mr-2 rounded-r-surface border-l border-border",
        width,
      ];
}
export const documentClass = (
  now: Arrangement,
  view: { sidebarCollapsed: boolean; columnSliding: "close" | null },
): ClassValue => [
  "relative",
  "min-h-0 min-w-0 flex-col overflow-hidden",
  now.mobile && "bg-background",
  now.columnShown ? "flex" : "hidden",
  paneClass(now, view.sidebarCollapsed),
  now.searching &&
    "[&_[data-room-search]>ol]:pb-[calc(0.5rem+env(safe-area-inset-bottom))]",
  // Desktop, ◫: translate and opacity only, so the compositor runs it and the chat has no layout on each frame. It
  // comes in from @starting-style; on close it stays drawn until this transition ends (geometry.ts).
  !now.mobile && [
    "transition-[translate,opacity] duration-200 ease-out starting:translate-x-6 starting:opacity-0 motion-reduce:transition-none",
    view.columnSliding === "close" && "translate-x-6 opacity-0 ease-in",
  ],
  now.overlay || (now.mobile && !now.docPresented) ? "invisible" : "visible",
];

export const overlayClass = ({ mobile }: Arrangement): ClassValue => [
  "z-30 col-start-2 col-end-4 row-end-6 min-h-0 min-w-0 overflow-hidden bg-background",
  // Under the top bar, which keeps its Inbox button pressed (phones) or runs across (desktop).
  mobile ? "row-start-2" : "row-start-2 mr-2 mb-2 rounded-br-surface",
];

export const widthClass = (
  { focus, mobile, overlay }: Arrangement,
  documentVisible: boolean,
): ClassValue =>
  !overlay && !focus && !mobile && documentVisible
    ? "z-30 col-start-3 row-start-1 row-end-6 my-2 -ml-1 h-auto w-2 cursor-col-resize touch-none appearance-none rounded-full border-0 bg-transparent bg-clip-content px-[3px] py-0 outline-none transition-colors duration-150 hover:bg-ring/50 focus-visible:bg-ring [&::-moz-range-thumb]:size-0 [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:size-0 [&::-webkit-slider-thumb]:appearance-none"
    : "hidden";
