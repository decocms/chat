import type { InboxRow } from "../inbox";
import { dismissSeenId } from "../threadAsk";
import { rowShortcut } from "../threadRow";
import { macKeys } from "../../app-navigation/shortcut";
import { aboutOf, askOf, badgeOf, lastOf, tileOf } from "./facts";
import type { InboxListProps } from "./types";

/** Where a row is in the list now. */
type Place = {
  /** Its digit (⌘1 to ⌘8), or 0. */
  digit: number;
  /** It goes out of the pill. */
  out: boolean;
  /** It came into the pill. */
  fresh: boolean;
};

/** The names and times that the row's words have (ThreadRow): a new one is a new view. */
function wordsOf(row: InboxRow, { vb }: InboxListProps) {
  const ask = askOf(row, vb)?.from?.email;
  return {
    time: row.at ? vb.ago(row.at) : null,
    creator: row.creator.author && vb.avatarVersion(row.creator.author),
    last: row.last && vb.name(row.last.author),
    ask: ask && vb.name(ask),
  };
}

/** All that a thread's row draws. */
export function viewOf(row: InboxRow, place: Place, props: InboxListProps) {
  const { vb, room, thread, drafts } = props,
    { id, title } = row.epic;
  const ask = askOf(row, vb);
  const draft = thread === id ? undefined : drafts?.get(id);
  return {
    id,
    title,
    draft,
    ask,
    out: place.out,
    fresh: place.fresh,
    selected: thread === id,
    at: row.at,
    strong: vb.boldIn(id),
    done: row.done,
    progress: row.progress,
    creator: row.creator,
    last: lastOf(row),
    replies: row.unloaded,
    about: aboutOf(row, vb),
    badge: badgeOf(row, vb),
    tile: tileOf(room, props.roomIcon),
    shortcut: place.digit ? rowShortcut(place.digit, macKeys, vb.t) : null,
    /** What a menu's "Dispensar" has seen of the row; null: the row has no menu. */
    seen:
      place.out || !props.onmenu
        ? null
        : dismissSeenId({ ask, lastId: row.lastId }, draft),
    menuOpen: props.menuThread === id,
    me: room.me,
    lang: props.lang,
    t: vb.t,
    words: wordsOf(row, props),
  };
}
export type RowView = ReturnType<typeof viewOf>;

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;
/** The two say the same: plain data by what is in it, a function by itself. */
export function sameView(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        key in b &&
        sameView(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key],
        ),
    )
  );
}

/**
 * Keeps the view of each row that says the same as before. The room and its bridge are new objects at each event of the
 * room (room-scope/controller.ts), so a row that read them was drawn again at each message of any thread. With its view
 * kept, one new message draws one row (scripts/room-list-rows.test.ts).
 */
export function createViewKeeper() {
  let kept: ReadonlyMap<string, RowView> = new Map();
  return (views: readonly RowView[]) => {
    const now = views.map((view) => {
      const before = kept.get(view.id);
      return before && sameView(before, view) ? before : view;
    });
    kept = new Map(now.map((view) => [view.id, view]));
    return now;
  };
}
