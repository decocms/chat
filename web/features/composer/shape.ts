// The composer's shape, in one place for two components: the composer itself
// (ComposerForm, ChatField) and the room's loading state (RoomSkeleton), so the
// room does not jump when it finishes loading (Gimenes #3905). A change here
// changes both. Do not give either component its own copy of these classes.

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
 *  COMPOSER_FRAME and COMPOSER_COVERS. Its slot, when there is something in it, is a card over the bar: 60px (52px from
 *  768px) and the 12px around it, which a short result covers. */
export const COMPOSER_REST =
  "has-[[data-composer-slot]]:px-3 has-[[data-composer-slot]]:pt-1 has-[[data-composer-slot]]:pb-2 [&_[data-composer-slot]]:border-b-0 has-[[data-slot-covers]]:z-20 has-[[data-slot-covers]]:-mt-18 md:has-[[data-slot-covers]]:-mt-16";
/** Open: the room at the left of the field for the button that closes it (44px), and that button, on the field's line. */
export const COMPOSER_CLOSE_SPACE = "pl-13 md:pl-13";
export const COMPOSER_CLOSE =
  "absolute bottom-4.5 left-1 z-10 size-11 rounded-full text-muted-foreground md:bottom-3.5";

/** A short result alone in the slot ("Copiado") covers the end of the conversation instead of pushing it: the strip
 *  goes up by the row and its border (SlotRow: 60px, 52px on a computer). When something that lasts takes the row, the
 *  strip comes down once, and the conversation goes up. */
export const COMPOSER_COVERS =
  "has-[[data-slot-covers]]:z-20 has-[[data-slot-covers]]:-mt-[61px] md:has-[[data-slot-covers]]:-mt-[53px] has-[[data-composer-slot]:not([data-slot-covers])]:transition-[margin] has-[[data-composer-slot]:not([data-slot-covers])]:duration-180 motion-reduce:transition-none";
