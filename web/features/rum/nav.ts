import { isDmId } from "../../../shared/dm";
import {
  NAV_FILL_ROWS,
  NAV_INTENT_MS,
  type RumNavKind,
  type RumNavSource,
} from "../../../shared/rum";
/**
 * Navigation timing for browser RUM, without the DOM (browser.ts wires it). A switch is a new room, thread or DM in
 * the message list. It starts at the last input that can have asked for it (click, key, back: at most NAV_INTENT_MS
 * before; an input starts one switch at most), else at the switch itself, and ends after the frame that draws its
 * first messages. Dropped: another switch or a hidden page before that paint; a room or DM whose server answer came
 * and it is still empty; a view the person types in before it painted (a new thread, an empty DM). The same chat
 * mounted again (a layout change) is no switch unless the room session opened its room again.
 *
 * The source says where the first messages came from (shared/rum.ts RUM_NAV_SOURCES). The room session reports each
 * open (local in memory or not), its IndexedDB read (time, drawn or not) and the server's first answer.
 */
export type NavEnvironment = {
  /** The page's first chat is not a switch (boot_room times it): the page opened on a room. */
  skipFirst: boolean;
  /** performance.now() */
  now(): number;
  /** Runs `fn` after the next frame is on screen. */
  afterPaint(fn: () => void): void;
  started(): void;
  measured(
    kind: RumNavKind,
    src: RumNavSource,
    ms: number,
    more: { idb?: number; render?: number; rows?: number },
  ): void;
  /** A thread has a full screen of messages, `ms` after its switch started. */
  filled(src: RumNavSource, ms: number): void;
  synced(kind: "room" | "dm", fresh: boolean): void;
};
type Open = { local: boolean; synced: boolean; idbMs?: number };
type Pending = {
  key: string;
  roomId: string;
  kind: RumNavKind;
  start: number;
  /** The list had messages at the switch. */
  cached: boolean;
  /** When the view had its messages (before its DOM was made): the rest until the paint is render. */
  dataAt?: number;
  painting: boolean;
};
/** Rooms kept (ids and flags only, no room data). */
const OPENS = 8;
const keyOf = (roomId: string, thread: string) => `${roomId}\u0000${thread}`;

export function createNavTracker(env: NavEnvironment) {
  /** The chat on screen: undefined before the page's first chat (boot_room measures that one), "" when none. */
  let shown: string | undefined = env.skipFirst ? undefined : "";
  /** The chat that left the screen, and whether its room was opened again since. */
  let gone: { key: string; reopened: boolean } | undefined;
  let pending: Pending | undefined;
  let lastIntent = -Infinity;
  /** The last view that got its messages, and when (data() runs before rendered() for the same update). */
  let lastData: { key: string; at: number; rows: boolean } | undefined;
  const opens = new Map<string, Open>();
  /** The thread prefetch's word on the thread about to open. */
  let prefetch: { key: string; hit: boolean } | undefined;
  /** The thread on screen that did not fill it yet. */
  let filling: { key: string; start: number; src: RumNavSource } | undefined;
  function fill(rows: number) {
    const f = filling;
    if (!f || rows < NAV_FILL_ROWS) return;
    filling = undefined;
    env.afterPaint(() => {
      if (shown === f.key) env.filled(f.src, env.now() - f.start);
    });
  }
  /** At the render that has the messages: where they came from. */
  function sourceOf(p: Pending): RumNavSource {
    if (prefetch?.key === p.key)
      return prefetch.hit ? "prefetch_hit" : "prefetch_miss";
    // A thread of the open room is local; a room is local when it was in memory or drawn from IndexedDB.
    const o = p.kind === "thread" ? undefined : opens.get(p.roomId);
    const local = p.kind === "thread" || (o?.local ?? p.cached);
    if (!local) return "network_only";
    // Its messages were there before the server's answer: at the switch, or the room was not answered yet.
    return p.cached || (o ? !o.synced : false)
      ? "idb_full"
      : "idb_partial_plus_network";
  }
  return {
    /** An input that can ask for a switch (its event.timeStamp). */
    intent(at: number) {
      lastIntent = at;
    },
    /** The page is hidden: a switch it did not paint is no measure. */
    hidden() {
      pending = undefined;
      filling = undefined;
    },
    /** A key typed in a field: a view still empty is one the person writes in (a new thread), not a slow one. */
    typing() {
      if (pending && !pending.painting) pending = undefined;
    },
    /** The message list of `roomId` and `thread` rendered (after each change of its rows). */
    /** The view of `roomId` and `thread` is about to draw: `hasRows`, it has messages (a Svelte pre-effect, before
     *  the DOM changes). The first time with messages marks when its data was there. */
    data(roomId: string, thread: string, hasRows: boolean) {
      const key = keyOf(roomId, thread);
      // The same view, still with (or still without) messages: nothing new.
      if (lastData?.key === key && (lastData.rows || !hasRows)) return;
      lastData = { key, at: env.now(), rows: hasRows };
      if (hasRows && pending?.key === key && pending.dataAt === undefined)
        pending.dataAt = lastData.at;
    },
    /** `rows`: the messages drawn; `live`: the room is the server's (not the copy from IndexedDB). */
    rendered(roomId: string, thread: string, rows: number, live: boolean) {
      const hasRows = rows > 0;
      const key = keyOf(roomId, thread);
      if (shown === undefined) {
        shown = key;
        return;
      }
      if (key !== shown) {
        // The same chat again, and its room not opened again: a re-mount, no switch.
        const again = shown === "" && gone?.key === key && !gone.reopened;
        const before = shown.split("\u0000")[0];
        shown = key;
        gone = undefined;
        filling = undefined;
        if (again) return;
        const now = env.now();
        env.started();
        const start = now - lastIntent <= NAV_INTENT_MS ? lastIntent : now;
        pending = {
          key,
          roomId,
          kind: before === roomId ? "thread" : isDmId(roomId) ? "dm" : "room",
          start,
          cached: hasRows,
          painting: false,
          // The data came in the same update (before this render): not before the switch's start.
          ...(hasRows && lastData?.key === key && lastData.rows
            ? { dataAt: Math.max(lastData.at, start) }
            : {}),
        };
        // One input starts one switch.
        lastIntent = -Infinity;
      }
      const p = pending;
      fill(rows);
      if (!p || p.key !== key || p.painting) return;
      if (!hasRows) {
        // The server answered and the room is empty: nothing to paint.
        if (live && p.kind !== "thread" && opens.get(roomId)?.synced)
          pending = undefined;
        return;
      }
      p.painting = true;
      const src = sourceOf(p),
        idb = p.kind === "thread" ? undefined : opens.get(p.roomId)?.idbMs,
        dataAt = p.dataAt ?? env.now();
      prefetch = undefined;
      if (thread !== "main") {
        filling = { key, start: p.start, src };
        fill(rows);
      }
      env.afterPaint(() => {
        if (pending !== p) return;
        pending = undefined;
        const at = env.now();
        env.measured(p.kind, src, at - p.start, {
          ...(idb !== undefined ? { idb } : {}),
          render: at - Math.max(dataAt, p.start),
          rows,
        });
      });
    },
    /** The chat of `roomId` and `thread` left the screen: the next chat, even the same room, is a switch. Only when
     *  it is still the one on record (the next chat can mount before this one goes). */
    gone(roomId: string, thread: string) {
      const key = keyOf(roomId, thread);
      if (lastData?.key === key) lastData = undefined;
      if (shown !== key) return;
      shown = "";
      gone = { key, reopened: false };
    },
    /** The thread about to open had its messages read before (`hit`), or not: it is that switch's source. */
    prefetched(roomId: string, thread: string, hit: boolean) {
      prefetch = { key: keyOf(roomId, thread), hit };
    },
    /** The room session opened `roomId`; `local`: it is in memory already. */
    opened(roomId: string, local: boolean) {
      if (gone?.key.startsWith(`${roomId}\u0000`)) gone.reopened = true;
      opens.delete(roomId);
      opens.set(roomId, { local, synced: false });
      while (opens.size > OPENS) opens.delete(opens.keys().next().value!);
    },
    /** Its IndexedDB read took `ms`; `drawn`: the saved room was drawn before the server's answer. */
    read(roomId: string, ms: number, drawn: boolean) {
      const o = opens.get(roomId);
      if (!o) return;
      o.idbMs = ms;
      if (drawn) o.local = true;
    },
    /** The server's first answer; `newMessages`: what it added to the drawn local room (null: nothing local drawn). */
    answered(roomId: string, newMessages: number | null) {
      const o = opens.get(roomId);
      if (!o || o.synced) return;
      o.synced = true;
      if (o.local && newMessages !== null)
        env.synced(isDmId(roomId) ? "dm" : "room", newMessages === 0);
    },
  };
}
export type NavTracker = ReturnType<typeof createNavTracker>;

/** The share (%) of `wanted` rooms and DMs in `saved` (IndexedDB keys); none for a kind with no rooms. */
export function coverage(
  wanted: readonly string[],
  saved: ReadonlySet<string>,
) {
  const share = (ids: string[]) =>
    ids.length
      ? (100 * ids.filter((id) => saved.has(id)).length) / ids.length
      : undefined;
  return {
    room: share(wanted.filter((id) => !isDmId(id))),
    dm: share(wanted.filter((id) => isDmId(id))),
  };
}
