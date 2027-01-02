// The local message mirror's sync (docs/mirror.md): keeps <home>/mirror-<account>.sqlite (cli/mirrorDb.ts) equal to
// what the server shows this person, for the last 90 days, reading only what changed. Reads only, over the content API
// (POST /api/rpc with the CLI's grant, docs/content-rpc.md): the same calls and reducer as the room replica
// (shared/replica/sync.ts, reduce.ts). The server is the truth: a write never goes through here.
//
// How it finds diffs, per room:
//   - live room events from the hub's socket ({t:"room", book, ids, kind, seq}): new/edit/delete → messages.getMany of
//     those ids; state → room.get with a resume. Written within a second of the event.
//   - a room with a cursor (rev, at, eh, newest id): room.get with `resume` answers only the messages new or changed
//     since its rev (edits, deletes and reactions too) and the lists that changed.
//   - the server answers a whole state instead (the resume is older than 6 hours, or more than 200 rows changed): if
//     the hub heard every event since the last sync (`live`), the state's lists are enough; if not, the room is read
//     again from its newest id down to the cutoff (a refill), because an edit in the gap is not in any answer.
//   - the first fill: messages.getMany by id ranges, from the room's newest id down to the cutoff. 2000 ids per HTTP
//     request (20 calls of 100), one membership read each, for any number of threads.
import { ContentErrorCode, type ContentRpcClient } from "../shared/contentRpc";
import { isRoomEventValue, type RoomStateEvent } from "../shared/events";
import type { Message, Room } from "../shared/room";
import { reduceRoom } from "../shared/replica/reduce";
import { resumeOf } from "../shared/replica/sync";
import { MIRROR_DAYS, type Mirror, type RoomCursor } from "./mirrorDb";

/** ids per messages.getMany call, calls per HTTP batch (docs/content-rpc.md limits). */
const IDS_PER_CALL = 100,
  CALLS_PER_BATCH = 20;
/** Rooms synced at the same time. */
export const MIRROR_PARALLEL = 4;
/** HTTP requests one round may make; the rest waits for the next round. The server allows 600 calls a minute per
 *  person for the app and the hubs together: a round stays far under it. */
export const MIRROR_ROUND_BUDGET = 40;
/** While rooms are left to fill, the next round starts this long after one ends: 40 requests every 20 s at most
 *  (about 120 a minute, a fifth of the person's 600). */
export const MIRROR_PACE_MS = 20_000;

export type MirrorStats = { requests: number; calls: number; rows: number; limited: number; dropped: number; filled: number; resumed: number; refilled: number };
export const mirrorStats = (): MirrorStats => ({ requests: 0, calls: 0, rows: 0, limited: 0, dropped: 0, filled: 0, resumed: 0, refilled: 0 });

/** The content API's fetcher, counted, with a backoff on 429: the caller wraps its own fetch with it. */
export function countingFetch(fetcher: typeof fetch, stats: MirrorStats, backoff: { until: number }, now = Date.now) {
  return async (url: string | URL | Request, init?: RequestInit) => {
    if (now() < backoff.until) return new Response(null, { status: 429 }); // waiting: no request at all
    stats.requests++;
    try {
      stats.calls += Math.max(1, (JSON.parse(String(init?.body ?? "[]")) as unknown[]).length);
    } catch {}
    const r = await fetcher(url, init);
    if (r.status === 429) {
      stats.limited++;
      const wait = Math.min(Math.max(Number(r.headers.get("retry-after")) || 10, 5), 300) * 1000;
      backoff.until = now() + wait;
    }
    return r;
  };
}

class Limited extends Error {}
class Gone extends Error {}
const isForbidden = (e: { code: number }) => e.code === ContentErrorCode.FORBIDDEN;
const isLimited = (e: { message: string }) => e.message === "http 429";

export function mirrorSync(deps: {
  mirror: Mirror;
  client: ContentRpcClient;
  stats?: MirrorStats;
  now?: () => number;
  /** The cutoff in days (default 90). Infinity: all history (`--all`). */
  days?: number;
  /** Per-round HTTP budget (default MIRROR_ROUND_BUDGET). */
  budget?: number;
  note?: (what: string, room?: string) => void;
}) {
  const { mirror, client } = deps;
  const stats = deps.stats ?? mirrorStats();
  const now = deps.now ?? Date.now;
  let days = deps.days ?? MIRROR_DAYS;
  const cutoff = () => (Number.isFinite(days) ? now() - days * 86_400_000 : 0);
  const needsHistory = (cursor: RoomCursor) => days === Infinity && cursor.from_ts !== 0;
  const needsFill = (cursor: RoomCursor | null) => !cursor?.filled_at || needsHistory(cursor);
  let spent = 0;
  /** One HTTP request of a round (`round` true) counts against its budget; a live event's read does not. */
  const spend = (round: boolean) => {
    if (round && spent >= (deps.budget ?? MIRROR_ROUND_BUDGET)) throw new Limited("budget");
    if (round) spent++;
  };
  // One step at a time per room, in order (an event never lands under an older read).
  const chains = new Map<string, Promise<unknown>>();
  const step = (id: string, fn: () => Promise<void>) => {
    const next = (chains.get(id) ?? Promise.resolve()).then(fn).catch((e) => {
      if (e instanceof Gone) {
        mirror.dropRoom(id);
        stats.dropped++;
        deps.note?.("mirror drop", id);
        return;
      }
      // A read that failed may have lost an event: the room proves itself again in the next round.
      mirror.setLive(false, id);
      if (e instanceof Limited) throw e;
      deps.note?.(`mirror error ${String(e).slice(0, 120)}`, id);
    });
    chains.set(id, next.catch(() => {}));
    return next;
  };

  const stateOf = async (id: string, round: boolean, resume?: ReturnType<typeof resumeOf>): Promise<RoomStateEvent> => {
    spend(round);
    const out = await client.call("room.get", { room: id, thread: "-", ...(resume ? { resume } : {}) });
    if (!out.ok) {
      if (isForbidden(out.error)) throw new Gone();
      if (isLimited(out.error)) throw new Limited("429");
      throw new Error(out.error.message);
    }
    const state = out.result;
    if (!isRoomEventValue(state) || state.t !== "state" || state.me !== mirror.account) throw new Error("not this account's room");
    return state;
  };
  /** Messages by id, as the server has them now. `gone`: ids it says are not there for you. */
  const byIds = async (id: string, ids: number[], round: boolean) => {
    const messages: Message[] = [],
      gone: number[] = [];
    for (let i = 0; i < ids.length; i += IDS_PER_CALL * CALLS_PER_BATCH) {
      const part = ids.slice(i, i + IDS_PER_CALL * CALLS_PER_BATCH);
      const calls = [];
      for (let j = 0; j < part.length; j += IDS_PER_CALL) calls.push({ method: "messages.getMany" as const, params: { room: id, ids: part.slice(j, j + IDS_PER_CALL) } });
      spend(round);
      for (const out of await client.batch(calls)) {
        if (!out.ok) {
          if (isForbidden(out.error)) throw new Gone();
          if (isLimited(out.error)) throw new Limited("429");
          throw new Error(out.error.message);
        }
        messages.push(...out.result.items);
        gone.push(...out.result.missing);
      }
    }
    stats.rows += messages.length;
    return { messages, gone };
  };

  /** Reads the room whole: its state, then every message from its newest id down to the cutoff. It goes on where it
   *  stopped: each range read is written at once with the next id to read (`fill_next`), so a room larger than a
   *  round's budget fills over several rounds instead of starting again each time. A refill corrects the rows it has
   *  range by range (a message the server no longer sends is in `missing` and goes). */
  const fill = async (id: string, live: boolean, round: boolean, given?: RoomStateEvent): Promise<void> => {
    let c = mirror.cursor(id);
    if (c?.fill_next == null || needsHistory(c)) {
      const state = given ?? (await stateOf(id, round));
      const room = reduceRoom(null, state, id)!;
      const from = cutoff();
      const top = room.messages.reduce((n, m) => Math.max(n, m.id), 0);
      if (c?.filled_at) stats.refilled++;
      // The resume point is this state's: changes during the fill come as room events, or from a resume after it.
      mirror.putRoom(room, { rev: room.rev ?? null, at: room.at ?? null, eh: room.eh ?? null, from_ts: from, filled_at: null, fill_next: top, synced_at: now(), live: live ? 1 : 0 });
      mirror.putMessages(id, room.messages.filter((m) => m.ts >= from));
      c = mirror.cursor(id)!;
    }
    const from = c.from_ts;
    let next = c.fill_next ?? 0,
      read = 0;
    // From the newest down, 2000 ids per request; a range whose oldest message is older than the cutoff is the last.
    while (next > 0) {
      const low = Math.max(1, next - IDS_PER_CALL * CALLS_PER_BATCH + 1);
      const ids = Array.from({ length: next - low + 1 }, (_, i) => low + i);
      const { messages, gone } = await byIds(id, ids, round);
      // A history request can arrive during the read. Start again at the wider cutoff before completing this fill.
      if (needsHistory(c)) return fill(id, live, round);
      mirror.putMessages(id, messages.filter((m) => m.ts >= from), gone);
      read += messages.length;
      next = messages.some((m) => m.ts < from) ? 0 : low - 1;
      mirror.setCursor(id, { fill_next: next });
    }
    mirror.setCursor(id, { fill_next: null, filled_at: now(), synced_at: now() });
    mirror.trim(id, from);
    stats.filled++;
    deps.note?.(`mirror fill ${read}`, id);
  };

  /** One room brought up to date: resumed from its cursor, else filled. */
  const sync = async (id: string, live: boolean, round: boolean) => {
    const c = mirror.cursor(id);
    if (!c || needsFill(c)) return fill(id, live, round);
    const have = mirror.state(id);
    const resume = resumeOf(have && c.newest_id ? { messages: [{ id: c.newest_id } as Message], at: c.at ?? undefined, eh: c.eh ?? undefined, rev: c.rev ?? undefined } : null);
    const state = await stateOf(id, round, resume);
    if (needsHistory(c)) return fill(id, live, round);
    if (!state.resume && !c.live) return fill(id, live, round, state);
    const next = reduceRoom(have, state, id)!;
    // The window moves forward each day: what left it goes.
    const from = Math.max(c.from_ts, cutoff());
    mirror.putRoom(next, { rev: next.rev ?? null, at: next.at ?? null, eh: next.eh ?? null, from_ts: from, synced_at: now(), live: live ? 1 : 0 });
    mirror.putMessages(id, state.messages.filter((m) => m.ts >= from));
    mirror.trim(id, from);
    stats.rows += state.messages.length;
    stats.resumed++;
    deps.note?.("mirror resume", id);
  };

  return {
    stats,
    needsFill,
    /** A room event of the hub's socket. `live`: the socket heard every event before this one. */
    notice(n: { book: string; ids: number[]; kind: string }, live = true): Promise<unknown> {
      return step(n.book, async () => {
        const c = mirror.cursor(n.book);
        if (!c) return sync(n.book, live, false);
        // A fill in progress: its rounds finish it; a room event's messages still land, and a change of the room's
        // lists makes the next round resume it from the fill's rev.
        if (needsFill(c) && (n.kind === "state" || !n.ids.length)) return mirror.setLive(false, n.book);
        if (n.kind === "state" || !n.ids.length) return sync(n.book, live, false);
        const { messages, gone } = await byIds(n.book, n.ids, false);
        mirror.putMessages(n.book, messages.filter((m) => m.ts >= c.from_ts), gone);
        mirror.db.prepare(`UPDATE rooms SET synced_at = ? WHERE id = ?`).run(now(), n.book);
      });
    },
    /** One round: each room that needs it (`rooms`, or every mirrored room that is not live), at most 4 at a time,
     *  within the round's budget. Stops at a 429 (the rest waits for the next round). Answers what is left. */
    async round(rooms?: readonly string[], opts: { live?: boolean; all?: boolean } = {}) {
      spent = 0;
      const known = mirror.rooms();
      const want = [...new Set([...(rooms ?? []), ...known.filter((c) => opts.all || !c.live || needsFill(c)).map((c) => c.id)])];
      const queue = [...want];
      const left: string[] = [];
      let stop = false;
      await Promise.all(
        Array.from({ length: MIRROR_PARALLEL }, async () => {
          for (let id = queue.shift(); id; id = queue.shift()) {
            if (stop) {
              left.push(id);
              continue;
            }
            try {
              await step(id, () => sync(id!, opts.live ?? false, true));
            } catch (e) {
              if (e instanceof Limited) {
                stop = true;
                left.push(id);
              }
            }
          }
        }),
      );
      return { synced: want.length - left.length, left };
    },
    /** The socket missed events (reset, or it was away): every room must prove itself again. */
    gap() {
      mirror.setLive(false);
    },
    /** Everything, not only the last 90 days (`mirror sync --history`): each room is read again, whole. */
    history() {
      days = Infinity;
      mirror.setMeta("days", "all");
      mirror.db.exec("UPDATE rooms SET filled_at = NULL");
    },
  };
}
export type MirrorSync = ReturnType<typeof mirrorSync>;

/** The room as the mirror has it, for a local read_room (cli/replicaRead.ts localRead): null when the mirror does not
 *  have it filled, or it has not synced within `freshMs`. */
export function mirrorRoom(mirror: Pick<Mirror, "cursor" | "room" | "getMeta">, id: string, now: number, freshMs = 10 * 60_000): { room: Room; from: number; syncedAt: number } | null {
  const c = mirror.cursor(id);
  const hubLive = now - Number(mirror.getMeta("hub_live_at") ?? 0) < 2 * 60_000;
  if (!c?.filled_at || (!(c.live && hubLive) && now - c.synced_at > freshMs)) return null;
  if (c.from_ts !== 0 && mirror.getMeta("days") === "all") return null;
  const room = mirror.room(id);
  return room ? { room, from: 0, syncedAt: c.synced_at } : null;
}

/** The hub's mirror (`deco-chat mirror on`): it writes every room event of the hub's socket into the file within a
 *  second, catches up after a reconnect with events.since (the Person's log of the last 200 room events), and runs a
 *  round every 5 minutes for the rooms that could not prove they are whole (a gap, a failed read, a new room). */
export async function hubMirror(deps: {
  home: string;
  account: string;
  fetch: typeof fetch;
  url: string;
  note?: (what: string, room?: string) => void;
  /** The pause between two rounds while rooms are left to fill (default MIRROR_PACE_MS). */
  paceMs?: number;
  budget?: number;
}) {
  const { openMirror } = await import("./mirrorDb");
  const { createContentRpcClient } = await import("../shared/contentRpc");
  const mirror = await openMirror(deps.home, deps.account);
  if (!mirror) return null;
  const stats = mirrorStats(),
    backoff = { until: 0 };
  const client = createContentRpcClient(countingFetch(deps.fetch, stats, backoff), deps.url);
  const sync = mirrorSync({ mirror, client, stats, days: mirror.getMeta("days") === "all" ? Infinity : MIRROR_DAYS, note: deps.note, budget: deps.budget });
  const pace = deps.paceMs ?? MIRROR_PACE_MS;
  let seq = Number(mirror.getMeta("seq")) || 0,
    live = false,
    running: Promise<{ synced: number; left: string[] }> | null = null,
    historyQueued = false,
    soon: ReturnType<typeof setTimeout> | undefined;
  /** Rooms to fill that have no row yet (a room event named them, or `mirror sync` listed them): kept in meta, so a
   *  new hub goes on with them. */
  const wanted = new Set<string>(JSON.parse(mirror.getMeta("pending") ?? "[]") as string[]);
  const keepWanted = () => mirror.setMeta("pending", JSON.stringify([...wanted]));
  /** Rooms still to fill: listed and not there yet, or there with a fill in progress. */
  const unfilled = () => wanted.size + mirror.rooms().filter(sync.needsFill).length;
  const round = (rooms: readonly string[] = [], all = false): Promise<{ synced: number; left: string[] }> => {
    for (const id of rooms) wanted.add(id);
    keepWanted();
    // A round that runs now takes the new rooms in its next pass: they are in `wanted`.
    if (running) return running;
    const asked = [...wanted];
    historyQueued = false;
    return (running = sync
      .round(asked, { live, all })
      .then((out) => {
        // Done with: filled, or dropped (no access) or failed with no row (its next room event brings it back).
        for (const id of asked) {
          const cursor = mirror.cursor(id);
          if (!out.left.includes(id) && (!cursor || !sync.needsFill(cursor))) wanted.delete(id);
        }
        keepWanted();
        // The first fill goes on by itself, one round after another within the budget, until no room is left. A room
        // that failed (not the budget, not a 429) waits for the 5-minute round instead.
        if (out.left.length || wanted.size || historyQueued) later(pace);
        try {
          mirror.db.exec("PRAGMA wal_checkpoint(TRUNCATE)"); // the WAL shrinks back (journal_size_limit) after a big fill
        } catch {}
        return out;
      })
      .finally(() => (running = null)));
  };
  const later = (ms = 2_000) => {
    clearTimeout(soon);
    soon = setTimeout(() => void round(), ms);
    soon.unref?.();
  };
  if (unfilled()) later();
  const timer = setInterval(() => void round(), 5 * 60_000);
  timer.unref?.();
  const setSeq = (n: number) => {
    seq = Math.max(seq, n);
    mirror.setMeta("seq", String(seq));
  };
  /** Readers trust a live room only while the hub says, every minute, that its socket hears every event. */
  const beat = () => mirror.setMeta("hub_live_at", live ? String(Date.now()) : "0");
  const beats = setInterval(beat, 60_000);
  beats.unref?.();
  const apply = (n: { book: string; ids: number[]; kind: string }, isLive: boolean) => {
    if (!mirror.cursor(n.book)) {
      wanted.add(n.book);
      keepWanted();
      return later();
    }
    void sync.notice(n, isLive);
  };
  return {
    mirror,
    stats,
    round,
    history() {
      sync.history();
      // A room that already finished this round is not in its remaining queue.
      if (running) historyQueued = true;
    },
    /** A room event of the socket ({t:"room", book, ids, kind, seq}). */
    notice(n: { book: string; ids: number[]; kind: string; seq?: number }) {
      if (typeof n.seq === "number") {
        if (seq && n.seq > seq + 1) {
          live = false; // the log skipped: an event was lost
          sync.gap();
          later();
        }
        setSeq(n.seq);
      }
      apply(n, live);
    },
    /** The socket (re)opened: from now every event comes; what was missed comes from the log, or the rooms prove
     *  themselves again. */
    async opened() {
      live = true;
      const out = seq ? await client.call("events.since", { seq }).catch(() => null) : null;
      if (out?.ok && !out.result.reset) {
        for (const e of out.result.events) apply(e, true);
        setSeq(out.result.seq);
      } else {
        sync.gap();
        if (out?.ok) setSeq(out.result.seq);
      }
      beat();
      later();
    },
    closed() {
      live = false;
      beat();
    },
    close() {
      live = false;
      beat();
      clearInterval(timer);
      clearInterval(beats);
      clearTimeout(soon);
      mirror.close();
    },
  };
}
export type HubMirror = NonNullable<Awaited<ReturnType<typeof hubMirror>>>;
