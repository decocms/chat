import { studioType } from "../../../lib/components/type";
import { PILL_OVER } from "../../phone-bar/look";
import type { Arrival } from "./arrival.svelte";
import type { ListBox } from "./listBox.svelte";
import type { Shell } from "./shell.svelte";

/** The Inbox's list as a box under the top bar (the room's threads box, RoomLayoutFrame). */
export const LIST_BOX =
  "md:mt-[calc(var(--spacing-room-header)+1rem)] md:mb-4 md:ml-2 md:rounded-xl md:border md:border-border md:bg-background md:p-2";
/** Where a result shows with no composer on screen: over the phone's tabs, or over its bottom bar where it floats. */
export const FOOT_OVER_TABS =
  "fixed bottom-22 z-60 max-md:bottom-[calc(4.375rem+env(safe-area-inset-bottom))]";
export const FOOT_OVER_PILL = `fixed bottom-22 z-60 ${PILL_OVER}`;

/** The frame: the rail's column, the sidebar's and the page's. `names`: the rail shows the rooms' names. */
export const frameClass = (now: Shell, arrival: Arrival, names: boolean) => [
  // The rail's column: 68 px, 232 px with the rooms' names (railNames.ts, ◧ at its foot or ⌘⇧D).
  names ? "[--rail-w:232px]" : "[--rail-w:68px]",
  now.place.roomPage
    ? [
        "grid h-dvh min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden md:bg-sidebar",
        now.place.dmRoute
          ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
          : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
      ]
    : // Desktop: the same frame as a room, the rail outside it and the page scrolling inside; the home has your DM list beside it.
      [
        "grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr_auto] md:h-dvh md:grid-rows-[minmax(0,1fr)] md:overflow-hidden md:bg-sidebar",
        now.welcome.reveal === 0
          ? "md:grid-cols-[0px_0px_minmax(0,1fr)]"
          : now.welcome.reveal === 1 || now.welcome.reveal === 2
            ? "md:grid-cols-[var(--rail-w)_0px_minmax(0,1fr)]"
            : now.place.paged
              ? "md:grid-cols-[var(--rail-w)_273px_minmax(0,1fr)]"
              : "md:grid-cols-[var(--rail-w)_minmax(0,1fr)]",
      ],
  // The welcome's first run (web/features/welcome): the rail and the sidebar come in around the conversation,
  // sliding and fading in 300 ms (none with reduced motion).
  now.welcomeOffer.on && [
    "md:transition-[grid-template-columns] md:duration-300 md:ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
    "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-300 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-app-navigation]]:transition-none",
    "[&>[data-home-dms]]:transition-[opacity,translate] [&>[data-home-dms]]:delay-75 [&>[data-home-dms]]:duration-300 [&>[data-home-dms]]:ease-(--vb-ease-out-cubic) motion-reduce:[&>[data-home-dms]]:transition-none",
  ],
  now.welcome.reveal === 0 &&
    "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
  now.welcome.reveal !== "all" &&
    "md:[&>[data-home-dms]]:pointer-events-none md:[&>[data-home-dms]]:-translate-x-4 md:[&>[data-home-dms]]:opacity-0",
  // While its column opens, the sidebar's lists keep their full width and the column clips them: they slide in, they
  // do not squeeze (273px less the aside's 8px on each side).
  now.welcomeOffer.on && "md:[&>[data-home-dms]>*]:min-w-[257px]",
  now.phoneWelcome && "max-md:[&>[data-app-navigation]]:hidden",
  arrival.on && [
    "[&>[data-app-navigation]]:transition-[opacity,translate] [&>[data-app-navigation]]:duration-500 [&>[data-app-navigation]]:ease-(--vb-ease-out-cubic)",
    "md:[&_[data-room-sidebar]]:transition-[opacity,translate] md:[&_[data-room-sidebar]]:duration-500 md:[&_[data-room-sidebar]]:ease-(--vb-ease-out-cubic)",
    "[&_[data-room-header]]:transition-[opacity,translate] [&_[data-room-header]]:duration-500 [&_[data-room-header]]:ease-(--vb-ease-out-cubic)",
  ],
  arrival.on &&
    arrival.stage < 1 &&
    "md:[&>[data-app-navigation]]:pointer-events-none md:[&>[data-app-navigation]]:-translate-x-4 md:[&>[data-app-navigation]]:opacity-0",
  arrival.on &&
    arrival.stage < 2 &&
    "md:[&_[data-room-sidebar]]:pointer-events-none md:[&_[data-room-sidebar]]:-translate-x-4 md:[&_[data-room-sidebar]]:opacity-0",
  arrival.on &&
    arrival.stage < 3 &&
    "[&_[data-room-header]]:pointer-events-none [&_[data-room-header]]:-translate-y-2 [&_[data-room-header]]:opacity-0",
  "group/shell bg-background text-sm leading-6 text-foreground",
  // Inter as the rail and a room's sidebar set it (cv08: the capital I with its bars): the Home and Settings too,
  // so "Inbox" reads the same on the Home as in a room (PO #5601).
  studioType,
  // Scrollbars stay invisible until you point at (or focus into) what scrolls, like the classic app: with a
  // mouse attached, macOS otherwise draws a full track on every scroller (Gui #2893).
  "[&_*]:[scrollbar-color:transparent_transparent] [&_*:hover]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent] [&_*:focus-within]:[scrollbar-color:color-mix(in_oklab,var(--vb-muted-foreground)_45%,transparent)_transparent]",
];

/** The sidebar beside the page. */
export const sidebarClass = (shell: Shell, listBox: ListBox) => [
  shell.phoneWelcome && "max-md:hidden",
  shell.place.settings || shell.place.dmRoute ? "hidden md:flex" : "",
  listBox.closed && "md:hidden!",
  // Nor under the phone's Threads (HomeInbox, `/?inbox`): the DMs are the foot bar's DMs (smartTab), and under the list they
  // jumped down when it loaded (Gimenes, df22340d msg 3296).
  "max-md:group-has-[[data-home-phone-inbox]]/shell:hidden",
  "max-md:group-has-[[data-home-layout=chats]]/shell:hidden col-start-1 row-start-3 min-w-0 px-4 pt-2 pb-8 md:relative md:z-10 md:col-start-2 md:row-start-1 md:flex md:min-h-0 md:flex-col md:overscroll-contain",
  // The settings: a column with its divider. The Inbox's list: a box under the top bar, as a room's threads
  // (Pamela, deco.chat thread a2bc8406, mock "sidebar-box"); the page beside it lays its top bar over this
  // column (`data-list-beside`).
  shell.place.settings
    ? "md:my-2 md:ml-px md:rounded-l-surface md:border-r md:border-border md:bg-sidebar md:px-2 md:py-2"
    : LIST_BOX,
  // The settings' sections scroll with the aside; the home's lists scroll themselves (SmartSidebar), one scroll
  // each, with the user center pinned under them.
  shell.place.settings
    ? "md:overflow-y-auto md:[scrollbar-gutter:stable]"
    : "md:overflow-hidden",
];

/** The page. */
export const pageClass = (shell: Shell, listBox: ListBox) => {
  const { beside } = listBox;
  return shell.place.roomPage
    ? [
        "col-start-1 row-start-1 h-full min-h-0 min-w-0 overflow-hidden",
        shell.place.dmRoute
          ? beside
            ? "md:col-start-2 md:col-end-4"
            : "md:col-start-3"
          : "md:col-start-2",
        // The smart Inbox's foot bar (PhoneTabs) under the room.
        shell.phoneNav.shown &&
          "pb-[calc(3.625rem+env(safe-area-inset-bottom))]",
      ]
    : shell.place.homeInbox && !shell.phone
      ? // The Inbox's list and what it opened, full height: each draws its part of the home's frame (HomeDesk).
        [
          "col-start-1 row-start-2 min-w-0 md:relative md:row-start-1 md:min-h-0 md:overflow-hidden",
          beside ? "md:col-start-2 md:col-end-4" : "md:col-start-3",
        ]
      : [
          "col-start-1 row-start-2 min-w-0 md:row-start-1 md:my-2 md:mr-2 md:min-h-0 md:overflow-y-auto md:overscroll-contain",
          shell.place.paged
            ? // Inside the home's surface, right of the DM list: that surface draws the frame.
              "relative md:col-start-3 md:rounded-r-surface"
            : "md:col-start-2 md:ml-px md:rounded-surface md:bg-background md:shadow-edge",
        ];
};
