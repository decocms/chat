/** The profile card in the phone's drawer: the drawer is the card (its gradient, its foil and its shape), so the card
 *  in it has no frame, no fixed proportion and no tilt. */

/** On the drawer's surface. `relative`: the card's foil covers all of it, the grab bar too, so it has no edge.
 *  The grab bar's focus ring is around the bar: around its whole row, it looks like the card's edge. */
export const SHEET_SURFACE =
  "relative isolate overflow-hidden bg-holo-to bg-[linear-gradient(160deg,var(--color-holo-from),var(--color-holo-to))] text-holo-foreground [&_[data-drawer-handle]>span]:bg-holo-muted [&_[data-drawer-handle]]:outline-none [&_[data-drawer-handle]:focus-visible>span]:outline-2 [&_[data-drawer-handle]:focus-visible>span]:outline-offset-2 [&_[data-drawer-handle]:focus-visible>span]:outline-holo-foreground";

/** Its sides: 16px, and on a wide screen a column in the middle. */
export const SHEET_SIDES = "px-[max(1rem,calc((100%-28rem)/2))]";

/** A person's: the same height while it loads and after, so the drawer does not jump. An agent's has what the room
 *  knows from the start and follows its content. */
export const SHEET_HEIGHT = "min-h-90";

/** The card's own box. Not `relative` (nor `isolate`): its foil is placed on the drawer's surface and blends with it. */
export const HOLO_SHEET = `flex w-full shrink-0 flex-col gap-4 pb-2 text-holo-foreground [--active:0] [--mx:50%] [--my:50%] [--posx:50%] [--posy:50%] ${SHEET_SIDES}`;
