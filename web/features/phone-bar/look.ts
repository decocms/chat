// The phone's bar as the site editor's pill: one surface that floats over the conversation. In one place, because the
// bar, the composer that opens in its place, the card over it and the loading room (RoomSkeleton) have the same shape.

/** The surface: its corners (half of the bar's 60px) and a shadow that lifts it off the messages. */
export const PILL =
  "rounded-[1.875rem] text-foreground outline-1 outline-hairline shadow-[var(--vb-glass-shadow),var(--vb-shadow-lg)]";

/** At rest the messages show a little through it. What you read or write in is opaque. */
export const PILL_GLASS =
  "bg-background/93 backdrop-blur-xl backdrop-saturate-150";

/** Its place: 16px from the sides (14px on a 320px phone), never wider than 480px, in the middle. */
export const PILL_WIDTH =
  "mx-auto w-[min(30rem,calc(100%-clamp(1.5rem,8.9vw,2rem)))]";

/** Under it: 12px, or a little into a phone's home-bar inset, which is taller than it needs. */
export const PILL_FOOT =
  "pb-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))]";

/** The home's tabs (PhoneBar) as the same pill: in its place on the screen, with the same surface. It goes while the
 *  keyboard is open, as the room's does. */
export const PILL_TABS = `fixed inset-x-0 bottom-[max(0.75rem,calc(env(safe-area-inset-bottom)-0.375rem))] z-40 flex px-1.5 md:hidden [:root[data-keyboard]_&]:hidden *:h-15 *:rounded-3xl **:data-rail-pill:bottom-1 ${PILL} ${PILL_GLASS} ${PILL_WIDTH}`;

/** 12px over it: the home's floating +. */
export const PILL_FAB =
  "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom)-0.375rem)+4.5rem)]";

/** A page that ends over it: the smart Inbox's room, whose composer stays open. */
export const PILL_UNDER =
  "pb-[calc(max(0.75rem,env(safe-area-inset-bottom)-0.375rem)+4rem)] [:root[data-keyboard]_&]:pb-0";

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
