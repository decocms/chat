// The phone home's shapes, shared by the loaded home and its loading state.

export const HOME_BAR =
  "sticky top-0 z-40 -mx-2 flex h-14 items-center justify-end bg-background px-4";
export const HOME_LIST_TITLE =
  "mx-2 mb-2 mt-1 h-10 text-3xl leading-10 font-semibold tracking-tight";
export const HOME_TOP_NEW =
  "relative size-8 shrink-0 rounded-full p-0 before:absolute before:-inset-1.5";
/** The search field's box. */
export const HOME_SEARCH =
  "flex h-11 w-full items-center gap-3 rounded-full border-0 bg-muted px-4 text-left font-sans text-lg text-muted-foreground";
/** The floating + (56px) at the bottom right; over the foot bar (PhoneTabs) when there is one. */
export const HOME_FAB = "fixed right-4 z-40 flex flex-col items-center gap-3";
export const HOME_FAB_OVER_TABS =
  "bottom-[calc(4.5rem+env(safe-area-inset-bottom))]";
/** The floating +'s button: round, 56px, raised. A room's threads list on a phone draws the same + (RoomNewThread). */
export const HOME_FAB_BUTTON = "size-14 shrink-0 rounded-full p-0 shadow-lg";
