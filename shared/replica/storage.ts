// Where a room replica is kept between runs. The language-neutral specification (for the native clients too) is
// docs/replica.md. One interface, two adapters: IndexedDB in the browser (web/features/room-cache/store.ts) and files
// in the CLI (cli/replicaStore.ts). A replica is a cache, never the truth: the server's answer replaces it. This file has the rules both adapters share: what is
// saved, when a saved room is too old, whose room it is, and the batched writes. Isomorphic: no DOM, no node:.
import type { Room } from "../room";
import { forOtherView, privateForOther } from "./privacy";

/** A saved room older than this is not used (and is deleted when it is read). */
export const REPLICA_MAX_AGE_MS = 7 * 86_400_000;
/** The newest messages a saved room keeps: older pages come from GET /messages (or messages.list). */
export const REPLICA_MAX_MESSAGES = 400;
/** Over that, a saved room keeps the messages that it has of its unread threads: the newest 200 of each thread, and
 *  800 in all. */
export const REPLICA_MAX_UNREAD = { thread: 200, room: 800 };
/** Saves wait for one quiet second, so a burst of events is one write per room. */
export const REPLICA_SAVE_DELAY_MS = 1000;

/** The saved rooms of one device (specification: docs/replica.md, "The storage interface"). Each room is scoped to
 *  the account that saved it (`room.me`): another account never reads it. Writes are best effort and never throw; a storage that is not there reads as empty. */
export interface ReplicaStorage {
  /** The saved room, or null (none, another account's, older than 7 days, or the storage is not there). */
  load(account: string, roomId: string): Promise<Room | null>;
  /** Saves the room soon (batched: one write per room for each quiet second). Not this account's room: ignored. */
  save(account: string, room: Room): void;
  drop(roomId: string): void;
  /** Deletes every saved room that is not one of these rooms of this account. */
  keep(account: string, roomIds: readonly string[]): void;
  /** Deletes everything (sign-out, another account). */
  clear(): void;
}

/** One saved room, as both adapters store it (the IndexedDB row and the JSON file have the same shape). */
export type ReplicaRow = {
  id: string;
  account: string;
  room: Room;
  savedAt: number;
};

/** What is saved: the room without what is only true now (typing, the owner's edit history), and only its newest
 *  messages (and more of its unread threads). A thread that loses a message to the cut is no longer whole, so it
 *  leaves `full`: the next open reads its older messages again. */
export function savedRoom(room: Room): Room {
  const { typing: _typing, history: _history, ...rest } = room;
  const cut = new Set<string>(),
    unread = new Set(room.unread),
    held = new Map<string, number>();
  let extra = 0;
  // From the newest: once a thread loses a message, it loses each older one, so it has no hole.
  const kept = [...room.messages].reverse().filter((m, index) => {
    const count = (held.get(m.thread) ?? 0) + 1;
    if (index >= REPLICA_MAX_MESSAGES) {
      if (
        !unread.has(m.thread) ||
        count > REPLICA_MAX_UNREAD.thread ||
        extra >= REPLICA_MAX_UNREAD.room
      ) {
        cut.add(m.thread);
        return false;
      }
      extra++;
    }
    held.set(m.thread, count);
    return true;
  });
  // Another person's private ask (or a reply to one) is saved flat: no mention link, no names of who it mentions.
  const messages = kept
    .reverse()
    .map((m) => (privateForOther(room, m) ? forOtherView(m) : m));
  return {
    ...rest,
    typing: {},
    messages,
    ...(cut.size && room.full
      ? { full: room.full.filter((thread) => !cut.has(thread)) }
      : {}),
  };
}

/** The row to write for a save, or null when the room is not this account's. */
export function replicaRow(
  account: string,
  room: Room,
  savedAt: number,
): ReplicaRow | null {
  if (room.me !== account) return null;
  return { id: room.id, account, room: savedRoom(room), savedAt };
}

/** What a read finds: "use" the room, "skip" it (none, or another account's: it stays), or "expire" it (too old:
 *  the caller deletes it). */
export function readRow(
  row: ReplicaRow | null | undefined,
  account: string,
  now: number,
): "use" | "skip" | "expire" {
  if (!row || row.account !== account || row.room?.me !== account)
    return "skip";
  return row.savedAt < now - REPLICA_MAX_AGE_MS ? "expire" : "use";
}

/** keep(): true when the row stays (it is one of these rooms of this account). */
export function keepsRow(
  row: Pick<ReplicaRow, "id" | "account">,
  account: string,
  wanted: ReadonlySet<string>,
): boolean {
  return row.account === account && wanted.has(row.id);
}

/** The batched saves: the newest row for each room waits one quiet second (`delayMs`), then `write` gets them all at
 *  once. `delayMs` 0: write-through, each save is written at once (the CLI hub: a listener reads the file right
 *  after the event). */
export function createSaveBatcher(
  write: (rows: ReplicaRow[]) => void,
  schedule: (fn: () => void, ms: number) => unknown,
  delayMs = REPLICA_SAVE_DELAY_MS,
) {
  const pending = new Map<string, ReplicaRow>();
  let timer: unknown = null;
  const flush = () => {
    timer = null;
    const rows = [...pending.values()];
    pending.clear();
    if (rows.length) write(rows);
  };
  return {
    add(row: ReplicaRow) {
      pending.set(row.id, row);
      if (delayMs <= 0) flush();
      else timer ??= schedule(flush, delayMs);
    },
    forget(roomId: string) {
      pending.delete(roomId);
    },
    clear() {
      pending.clear();
    },
    /** Writes what waits now (the CLI calls it before it exits). */
    flush,
  };
}
