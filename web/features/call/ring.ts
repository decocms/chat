// A DM's call ringing me, wherever I am in the app (the personal channel's {t:"ring"}, src/book.ts ringStart). The
// call itself is the app's (hub.ts): answering joins it from wherever I am.
import { createCell, type Reading } from "../../lib/cell.svelte";

type IncomingRing = {
  book: string;
  from: string;
  name: string;
  avatar: number | null;
  until: number;
};
const ring = createCell<IncomingRing | null>(null);
/** The ring of the moment: one at a time, the newest wins. */
export const incomingRing = ring as Reading<IncomingRing | null>;
/** The ring ends: answered, refused, or its time is out (`which`: not if a newer one rings now). */
export function endRing(which = ring.peek()) {
  if (ring.peek() === which) ring.set(null);
}
/** A notice from the personal channel: a ring starts (with `from`), or that room's ring stopped. */
export function ringNotice(notice: {
  book: string;
  from?: string;
  until?: number;
  name?: string;
  avatar?: number | null;
}) {
  if (notice.from && notice.until && notice.until > Date.now())
    ring.set({
      book: notice.book,
      from: notice.from,
      name: notice.name || notice.from.split("@")[0]!,
      avatar: notice.avatar ?? null,
      until: notice.until,
    });
  else if (ring.peek()?.book === notice.book) endRing();
}
/** The ring's sound: the app's chime, again every few seconds while it rings. */
export const RING_REPEAT_MS = 3_000;
