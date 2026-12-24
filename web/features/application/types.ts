import type { createListPlace } from "../navigation/listPlace";
import type { RoomTarget } from "../home/model";
import type { ApplicationRoute } from "../app-navigation/router";
import type {
  RootConnection,
  RootRoomTransition,
  RootRoomSnapshot,
} from "../root-room/session";
import type { DocumentPane } from "../documents/types";
import type { AgentClock } from "../agents/lease";

export type ApplicationRoomScope = {
  roomId: string;
  account: string;
  identityRevision: number;
  roomGeneration: number;
  navigationGeneration: number;
  connection: RootConnection;
};
export type ApplicationRoomIntent = {
  scope: ApplicationRoomScope;
  target: RoomTarget;
  pane?: DocumentPane;
  /** Canonical room validation rejected this requested epic; never open its document as main. */
  unavailableThread?: string;
};
/** A single live RoomShell, not a component/mount registry. Cleanup may only
 * detach the exact adapter installed by this scope. */
export type ApplicationRoomAdapter = {
  beforeNavigation(): void;
  reset(reason: "identity" | "navigation" | "terminal" | "dispose"): void;
  /** `drawn`: the browser already animated the gesture. */
  consumePop(drawn?: boolean): boolean;
  deferNavigation(callback: () => void): boolean;
  onTarget(intent: ApplicationRoomIntent): void;
  /** The read point that a thread of this room would open after now (chat-viewport `opensAfter`). */
  opensAfter?(thread: string): number | undefined;
  /** Phone, on the way back to the room's threads list: its kept panel shows before the route changes. */
  revealThreads?(): void;
  onTransition(transition: RootRoomTransition): void;
  onTerminal(snapshot: RootRoomSnapshot): void;
};
export type ApplicationState = {
  route: ApplicationRoute;
  href: string;
  navigationGeneration: number;
  pane: DocumentPane;
  availableVersion: string | null;
  sessionDenied: boolean;
  lifecycle: "idle" | "started" | "disposed";
};
export type ApplicationBrowser = {
  origin: string;
  href(): string;
  history: Pick<History, "pushState" | "replaceState" | "back" | "state">;
  socketUrl(path: string): string;
  visible(): boolean;
  listenVisibility(callback: () => void): () => void;
  /** The tab shows and its window has focus (application/seen.ts): only then does the open room read. */
  seen(): boolean;
  listenSeen(callback: () => void): () => void;
  /** `drawn`: the browser already animated this Back or Forward (an edge swipe). */
  listenPop(callback: (drawn?: boolean) => void): () => void;
  enqueue(callback: () => void): void;
  /** Runs `update` inside a view transition when the browser has them (and
   * motion is allowed), holding the old screen until it settles (≤300 ms);
   * otherwise runs it at once. */
  viewTransition?(update: () => Promise<void> | void): void;
  /** A phone's step between two pages (navigation/motion.ts): `ready` (what the device saved of the page, at most
   *  180 ms), `update`, then `drawn` after the draw. `still`: no motion. Where the browser has no view transitions, or
   *  motion is reduced, the page changes with no motion. `first` draws a quick picture of the page, if there is one: it
   *  slides, and `update` runs under it once it moves. */
  slide?(
    motion: "in" | "out",
    ready: (() => Promise<void>) | null,
    update: () => void,
    options: {
      still: boolean;
      drawn(): void;
      first?(): boolean;
      /** The page moves, or it will not, and it is the real one. */
      moved?(): void;
    },
  ): void;
  /** The home list's scroll and the row you opened (navigation/listPlace.ts). */
  listPlace?: ReturnType<typeof createListPlace>;
  navigateDocument(href: string): void;
  reload(): void;
  logoutPost(all: boolean): Promise<{ ok: boolean }>;
  logoutWarning(): void;
  /** A sign-out that was not confirmed: says so, then `reload` (the page checks the session). */
  logoutFailure(reload: () => void): void;
  shellVersion: string | null;
  /** The language the app shows (pt when absent). */
  language?: "pt" | "en";
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  clock?: AgentClock;
  /** The phone layout (MOBILE_QUERY), read when a room or the rail's cube opens. Absent: a phone. */
  phone?(): boolean;
};
