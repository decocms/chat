// Shapes that a room and its loading state (RoomSkeleton) draw the same way,
// so nothing moves when the room finishes loading (Gimenes #3938). The real
// components and the skeleton both import these; change a shape here, not in
// one of them. The composer's shape is in composer/shape.ts.

/** The desktop top bar and its loading state use the same control sizes. */
export const HEADER_BUTTON = "sm";
/** The chat's header width excludes the dock when it has its own column. */
export const HEADER_CONTAINER = "@container/room-topbar";
export const HEADER_COMPACT_BUTTON =
  "@max-xl/room-topbar:w-7 @max-xl/room-topbar:px-0!";
export const HEADER_COMPACT_LABEL = "@max-xl/room-topbar:hidden";
export const HEADER_TITLE_MIN = "min-w-24 @max-xl/room-topbar:min-w-16";
export const HEADER_ICON_BUTTON = "icon-sm";
export const HEADER_ROOM_SEARCH = "mr-2 h-7 w-80 min-w-36 shrink! px-2.5";
export const HEADER_CONVERSATION_SEARCH =
  "mr-1 h-7 px-2.5 @max-xl/room-topbar:max-w-44";
export const HEADER_PANEL_TAB = "h-7 rounded-lg border";
export const HEADER_PANEL_TAB_CONTENT = "gap-1.5 pr-7 pl-2.5";
export const HEADER_PHONE_ICON = "size-10 shrink-0 rounded-full";

/** A message (chat/Message.svelte): the avatar column, then the body. */
export const MESSAGE_ROW = "flex items-start gap-4";
/** The avatar column of a message: 40px, also when a follow-up shows only the time. Never taller than the 40px avatar:
 *  the inline card around a person's photo added a line box's descender (45px), and a one-line first message then
 *  ended 3px below its text, so its run's second message sat farther than the third (Valls). What sticks out (an
 *  agent's corner face) only draws over the gap. */
export const MESSAGE_AVATAR = "w-10 shrink-0 max-h-10";
