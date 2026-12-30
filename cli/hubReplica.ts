// The hub's room replicas (docs/replica.md, "The CLI hub"): with DECO_CHAT_REPLICA=shadow the hub keeps a copy of
// each room that a listener of this machine waits on, from the content-free room events of its socket (/mcp?rooms=1,
// src/person.ts) and the content API (POST /api/rpc with the CLI's grant: only the reads). Only the hub writes the
// replicas; listeners read them through the hub (GET /read_room, cli/replicaRead.ts). Rooms are kept on disk with
// cli/replicaStore.ts, written through (no batching): a read right after an event finds it.
//
// Completeness: a room read with room.get has its main thread, not every message of the other threads. So a replica
// answers only for messages after `from`: the newest id it had when it started to follow the room's events in this
// process (or after the socket came back: events may have been missed). Anything older is the server's.
import type { ContentRpcClient } from "../shared/contentRpc";
import type { Room } from "../shared/room";
import { reduceRoom } from "../shared/replica/reduce";
import type { ReplicaStorage } from "../shared/replica/storage";
import { batchEvents, readByIds, readRoomState, resumeOf } from "../shared/replica/sync";

/** One room event of the hub's socket ({t:"room"}, shared/person.ts). */
export type RoomNotice = { book: string; ids: number[]; kind: "new" | "edit" | "delete" | "state" };
/** A followed room. `from`: the replica is complete for message ids above it (null: not yet, a sync is due). `stale`:
 *  a read failed, the next event or use syncs it again. */
export type Followed = { room: Room | null; from: number | null; syncedAt: number; usedAt: number; stale: boolean };

/** A room nobody waited on or read for this long stops being followed (its file stays for the next start). */
export const FOLLOW_IDLE_MS = 30 * 60_000;
/** At most this many rooms per hub. */
export const FOLLOW_MAX = 50;

export function hubReplica(deps: {
  /** The signed-in person's email: the replicas are theirs (docs/replica.md, Invariant 3). */
  account: string;
  client: ContentRpcClient;
  store: ReplicaStorage;
  note?: (kind: string, book?: string) => void;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  const rooms = new Map<string, Followed>();
  // One step at a time per room, in the order they come (an event never lands under an older room.get).
  const chains = new Map<string, Promise<unknown>>();
  const step = (id: string, fn: () => Promise<void>) => {
    const next = (chains.get(id) ?? Promise.resolve()).then(fn).catch(() => {
      const f = rooms.get(id);
      if (f) f.stale = true;
    });
    chains.set(id, next);
    return next;
  };
  const save = (f: Followed) => {
    if (f.room) deps.store.save(deps.account, f.room);
  };
  const newest = (room: Room | null) => room?.messages.reduce((n, m) => Math.max(n, m.id), 0) ?? 0;
  /** room.get: resumed from what the replica has, else whole. The first sync of this process sets `from`. */
  const sync = async (id: string, f: Followed) => {
    const state = await readRoomState(deps.client, id, "main", resumeOf(f.room));
    if (!state || state.me !== deps.account) {
      f.stale = true;
      return;
    }
    f.room = reduceRoom(f.room, state, id);
    f.syncedAt = now();
    f.stale = false;
    if (f.from === null) f.from = newest(f.room);
    save(f);
    deps.note?.("replica sync", id);
  };
  const prune = () => {
    for (const [id, f] of rooms) if (now() - f.usedAt > FOLLOW_IDLE_MS) rooms.delete(id);
    while (rooms.size > FOLLOW_MAX) {
      const oldest = [...rooms].sort((a, b) => a[1].usedAt - b[1].usedAt)[0];
      rooms.delete(oldest[0]);
    }
  };
  return {
    rooms,
    /** Follow this room (a listener waits on it, or reads it): loads it from disk and syncs it once. */
    follow(id: string): Promise<unknown> {
      const known = rooms.get(id);
      if (known) {
        known.usedAt = now();
        return known.stale || known.from === null ? step(id, () => sync(id, known)) : (chains.get(id) ?? Promise.resolve());
      }
      const f: Followed = { room: null, from: null, syncedAt: 0, usedAt: now(), stale: false };
      rooms.set(id, f);
      prune();
      return step(id, async () => {
        f.room = (await deps.store.load(deps.account, id)) ?? null;
        await sync(id, f);
      });
    },
    /** A room event: messages are read by id (messages.getMany), anything else is room.get with a resume. */
    notice(n: RoomNotice): Promise<unknown> {
      const f = rooms.get(n.book);
      if (!f) return Promise.resolve();
      return step(n.book, async () => {
        if (!f.room || f.from === null || f.stale || n.kind === "state") return sync(n.book, f);
        const read = await readByIds(deps.client, n.book, n.ids);
        if (!read) {
          f.stale = true;
          return;
        }
        f.room = batchEvents(read).reduce<Room | null>((room, e) => reduceRoom(room, e, n.book), f.room);
        f.syncedAt = now();
        save(f);
        deps.note?.(`replica ${n.kind}`, n.book);
      });
    },
    /** The socket came back: events may have been missed. Every followed room is incomplete until it syncs again. */
    reconnected(): Promise<unknown> {
      return Promise.all(
        [...rooms].map(([id, f]) => {
          f.from = null;
          return step(id, () => sync(id, f));
        }),
      );
    },
    /** The room's agents by id, removed ones too (room.agents): read fresh for each local read_room, so a rename
     *  shows as the server's read_room shows it. null: the read failed. */
    async agents(id: string) {
      const out = await deps.client.call("room.agents", { room: id }).catch(() => null);
      return out?.ok ? out.result.agents : null;
    },
    /** The room as the hub has it now, after the steps that wait for it. */
    async get(id: string): Promise<Followed | null> {
      await (chains.get(id) ?? Promise.resolve());
      const f = rooms.get(id);
      if (f) f.usedAt = now();
      return f ?? null;
    },
  };
}
export type HubReplica = ReturnType<typeof hubReplica>;
