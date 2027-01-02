// The phone home's shapes, shared by the loaded home (HomePanel) and its loading state (HomeSkeleton), so the two
// draw the same search, rows and floating + at the same places (Gimenes, df22340d msg 3437).

/** The bar on top: only the search field (Gimenes, df22340d msg 3388). */
export const HOME_BAR = "sticky top-0 z-40 -mx-2 bg-background px-4 pt-2 pb-2";
/** The search field's box. */
export const HOME_SEARCH =
  "flex h-11 w-full items-center gap-3 rounded-full border-0 bg-muted px-4 text-left font-sans text-lg text-muted-foreground";
/** With the phone's bar (phone-bar): the list's name and its filter, in place of the search field. It scrolls away. */
export const HOME_HEAD =
  "flex h-[calc(3.25rem+env(safe-area-inset-top))] items-end gap-2 px-4 pb-2 pt-[env(safe-area-inset-top)]";
/** The floating + (56px) at the bottom right; over the foot bar (PhoneTabs) when there is one. */
export const HOME_FAB = "fixed right-4 z-40 flex flex-col items-center gap-3";
export const HOME_FAB_OVER_TABS =
  "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]";
/** The floating +'s button: round, 56px, raised. A room's threads list on a phone draws the same + (RoomNewThread). */
export const HOME_FAB_BUTTON = "size-14 shrink-0 rounded-full p-0 shadow-lg";
export const HOME_FAB_ALONE = "bottom-[calc(1rem+env(safe-area-inset-bottom))]";
