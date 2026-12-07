import { writable, type Readable } from "svelte/store";
import { CALL_THREAD } from "../../../shared/call";

/** How many threads you opened last go to the top of the sidebar's list. */
export const RECENT_THREADS = 3;
/** Rooms kept per account; the oldest visit drops out past this. */
const ROOMS_KEPT = 200;
/** A room reopens the thread you left only this soon after; later it opens main, so an old thread is not mistaken for it. */
export const RESUME_THREAD_MS = 30 * 60_000;

/** Places kept per account: the search dialog shows the first ones, the rest stand in when one is on screen. */
const PLACES_KEPT = 10;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem"> &
  Partial<Pick<globalThis.Storage, "removeItem">>;
/** What the main view showed: a thread of a room (main included) or of a DM, with its names as they were then. */
export type RecentPlace = {
  roomId: string;
  thread: string;
  /** The room's title. */
  room: string;
  /** The thread's title ("" for main). */
  title: string;
};
export type RoomVisit = {
  /** The thread you were in when you left the room ("main" included). */
  last: string;
  /** The threads (not main) you opened last, newest first. */
  recent: string[];
  /** When you last entered a thread of the room. */
  at: number;
};
type Visits = Record<string, RoomVisit>;

const key = (account: string) => `vb.visits.${account}`;
const placesKey = (account: string) => `vb.places.${account}`;

function browserStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): Visits {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const visits: Visits = {};
    for (const [room, entry] of Object.entries(value)) {
      const visit = entry as Partial<RoomVisit> | null;
      if (
        typeof visit?.last === "string" &&
        Array.isArray(visit.recent) &&
        visit.recent.every((id) => typeof id === "string") &&
        typeof visit.at === "number"
      )
        visits[room] = {
          last: visit.last,
          recent: visit.recent.slice(0, RECENT_THREADS),
          at: visit.at,
        };
    }
    return visits;
  } catch {
    return {};
  }
}

function parsePlaces(raw: string | null): RecentPlace[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (place: Partial<RecentPlace> | null): place is RecentPlace =>
          typeof place?.roomId === "string" &&
          typeof place.thread === "string" &&
          typeof place.room === "string" &&
          typeof place.title === "string",
      )
      .slice(0, PLACES_KEPT)
      .map(({ roomId, thread, room, title }) => ({
        roomId,
        thread,
        room,
        title,
      }));
  } catch {
    return [];
  }
}

/**
 * The recent list changes only when a thread outside it opens: moving between
 * the three already on top keeps their order, so the row you click stays put.
 */
export function recordRecent(recent: readonly string[], thread: string) {
  if (thread === "main" || thread === CALL_THREAD || thread.startsWith("pre:"))
    return [...recent];
  if (recent.includes(thread)) return [...recent];
  return [thread, ...recent].slice(0, RECENT_THREADS);
}

/**
 * Where you were in each room on this device, so coming back to a room opens
 * the thread you left and the sidebar lists your last threads first. Device
 * storage only: it is a convenience, and it reads empty when storage is off.
 */
export function createRoomVisits(
  storage: Storage | null = browserStorage(),
  now = () => Date.now(),
) {
  let account: string | null = null;
  let visits: Visits = {};
  let places: RecentPlace[] = [];
  const state = writable<{ account: string | null; visits: Visits }>({
    account,
    visits,
  });
  function load(next: string) {
    if (account === next) return;
    account = next;
    try {
      visits = parse(storage?.getItem(key(next)) ?? null);
    } catch {
      visits = {};
    }
    try {
      places = parsePlaces(storage?.getItem(placesKey(next)) ?? null);
    } catch {
      places = [];
    }
    state.set({ account, visits });
  }
  /** The place goes to the top of the account's list, once. */
  function place(next: RecentPlace) {
    const top = places[0];
    if (
      top?.roomId === next.roomId &&
      top.thread === next.thread &&
      top.room === next.room &&
      top.title === next.title
    )
      return;
    places = [
      next,
      ...places.filter(
        (prior) => prior.roomId !== next.roomId || prior.thread !== next.thread,
      ),
    ].slice(0, PLACES_KEPT);
    try {
      storage?.setItem(placesKey(account!), JSON.stringify(places));
    } catch {
      // Without device storage the places last until the tab closes.
    }
  }
  function save() {
    if (!account) return;
    const rooms = Object.entries(visits);
    if (rooms.length > ROOMS_KEPT)
      visits = Object.fromEntries(
        rooms.sort((a, b) => b[1].at - a[1].at).slice(0, ROOMS_KEPT),
      );
    try {
      storage?.setItem(key(account), JSON.stringify(visits));
    } catch {
      // Without device storage the visits last until the tab closes.
    }
    state.set({ account, visits });
  }
  return {
    state: state as Readable<{ account: string | null; visits: Visits }>,
    /** A thread of the room is on screen; `names` are the room's and the thread's titles, for the list of places. */
    enter(
      owner: string,
      roomId: string,
      thread: string,
      names: { room?: string; title?: string } = {},
    ) {
      // The room's old call chat (before each call had its own thread) is never where a room reopens: a person
      // left in it came back to it on every visit (Gimenes, 2026-11-25: it would not let them leave).
      if (thread.startsWith("pre:") || thread === CALL_THREAD) return;
      load(owner);
      place({
        roomId,
        thread,
        room: names.room ?? "",
        title: names.title ?? "",
      });
      const prior = visits[roomId];
      visits = {
        ...visits,
        [roomId]: {
          last: thread,
          recent: recordRecent(prior?.recent ?? [], thread),
          at: now(),
        },
      };
      save();
    },
    /** The thread to reopen when you come back to the room without a link to one: null after `RESUME_THREAD_MS`. */
    last(owner: string, roomId: string) {
      load(owner);
      const visit = visits[roomId];
      if (!visit || now() - visit.at > RESUME_THREAD_MS) return null;
      return visit.last === CALL_THREAD ? null : visit.last;
    },
    recent(owner: string, roomId: string): readonly string[] {
      load(owner);
      return visits[roomId]?.recent ?? [];
    },
    /** The places you had on screen last, on this device, newest first (the one on screen is the first). */
    places(owner: string): readonly RecentPlace[] {
      load(owner);
      return places;
    },
    /** Sign-out: the places go, because they keep titles. Where you were in each room (ids only) stays. */
    forgetPlaces(owner: string | null = account) {
      if (!owner) return;
      if (owner === account) places = [];
      try {
        storage?.removeItem?.(placesKey(owner));
      } catch {}
    },
  };
}
export type RoomVisits = ReturnType<typeof createRoomVisits>;

/** One per tab: the room host and the sidebar read the same visits. */
export const roomVisits = createRoomVisits();
