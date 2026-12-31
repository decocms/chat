// The pill you last clicked in each list, on this device: one for the Inbox (a computer's sidebar and a phone's
// Threads), one for each room (Gimenes, 2026-12-22: a refresh keeps the last one selected). Read before the first draw,
// so its account is the page's hint (shared/accountHint.ts), which is there before /api/me answers.
import { readAccountHint } from "../../../shared/accountHint";
import {
  inboxPill,
  ROOM_PILL_IDS,
  type InboxPill,
  type RoomPill,
} from "./model";

const PREFIX = "vb:pills:";
/** Before accounts and rooms: a computer's Inbox only. Its value goes to the first account that reads it. */
const OLD_INBOX_KEY = "vb:smart-sidebar";
/** The rooms kept at most: the ones whose pill you clicked last. */
export const PILL_ROOMS = 200;

type Saved = { inbox?: InboxPill; rooms: [room: string, pill: RoomPill][] };

function parse(raw: string | null): Saved | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { inbox?: unknown; rooms?: unknown };
    return {
      ...(value.inbox === undefined ? {} : { inbox: inboxPill(value.inbox) }),
      rooms: (Array.isArray(value.rooms) ? value.rooms : []).filter(
        (entry): entry is [string, RoomPill] =>
          Array.isArray(entry) &&
          typeof entry[0] === "string" &&
          ROOM_PILL_IDS.includes(entry[1]),
      ),
    };
  } catch {
    return null;
  }
}

/** Every access is guarded: with no storage, or no known account, a pill lasts as long as the page. This page keeps
 *  what it read and what you click in it; another tab's click is for the next load. */
export function createPillMemory(
  storage: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
  account: () => string | null,
) {
  const pages = new Map<string | null, Saved>();
  const stored = (key: string): Saved | null => {
    try {
      return parse(storage().getItem(PREFIX + key));
    } catch {
      return null;
    }
  };
  const store = (key: string, saved: Saved) => {
    try {
      storage().setItem(PREFIX + key, JSON.stringify(saved));
      return true;
    } catch {
      return false;
    }
  };
  function read(): Saved {
    const key = account();
    const known = pages.get(key);
    if (known) return known;
    const onDisk = key ? stored(key) : null;
    const saved: Saved = onDisk ?? { rooms: [] };
    if (key && !onDisk) {
      try {
        const old = storage().getItem(OLD_INBOX_KEY);
        if (old !== null) {
          saved.inbox = inboxPill(old);
          if (store(key, saved)) storage().removeItem(OLD_INBOX_KEY);
        }
      } catch {}
    }
    pages.set(key, saved);
    return saved;
  }
  function save(change: (saved: Saved) => Saved) {
    const key = account();
    const updated = change(read());
    pages.set(key, updated);
    if (key) {
      // Another tab may have saved another list since this page loaded.
      const onDisk = stored(key);
      store(key, onDisk ? change(onDisk) : updated);
    }
  }
  return {
    /** Pra você ("all") when you never clicked one, or the saved one is not known. */
    inbox: (): InboxPill => read().inbox ?? "all",
    saveInbox: (pill: InboxPill) =>
      save((saved) => ({ ...saved, inbox: pill })),
    /** Pra você when you never clicked one in this room (#1623), or `pills` (the ones it has here) has not the saved
     *  one (a Fixados saved before it became the list's top block). */
    room: (room: string, pills: readonly RoomPill[]): RoomPill => {
      const pill = read().rooms.find(([id]) => id === room)?.[1];
      return pill && pills.includes(pill) ? pill : "you";
    },
    saveRoom: (room: string, pill: RoomPill) =>
      save((saved) => ({
        ...saved,
        rooms: [
          ...saved.rooms.filter(([id]) => id !== room),
          [room, pill] as [string, RoomPill],
        ].slice(-PILL_ROOMS),
      })),
  };
}

/** The page's pills. */
export const pillMemory = createPillMemory(
  () => localStorage,
  () => readAccountHint(document.cookie),
);
