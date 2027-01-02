// The local message mirror's SQLite file (docs/mirror.md): one file per account, <home>/mirror-<account>.sqlite, mode
// 0600, WAL. Only the CLI hub (or `deco-chat mirror sync`) writes it; readers (`deco-chat sql`, local search and
// read_room, the desktop app) open it read-only. The schema is a contract for the Rust desktop: change it only with a
// new SCHEMA_VERSION and docs/mirror.md.
//
// Driver: node:sqlite (Node 22.5+, built in, FTS5 included) in the installed CLI; bun:sqlite under Bun (tests). No
// native dependency. An older Node has no mirror: openMirror answers null.
import { chmodSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Epic, Message, Room, Task } from "../shared/room";
import { privateAskForOther } from "../shared/replica/privacy";
import { searchableText } from "../shared/inline/flatten";

export const SCHEMA_VERSION = 2;
/** The default cutoff: messages older than this are not mirrored (like WhatsApp desktop). */
export const MIRROR_DAYS = 90;

type Stmt = { all(...p: unknown[]): unknown[]; get(...p: unknown[]): unknown; run(...p: unknown[]): unknown };
export type Sqlite = { exec(sql: string): void; prepare(sql: string): Stmt; close(): void };

/** The SQLite of this runtime, or null (Node older than 22.5). node:sqlite prints an ExperimentalWarning once on
 *  load: it is kept off stderr, where agents read it as an error. */
async function driver(): Promise<((file: string, readOnly: boolean) => Sqlite) | null> {
  const name = process.versions.bun ? "bun:sqlite" : "node:sqlite"; // a variable: the bundle leaves it a runtime import
  const emit = process.emitWarning;
  process.emitWarning = ((w: string | Error, ...rest: unknown[]) => {
    if (!String(w).includes("SQLite")) (emit as (...a: unknown[]) => void).call(process, w, ...rest);
  }) as typeof process.emitWarning;
  try {
    const mod = (await import(name)) as Record<string, new (file: string, options?: object) => Sqlite>;
    if (mod.DatabaseSync) return (file, readOnly) => new mod.DatabaseSync(file, { readOnly });
    return (file, readOnly) => new mod.Database(file, readOnly ? { readonly: true } : { create: true });
  } catch {
    return null;
  } finally {
    setTimeout(() => (process.emitWarning = emit), 0); // node:sqlite warns on the next tick
  }
}

/** The file of one account. The email is kept readable, with anything but [a-z0-9._@+-] as "_". */
export const mirrorFile = (home: string, account: string) =>
  join(home, `mirror-${account.toLowerCase().replace(/[^a-z0-9._@+-]/g, "_")}.sqlite`);

/** Sign-out or another login: every account's mirror goes (docs/replica.md, Invariant 3). */
export function clearMirrors(home: string) {
  for (const name of existsSync(home) ? readdirSync(home) : [])
    if (/^mirror-.*\.sqlite(-wal|-shm|-journal)?$/.test(name)) rmSync(join(home, name), { force: true });
}

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA journal_size_limit = 8388608;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  dm INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  doc TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL,
  rev INTEGER,
  at INTEGER,
  eh TEXT,
  newest_id INTEGER NOT NULL DEFAULT 0,
  from_ts INTEGER NOT NULL,
  filled_at INTEGER,
  fill_next INTEGER,
  synced_at INTEGER NOT NULL,
  live INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS threads (
  room_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT,
  owner TEXT,
  done INTEGER NOT NULL DEFAULT 0,
  parent TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  created INTEGER,
  last INTEGER,
  position INTEGER NOT NULL,
  doc TEXT,
  json TEXT NOT NULL,
  PRIMARY KEY (room_id, id)
);
CREATE TABLE IF NOT EXISTS tasks (
  room_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  owner TEXT,
  due TEXT,
  position INTEGER NOT NULL,
  json TEXT NOT NULL,
  PRIMARY KEY (room_id, thread_id, id)
);
CREATE TABLE IF NOT EXISTS messages (
  room_id TEXT NOT NULL,
  id INTEGER NOT NULL,
  thread TEXT NOT NULL,
  author TEXT NOT NULL,
  kind TEXT,
  agent_id TEXT,
  ts INTEGER NOT NULL,
  text TEXT NOT NULL,
  search TEXT,
  edited INTEGER,
  deleted INTEGER,
  reply_to INTEGER,
  reactions TEXT,
  files TEXT,
  json TEXT NOT NULL,
  PRIMARY KEY (room_id, id)
);
CREATE INDEX IF NOT EXISTS messages_thread ON messages (room_id, thread, id);
CREATE INDEX IF NOT EXISTS messages_ts ON messages (ts);
`;
const FTS = `
-- raw-text: search is the flat copy; a NULL search means the stored text has no link, so text is the same words
CREATE VIEW IF NOT EXISTS messages_search AS SELECT rowid AS mrow, coalesce(search, text) AS search FROM messages;
CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(search, content='messages_search', content_rowid='mrow', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
  INSERT INTO messages_fts (rowid, search) VALUES (new.rowid, coalesce(new.search, new.text));
END;
CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, search) VALUES ('delete', old.rowid, coalesce(old.search, old.text));
END;
-- raw-text: as above, coalesce(search, text) is the flat text
CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE OF text, search ON messages BEGIN
  INSERT INTO messages_fts (messages_fts, rowid, search) VALUES ('delete', old.rowid, coalesce(old.search, old.text));
  INSERT INTO messages_fts (rowid, search) VALUES (new.rowid, coalesce(new.search, new.text));
END;
CREATE VIRTUAL TABLE IF NOT EXISTS threads_fts USING fts5(title, doc, content='threads', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER IF NOT EXISTS threads_ai AFTER INSERT ON threads BEGIN
  INSERT INTO threads_fts (rowid, title, doc) VALUES (new.rowid, new.title, coalesce(new.doc, ''));
END;
CREATE TRIGGER IF NOT EXISTS threads_ad AFTER DELETE ON threads BEGIN
  INSERT INTO threads_fts (threads_fts, rowid, title, doc) VALUES ('delete', old.rowid, old.title, coalesce(old.doc, ''));
END;
CREATE TRIGGER IF NOT EXISTS threads_au AFTER UPDATE ON threads BEGIN
  INSERT INTO threads_fts (threads_fts, rowid, title, doc) VALUES ('delete', old.rowid, old.title, coalesce(old.doc, ''));
  INSERT INTO threads_fts (rowid, title, doc) VALUES (new.rowid, new.title, coalesce(new.doc, ''));
END;
`;

export type RoomCursor = {
  id: string;
  rev: number | null;
  at: number | null;
  eh: string | null;
  newest_id: number;
  from_ts: number;
  filled_at: number | null;
  /** A fill in progress: the next message id to read, going down (null: no fill in progress). */
  fill_next: number | null;
  synced_at: number;
  live: number;
};
const CURSOR = "id, rev, at, eh, newest_id, from_ts, filled_at, fill_next, synced_at, live";

/** What `rooms.state` keeps: the Room minus its messages, what is only true now or per read, and what has its own
 *  table or column (epics and roomTasks: threads and tasks; docs: threads.doc; doc: rooms.doc). origins are messages
 *  (the ones threads came from, and your own of 48 hours): a room view reads them from the server. */
export function roomState(room: Room) {
  const {
    messages: _m,
    typing: _t,
    history: _h,
    online: _o,
    acks: _a,
    receipts: _r,
    kept: _k,
    full: _f,
    epics: _e,
    roomTasks: _rt,
    docs: _d,
    doc: _doc,
    origins: _or,
    ...rest
  } = room as Room & { kept?: unknown };
  return rest;
}

/** Fields of a Message that have their own column: `messages.json` holds the others only. */
const COLUMNS = ["id", "thread", "author", "kind", "agent_id", "ts", "text", "edited", "deleted", "reply_to", "reactions", "files"] as const;
/** The rest of a message for `messages.json`: no field that has a column, no null, no client_id (the sender tab's own
 *  id for its pending send, nothing a reader needs). */
export function messageRest(m: Message): Record<string, unknown> {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) if (v !== null && v !== undefined && k !== "client_id" && !(COLUMNS as readonly string[]).includes(k)) rest[k] = v;
  return rest;
}
type MessageRow = { id: number; thread: string; author: string; kind: string | null; agent_id: string | null; ts: number; text: string; edited: number | null; deleted: number | null; reply_to: number | null; reactions: string | null; files: string | null; json: string };
const MESSAGE_COLS = "id, thread, author, kind, agent_id, ts, text, edited, deleted, reply_to, reactions, files, json";
/** A message row back as the Message the server sent (less null fields and client_id). */
export function rowMessage(r: MessageRow): Message {
  return {
    ...(JSON.parse(r.json) as object),
    id: r.id,
    thread: r.thread,
    author: r.author,
    ts: r.ts,
    text: r.text, // raw-text: the stored markdown, as it was sent
    ...(r.kind !== null ? { kind: r.kind } : {}),
    ...(r.agent_id !== null ? { agent_id: r.agent_id } : {}),
    ...(r.edited !== null ? { edited: r.edited } : {}),
    ...(r.deleted !== null ? { deleted: r.deleted } : {}),
    ...(r.reply_to !== null ? { reply_to: r.reply_to } : {}),
    ...(r.reactions !== null ? { reactions: JSON.parse(r.reactions) } : {}),
    ...(r.files !== null ? { files: JSON.parse(r.files) } : {}),
  } as Message;
}

/** A message that this account must not keep: another person's Claude's private ask, or a reply to one
 *  (shared/replica/privacy.ts). A message with `private_to` another person never comes: the server answers its id as
 *  `missing`, and the mirror deletes that id. */
export function privateForMe(me: string, m: Message, parent?: Message): boolean {
  return privateAskForOther({ me }, m) || privateAskForOther({ me }, parent);
}

export type Mirror = ReturnType<typeof mirrorOn>;

/** Opens (and makes) the mirror of `account` for writing. null: no SQLite in this runtime. */
export async function openMirror(home: string, account: string) {
  const open = await driver();
  if (!open) return null;
  const file = mirrorFile(home, account);
  const db = open(file, false);
  chmodSync(file, 0o600);
  let version: string | undefined;
  try {
    version = (db.prepare(`SELECT value FROM meta WHERE key = 'schema_version'`).get() as { value: string } | undefined)?.value;
  } catch {} // a new file: no meta yet
  if (version && version !== String(SCHEMA_VERSION)) {
    db.close();
    for (const name of ["", "-wal", "-shm"]) rmSync(file + name, { force: true });
    return openMirror(home, account); // another schema: the mirror is a cache, it fills again
  }
  db.exec(SCHEMA);
  let fts = true;
  try {
    db.exec(FTS);
  } catch {
    fts = false; // a SQLite without FTS5: search falls back to LIKE
  }
  const had = db.prepare(`SELECT value FROM meta WHERE key = 'account'`).get() as { value: string } | undefined;
  if (had && had.value !== account) {
    db.close();
    rmSync(file, { force: true });
    return openMirror(home, account); // another account's file under this name: never mixed (Invariant 3)
  }
  const meta = db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`);
  meta.run("account", account);
  meta.run("schema_version", String(SCHEMA_VERSION));
  meta.run("fts", fts ? "1" : "0");
  for (const name of ["-wal", "-shm"]) if (existsSync(file + name)) chmodSync(file + name, 0o600);
  return mirrorOn(db, account, fts);
}

/** Opens a mirror read-only for `deco-chat sql` and the local reads. null: no file, or no SQLite here. */
export async function openMirrorReadOnly(home: string, account: string) {
  const file = mirrorFile(home, account);
  if (!existsSync(file)) return null;
  const open = await driver();
  if (!open) return null;
  const db = open(file, true);
  db.exec("PRAGMA query_only = ON");
  return db;
}

/** `deco-chat sql`: one SELECT (or WITH … SELECT), nothing else. The connection is read-only too; this is the
 *  friendly refusal before it. */
export function readOnlySql(sql: string): string | null {
  const one = sql.trim().replace(/;+\s*$/, "");
  if (!/^(select|with)\b/i.test(one)) return "only SELECT (or WITH … SELECT) is allowed";
  if (one.includes(";")) return "one statement only";
  if (/\b(attach|detach|pragma|insert|update|delete|replace|create|drop|alter|vacuum|reindex)\b/i.test(one.replace(/'[^']*'/g, "''")))
    return "only SELECT (or WITH … SELECT) is allowed";
  return null;
}

const json = (v: unknown) => (v === undefined ? null : JSON.stringify(v));
/** An epic for `threads.json`: without its tasks (the tasks table) and its null fields. */
const epicRest = (e: Epic) => Object.fromEntries(Object.entries(e).filter(([k, v]) => k !== "tasks" && v !== null && v !== undefined));

export function mirrorOn(db: Sqlite, account: string, fts = true) {
  // raw-text: `text` is the stored markdown as the server sends it (a renderer draws its links); `search` is it read
  // flat (searchableText), which FTS indexes and search answers from.
  // flat (searchableText), kept only when it differs from `text` (NULL: the same; FTS reads coalesce(search, text)).
  const upsertMessage = db.prepare(`INSERT INTO messages (room_id, id, thread, author, kind, agent_id, ts, text, search, edited, deleted, reply_to, reactions, files, json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (room_id, id) DO UPDATE SET thread = excluded.thread, author = excluded.author, kind = excluded.kind,
      agent_id = excluded.agent_id, ts = excluded.ts, text = excluded.text, search = excluded.search, edited = excluded.edited, deleted = excluded.deleted,
      reply_to = excluded.reply_to, reactions = excluded.reactions, files = excluded.files, json = excluded.json
    WHERE messages.json IS NOT excluded.json OR messages.text IS NOT excluded.text OR messages.thread IS NOT excluded.thread
      OR messages.edited IS NOT excluded.edited OR messages.deleted IS NOT excluded.deleted OR messages.reactions IS NOT excluded.reactions
      OR messages.files IS NOT excluded.files OR messages.kind IS NOT excluded.kind OR messages.agent_id IS NOT excluded.agent_id`);
  const messageRow = db.prepare(`SELECT ${MESSAGE_COLS} FROM messages WHERE room_id = ? AND id = ?`);
  const tx = <T>(fn: () => T): T => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const out = fn();
      db.exec("COMMIT");
      return out;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  };
  const parentOf = (roomId: string, m: Message, batch: Map<number, Message>) => {
    if (m.reply_to == null) return undefined;
    const mine = batch.get(m.reply_to);
    if (mine) return mine;
    const row = messageRow.get(roomId, m.reply_to) as MessageRow | undefined;
    return row ? rowMessage(row) : undefined;
  };
  /** The Room from its row and its tables: state, then threads with their tasks and docs, room tasks, the room doc. */
  const assemble = (roomId: string, messages: Message[]): Room | null => {
    const row = db.prepare(`SELECT state, doc FROM rooms WHERE id = ?`).get(roomId) as { state: string; doc: string } | undefined;
    if (!row) return null;
    const tasks = new Map<string, Task[]>();
    for (const t of db.prepare(`SELECT thread_id, json FROM tasks WHERE room_id = ? ORDER BY thread_id, position`).all(roomId) as { thread_id: string; json: string }[])
      tasks.set(t.thread_id, [...(tasks.get(t.thread_id) ?? []), JSON.parse(t.json) as Task]);
    const docs: Record<string, string> = {};
    const epics = (db.prepare(`SELECT id, doc, json FROM threads WHERE room_id = ? ORDER BY position`).all(roomId) as { id: string; doc: string | null; json: string }[]).map((t) => {
      if (t.doc !== null) docs[t.id] = t.doc;
      return { ...(JSON.parse(t.json) as Epic), tasks: tasks.get(t.id) ?? [] };
    });
    return { ...(JSON.parse(row.state) as Room), id: roomId, typing: {}, online: [], epics, roomTasks: tasks.get("main") ?? [], docs, doc: row.doc, messages };
  };
  return {
    db,
    account,
    fts,
    cursor(roomId: string): RoomCursor | null {
      return (db.prepare(`SELECT ${CURSOR} FROM rooms WHERE id = ?`).get(roomId) as RoomCursor | undefined) ?? null;
    },
    rooms(): RoomCursor[] {
      return db.prepare(`SELECT ${CURSOR} FROM rooms ORDER BY synced_at`).all() as RoomCursor[];
    },
    /** The room's own fields (no messages) as the reducer needs them, or null. */
    state(roomId: string): Room | null {
      return assemble(roomId, []);
    },
    /** The room with its mirrored messages (oldest first), for a local read. */
    room(roomId: string, fromId = 0): Room | null {
      return assemble(roomId, (db.prepare(`SELECT ${MESSAGE_COLS} FROM messages WHERE room_id = ? AND id > ? ORDER BY id`).all(roomId, fromId) as MessageRow[]).map(rowMessage));
    },
    /** Sets cursor fields of a room that has a row (a fill's progress). */
    setCursor(roomId: string, cursor: Partial<Pick<RoomCursor, "fill_next" | "filled_at" | "synced_at" | "live" | "from_ts">>) {
      for (const [k, v] of Object.entries(cursor)) db.prepare(`UPDATE rooms SET ${k} = ? WHERE id = ?`).run(v, roomId);
    },
    /** Writes the room's own fields, threads, tasks and docs (one transaction). `cursor`: what to set on its row
     *  (a key that is there, null included, is set; a missing key keeps the row's value). */
    putRoom(room: Room, cursor: Partial<Omit<RoomCursor, "id">>) {
      const state = roomState(room);
      tx(() => {
        const prev = this.cursor(room.id);
        const keep = <K extends Exclude<keyof RoomCursor, "id">>(k: K, fallback: RoomCursor[K]) => (k in cursor ? (cursor[k] as RoomCursor[K]) : (prev?.[k] ?? fallback));
        db.prepare(`INSERT INTO rooms (id, title, dm, archived, doc, state, rev, at, eh, newest_id, from_ts, filled_at, fill_next, synced_at, live)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (id) DO UPDATE SET title = excluded.title, dm = excluded.dm, archived = excluded.archived, doc = excluded.doc,
            state = excluded.state, rev = excluded.rev, at = excluded.at, eh = excluded.eh, newest_id = excluded.newest_id,
            from_ts = excluded.from_ts, filled_at = excluded.filled_at, fill_next = excluded.fill_next, synced_at = excluded.synced_at, live = excluded.live`).run(
          room.id,
          room.book?.title ?? "",
          room.book?.dm ? 1 : 0,
          room.book?.archived ? 1 : 0,
          room.doc ?? "",
          JSON.stringify(state),
          cursor.rev ?? room.rev ?? prev?.rev ?? null,
          cursor.at ?? room.at ?? prev?.at ?? null,
          cursor.eh ?? room.eh ?? prev?.eh ?? null,
          Math.max(cursor.newest_id ?? 0, prev?.newest_id ?? 0),
          keep("from_ts", 0),
          keep("filled_at", null),
          keep("fill_next", null),
          cursor.synced_at ?? Date.now(),
          keep("live", 0),
        );
        // Threads and tasks are replaced whole: the state has them all. A thread's doc comes only with a room.get of
        // that thread, so the one already here stays until a newer one comes.
        const docs = room.docs ?? {};
        const keptDocs = new Map(
          (db.prepare(`SELECT id, doc FROM threads WHERE room_id = ?`).all(room.id) as { id: string; doc: string | null }[]).map((r) => [r.id, r.doc]),
        );
        db.prepare(`DELETE FROM threads WHERE room_id = ?`).run(room.id);
        db.prepare(`DELETE FROM tasks WHERE room_id = ?`).run(room.id);
        const thread = db.prepare(`INSERT INTO threads (room_id, id, title, status, owner, done, parent, pinned, created, last, position, doc, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const task = db.prepare(`INSERT OR REPLACE INTO tasks (room_id, thread_id, id, title, status, done, owner, due, position, json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
        const putTasks = (threadId: string, tasks: readonly Task[]) =>
          tasks.forEach((t, i) => task.run(room.id, threadId, t.id, t.title, t.status, t.done ? 1 : 0, t.owner ?? null, t.due ?? null, i, JSON.stringify(t)));
        room.epics.forEach((e: Epic, i) => {
          thread.run(room.id, e.id, e.title, e.status ?? null, e.owner ?? null, e.done ? 1 : 0, e.parent ?? null, e.pinned ? 1 : 0, e.created ?? null, e.last ?? null, i, docs[e.id] ?? keptDocs.get(e.id) ?? null, JSON.stringify(epicRest(e)));
          putTasks(e.id, e.tasks);
        });
        putTasks("main", room.roomTasks ?? []);
      });
    },
    /** Upserts messages as the server has them now (edits and deletes included). Another person's private ones are
     *  never written, and removed if a row had one. `gone`: ids the server says are not there for this person. */
    putMessages(roomId: string, messages: readonly Message[], gone: readonly number[] = []) {
      if (!messages.length && !gone.length) return 0;
      const batch = new Map(messages.map((m) => [m.id, m]));
      let newest = 0;
      tx(() => {
        const del = db.prepare(`DELETE FROM messages WHERE room_id = ? AND id = ?`);
        for (const id of gone) del.run(roomId, id);
        for (const m of messages) {
          if (privateForMe(account, m, parentOf(roomId, m, batch))) {
            del.run(roomId, m.id);
            continue;
          }
          newest = Math.max(newest, m.id);
          const text = m.deleted ? "" : m.text; // raw-text: stored as the server sends it; `search` is the flat copy
          const flat = searchableText(text);
          upsertMessage.run(roomId, m.id, m.thread, m.author, m.kind ?? null, m.agent_id ?? null, m.ts, text, flat === text ? null : flat, m.edited ?? null, m.deleted ?? null, m.reply_to ?? null, json(m.reactions && Object.keys(m.reactions).length ? m.reactions : undefined), json(m.files?.length ? m.files : undefined), JSON.stringify(messageRest(m)));
        }
        if (newest) db.prepare(`UPDATE rooms SET newest_id = max(newest_id, ?) WHERE id = ?`).run(newest, roomId);
      });
      return messages.length;
    },
    /** Messages older than the cutoff go (the window moves forward each day). */
    trim(roomId: string, fromTs: number) {
      db.prepare(`DELETE FROM messages WHERE room_id = ? AND ts < ?`).run(roomId, fromTs);
    },
    setLive(live: boolean, roomId?: string) {
      if (roomId) db.prepare(`UPDATE rooms SET live = ? WHERE id = ?`).run(live ? 1 : 0, roomId);
      else db.prepare(`UPDATE rooms SET live = ?`).run(live ? 1 : 0);
    },
    /** A room this person can no longer read: everything of it goes. */
    dropRoom(roomId: string) {
      tx(() => {
        for (const table of ["messages", "tasks", "threads"]) db.prepare(`DELETE FROM ${table} WHERE room_id = ?`).run(roomId);
        db.prepare(`DELETE FROM rooms WHERE id = ?`).run(roomId);
      });
    },
    getMeta(key: string): string | null {
      return (db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as { value: string } | undefined)?.value ?? null;
    },
    setMeta(key: string, value: string) {
      db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value`).run(key, value);
    },
    close() {
      db.close();
    },
  };
}

export type LocalSearch = {
  query: string;
  source: "mirror";
  rooms_searched: number;
  epics: { room_id: string; room: string; epic_id: string; title: string; done?: true }[];
  messages: { room_id: string; room: string; message_id: number; thread: string; thread_id: string; from: string; at: string; text: string; files?: string[] }[];
  note?: string;
};

/** The server's search, answered from the mirror: every word must match (FTS5 prefix match), newest first, in all
 *  mirrored rooms or one. Only what the mirror holds (its cutoff), so it says so. */
export function searchMirror(db: Sqlite, query: string, roomId?: string, limit = 30): LocalSearch {
  const words = query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  const match = words.map((w) => `"${w}"*`).join(" ");
  const fts = (db.prepare(`SELECT value FROM meta WHERE key = 'fts'`).get() as { value: string } | undefined)?.value === "1";
  const rooms = (db.prepare(`SELECT count(*) AS n FROM rooms WHERE ? IS NULL OR id = ?`).get(roomId ?? null, roomId ?? null) as { n: number }).n;
  if (!words.length) return { query, source: "mirror", rooms_searched: rooms, epics: [], messages: [] };
  // raw-text: coalesce(search, text) is the flat text (search is NULL only when the text has no link)
  const like = words.map(() => `coalesce(m.search, m.text) LIKE ?`).join(" AND ");
  const messages = (
    fts
      ? db.prepare(`SELECT m.room_id, r.title AS room, m.id, m.thread, t.title AS topic, m.author, m.kind, m.ts, m.files, snippet(messages_fts, 0, '', '', '…', 24) AS snippet
          FROM messages_fts JOIN messages m ON m.rowid = messages_fts.rowid JOIN rooms r ON r.id = m.room_id
          LEFT JOIN threads t ON t.room_id = m.room_id AND t.id = m.thread
          WHERE messages_fts MATCH ? AND (? IS NULL OR m.room_id = ?) AND m.deleted IS NULL ORDER BY m.ts DESC LIMIT ?`).all(match, roomId ?? null, roomId ?? null, limit)
      : db.prepare(`SELECT m.room_id, r.title AS room, m.id, m.thread, t.title AS topic, m.author, m.kind, m.ts, m.files, substr(coalesce(m.search, m.text), 1, 200) AS snippet
          FROM messages m JOIN rooms r ON r.id = m.room_id LEFT JOIN threads t ON t.room_id = m.room_id AND t.id = m.thread
          WHERE ${like} AND (? IS NULL OR m.room_id = ?) AND m.deleted IS NULL ORDER BY m.ts DESC LIMIT ?`).all(...words.map((w) => `%${w}%`), roomId ?? null, roomId ?? null, limit)
  ) as { room_id: string; room: string; id: number; thread: string; topic: string | null; author: string; kind: string | null; ts: number; files: string | null; snippet: string }[];
  const epics = (
    fts
      ? db.prepare(`SELECT t.room_id, r.title AS room, t.id, t.title, t.done FROM threads_fts JOIN threads t ON t.rowid = threads_fts.rowid JOIN rooms r ON r.id = t.room_id
          WHERE threads_fts MATCH ? AND (? IS NULL OR t.room_id = ?) ORDER BY coalesce(t.last, t.created, 0) DESC LIMIT ?`).all(match, roomId ?? null, roomId ?? null, limit)
      : db.prepare(`SELECT t.room_id, r.title AS room, t.id, t.title, t.done FROM threads t JOIN rooms r ON r.id = t.room_id
          WHERE ${words.map(() => `(t.title || ' ' || coalesce(t.doc, '')) LIKE ?`).join(" AND ")} AND (? IS NULL OR t.room_id = ?) LIMIT ?`).all(...words.map((w) => `%${w}%`), roomId ?? null, roomId ?? null, limit)
  ) as { room_id: string; room: string; id: string; title: string; done: number }[];
  return {
    query,
    source: "mirror",
    rooms_searched: rooms,
    epics: epics.map((e) => ({ room_id: e.room_id, room: e.room, epic_id: e.id, title: e.title, ...(e.done ? { done: true as const } : {}) })),
    messages: messages.map((m) => ({
      room_id: m.room_id,
      room: m.room,
      message_id: m.id,
      thread: m.topic ? `epic: ${m.topic}` : m.thread,
      thread_id: m.thread,
      from: m.kind === "agent" ? `agent (${m.author}'s agent)` : m.author,
      at: new Date(m.ts).toISOString(),
      text: m.snippet,
      ...(m.files ? { files: (JSON.parse(m.files) as { name?: string }[]).map((f) => f.name ?? "") } : {}),
    })),
    ...(messages.length || epics.length ? {} : { note: "Nothing matched every word in the local mirror (it keeps the last 90 days). Try fewer words, or the server's search." }),
  };
}
