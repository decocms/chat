import type { MeResult } from "../../../shared/schemas";
import type { Facts } from "../../../shared/state/types";
import { createApplicationCopy } from "../application/copy";
import type { HomeLanguage } from "../home/copy";
import type { RoomSummary } from "../home/model";
import type { AppNavigationSession } from "./controller";
import { isActiveRoom, railRows } from "./railActivity";
import { createRailDrag } from "./railDrag.svelte";
import { railDrawing } from "./railDrawing";
import { railEntries, shapeOf, type RailFolder } from "./railFolders";

const NO_ROOMS: readonly RoomSummary[] = [];
const NO_FOLDERS: readonly RailFolder[] = [];

/** The folders whose quiet rooms are shown in their places (this tab only). */
export function createUnfolded() {
  let open = $state.raw<Readonly<Record<string, boolean>>>({});
  return {
    has: (folder: string) => !!open[folder],
    toggle(folder: string) {
      open = { ...open, [folder]: !open[folder] };
    },
  };
}

/** What the bar gives the rail. */
export type RailProps = {
  controller: AppNavigationSession;
  lang: HomeLanguage;
  me: MeResult | null;
  /** The clock of your account (ms): a room's turning mark ends by it. */
  now: number;
  facts: Facts;
  nav: {
    roomId: string | null;
    folderName: { id: string; made: boolean } | null;
  };
  unfolded: ReturnType<typeof createUnfolded>;
  /** The Inbox is the open place, a thread beside its list. */
  inInbox: boolean;
  /** The rail with names (railNames.ts). */
  named: boolean;
};

/**
 * Your rail: rooms and your folders (railFolders.ts), as drawn: a drop shows at once everywhere (the state module's
 * `rail` intent, until /api/me has it). `bar` gives the bar's props and `screen` this device, read when they are needed: always the value of now.
 */
export function createRail(
  bar: () => RailProps,
  screen: {
    /** Your folders that are open on this device. */
    readonly openFolders: ReadonlySet<string>;
    readonly desktop: boolean;
  },
) {
  const books = () => bar().me?.books ?? NO_ROOMS;
  const folders = () => bar().me?.folders ?? NO_FOLDERS;
  const saved = $derived(shapeOf(railEntries(books(), folders())));
  const rows = $derived(railRows(bar().facts));
  const drag = createRailDrag({
    get shape() {
      return saved;
    },
    get books() {
      return books();
    },
    get folders() {
      return folders();
    },
    get desktop() {
      return screen.desktop;
    },
    get t() {
      return createApplicationCopy(bar().lang);
    },
    isOpen: (folder) => screen.openFolders.has(folder),
    save: (next) => bar().controller.rail(next),
  });
  // The 24 h window (RECENT_OPEN_MS) is read against the clock each time /api/me or a room's row changes, which is
  // often: a room leaves the rail at the next change after its window ends.
  const isActive = (room: RoomSummary) =>
    isActiveRoom(room, {
      open: bar().nav.roomId === room.id,
      row: rows.get(room.id),
      now: Date.now(),
    });
  const drawing = $derived(
    railDrawing({
      shape: drag.shape,
      books: books(),
      folders: folders(),
      isActive,
      unfolded: bar().unfolded.has,
    }),
  );
  return {
    drag,
    get controller() {
      return bar().controller;
    },
    get lang() {
      return bar().lang;
    },
    get now() {
      return bar().now;
    },
    get facts() {
      return bar().facts;
    },
    get named() {
      return bar().named;
    },
    get unfolded() {
      return bar().unfolded;
    },
    get tiles() {
      return drawing.tiles;
    },
    /** Every sortable id, in the order on screen. */
    get ids() {
      return drawing.ids;
    },
    /** The quiet rooms outside folders: "Outras salas (N)". */
    get quiet() {
      return drawing.quiet;
    },
    /** The state module's row of a room: its news and its red number. */
    row: (room: string) => rows.get(room),
    /** The room on screen, unless the Inbox is the open place. */
    isCurrent: (room: string) => !bar().inInbox && bar().nav.roomId === room,
    isOpen: (folder: string) => screen.openFolders.has(folder),
    /** The folder's name field is open. */
    naming: (folder: string) =>
      bar().nav.folderName?.id === folder ? bar().nav.folderName : null,
  };
}
export type Rail = ReturnType<typeof createRail>;
