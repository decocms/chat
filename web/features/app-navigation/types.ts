import type { Snippet } from "svelte";
import type { createApplicationCopy } from "../application/copy";
import type { HomeLanguage } from "../home/copy";
import type { AppNavigationSession } from "./controller";

/** The app's own words, in the language on screen. */
export type Copy = ReturnType<typeof createApplicationCopy>;

export type AppNavigationProps = {
  controller: AppNavigationSession;
  lang: HomeLanguage;
  onreload?: () => void;
  inRoom?: boolean;
  /** A computer's Inbox, a thread open beside its list: the place is the Inbox, not the thread's room (Pamela,
   *  deco.chat thread a2bc8406, mock "sidebar-box"). */
  inInbox?: boolean;
  /** Settings is open: your face at the rail's foot reads as the current page. */
  accountCurrent?: boolean;
  /** Phones: the bar is only this back (Settings, Gimenes #4068). */
  onback?: () => void;
  /** Desktop: the rooms you starred, right under the cube (application/PinnedRooms). */
  pinned?: Snippet;
  /** Not shown yet (the welcome's first run, AppShell): out of the Tab order and the screen reader's tree too. */
  away?: boolean;
  /** Public-code transport seam; owners and canonical records are never supplied by the loader. */
  loadDialogs?: () => Promise<
    typeof import("./AppNavigationDialogs.svelte").default
  >;
};
