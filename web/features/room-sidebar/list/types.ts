import type { Snippet } from "svelte";
import type { Room } from "../../../../shared/room";
import type { RoomSearchResult } from "../../../../shared/schemas";
import type { SidebarBridge } from "../../../app/sidebar";
import type { OpenRoomMenu } from "../../app-navigation/roomMenuTrigger";
import type { SearchFilter } from "../../chat/roomSearch";
import type { ScopedForYou } from "../inbox";

export type InboxListProps = {
  /** Draw at most this many rows: a picture of the list's first screen (room-shell/ThreadsPreview). */
  most?: number;
  /** The bar's + (Sidebar: Nova thread in this room), after the search; on a phone (`true`), the home's floating +. */
  action?: Snippet<[boolean?]>;
  /** The room's icon URL: the rows' 50/50 icon (ThreadRow `tile`). */
  roomIcon?: string;
  room: Room;
  scopedForYou?: ScopedForYou;
  thread: string;
  vb: SidebarBridge;
  lang: "pt" | "en";
  /** The threads with an unsent draft on this device, each with its line (composer/drafts.ts `unsent`). */
  drafts?: ReadonlyMap<string, string>;
  /** When you last sent in each thread, before the room's copy (composer/drafts.ts `sending`): its row goes up at once. */
  sending?: ReadonlyMap<string, number>;
  onopen: (id: string) => void;
  /** The room's message search, the one the top bar used (GET /api/books/:id/search): the inline results' history. */
  search?: (
    filter: SearchFilter & { before?: number },
    signal: AbortSignal,
  ) => Promise<RoomSearchResult>;
  /** Open a message hit in its thread. */
  onjump?: (id: number, thread: string) => void;
  /** The room's pinned items (PinnedItems): the "Fixados" block at the top of the list, under every pill. */
  pinned?: Snippet;
  /** A live call, between the sidebar header and thread rows. */
  beforeRows?: Snippet;
  /** A thread row's menu (ThreadMenu, drawn by the sidebar): the opener of one thread's row. */
  onmenu?: (id: string, seenId: number, at: number) => OpenRoomMenu;
  /** The thread whose menu is open. */
  menuThread?: string;
};
