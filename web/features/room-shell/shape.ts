// Shapes that a room and its loading state (RoomSkeleton) draw the same way,
// so nothing moves when the room finishes loading (Gimenes #3938). The real
// components and the skeleton both import these; change a shape here, not in
// one of them. The composer's shape is in composer/shape.ts.

/** The desktop top bar and its loading state use the same control sizes: our default Button, 32px, for every
 *  control in the bar (Valls, 2026-12-17; it was 28px, Gimenes #1365, #1368). */
export const HEADER_BUTTON = "default";
/** The chat's header width excludes the dock when it has its own column. */
export const HEADER_CONTAINER = "@container/room-topbar";
export const HEADER_COMPACT_BUTTON =
  "@max-xl/room-topbar:w-8 @max-xl/room-topbar:px-0!";
export const HEADER_COMPACT_LABEL = "@max-xl/room-topbar:hidden";
export const HEADER_TITLE_MIN = "min-w-24 @max-xl/room-topbar:min-w-16";
export const HEADER_ICON_BUTTON = "icon";
/** The thread's status has one slot whatever its status (128px: the widest, "Em revisão", is 126px), so the loading bar
 *  reserves the same slot before the room says the status (Gimenes, msg 3287). The button is as wide as its text, at the
 *  end of the slot, next to the bar's buttons. A narrow bar keeps its icon, 32px. */
export const HEADER_STATUS_WIDTH =
  "w-32 @max-xl/room-topbar:w-8 @max-xl/room-topbar:[--epic-status-width:calc(var(--spacing)*8)]";
/** The status pill's slot in the loading bar (RoomSkeleton). */
export const HEADER_STATUS_SLOT =
  "h-8 w-32 shrink-0 rounded-full @max-xl/room-topbar:w-8";
/** ◫ hides where the card beside the chat opens the panel: a room layout of 1152px or more (`@6xl` of the room layout,
 *  RoomLayoutFrame's container). The loaded bar (RoomHeader) and its loading state (RoomSkeleton, whose frame is the
 *  same named container) use this one rule, so ◫ shows at the same widths in both (Gimenes msg 3382). */
export const HEADER_PANEL_TOGGLE_CARD = "@6xl/room-layout:hidden";
/** The room layout's named container, for the loading frame: the same name as RoomLayoutFrame's viewport. */
export const ROOM_LAYOUT_CONTAINER = "[container-name:room-layout]";
export const HEADER_PANEL_TAB = "h-8 rounded-lg border";
/** The tab's padding is set to what the eye sees, not to the boxes (Valls): the 14px icon's glyph sits ~2.3px inside
 *  its box and the × glyph 8.5px inside its 24px box (IconButton icon-xs), so pl-2.5 and the × at right-1 both put
 *  the ink ~13.5px from the tab's edge, and pr-7 leaves as much air between the name and the × as between the icon
 *  and the name (~8.5px). */
export const HEADER_PANEL_TAB_CONTENT = "gap-1.5 pr-7 pl-2.5";
/** The tab's ×: one place for the real tab (SidePanelHeader) and its loading state (RoomSkeleton). */
export const HEADER_PANEL_TAB_CLOSE =
  "absolute inset-y-0 right-1 my-auto size-6";
/** Phone, a room's thread: the room's place for the fixed thread bar (PhoneBar, 56px items + its 2px top) under the
 *  composer, in the room (RoomScene's tabbar) and in its loading state (RoomSkeleton). */
export const PHONE_THREAD_BAR_SPACE =
  "h-[calc(3.625rem+env(safe-area-inset-bottom))]";
export const HEADER_PHONE_ICON = "size-10 shrink-0 rounded-full";
/** A 44px touch area around a 40px button of the phone's bar. */
export const HEADER_PHONE_TOUCH =
  "relative after:absolute after:-inset-0.5 after:content-['']";

/** A message (chat/Message.svelte): the avatar column, then the body. */
export const MESSAGE_ROW = "flex items-start gap-4";
/** The avatar column of a message: 40px, also when a follow-up shows only the time. Never taller than the 40px avatar:
 *  the inline card around a person's photo added a line box's descender (45px), and a one-line first message then
 *  ended 3px below its text, so its run's second message sat farther than the third (Valls). What sticks out (an
 *  agent's corner face) only draws over the gap. */
export const MESSAGE_AVATAR = "w-10 shrink-0 max-h-10";
