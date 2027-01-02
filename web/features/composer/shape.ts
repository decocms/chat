// The composer's shape, in one place for two components: the composer itself
// (ComposerForm, ChatField) and the room's loading state (RoomSkeleton), so the
// room does not jump when it finishes loading (Gimenes #3905). A change here
// changes both. Do not give either component its own copy of these classes.

import { PILL, PILL_STAYS, PILL_WIDTH } from "../phone-bar/look";

/** Desktop: the room's composer cell, inset from the chat's edge (RoomLayoutFrame). */
export const COMPOSER_SLOT = "mr-2 px-2";

/** The strip at the foot of the chat that holds the box. */
export const COMPOSER_FRAME = "px-3 pt-1 pb-3 md:px-2 md:pb-2";

/** The box: its corners and its fill. */
export const COMPOSER_BOX = "rounded-3xl bg-muted md:rounded-xl";

/** The field's one line in the box (ChatField's textarea: py-1.5 and leading-5, leading-6 on a phone): 32px, 36px on a
 *  phone. The loading box (RoomSkeleton) holds a line this tall, so the box is as tall as the composer's. */
export const COMPOSER_LINE = "h-8 max-md:h-9";

/** The box's row of controls: 56px tall with one line (12px + a 32px control + 12px). */
export const COMPOSER_ROW = "min-h-14 px-1.5 py-3";

/** The phone's bottom bar (web/features/phone-bar): the composer at rest has no height of its own, in place of
 *  COMPOSER_FRAME and COMPOSER_COVERS. Its slot, when there is something in it, is a card that floats over the bar: 60px
 *  (52px from 768px) and the 4px over it, which a short result covers. */
export const COMPOSER_REST = [
  PILL_WIDTH,
  "has-[[data-composer-slot]]:pt-1 [&_[data-composer-slot]]:border-b-0 has-[[data-slot-covers]]:z-20 has-[[data-slot-covers]]:-mt-16 md:has-[[data-slot-covers]]:-mt-14",
  "has-[[data-composer-slot]]:*:data-chat-box:bg-background has-[[data-composer-slot]]:*:data-chat-box:outline-1 has-[[data-composer-slot]]:*:data-chat-box:outline-hairline has-[[data-composer-slot]]:*:data-chat-box:shadow-[var(--vb-glass-shadow),var(--vb-shadow-lg)]",
].join(" ");
/** The field's row in the phone's pill: 60px with one line, as the bar. */
export const COMPOSER_PILL_ROW = "min-h-15 px-1.5 py-2.5";
/** Its controls: with very large text they stay narrow, so that the words have room, and round, in the middle of the line. */
export const COMPOSER_PILL_CONTROL =
  "size-[min(2.5rem,13vw)] my-[calc((2.5rem-min(2.5rem,13vw))/2)]";
const COMPOSER_PILL =
  "bg-background *:data-chat-box:bg-transparent *:data-chat-box:shadow-none *:data-composer-suggestions:left-0 *:data-composer-suggestions:mb-2 *:data-composer-suggestions:max-w-full";
/** Open over a pane: the same surface as the bar, in its place, and as tall with one line. No button on the screen closes
 *  it (phone-bar/closeField.ts). */
export const COMPOSER_OPEN = [
  PILL,
  PILL_WIDTH,
  COMPOSER_PILL,
  "animate-pill-open motion-reduce:animate-none *:data-chat-box:animate-in *:data-chat-box:[--tw-enter-opacity:0] *:data-chat-box:duration-150 motion-reduce:*:data-chat-box:animate-none",
].join(" ");
/** In a conversation it is always there, and from one page to the next it stays in its place. A long text leaves room for
 *  the messages on a low screen. */
export const COMPOSER_DOCKED = [
  PILL,
  PILL_WIDTH,
  PILL_STAYS,
  COMPOSER_PILL,
  "[&_textarea]:max-h-[min(10rem,30dvh)]",
  // The bar is its last row, and the bar's handle has the top.
  "[:root:not([data-keyboard])_&]:has-[[data-phone-room-bar]]:pt-2",
].join(" ");
/** The button that closes it is for a screen reader and a keyboard: drawn, over the field, only with the focus. */
export const COMPOSER_CLOSE =
  "sr-only absolute size-px rounded-full bg-background text-muted-foreground shadow-edge focus-visible:not-sr-only focus-visible:absolute focus-visible:bottom-full focus-visible:left-1 focus-visible:z-10 focus-visible:mb-2 focus-visible:size-11";

/** A short result alone in the slot ("Copiado") covers the end of the conversation instead of pushing it: the strip
 *  goes up by the row and its border (SlotRow: 60px, 52px on a computer). When something that lasts takes the row, the
 *  strip comes down once, and the conversation goes up. */
export const COMPOSER_COVERS =
  "has-[[data-slot-covers]]:z-20 has-[[data-slot-covers]]:-mt-[61px] md:has-[[data-slot-covers]]:-mt-[53px] has-[[data-composer-slot]:not([data-slot-covers])]:transition-[margin] has-[[data-composer-slot]:not([data-slot-covers])]:duration-180 motion-reduce:transition-none";
