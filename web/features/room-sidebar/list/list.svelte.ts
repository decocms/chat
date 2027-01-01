import { untrack } from "svelte";
import type { MenuPoint } from "../../app-navigation/roomMenuTrigger";
import { digitTarget } from "../rowKeys";
import { DIGIT_ROWS } from "../inbox";
import { roomPillRow } from "../listHead";
import { listCounts, ROOM_PILL_IDS } from "../../list-pills/model";
import {
  NO_SEARCH,
  searchActive,
  type SearchFilter,
} from "../../chat/roomSearch";
import { factsOf, openElsewhere } from "./facts";
import { createPillRows } from "./motion.svelte";
import { createRoomPill } from "./pill.svelte";
import { createPinsBlock } from "./pins.svelte";
import { createKeeper } from "./same";
import { slideRows } from "./slide.svelte";
import { createRoomThreads } from "./threads.svelte";
import type { InboxListProps } from "./types";
import { createViewKeeper, viewOf, type RowView } from "./views";
import { createListWindow } from "./window.svelte";

/** What a row says and does through the room, as it is now. The functions stay the same ones, and reading them does not
 *  draw the row again: the names and times that it shows are in its view (views.ts). */
function rowBridge(props: () => InboxListProps) {
  const vb = () => untrack(() => props().vb);
  return {
    name: (email: string) => vb().name(email),
    avatarVersion: (email: string) => vb().avatarVersion(email),
    ago: (ts: number) => vb().ago(ts),
    open: (id: string) => props().onopen(id),
    menu: (
      { id, seen, at }: RowView,
      trigger: HTMLElement,
      point?: MenuPoint,
    ) => props().onmenu?.(id, seen ?? 0, at)(trigger, point),
  };
}
export type RowBridge = ReturnType<typeof rowBridge>;
export type ThreadList = ReturnType<typeof createThreadList>;
/** The room's threads as a list: the pill's rows, the part of them on the screen, the search in their place. */
export function createThreadList(
  props: () => InboxListProps,
  phone: () => boolean,
) {
  const threads = createRoomThreads(props);
  const pill = createRoomPill(props);
  const pins = createPinsBlock(props);
  const openNow = () =>
    openElsewhere(pill.active, threads.whole, props().room.messages);
  const open = $derived.by(openNow);
  // Pra você and Todas, then Não lidas, each with its tooltip (listHead.ts, shared with RoomSkeleton).
  const keepPills = createKeeper<ReturnType<typeof roomPillRow>>();
  const pillsNow = () => {
    const { vb } = props();
    const { unread } = listCounts(threads.whole.rows, factsOf(vb));
    return keepPills(roomPillRow(ROOM_PILL_IDS, vb.t, unread));
  };
  const pills = $derived.by(pillsNow);
  const rows = createPillRows(props, threads, () => pill.active);

  // The search, always open in the bar (ListTopBar; "/" focuses it): words in it put the thread and message hits in
  // the list's place. A phone has no field here: its search is the top bar's (RoomSearch).
  let words = $state.raw<SearchFilter>(NO_SEARCH);
  const isSearching = () => !phone() && searchActive(words);
  const searching = $derived.by(isSearching);
  const firstRows = () =>
    rows.rows.slice(0, DIGIT_ROWS).map((row) => row.epic.id);
  const digits = $derived.by(firstRows);
  const placeOf = (id: string) => ({
    digit: digits.indexOf(id) + 1,
    out: rows.isLeaving(id),
    fresh: rows.isFresh(id),
  });

  // A pill filters the rows' data, and the list draws only the part on screen (inboxWindow): a switch makes about 30
  // rows, whatever the room's size (Gimenes: the chips felt slow; a room with 600 threads crashed the tab).
  const view = createListWindow(
    () => rows.shown,
    () => props().menuThread,
  );
  const keep = createViewKeeper();
  const drawnNow = () => {
    const { first, last } = view.range,
      now = props();
    return keep(
      rows.shown
        .slice(first, Math.min(last, now.most ?? last))
        .map((row) => viewOf(row, placeOf(row.epic.id), now)),
    );
  };
  const drawn = $derived.by(drawnNow);
  const orderNow = () => drawn.map((row) => row.id).join();
  const order = $derived.by(orderNow);
  slideRows(
    view.wraps,
    () => order,
    () => `${props().room.id}/${pill.active}`,
  );
  // The open thread scrolls into view when it changes, when the list first shows (also the phone's drawer that
  // opens) and when the search closes: never when its row moves because of a new message.
  let revealed = "";
  $effect(() => {
    const id = props().thread;
    if (threads.loading || searching || !view.onScreen) {
      revealed = "";
      return;
    }
    if (revealed === id) return;
    revealed = id;
    void view.reveal(id);
  });
  const you = () => pill.active === "you";
  return {
    threads,
    pill,
    pins,
    rows,
    view,
    get pills() {
      return pills;
    },
    /** The open threads, while nothing is for you. */
    get open() {
      return open;
    },
    get drawn() {
      return drawn;
    },
    bridge: rowBridge(props),
    get words() {
      return words;
    },
    search(next: SearchFilter) {
      words = next;
    },
    get searching() {
      return searching;
    },
    /** What the list shows under its bar. */
    get state() {
      if (searching) return "search" as const;
      if (threads.loading || (you() && threads.scopeLoading))
        return "loading" as const;
      if (rows.shown.length) return "rows" as const;
      if (you() && props().scopedForYou?.retry) return "failed" as const;
      return open ? ("nothing-for-you" as const) : ("empty" as const);
    },
    /** The empty "Pra você" sits in the middle of the list's area. */
    get centered() {
      return !searching && !threads.loading && !!open;
    },
    /** The list's foot: try again, or the next page. */
    get foot() {
      if (searching || !you()) return null;
      if (props().scopedForYou?.retry) return "retry" as const;
      return !threads.loading && !threads.scopeLoading && threads.hasMore
        ? ("more" as const)
        : null;
    },
    footAsk: () => ({
      ask: threads.nextPage,
      key: `${threads.pageKey}/${rows.rows.length}`,
    }),
    /** ⌘1 to ⌘8 (rowKeys.ts) open the first rows of the list as it is drawn now: the open chip's rows, in their
     *  order. Not in the search results (another list). */
    key(event: KeyboardEvent) {
      if (searching || threads.loading) return;
      const id = digitTarget(event, digits);
      if (id) props().onopen(id);
    },
  };
}
