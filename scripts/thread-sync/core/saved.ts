// The saved copy: what each transaction reads and writes. `plan` is pure: it returns the writes, and the caller
// commits all of them or none. The same function runs in the tests, the benchmark and, later, an IndexedDB adapter.
import {
  roomOf,
  type Access,
  type Config,
  type Grant,
  type Key,
  type ListRow,
  type PageAnswer,
  type SavedWindow,
  type TxOp,
  type TxResult,
  type WindowAnswer,
} from "./types";

export type Write<M> =
  | { t: "access"; access: Access }
  | { t: "row"; key: Key; row: ListRow | null }
  | { t: "window"; key: Key; window: SavedWindow<M> | null }
  | { t: "clear" };
export interface SavedReader<M> {
  access(): Access;
  row(key: Key): ListRow | undefined;
  window(key: Key): SavedWindow<M> | undefined;
  rows(): Iterable<ListRow>;
  windows(): Iterable<[Key, SavedWindow<M>]>;
}
export const noAccess = (): Access => ({
  account: null,
  session: 0,
  rooms: {},
  rev: 0,
  lists: 0,
  cursor: 0,
  partial: [],
  bytes: 0,
});
type Rules<M> = Pick<Config<M>, "size" | "snippet" | "keep">;

/** A window answer over what is saved. null: the saved copy is as new, or the answer cannot be applied to it. */
export function mergeWindow<M extends { id: number }>(
  saved: SavedWindow<M> | undefined,
  answer: WindowAnswer<M>,
  rules: Rules<M>,
): SavedWindow<M> | null {
  if (saved && answer.version <= saved.version) return null;
  let messages: M[], more: boolean, cursor: string | undefined;
  if (answer.kind === "delta") {
    // Each change is a message as it is now, so changes that the saved copy already has are harmless. A gap is not.
    if (!saved || saved.version < answer.since) return null;
    const byId = new Map(saved.messages.map((m) => [m.id, m]));
    const first = saved.messages[0]?.id ?? 0;
    for (const m of answer.changed)
      if (!saved.more || m.id >= first) byId.set(m.id, m);
    messages = [...byId.values()].sort((a, b) => a.id - b.id);
    more = saved.more;
    cursor = saved.cursor;
  } else {
    const first = answer.messages[0]?.id ?? 0;
    messages = answer.messages;
    more = answer.more;
    cursor = answer.cursor;
    const last = saved?.messages.at(-1)?.id ?? 0;
    // Older messages stay only when they still touch the new window and the server said what changed in them.
    if (
      saved &&
      answer.more &&
      answer.older &&
      answer.since <= saved.version &&
      last >= first
    ) {
      const removed = new Set(answer.older.removed);
      const changed = new Map(answer.older.changed.map((m) => [m.id, m]));
      const older = saved.messages
        .filter((m) => m.id < first && !removed.has(m.id))
        .map((m) => changed.get(m.id) ?? m);
      // Something of the saved run must be left, or there is nothing to keep.
      if (saved.messages[0]!.id < first) {
        messages = [...older, ...answer.messages];
        more = saved.more;
        cursor = saved.cursor;
      }
    }
  }
  return sized(answer.version, messages, more, cursor, rules);
}
function sized<M extends { id: number }>(
  version: number,
  all: M[],
  more: boolean,
  cursor: string | undefined,
  rules: Rules<M>,
): SavedWindow<M> {
  const messages = all.length > rules.keep ? all.slice(-rules.keep) : all;
  return {
    version,
    messages,
    more: more || messages.length < all.length,
    // The cursor is the place under the first message: with another first message it is not.
    ...(cursor && messages.length === all.length ? { cursor } : {}),
    bytes: rules.size(messages),
  };
}
/** An older page under the saved run. A page read before the saved version could bring back a removed message, so it
 *  is refused; a page read after it is fine (the next window answer covers the same changes again). */
export function mergePage<M extends { id: number }>(
  saved: SavedWindow<M> | undefined,
  answer: PageAnswer<M>,
  rules: Rules<M>,
): SavedWindow<M> | null {
  if (!saved || answer.version < saved.version) return null;
  const first = saved.messages[0]?.id;
  if (first !== answer.before || !saved.more) return null;
  const messages = [...answer.messages, ...saved.messages];
  return {
    version: saved.version,
    messages,
    more: answer.more,
    ...(answer.cursor ? { cursor: answer.cursor } : {}),
    bytes: rules.size(messages),
  };
}
/** The newer row by seq. The snippet is the one of the newer content. */
export function newerRow(
  old: ListRow | undefined,
  next: ListRow,
): ListRow | null {
  if (old && old.seq >= next.seq) return null;
  return old && !next.removed && old.version > next.version
    ? { ...next, version: old.version, snippet: old.snippet }
    : next;
}

export function plan<M extends { id: number }>(
  db: SavedReader<M>,
  op: TxOp<M>,
  rules: Rules<M>,
): { writes: Write<M>[]; result: TxResult<M> } {
  const was = db.access();
  const writes: Write<M>[] = [];
  const done = (
    status: TxResult<M>["status"],
    access: Access = was,
    more: Partial<TxResult<M>> = {},
  ) => ({ writes, result: { access, status, ...more } });
  const all = (access: Access) =>
    done("ok", access, {
      rows: [...db.rows()],
      index: [...db.windows()].map(([key, w]) => ({
        key,
        version: w.version,
        bytes: w.bytes,
      })),
    });
  if (op.op === "boot") {
    if (was.account === op.account) return all(was);
    const access = {
      ...noAccess(),
      account: op.account,
      session: was.session + 1,
      rev: was.rev + 1,
    };
    writes.push({ t: "clear" }, { t: "access", access });
    return done("ok", access, { rows: [], index: [] });
  }
  const session = "grant" in op ? op.grant.session : op.session;
  if (was.account === null || was.session !== session) return done("denied");
  const allowed = (key: Key, grant: Grant) =>
    was.rooms[roomOf(key)] === grant.epoch;
  let bytes = was.bytes;
  const drop = (key: Key) => {
    const window = db.window(key);
    if (!window) return;
    bytes -= window.bytes;
    writes.push({ t: "window", key, window: null });
  };
  switch (op.op) {
    case "load":
      return all(was);
    case "wipe": {
      const access = {
        ...noAccess(),
        session: was.session + 1,
        rev: was.rev + 1,
      };
      writes.push({ t: "clear" }, { t: "access", access });
      return done("ok", access);
    }
    case "read":
      return done("ok", was, { window: db.window(op.key) ?? null });
    case "window":
    case "page": {
      if (!allowed(op.key, op.grant)) return done("denied");
      const row = db.row(op.key);
      if (row?.removed) return done("gone");
      // A window is saved only with its row. A row that is newer than the list comes with it; an older one that the
      // list does not have is of a thread that does not exist any more.
      const known = op.op === "window" ? op.row : null;
      const partial = !was.cursor || was.partial.includes(roomOf(op.key));
      if (!row && !(known && (partial || known.seq > was.cursor)))
        return done("unlisted");
      const saved = db.window(op.key);
      const window =
        op.op === "window"
          ? mergeWindow(saved, op.answer, rules)
          : mergePage(saved, op.answer, rules);
      if (!window) return done("old", was, { window: saved ?? null });
      const access = {
        ...was,
        bytes: was.bytes - (saved?.bytes ?? 0) + window.bytes,
      };
      writes.push(
        { t: "window", key: op.key, window },
        { t: "access", access },
      );
      // The list's copy of the last message goes with it, in the same transaction.
      const next = row ?? known!;
      if (window.version >= next.version)
        writes.push({
          t: "row",
          key: op.key,
          row: withSnippet(next, window, rules),
        });
      else if (!row) writes.push({ t: "row", key: op.key, row: next });
      return done("ok", access, { window });
    }
    case "list": {
      if (was.rev !== op.rev) return done("denied");
      const rooms: Record<string, number> = {};
      const partial = new Set(was.partial);
      let rev = was.rev;
      for (const room of op.rooms) {
        const epoch = was.rooms[room];
        if (epoch !== undefined) rooms[room] = epoch;
        else {
          rooms[room] = ++rev;
          if (!op.covers || was.cursor) partial.add(room);
        }
      }
      const lost = new Set(
        Object.keys(was.rooms).filter((room) => !(room in rooms)),
      );
      if (lost.size) {
        rev++;
        for (const room of lost) partial.delete(room);
        for (const row of db.rows())
          if (lost.has(roomOf(row.key)))
            writes.push({ t: "row", key: row.key, row: null });
        for (const [key] of db.windows()) if (lost.has(roomOf(key))) drop(key);
      }
      for (const row of op.rows) {
        if (!(roomOf(row.key) in rooms)) continue;
        const old = db.row(row.key);
        // The list is complete up to the cursor, so a row under it that is not here was read before its thread went.
        if (!old && row.seq <= was.cursor && !partial.has(roomOf(row.key)))
          continue;
        const next = newerRow(old, row);
        if (!next) continue;
        writes.push({ t: "row", key: row.key, row: next });
        if (next.removed) drop(row.key);
      }
      let cursor = was.cursor;
      if (op.end) {
        cursor = Math.max(cursor, op.end.cursor);
        for (const room of op.end.whole) partial.delete(room);
        const whole = new Set(op.end.whole);
        for (const { key, seq } of db.rows()) {
          const room = roomOf(key);
          if (seq > op.end.cursor || !whole.has(room) || op.end.seen.has(key))
            continue;
          if (lost.has(room)) continue;
          writes.push({ t: "row", key, row: null });
          drop(key);
        }
      }
      const access = {
        ...was,
        rooms,
        rev,
        lists: was.lists + 1,
        cursor,
        partial: [...partial],
        bytes,
      };
      writes.push({ t: "access", access });
      return done("ok", access);
    }
    case "revoke": {
      const epoch = was.rooms[op.room];
      if (epoch === undefined || (op.epoch !== null && epoch !== op.epoch))
        return done("old");
      const rooms = { ...was.rooms };
      delete rooms[op.room];
      for (const row of db.rows())
        if (roomOf(row.key) === op.room)
          writes.push({ t: "row", key: row.key, row: null });
      for (const [key] of db.windows()) if (roomOf(key) === op.room) drop(key);
      const access = {
        ...was,
        rooms,
        rev: was.rev + 1,
        partial: was.partial.filter((room) => room !== op.room),
        bytes,
      };
      writes.push({ t: "access", access });
      return done("ok", access);
    }
    case "remove": {
      if (!allowed(op.key, op.grant)) return done("denied");
      const row = db.row(op.key);
      if (!row || row.seq <= op.seq)
        writes.push({
          t: "row",
          key: op.key,
          row: {
            ...(row ?? {
              version: 0,
              activity: 0,
              unread: false,
              waiting: false,
            }),
            key: op.key,
            seq: op.seq,
            snippet: null,
            removed: true,
          },
        });
      drop(op.key);
      const access = { ...was, bytes };
      writes.push({ t: "access", access });
      return done("ok", access);
    }
    case "evict": {
      for (const key of op.keys) drop(key);
      const access = { ...was, bytes };
      writes.push({ t: "access", access });
      return done("ok", access);
    }
  }
}
export function withSnippet<M extends { id: number }>(
  row: ListRow,
  window: SavedWindow<M>,
  rules: Pick<Rules<M>, "snippet">,
): ListRow {
  const last = window.messages.at(-1);
  return {
    ...row,
    version: Math.max(row.version, window.version),
    snippet: last ? { id: last.id, text: rules.snippet(last) } : null,
  };
}
