import type { AppNavigationSession } from "../features/app-navigation/controller";
import type { HomeLanguage } from "../features/home/copy";
import type { Room, Epic, Attachment } from "../../shared/room";
import type { RequestRoomCommand } from "./roomConnection";
import type { SendRoomCommand } from "../../shared/commands";
import type { PinsSession } from "../features/pins/session";
import type { PinAppTarget } from "../features/pins/model";

/** Formatting and canonical status data only; the sidebar never accepts HTML. */
export type SidebarBridge = {
  t: (text: string, vars?: Record<string, string | number>) => string;
  ago: (ts: number) => string;
  name: (email: string) => string;
  avatarVersion: (email: string) => number | null | undefined;
  epicBusy: (epic: Epic) => string | null;
  waitsIn: (
    thread: string,
  ) => readonly import("../features/waits/badge").BadgeWait[];
  /** Your read point in this room (the state module's `readPoint`): a row's unread messages and read mentions. */
  readPoint?: () => number;
  /** The red number of a thread of this room (the state module's `badge`, shared/state/select.ts). */
  needsYouIn: (thread: string) => number;
  /** A thread of this room is bold: new since you read it (the state module's `threadBold`, as every list). */
  boldIn: (thread: string) => boolean;
  /** Your notification level (/api/me, absent = "mentions"): a thread's slot shows an @ for a mention, else the
   *  number, and at "mentions" only the @ (waits/badge.ts stateBadge). */
  notificationLevel?: () => import("../../shared/schemas").NotificationLevel;
  /** Everything waiting on you in this room (the Inbox's "this room" count). */
  waitsInRoom?: () => readonly import("../features/waits/model").WaitReference[];
  /** The room's notice at the foot of the screen (a thread menu's "Copiado"), with a button when `action` is given
   *  ("Thread morta · Desfazer"). */
  notice?: (
    text: string,
    action?: import("../features/room-sidebar/threadActions").NoticeAction,
  ) => void;
};

export type SidebarProps = {
  scopedForYou?: import("../features/room-sidebar/inbox").ScopedForYou;
  appNavigation?: { controller: AppNavigationSession; lang: HomeLanguage };
  room: Room;
  thread: string;
  collapsed?: boolean;
  roomIcon?: string;
  locale?: string;
  mutations?: import("../features/room-sidebar/session").RoomMutations;
  presence?: import("../features/room-sidebar/model").Presence;
  ontogglerail?: () => void;
  onrenameroom?: () => void;
  /** The room's call while one is on: a row under the room's name (a green phone in the narrow rail). */
  call?: import("svelte").Snippet<[collapsed: boolean]>;
  /** The call I am in, right above the foot (CallPanel); in the narrow rail, a green phone over the foot. */
  callPanel?: import("svelte").Snippet<[collapsed: boolean]>;
  /** Desktop: pinned to the bottom of the sidebar (you and your Claude). */
  /** The foot: your agent, then (desktop) `rows` = your agents' rows, then you. */
  footer?: import("svelte").Snippet<
    [collapsed: boolean, rows?: import("svelte").Snippet]
  >;
  friends?: string[];
  /** The room's message search for its inline results (the top bar's, GET /api/books/:id/search). */
  search?: (
    filter: import("../features/chat/roomSearch").SearchFilter & {
      before?: number;
    },
    signal: AbortSignal,
  ) => Promise<import("../../shared/schemas").RoomSearchResult>;
  /** Open a message the search found, in its thread. */
  onjump?: (id: number, thread: string) => void;
  vb: SidebarBridge;
  /** The composer drafts of this device: a thread with an unsent draft shows it in the room's inbox, and a thread you
   *  just sent in moves to the top before the room's copy arrives. */
  drafts?: Pick<
    import("../features/composer/drafts").ComposerDrafts,
    "unsentChanges" | "sendingChanges" | "unsent" | "sending"
  >;
  send: SendRoomCommand;
  request: RequestRoomCommand;
  onopen: (id: string) => void;
  pins: PinsSession;
  onopenpinfile: (file: Attachment) => void;
  onopenpinapp: (app: PinAppTarget) => void;
  /** The app shown in the right pane right now, so its pin can read as selected. */
  activePinApp?: import("svelte/store").Readable<{
    connection: string;
    tool: string;
  } | null>;
};
