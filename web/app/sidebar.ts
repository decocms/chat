import type { AppNavigationSession } from "../features/app-navigation/controller";
import type { HomeLanguage } from "../features/home/copy";
import type { Room, Epic, Attachment } from "../../shared/room";
import type { RequestRoomCommand } from "./roomConnection";
import type { SendRoomCommand } from "../../shared/commands";
import type { PinsSession } from "../features/pins/session";
import type { PinAppTarget } from "../features/pins/model";
import type { Reading } from "../lib/cell.svelte";

/** Formatting and canonical status data only; the sidebar never accepts HTML. */
export type SidebarBridge = {
  t: (text: string, vars?: Record<string, string | number>) => string;
  ago: (ts: number) => string;
  name: (email: string) => string;
  avatarVersion: (email: string) => number | null | undefined;
  epicBusy: (epic: Epic) => string | null;
  waitsIn: (
    thread: string,
  ) => readonly import("../../shared/state/types").MeWait[];
  /** Your read point in this room (the state module's `readPoint`): a row's unread messages and read mentions. */
  readPoint?: () => number;
  /** The red number of a thread of this room (the state module's `badge`, shared/state/select.ts). */
  needsYouIn: (thread: string) => number;
  /** A thread of this room is bold: new since you read it (the state module's `threadBold`, as every list). */
  boldIn: (thread: string) => boolean;
  /** "Marcar como lida" (true) / "Marcar como não lida" (false) on a conversation of this room, for you only (the
   *  rooms session's `threadRead`). None: no read item in the thread menu. */
  markRead?: (thread: string, read: boolean) => void;
  /** Your notification level (/api/me, absent = "mentions"): a thread's slot shows an @ for a mention, else the
   *  number (waits/badge.ts stateBadge). */
  notificationLevel?: () => import("../../shared/schemas").NotificationLevel;
  /** Everything waiting on you in this room (the Inbox's "this room" count). */
  waitsInRoom?: () => readonly import("../features/waits/model").WaitReference[];
  /** The room's notice at the foot of the screen (a thread menu's "Copiado"), with a button when `action` is given
   *  ("Thread deletada · Desfazer"). */
  notice?: (
    text: string,
    action?: import("../features/room-sidebar/threadActions").NoticeAction,
  ) => void;
};

export type SidebarProps = {
  scopedForYou?: import("../features/room-sidebar/inbox").ScopedForYou;
  /** A direct message's sidebar is its list of conversations, which needs it. */
  appNavigation: { controller: AppNavigationSession; lang: HomeLanguage };
  room: Room;
  thread: string;
  roomIcon?: string;
  locale?: string;
  mutations?: import("../features/room-sidebar/session").RoomMutations;
  presence?: import("../features/room-sidebar/model").Presence;
  /** Desktop, the threads bar peeking over the chat (B): the pin in its top bar keeps it open (A). */
  onpin?: () => void;
  /** Desktop, the threads bar open: ◫ in its top row closes it (Pamela, deco.chat thread a2bc8406). */
  onclosebar?: () => void;
  onrenameroom?: () => void;
  /** The room's call while one is on: a row under the room's name. */
  call?: import("svelte").Snippet;
  /** The call I am in, right above the foot (CallPanel). */
  callPanel?: import("svelte").Snippet;
  /** The foot (the user center): your notices and your agents (`rows` = your agents' rows). You are on the rail. */
  footer?: import("svelte").Snippet<[rows?: import("svelte").Snippet]>;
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
  activePinApp?: Reading<{
    connection: string;
    tool: string;
  } | null>;
};
