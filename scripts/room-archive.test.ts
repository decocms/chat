// "Arquivar sala" for everyone (src/rooms.ts archiveRoom, Gui, thread a84eeb49): any member archives or restores a
// room; a DM or a group stays archived per person. While archived, the room is in no list (rooms, search, Inbox,
// waits, mention mail, company rooms), the runners close its agents, and its Book refuses writes (409), pauses its
// reminders and pushes nothing; the history stays, and the search inside it still works. D1 is a bun:sqlite stand-in;
// the Book runs over an in-memory SQLite like scripts/vibe-posts-off.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { ROOM_ARCHIVED, archiveScopeOf } from "../shared/roomArchive";
import { ARCHIVED_FOR_ALL_SQL, ARCHIVED_SQL } from "../src/archived";
import { DIGEST_MENTIONS_SQL, INBOX_MENTIONS_SQL } from "../src/digestItems";
import { FOR_YOU_READ_SQL } from "../src/forYou";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import type { Env } from "../src/index";
import { entityColumns } from "./agentEntityFixture";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  env: {},
}));
const { archiveRoom, NEEDS_YOU_SQL, searchRooms, threadWaitsFor, waitsFor } =
  await import("../src/rooms");
const { orgRooms } = await import("../src/orgRooms");
const { Book } = await import("../src/book");

const ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb",
  PRIVATE = "cccccccccccc",
  GROUP = "dddddddddddd",
  DM = "dm0123456789abcdef0123";
const ANA = "ana@deco.cx",
  BIA = "bia@deco.cx",
  CAIO = "caio@deco.cx",
  ZE = "ze@example.com";

function d1(sqlite: Database) {
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  return {
    prepare,
    batch: async (sts: { run(): Promise<unknown> }[]) => {
      const out = [];
      for (const s of sts) out.push(await s.run());
      return out;
    },
  } as unknown as D1Database;
}

/** ROOM is open to deco.cx (Ana and Bia are members, Caio is not); OTHER is Ana's live room; PRIVATE is a room of Bia
 *  and Zé, open to nobody; GROUP and DM are conversations. Each room has a wait, a thread and a held mention for Ana. */
function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    ORG_DOMAINS_SCHEMA,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, org_seen_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, icon INTEGER, owner TEXT, dm TEXT,
       grp INTEGER, updated_at INTEGER, org TEXT, org_by TEXT, org_at INTEGER, deleted_at INTEGER, archived_at INTEGER,
       archived_by TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, opened_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER,
       about TEXT, via TEXT, last_id INTEGER)`,
    `CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER)`,
    `CREATE TABLE for_you (book_id TEXT, thread TEXT, email TEXT, done INTEGER, ts INTEGER, last_author TEXT)`,
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT,
       listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  sqlite.run(
    `INSERT INTO users (email, name) VALUES (?, 'Ana Souza'), (?, 'Bia Lima'), (?, 'Caio'), (?, 'Zé')`,
    [ANA, BIA, CAIO, ZE],
  );
  const room = (id: string, title: string, extra = "") =>
    sqlite.run(
      `INSERT INTO books (id, title, summary, owner, updated_at${extra ? `, ${extra.split("=")[0]}` : ""}) VALUES (?, ?, '', ?, 1${extra ? `, ?` : ""})`,
      extra ? [id, title, ANA, extra.split("=")[1]!] : [id, title, ANA],
    );
  room(ROOM, "Produto", "org=deco.cx");
  room(OTHER, "Outra");
  room(PRIVATE, "Privada");
  room(GROUP, "Ana, Bia", "grp=1");
  room(DM, "", "dm=x");
  for (const [id, email] of [
    [ROOM, ANA],
    [ROOM, BIA],
    [OTHER, ANA],
    [PRIVATE, BIA],
    [PRIVATE, ZE],
    [GROUP, ANA],
    [GROUP, BIA],
    [DM, ANA],
    [DM, BIA],
  ] as const) {
    sqlite.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [
      id,
      email,
    ]);
    sqlite.run(
      `INSERT INTO waits (book_id, ref, email, thread, author, text, ts) VALUES (?, 'u1', ?, 't1', 'x', 'oi', 1), (?, 'eT', ?, 'eT', 'x', 'thread', 1)`,
      [id, email, id, email],
    );
    sqlite.run(
      `INSERT INTO digest_items VALUES (?, ?, 1, 'main', 'x', 'oi @ana', 1)`,
      [email, id],
    );
    sqlite.run(`INSERT INTO for_you VALUES (?, 't1', ?, 0, 1, 'x')`, [
      id,
      email,
    ]);
  }
  const db = d1(sqlite);
  const told: unknown[][] = [];
  const searched: string[] = [];
  const BOOK = {
    idFromName: (n: string) => n,
    get: (n: string) => ({
      roomArchived: async (...a: unknown[]) => void told.push([n, ...a]),
      searchNamed: async (id: string) => {
        searched.push(id);
        return { messages: [], epics: [] };
      },
    }),
  };
  const e = { DB: db, BOOK } as unknown as Env;
  const book = (id: string) =>
    sqlite
      .query(`SELECT archived_at, archived_by FROM books WHERE id = ?`)
      .get(id) as { archived_at: number | null; archived_by: string | null };
  const ids = (rows: { book_id?: string; id?: string }[]) =>
    [...new Set(rows.map((r) => r.book_id ?? r.id))].sort();
  return { sqlite, db, e, told, searched, book, ids };
}

test("any member archives a room for everyone, once; a restore clears it; the Book is told each time", async () => {
  const w = world();
  // Bia is a member, not the owner.
  const r = await archiveRoom(w.e, ROOM, BIA, true);
  expect(r).toEqual({ ok: true, changed: true });
  const row = w.book(ROOM);
  expect(row.archived_at).toBeNumber();
  expect(row.archived_by).toBe(BIA);
  expect(w.told).toEqual([[ROOM, ROOM, { at: row.archived_at, by: BIA }, BIA]]);
  // A second archive (another member first, a second click): nothing changes, nobody is told again.
  expect(await archiveRoom(w.e, ROOM, ANA, true)).toEqual({
    ok: true,
    changed: false,
  });
  expect(w.book(ROOM).archived_by).toBe(BIA);
  expect(w.told).toHaveLength(1);
  // Ana restores it.
  expect(await archiveRoom(w.e, ROOM, ANA, false)).toEqual({
    ok: true,
    changed: true,
  });
  expect(w.book(ROOM)).toEqual({ archived_at: null, archived_by: null });
  expect(w.told[1]).toEqual([ROOM, ROOM, null, ANA]);
  expect(await archiveRoom(w.e, ROOM, ANA, false)).toEqual({
    ok: true,
    changed: false,
  });
  // Nobody's personal archive moved.
  expect(
    w.sqlite
      .query(`SELECT count(*) AS n FROM members WHERE archived_at IS NOT NULL`)
      .get(),
  ).toEqual({ n: 0 });
});

test("a DM and a group stay personal (400), an unknown or deleted room is 404, and nothing is written", async () => {
  const w = world();
  expect(await archiveRoom(w.e, DM, ANA, true)).toMatchObject({ status: 400 });
  expect(await archiveRoom(w.e, GROUP, ANA, true)).toMatchObject({
    status: 400,
  });
  expect(await archiveRoom(w.e, "zzzzzzzzzzzz", ANA, true)).toMatchObject({
    status: 404,
  });
  w.sqlite.run(`UPDATE books SET deleted_at = 1 WHERE id = ?`, [OTHER]);
  expect(await archiveRoom(w.e, OTHER, ANA, true)).toMatchObject({
    status: 404,
  });
  for (const id of [DM, GROUP, OTHER])
    expect(w.book(id).archived_at).toBeNull();
  expect(w.told).toEqual([]);
  // The menu's choice: a room archives for everyone, a conversation only for you.
  expect(archiveScopeOf({ id: ROOM })).toBe("room");
  expect(archiveScopeOf({ id: GROUP, group: 1 })).toBe("me");
  expect(archiveScopeOf({ id: DM, dm: true })).toBe("me");
  expect(archiveScopeOf({ id: "si0123456789abcdef0123" })).toBe("me");
});

test("an archived room leaves the Inbox, waits, threads, mention mail and the company list; a restore brings them back", async () => {
  const w = world();
  const all = async () => ({
    waits: w.ids(await waitsFor(w.db, ANA)),
    threads: w.ids(await threadWaitsFor(w.db, ANA)),
    needs: w.ids(w.sqlite.query(NEEDS_YOU_SQL).all(ANA) as never),
    forYou: w.ids(w.sqlite.query(FOR_YOU_READ_SQL).all(ANA, 0, 50) as never),
    inboxMentions: w.ids(w.sqlite.query(INBOX_MENTIONS_SQL).all(ANA) as never),
    digest: w.ids(w.sqlite.query(DIGEST_MENTIONS_SQL).all(ANA) as never),
  });
  const before = await all();
  for (const list of Object.values(before)) expect(list).toContain(ROOM);
  // Caio (deco.cx, not a member) sees the company room in "Da sua empresa".
  expect((await orgRooms(w.db, CAIO, 10)).rooms.map((r) => r.id)).toEqual([
    ROOM,
  ]);
  await archiveRoom(w.e, ROOM, BIA, true);
  const during = await all();
  for (const [name, list] of Object.entries(during)) {
    expect([name, list.includes(ROOM)]).toEqual([name, false]);
    // The other rooms stay.
    expect([name, list.includes(OTHER)]).toEqual([name, true]);
  }
  expect((await orgRooms(w.db, CAIO, 10)).rooms).toEqual([]);
  await archiveRoom(w.e, ROOM, ANA, false);
  expect(await all()).toEqual(before);
  expect((await orgRooms(w.db, CAIO, 10)).rooms.map((r) => r.id)).toEqual([
    ROOM,
  ]);
});

test("search: an archived room is not searched across rooms (⌘K, /api/search, the agents' tool), but still inside it", async () => {
  const w = world();
  await searchRooms(w.e, ANA, "boleto");
  expect(w.searched.sort()).toEqual([DM, GROUP, OTHER, ROOM].sort());
  await archiveRoom(w.e, ROOM, ANA, true);
  w.searched.length = 0;
  const out = await searchRooms(w.e, ANA, "boleto");
  expect(w.searched).not.toContain(ROOM);
  expect(out.rooms).toBe(3);
  // The search names the room (room_id, the room's own search): it runs there.
  w.searched.length = 0;
  expect((await searchRooms(w.e, ANA, "boleto", ROOM)).rooms).toBe(1);
  expect(w.searched).toEqual([ROOM]);
});

test("/api/archived: the company room for the whole domain, the other rooms for their members, the personal archive apart", async () => {
  const w = world();
  // Before: Ana archived OTHER for herself (the old, personal archive).
  w.sqlite.run(
    `UPDATE members SET archived_at = 5 WHERE book_id = ? AND email = ?`,
    [OTHER, ANA],
  );
  await archiveRoom(w.e, ROOM, BIA, true);
  await archiveRoom(w.e, PRIVATE, BIA, true);
  const forAll = (email: string, domain: string | null) =>
    w.sqlite.query(ARCHIVED_FOR_ALL_SQL).all(email, domain) as {
      id: string;
      member: number;
      org: string | null;
      archived_by: string;
      archived_by_name: string;
    }[];
  // Caio is not a member of the company room: he sees it, as a non-member.
  expect(forAll(CAIO, "deco.cx").map((r) => [r.id, r.member, r.org])).toEqual([
    [ROOM, 0, "deco.cx"],
  ]);
  // Ana: the company room (member); not Bia's private room.
  expect(forAll(ANA, "deco.cx").map((r) => [r.id, r.member])).toEqual([
    [ROOM, 1],
  ]);
  // Zé (a free email, no domain): only the private room he is in, with who archived it.
  expect(
    forAll(ZE, null).map((r) => [r.id, r.member, r.archived_by_name]),
  ).toEqual([[PRIVATE, 1, "Bia Lima"]]);
  // Ana's personal archive keeps OTHER ("só para você"); a room archived for everyone is not repeated there.
  w.sqlite.run(
    `UPDATE members SET archived_at = 6 WHERE book_id = ? AND email = ?`,
    [ROOM, ANA],
  );
  expect(
    (w.sqlite.query(ARCHIVED_SQL).all(ANA, "Você") as { id: string }[]).map(
      (r) => r.id,
    ),
  ).toEqual([OTHER]);
});

// The Book over in-memory SQLite: its copy of the archive gates every write path and its reminders.
function bookFixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  db.exec(`CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, dm TEXT,
      epics TEXT, archived_at INTEGER, archived_by TEXT);
    CREATE TABLE members (book_id TEXT, email TEXT);
    CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, uid TEXT, avatar INTEGER);
    INSERT INTO books (id, title, owner) VALUES ('${ROOM}', 'Produto', '${ANA}');
    INSERT INTO members VALUES ('${ROOM}', '${ANA}'), ('${ROOM}', '${BIA}');
    INSERT INTO users (email, name, handle) VALUES ('${ANA}', 'Ana Souza', 'ana'), ('${BIA}', 'Bia Lima', 'bia');`);
  const rows = (query: string, params: unknown[]) => {
    try {
      return db.query(query).all(...(params as never[]));
    } catch (e) {
      // A table this test does not make (agents, waits…) reads as empty.
      if (/no such table|no such column/.test(String(e))) return [];
      throw e;
    }
  };
  const prepare = (query: string) => {
    const bound = (...params: unknown[]) => ({
      run: async () => {
        try {
          return {
            meta: {
              changes: db.query(query).run(...(params as never[])).changes,
            },
          };
        } catch {
          return { meta: { changes: 0 } };
        }
      },
      first: async () => rows(query, params)[0] ?? null,
      all: async () => ({ results: rows(query, params) }),
    });
    return { bind: bound, ...bound() };
  };
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return {
          toArray: () => [],
          one: () => ({}),
          rowsWritten: 0,
          [Symbol.iterator]: () => [][Symbol.iterator](),
        };
      }
      const statement = room.query(text);
      let written = 0;
      const out = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : ((written = statement.run(...params).changes), []);
      return {
        toArray: () => out,
        one: () => out[0],
        rowsWritten: written,
        [Symbol.iterator]: () => out[Symbol.iterator](),
      };
    },
  };
  const sent: string[] = [];
  const socket = {
    readyState: 1,
    send: (s: string) => void sent.push(s),
    close: () => {},
  };
  const pending: Promise<unknown>[] = [];
  const pushes: unknown[] = [];
  const ctx = {
    storage: {
      sql,
      getAlarm: async () => null,
      setAlarm: async () => {},
      deleteAlarm: async () => {},
    },
    waitUntil: (p: unknown) =>
      void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [socket],
    getTags: () => [ANA],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = {
    DB: { prepare, batch: async () => [] },
    PEOPLE: {
      idFromName: (email: string) => email,
      get: () => ({
        fetch: async (_url: string, init?: { body?: string }) => (
          pushes.push(init?.body),
          new Response("ok")
        ),
      }),
    },
    DOC_ROOMS: {
      idFromName: () => "doc",
      get: () => ({ setText: async () => {}, kickAll: async () => {} }),
    },
  } as unknown as ConstructorParameters<typeof Book>[1];
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env,
  );
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  const lines = () =>
    room.query(`SELECT author, text, tag FROM messages ORDER BY id`).all() as {
      author: string;
      text: string;
      tag: string | null;
    }[];
  const reminder = (id: string, nextAt: number) =>
    room
      .query(
        `INSERT INTO reminders (id, name, thread, text, cron, tz, owner, next_at, enabled) VALUES (?, ?, 'main', 'Post the daily numbers.', '0 8 * * *', 'America/Sao_Paulo', ?, ?, 1)`,
      )
      .run(id, id, ANA, nextAt);
  const nextAt = (id: string) =>
    (
      room.query(`SELECT next_at FROM reminders WHERE id = ?`).get(id) as {
        next_at: number | null;
      }
    ).next_at;
  return { book, db, lines, sent, settle, reminder, nextAt, pushes };
}

test("the archived Book: one line says who, every write is refused, its own lines and reads still work", async () => {
  const f = bookFixture();
  f.book.addMessage("main", ANA, "antes de arquivar");
  await f.book.roomArchived(ROOM, { at: 10, by: BIA }, BIA);
  // The line, also while @vibe's other posts are off; quiet.
  expect(f.lines().at(-1)).toEqual({
    author: "ai",
    text: "Bia arquivou a sala.",
    tag: "presence",
  });
  // The open tabs get the banner.
  expect(
    f.sent.some((s) => s.includes('"meta"') && s.includes(`"by":"${BIA}"`)),
  ).toBe(true);
  expect(f.book.archived).toEqual({ at: 10, by: BIA });
  // A person's message, an agent's post, a webhook's thread and a room command: refused with the same reason.
  expect(() => f.book.addMessage("main", ANA, "ainda aqui?")).toThrow(
    ROOM_ARCHIVED,
  );
  expect(await f.book.agentPost(ROOM, ANA, "post do agent")).toEqual({
    ok: false,
    error: ROOM_ARCHIVED,
  });
  expect(
    await f.book.hookThread(ROOM, "hook@webhook.invalid", {
      title: "Deploy",
      text: "ok",
      agentName: "ci",
      agentId: "a_x",
      notify: "silent",
      wake: false,
    }),
  ).toEqual({ ok: false, error: ROOM_ARCHIVED });
  for (const command of [
    { t: "msg", thread: "main", text: "oi" },
    { t: "react", id: 1, emoji: "👍" },
    { t: "epic", title: "Nova thread" },
  ])
    expect(await f.book.httpCommand(ROOM, ANA, command as never)).toEqual({
      ok: false,
      error: ROOM_ARCHIVED,
    });
  // A read is not a write.
  expect(
    (
      await f.book.httpCommand(ROOM, ANA, {
        t: "older",
        thread: "main",
      } as never)
    ).ok,
  ).toBe(true);
  // An agent's tools that change the room (src/agent.ts refuses them first, by ARCHIVED_REFUSED_TOOLS): the Book
  // refuses them too.
  await expect(f.book.renameRoom(ROOM, "Outro nome")).rejects.toThrow(
    ROOM_ARCHIVED,
  );
  await expect(
    f.book.agentEdit(ROOM, ANA, "update_doc", { text: "# doc novo" }),
  ).rejects.toThrow(ROOM_ARCHIVED);
  expect(() => f.book.agentReact(ROOM, ANA, 1, "👍")).toThrow(ROOM_ARCHIVED);
  expect(
    await f.book.httpCommand(ROOM, ANA, { t: "ask.dismiss", id: 1 } as never),
  ).toEqual({
    ok: false,
    error: ROOM_ARCHIVED,
  });
  // The call still works: its "iniciou uma call" line and the people's transcript go in (quiet), so a call that was
  // on when the room was archived does not break /live.
  f.book.addMessage("main", ANA, "📞 iniciou uma call.", {
    tag: "call",
    quiet: true,
  });
  f.book.addMessage("main", BIA, "falando na call", {
    kind: "transcript",
    quiet: true,
  });
  expect(f.lines().at(-1)?.text).toBe("falando na call");
  // A second archive of the same room (another member first): no second line.
  await f.book.roomArchived(ROOM, { at: 10, by: BIA }, BIA);
  expect(f.lines().filter((m) => m.author === "ai")).toHaveLength(1);
  // Restore: one line, and writing works again.
  await f.book.roomArchived(ROOM, null, ANA);
  expect(f.lines().at(-1)?.text).toBe("Ana restaurou a sala.");
  expect(f.book.archived).toBeNull();
  f.book.addMessage("main", ANA, "voltei");
  expect(f.lines().at(-1)?.text).toBe("voltei");
});

test("the archived Book pushes nothing, and its reminders wait; a restore skips the runs they missed", async () => {
  const f = bookFixture();
  const due = Date.now() - 60_000;
  f.reminder("daily", due);
  await f.book.roomArchived(ROOM, { at: 10, by: ANA }, ANA);
  const said = f.lines().length;
  await f.book.fireReminders();
  expect(f.lines()).toHaveLength(said);
  expect(f.nextAt("daily")).toBe(due);
  f.pushes.length = 0;
  await f.book.notify([BIA], "Produto", "oi", 1, "main");
  await f.settle();
  // No alert poke (the chime and the native notification) reaches anyone.
  expect(f.pushes.filter((p) => String(p).includes('"alert"'))).toEqual([]);
  await f.book.roomArchived(ROOM, null, ANA);
  // Within REMINDER_LATE_MS it would have posted: the restore moved it to its next run first.
  expect(f.nextAt("daily")!).toBeGreaterThan(Date.now());
  await f.book.fireReminders();
  expect(f.lines().filter((m) => m.tag === "reminder")).toEqual([]);
});

test("the room's open reads D1 again: a missed roomArchived heals there, and the banner shows", async () => {
  const f = bookFixture();
  f.db.run(`UPDATE books SET archived_at = 20, archived_by = ? WHERE id = ?`, [
    BIA,
    ROOM,
  ]);
  const { state } = await f.book.roomSnapshot(ANA, ROOM, new URLSearchParams());
  expect(state.book.archived).toEqual({ at: 20, by: BIA });
  expect(f.book.archived).toEqual({ at: 20, by: BIA });
  expect(() => f.book.addMessage("main", ANA, "oi")).toThrow(ROOM_ARCHIVED);
  f.db.run(
    `UPDATE books SET archived_at = NULL, archived_by = NULL WHERE id = ?`,
    [ROOM],
  );
  const back = (await f.book.roomSnapshot(ANA, ROOM, new URLSearchParams()))
    .state;
  expect(back.book.archived).toBeUndefined();
  expect(f.book.archived).toBeNull();
});

test("an agent's tools that change a room are refused there while it is archived; reads are not", async () => {
  const { ARCHIVED_REFUSED_TOOLS, TOOLS } = await import("../src/agent");
  const names = new Set(TOOLS.map((tool) => tool.name));
  for (const name of ARCHIVED_REFUSED_TOOLS) expect(names.has(name)).toBe(true);
  for (const name of [
    "post",
    "update_doc",
    "rename_room",
    "add_task",
    "update_thread",
    "delete_message",
    "edit_message",
    "react",
    "pin",
    "fire_card",
    "log_decision",
    "permission_close",
  ])
    expect(ARCHIVED_REFUSED_TOOLS.has(name)).toBe(true);
  for (const name of ["read_room", "search", "inbox", "open_file", "open_doc"])
    expect(ARCHIVED_REFUSED_TOOLS.has(name)).toBe(false);
  // The check is in room(), which every one of those tools calls before it writes.
  const source = await Bun.file(
    new URL("../src/agent.ts", import.meta.url),
  ).text();
  const room = source.slice(
    source.indexOf("  const room = async () => {"),
    source.indexOf("  const unread = (only"),
  );
  expect(room).toContain("ARCHIVED_REFUSED_TOOLS.has(name)");
  expect(room).toContain("throw new Error(ROOM_ARCHIVED)");
});
