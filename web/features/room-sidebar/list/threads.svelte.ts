import { untrack } from "svelte";
import {
  inboxCache,
  inboxLoading,
  inboxRows,
  inboxView,
  keepForYou,
  scopedForYouPreview,
} from "../inbox";
import { inYourScope, missingIn, moreHere } from "./facts";
import { idSet } from "./leaving";
import type { InboxListProps } from "./types";

const NONE: ReadonlySet<string> = idSet();

export type RoomThreads = ReturnType<typeof createRoomThreads>;
/** The threads of the room, and which of them are for you: the server's pages, and a preview from the local copy. */
export function createRoomThreads(props: () => InboxListProps) {
  // The threads seen as for you in this room (keepForYou): a row never flickers out when a select reloads messages.
  let keptRoom = "",
    kept = idSet();
  // The rows of this room only (inboxCache): a room update rebuilds the threads it touched, not all of them. A room
  // switch drops it, so no other room's rows stay in memory.
  let cache = inboxCache();
  function rowsNow() {
    const { room, vb, sending } = props();
    if (keptRoom !== room.id) {
      keptRoom = room.id;
      kept = idSet();
      cache = inboxCache();
    }
    const waits = (id: string) => vb.waitsIn(id).length > 0;
    return keepForYou(
      inboxRows(room, waits, sending, cache, vb.readPoint?.()),
      kept,
    );
  }
  const rows = $derived.by(rowsNow);
  // Sort once. The server page and the bounded preview share the room's display order.
  const sorted = () => inboxView(rows, "all");
  const all = $derived.by(sorted);

  // Pra você's next page (Gimenes, df22340d msg 3381: no click, the list's foot asks for it): first more of the
  // room's threads from its local copy (the bounded preview grows by a page), then the server's next page.
  let localPages = $state.raw(0),
    pagedRoom = "";
  $effect(() => {
    const { id } = props().room;
    if (pagedRoom !== id) localPages = 0;
    pagedRoom = id;
  });
  const scope = () => props().scopedForYou;
  function previewNow() {
    const now = scope();
    return now
      ? scopedForYouPreview(all.rows, {
          ...now,
          previewLimit: now.previewLimit * (1 + localPages),
        })
      : NONE;
  }
  const preview = $derived.by(previewNow);
  const localMore = () => moreHere(all.rows, scope(), preview);
  const wholeNow = () => inYourScope(all, scope(), preview);
  const whole = $derived.by(wholeNow);
  let missingPreview = "";
  $effect(() => {
    const now = scope();
    if (now && !now.replicaChanged) return;
    const missing = missingIn(preview, now);
    if (missing && missing !== missingPreview && now?.replicaChanged)
      untrack(now.replicaChanged);
    missingPreview = missing;
  });
  return {
    /** As the room has them, for the search. */
    get rows() {
      return rows;
    },
    get whole() {
      return whole;
    },
    /** The room's copy is not here yet. */
    get loading() {
      return inboxLoading(props().room);
    },
    /** The server did not say yet what is for you, and nothing is. */
    get scopeLoading() {
      return !!scope()?.loading && !whole.counts.you;
    },
    get hasMore() {
      return localMore() || !!scope()?.more;
    },
    /** Changes when a page lands or the paging ends. */
    get pageKey() {
      return `${props().room.id}/${scope()?.paging}/${localPages}`;
    },
    nextPage() {
      if (scope()?.paging) return;
      if (localMore()) localPages++;
      else scope()?.more?.();
    },
  };
}
