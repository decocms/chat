// "Apagar sala" (src/rooms.ts deleteRoom): only the owner deletes a room, and only a real room (a DM or a group is
// archived per person). One D1 batch takes away everyone's way in (members, invites, access requests, waits, held
// mentions, upload links), removes the agents' seats and revokes the webhooks; the books row stays as a tombstone with
// the member list. A deleted room takes nobody in again (joinRoom, requestAccess, the company list, the room link), and
// its Book stops: sockets closed with 4003, no alarm, no message. D1 is a bun:sqlite stand-in; the Book runs over an
// in-memory SQLite like scripts/refs-do.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import type { Env } from "../src/index";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import { HANDLES_OWNER_INDEX, HANDLES_TABLE } from "../src/handles";
import { channelBotEmail } from "../shared/channelBot";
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
const { deleteRoom, joinRoom } = await import("../src/rooms");
const { orgRooms, openToMe, requestAccess } = await import("../src/orgRooms");
const { roomAccess } = await import("../src/access");
const { Book } = await import("../src/book");

const ROOM = "aaaaaaaaaaaa",
  OTHER = "bbbbbbbbbbbb",
  GROUP = "cccccccccccc",
  DM = "dm0123456789abcdef0123";
const OWNER = "ana@deco.cx",
  BIA = "bia@deco.cx",
  CAIO = "caio@deco.cx",
  DAVI = "davi@deco.cx";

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
  // D1's batch is one transaction, in order.
  const batch = async (
    sts: { run(): Promise<{ meta: { changes: number } }> }[],
  ) => {
    sqlite.run("BEGIN");
    try {
      const out = [];
      for (const s of sts) out.push(await s.run());
      sqlite.run("COMMIT");
      return out;
    } catch (e) {
      sqlite.run("ROLLBACK");
      throw e;
    }
  };
  return { prepare, batch } as unknown as D1Database;
}

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    ORG_DOMAINS_SCHEMA,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, org_seen_at INTEGER)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, icon INTEGER, owner TEXT, dm TEXT, grp INTEGER, updated_at INTEGER,
       org TEXT, org_by TEXT, org_at INTEGER, in_call TEXT, guide TEXT, deleted_at INTEGER, deleted_by TEXT, deleted_members TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE invites (book_id TEXT, email TEXT, inviter TEXT, created_at INTEGER, declined_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE access_requests (book_id TEXT, email TEXT, ts INTEGER, denied INTEGER DEFAULT 0, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, ts INTEGER)`,
    `CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER)`,
    `CREATE TABLE for_you (book_id TEXT, thread TEXT, email TEXT)`,
    `CREATE TABLE thread_dismissals (book_id TEXT, thread TEXT, email TEXT)`,
    `CREATE TABLE upload_links (token TEXT PRIMARY KEY, email TEXT, book_id TEXT)`,
    `CREATE TABLE room_agents (id TEXT PRIMARY KEY, email TEXT, book_id TEXT, kind TEXT, removed_at INTEGER)`,
    HANDLES_TABLE,
    HANDLES_OWNER_INDEX,
    `CREATE TABLE thread_hooks (id TEXT PRIMARY KEY, book_id TEXT, revoked_at INTEGER)`,
  ])
    sqlite.run(q);
  sqlite.run(
    `INSERT INTO users (email, name) VALUES (?, 'Ana'), (?, 'Bia'), (?, 'Caio'), (?, 'Davi')`,
    [OWNER, BIA, CAIO, DAVI],
  );
  // The room is open to deco.cx, in a call, with an invite out, a request, a wait, a held mention, an upload link, an
  // agent, a channel bot and a webhook. OTHER has the same kind of rows and must keep them.
  sqlite.run(
    `INSERT INTO books (id, title, owner, updated_at, org, org_by, org_at, in_call) VALUES (?, 'Produto', ?, 1, 'deco.cx', ?, 1, '["ana@deco.cx"]')`,
    [ROOM, OWNER, OWNER],
  );
  sqlite.run(
    `INSERT INTO books (id, title, owner, updated_at) VALUES (?, 'Outra', ?, 1)`,
    [OTHER, OWNER],
  );
  sqlite.run(
    `INSERT INTO books (id, title, owner, grp, updated_at) VALUES (?, 'Ana, Bia', ?, 1, 1)`,
    [GROUP, OWNER],
  );
  sqlite.run(
    `INSERT INTO books (id, title, owner, dm, updated_at) VALUES (?, '', ?, 'x', 1)`,
    [DM, OWNER],
  );
  for (const id of [ROOM, OTHER, GROUP, DM])
    for (const e of [OWNER, BIA])
      sqlite.run(`INSERT INTO members VALUES (?, ?)`, [id, e]);
  for (const id of [ROOM, OTHER]) {
    sqlite.run(
      `INSERT INTO invites (book_id, email, inviter) VALUES (?, ?, ?)`,
      [id, CAIO, OWNER],
    );
    sqlite.run(
      `INSERT INTO access_requests (book_id, email, ts) VALUES (?, ?, 1)`,
      [id, DAVI],
    );
    sqlite.run(`INSERT INTO waits VALUES (?, 'm1', ?, 1)`, [id, BIA]);
    sqlite.run(`INSERT INTO digest_items VALUES (?, ?, 1)`, [BIA, id]);
    sqlite.run(`INSERT INTO for_you VALUES (?, 't1', ?)`, [id, BIA]);
    sqlite.run(`INSERT INTO upload_links VALUES (?, ?, ?)`, [
      `tok-${id}`,
      BIA,
      id,
    ]);
    sqlite.run(
      `INSERT INTO room_agents (id, email, book_id) VALUES (?, ?, ?), (?, 'bot:x', ?)`,
      [`ra-${id}`, BIA, id, `bot-${id}`, id],
    );
    sqlite.run(`INSERT INTO thread_hooks (id, book_id) VALUES (?, ?)`, [
      `h-${id}`,
      id,
    ]);
  }
  const db = d1(sqlite);
  const calls: string[] = [];
  const BOOK = {
    idFromName: (n: string) => n,
    get: (n: string) => ({
      fetch: async (url: string) => (
        calls.push(`${n} ${new URL(url).pathname}`),
        new Response("ok")
      ),
    }),
  };
  const e = { DB: db, BOOK } as unknown as Env;
  const count = (table: string, id: string) =>
    (
      sqlite
        .query(`SELECT count(*) AS n FROM ${table} WHERE book_id = ?`)
        .get(id) as { n: number }
    ).n;
  const live = (table: string, col: string, id: string) =>
    (
      sqlite
        .query(
          `SELECT count(*) AS n FROM ${table} WHERE book_id = ? AND ${col} IS NULL`,
        )
        .get(id) as { n: number }
    ).n;
  const book = (id: string) =>
    sqlite.query(`SELECT * FROM books WHERE id = ?`).get(id) as Record<
      string,
      unknown
    >;
  return { sqlite, db, e, calls, count, live, book };
}

test("the owner deletes a room for everyone: every way in goes in one batch, the row stays as a tombstone", async () => {
  const w = world();
  const r = await deleteRoom(w.e, ROOM, OWNER);
  expect(r).toEqual({
    ok: true,
    people: expect.arrayContaining([OWNER, BIA, CAIO]),
  });
  if (!("ok" in r)) throw new Error("refused");
  expect(r.people).toHaveLength(3);
  for (const table of [
    "members",
    "invites",
    "access_requests",
    "waits",
    "digest_items",
    "for_you",
    "upload_links",
  ])
    expect([table, w.count(table, ROOM)]).toEqual([table, 0]);
  expect(w.live("room_agents", "removed_at", ROOM)).toBe(0);
  expect(w.live("thread_hooks", "revoked_at", ROOM)).toBe(0);
  const row = w.book(ROOM);
  expect(row.deleted_at).toBeNumber();
  expect(row.deleted_by).toBe(OWNER);
  expect(JSON.parse(row.deleted_members as string).sort()).toEqual([
    OWNER,
    BIA,
  ]);
  expect([row.org, row.org_by, row.org_at, row.in_call]).toEqual([
    null,
    null,
    null,
    null,
  ]);
  // The Book is told once.
  expect(w.calls).toEqual([`${ROOM} /deleted`]);
  // Another room of the same owner keeps everything.
  for (const table of [
    "invites",
    "access_requests",
    "waits",
    "digest_items",
    "for_you",
    "upload_links",
  ])
    expect([table, w.count(table, OTHER)]).toEqual([table, 1]);
  expect(w.count("members", OTHER)).toBe(2);
  expect(w.live("room_agents", "removed_at", OTHER)).toBe(2);
  expect(w.live("thread_hooks", "revoked_at", OTHER)).toBe(1);
  expect(w.book(OTHER).deleted_at).toBeNull();
  // A second delete finds no room: 404, nothing written, the Book not told again.
  expect(await deleteRoom(w.e, ROOM, OWNER)).toMatchObject({ status: 404 });
  expect(w.calls).toHaveLength(1);
  expect(await deleteRoom(w.e, "zzzzzzzzzzzz", OWNER)).toMatchObject({
    status: 404,
  });
});

test("a channel bot whose last live seat was in the deleted room frees its @handle; one still seated elsewhere keeps it", async () => {
  const w = world();
  const ONLY = channelBotEmail("0123456789abcdef"),
    BOTH = channelBotEmail("fedcba9876543210");
  w.sqlite.run(
    `INSERT INTO room_agents (id, email, book_id, kind) VALUES ('s1', ?1, ?3, 'channel'), ('s2', ?2, ?3, 'channel'), ('s3', ?2, ?4, 'channel')`,
    [ONLY, BOTH, ROOM, OTHER],
  );
  w.sqlite.run(
    `INSERT INTO handles (key, handle, kind, owner, created_at) VALUES ('slack', 'slack', 'bot', ?, 0), ('ci', 'ci', 'bot', ?, 0), ('bia', 'bia', 'person', ?, 0)`,
    [ONLY, BOTH, BIA],
  );
  expect(await deleteRoom(w.e, ROOM, OWNER)).toMatchObject({ ok: true });
  expect(w.sqlite.query(`SELECT key FROM handles ORDER BY key`).all()).toEqual([
    { key: "bia" },
    { key: "ci" },
  ]);
});

test("only the owner, only a room: a member gets 403, a DM and a group 400, and nothing changes", async () => {
  const w = world();
  expect(await deleteRoom(w.e, ROOM, BIA)).toMatchObject({ status: 403 });
  expect(await deleteRoom(w.e, DM, OWNER)).toMatchObject({ status: 400 });
  expect(await deleteRoom(w.e, GROUP, OWNER)).toMatchObject({ status: 400 });
  for (const id of [ROOM, DM, GROUP]) {
    expect(w.book(id).deleted_at).toBeNull();
    expect(w.count("members", id)).toBe(2);
  }
  expect(w.live("room_agents", "removed_at", ROOM)).toBe(2);
  expect(w.calls).toEqual([]);
});

test("a deleted room takes nobody in again: join, ask, the company list and the room link", async () => {
  const w = world();
  // Before the delete, the room is open to deco.cx: Caio sees it and would join at once.
  expect((await orgRooms(w.db, CAIO, 10)).rooms.map((r) => r.id)).toEqual([
    ROOM,
  ]);
  expect(await openToMe(w.db, ROOM, CAIO)).toBe(true);
  expect((await roomAccess(w.db, ROOM, CAIO)).state).toBe("invited");
  await deleteRoom(w.e, ROOM, OWNER);
  // An invite accepted late, or an approved request, adds no member.
  await joinRoom(w.e, ROOM, CAIO);
  expect(w.count("members", ROOM)).toBe(0);
  // joinRoom still works for a live room.
  await joinRoom(w.e, OTHER, CAIO);
  expect(w.count("members", OTHER)).toBe(3);
  // Asking to join: no such room (no request row, nobody told).
  const told: string[] = [];
  const ports = {
    db: w.db,
    isMember: async () => false,
    join: async () => void told.push("join"),
    allowAsk: async () => true,
    told: async (id: string) => void told.push(id),
    track: () => {},
  };
  expect(await requestAccess(ports, ROOM, DAVI)).toBe("not_found");
  expect(w.count("access_requests", ROOM)).toBe(0);
  expect(told).toEqual([]);
  // Nobody of the company sees it, even if its org came back.
  w.sqlite.run(`UPDATE books SET org = 'deco.cx' WHERE id = ?`, [ROOM]);
  expect((await orgRooms(w.db, CAIO, 10)).rooms).toEqual([]);
  expect(await openToMe(w.db, ROOM, CAIO)).toBe(false);
  // The room link shows nothing: no title, no "ask to join".
  expect(await roomAccess(w.db, ROOM, CAIO)).toEqual({
    state: "missing",
    title: null,
    email: CAIO,
  });
  expect((await roomAccess(w.db, ROOM, null)).state).toBe("missing");
});

// The Book over in-memory SQLite (as scripts/refs-do.test.ts): `/deleted` closes the sockets, ends the call, stops
// the alarm and every later write.
function bookFixture() {
  const room = new Database(":memory:");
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
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : (statement.run(...params), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: 0,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const closed: [number, string][] = [];
  const socket = {
    readyState: 1,
    close: (code: number, why: string) => void closed.push([code, why]),
    send: () => {},
  };
  let alarm: number | null = 5;
  const kicked: string[] = [];
  const ctx = {
    storage: {
      sql,
      getAlarm: async () => alarm,
      setAlarm: async (at: number) => void (alarm = at),
      deleteAlarm: async () => void (alarm = null),
    },
    waitUntil: () => {},
    getWebSockets: () => [socket],
    getTags: () => [BIA],
    acceptWebSocket: () => {},
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = {
    DB: d1(new Database(":memory:")),
    DOC_ROOMS: {
      idFromName: (n: string) => n,
      get: (n: string) => ({ kickAll: async () => void kicked.push(n) }),
    },
  } as unknown as ConstructorParameters<typeof Book>[1];
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env,
  );
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  return { book, closed, kicked, alarm: () => alarm };
}

test("the Book of a deleted room closes its sockets, stops its alarm and takes no message or socket", async () => {
  const f = bookFixture();
  const res = await f.book.fetch(
    new Request("https://book/deleted", { method: "POST" }),
  );
  expect(res.status).toBe(200);
  expect(f.closed).toEqual([[4003, "removed"]]);
  expect(f.kicked).toEqual([ROOM]);
  expect(f.alarm()).toBeNull();
  await f.book.wakeAt(Date.now() + 1000);
  expect(f.alarm()).toBeNull();
  expect(() => f.book.addMessage("main", BIA, "ainda aqui?")).toThrow(
    "room deleted",
  );
  for (const path of ["/members-changed", "/file", `/?book=${ROOM}`])
    expect(
      (
        await f.book.fetch(
          new Request(`https://book${path}`, {
            method: "POST",
            headers: { "x-email": BIA },
          }),
        )
      ).status,
    ).toBe(410);
});
