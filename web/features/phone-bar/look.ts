// The phone's bar as the site editor's pill: one surface that floats over the conversation. In one place, because the
// bar, the composer that opens in its place, the card over it and the loading room (RoomSkeleton) have the same shape.

/** The surface: its corners (half of the bar's 60px) and a shadow that lifts it off the messages. */
export const PILL =
  "rounded-[1.875rem] text-foreground outline-1 outline-hairline shadow-[var(--vb-glass-shadow),var(--vb-shadow-lg)]";

/** At rest the messages show a little through it. What you read or write in is opaque. */
const PILL_GLASS = "bg-background/93 backdrop-blur-xl backdrop-saturate-150";

/** Its place: 16px from the sides (14px on a 320px phone), never wider than 480px, in the middle. */
export const PILL_WIDTH =
  "mx-auto w-[min(30rem,calc(100%-clamp(1.5rem,8.9vw,2rem)))]";

/** Under it: 12px, or a little into a phone's home-bar inset, which is taller than it needs. */
export const PILL_FOOT =
  "pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))]";

/** The search has no bar: a card of the composer (an error, "Sem conexão") stands at the foot by itself. */
export const PILL_FOOT_CARD =
  "has-[[data-composer-slot]]:pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))]";

/** The handle at the top of the bar: what says that it pulls up. A finger has 44px. The bar's own buttons are over it, and
 *  over a conversation's field it stays clear of the field. A keyboard on screen takes it away with the bar. */
const PILL_GRIP =
  "absolute left-1/2 h-11 w-28 -translate-x-1/2 touch-none items-start justify-center rounded-none border-0 bg-transparent px-0 pb-0 hover:bg-transparent active:translate-y-0 [:root[data-keyboard]_&]:hidden";
export const PILL_GRIP_ALONE = `${PILL_GRIP} -top-3 pt-4.5`;
export const PILL_GRIP_FIELD = `${PILL_GRIP} -top-6 pt-7.5`;
/** The bar inside the pill of a conversation's field, and at the foot of the open drawer: in the same place as alone. */
export const PILL_JOINED =
  "pointer-events-auto flex min-w-0 touch-none items-center gap-0.5 px-1.5 pb-1 font-sans select-none [[data-composer]>*>&]:-mt-2 [:root[data-keyboard]_&]:hidden";

/** The bar itself, in a room and on the home: the same size and surface, and the same place on the screen. */
const PILL_BASE = `h-15 px-1.5 font-sans select-none ${PILL} ${PILL_GLASS} ${PILL_WIDTH}`;

/** From one page to the next the pages slide, and the bar stays and changes its content (navigation/slide.ts). While the
 *  picture of a room slides in, the bar is the one in the picture. Under the home's open sheet it goes with its page, or
 *  it would be drawn over the sheet. */
export const PILL_STAYS =
  "[:root:not(:has([data-page-preview],[data-home-drawer]))_&]:[view-transition-name:phone-bar] [[data-page-preview]_&]:[view-transition-name:phone-bar]";

export const PILL_ROOM = `pointer-events-auto relative flex touch-none items-end gap-0.5 pb-1 ${PILL_BASE} ${PILL_STAYS}`;

/** The home's tabs in it, with the search. The open one is its filled icon and its name: the bar has no other mark. */
export const PILL_HOME = `fixed inset-x-0 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))] z-40 flex touch-none items-end gap-0.5 pb-1 md:hidden [:root[data-keyboard]_&]:hidden ${PILL_BASE} ${PILL_STAYS}`;
export const PILL_HOME_TAB = "h-12 rounded-3xl **:data-rail-pill:hidden";

/** One of the room's tabs in it, and Back: 44px at least, and narrower with very large text. */
export const PILL_TAB =
  "h-12 w-[min(3.375rem,14.5vw)] flex-none rounded-3xl **:data-rail-pill:hidden";
export const PILL_BACK = "h-12 w-[min(2.75rem,14vw)] shrink-0 rounded-3xl px-0";

/** What is at each end of it: 60px. With very large text the ends stay narrow, so that the middle has room. */
const PILL_SIDE = "h-12 w-[min(3.75rem,18vw)] shrink-0 rounded-3xl";
/** The round button at its right: the pencil in a room, the + on the home. */
export const PILL_ACTION = `${PILL_SIDE} justify-end px-0.5 hover:bg-transparent`;
export const PILL_ROUND =
  "relative flex size-[min(2.75rem,14vw)] items-center justify-center rounded-full bg-primary text-primary-foreground";

/** The end of a list that scrolls behind it. */
export const PILL_END =
  "pb-[calc(max(0.75rem,env(safe-area-inset-bottom)-0.375rem)+5rem)]";

/** 8px over it, for what is fixed to the screen (AppShell's results where there is no composer). */
export const PILL_OVER =
  "max-md:bottom-[calc(max(0.75rem,env(safe-area-inset-bottom)-0.375rem)+4.25rem)]";

/** The map grows from it (DrawerContent `grow`): the same place, and the same surface, opaque. */
export const PILL_GROW = {
  place: `bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))] max-h-[85dvh] rounded-[1.875rem] text-foreground ${PILL_WIDTH}`,
  surface: "rounded-t-[1.875rem] bg-background",
  lift: "outline-1 outline-hairline shadow-[var(--vb-glass-shadow),var(--vb-shadow-lg)]",
};

/** When the composer closes: its surface shrinks to the bar's (`vb-pill-return`) while what is in the bar comes in. */
export const PILL_RETURNS =
  "before:absolute before:inset-x-0 before:bottom-0 before:-z-10 before:h-15 before:animate-pill-return before:rounded-[1.875rem] before:bg-background before:opacity-0 *:animate-in *:duration-150 *:[--tw-enter-opacity:0] motion-reduce:before:animate-none motion-reduce:*:animate-none";

/** What scrolls behind it (RoomLayoutFrame sets `--phone-bar`, its height with the card over it): the end stops above
 *  it, and a message that you jump to does not land under it. */
export const PILL_CLEAR = "pb-(--phone-bar) scroll-pb-(--phone-bar)";

/** What takes the composer's place for good (an archived room, a forward, "Ligue seu agent"): a card over the bar. */
export const PILL_CARD =
  "[&>:not([data-composer],[aria-hidden])]:mx-auto [&>:not([data-composer],[aria-hidden])]:mt-1 [&>:not([data-composer],[aria-hidden])]:mb-0 [&>:not([data-composer],[aria-hidden])]:w-[min(30rem,calc(100%-2rem))] [&>:not([data-composer],[aria-hidden])]:rounded-3xl [&>:not([data-composer],[aria-hidden])]:border-0 [&>:not([data-composer],[aria-hidden])]:bg-background [&>:not([data-composer],[aria-hidden])]:shadow-[var(--vb-glass-shadow),var(--vb-shadow-lg)]";

/** Under the field of a conversation the page is solid, from the middle of the field to the screen's end: no piece of a
 *  message shows there. */
export const PILL_SOLID =
  "relative isolate before:pointer-events-none before:absolute before:inset-x-0 before:bottom-0 before:-z-10 before:h-[calc(max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))+1.875rem)] before:bg-background";
/** One line in the field's place: who can write here, or that it is to receive only. */
export const PILL_LINE =
  "m-0 flex min-h-15 items-center justify-center px-4 py-2 text-center text-sm text-muted-foreground";

/** The strip at the top of a room: what its thread has, or the apps that the room pinned. Each thing is 44px to a finger
 *  and 34px to the eye. In landscape the keyboard leaves too little height for it. */
export const STRIP =
  "flex min-w-0 gap-1.5 overflow-x-auto overscroll-x-contain border-b border-border pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] font-sans [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [@media(max-height:27.5rem)]:[:root[data-keyboard]_&]:hidden";
export const STRIP_ITEM =
  "group/strip h-auto min-h-12 max-w-48 shrink-0 rounded-xl p-0 font-medium hover:bg-transparent has-[>svg]:px-0 *:flex *:h-8.5 *:max-w-full *:min-w-0 *:items-center *:gap-1.5 *:rounded-xl *:bg-muted *:px-2.5 hover:*:bg-accent aria-[current=true]:*:bg-accent aria-[current=true]:*:shadow-edge";
