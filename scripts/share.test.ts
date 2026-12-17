// A room app's public link (src/share.ts): who makes it, what it serves to anyone, and when it stops. D1 is a
// bun:sqlite stand-in and the Book is the actual one, as in scripts/chat-channel.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { Hono } from "hono";
import type { Ctx, Env } from "../src/index";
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
const { Book } = await import("../src/book");
const {
  FILE_SHARES_SCHEMA,
  createShare,
  findShare,
  mountPublicShares,
  revokeShare,
} = await import("../src/share");
const { chatChannelRoom, channelWrite } = await import("../src/chatChannel");

const OWNER = "ana@deco.test",
  OTHER = "bia@deco.test",
  OUTSIDER = "caio@deco.test",
  ROOM = "room0001",
  TITLE = "Sala secreta da Ana",
  ORIGIN = "https://chat.test",
  APP_HTML = "<!doctype html><h1>Retrô 2026</h1>";

function cursor(rows: Record<string, unknown>[]) {
  return {
    toArray: () => rows,
    one: () => rows[0],
    rowsWritten: 0,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}

function world({ limited = false } = {}) {
  const d1 = new Database(":memory:");
  for (const q of [
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER, dm TEXT, deleted_at INTEGER, archived_at INTEGER, archived_by TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    ...FILE_SHARES_SCHEMA,
  ])
    d1.run(q);
  d1.run(`INSERT INTO books (id, title, owner) VALUES (?, ?, ?)`, [
    ROOM,
    TITLE,
    OWNER,
  ]);
  d1.run(`INSERT INTO members (book_id, email) VALUES (?, ?), (?, ?)`, [
    ROOM,
    OWNER,
    ROOM,
    OTHER,
  ]);
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const ask = <T>(run: () => T, none: T): T => {
      try {
        return run();
      } catch (e) {
        if (/no such (table|column)/.test(String(e))) return none;
        throw e;
      }
    };
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () =>
        ask(() => d1.query(sql).get(...(args as never[])) ?? null, null),
      all: async () => ({
        results: ask(() => d1.query(sql).all(...(args as never[])), []),
      }),
      run: async () => ({
        meta: {
          changes: ask(
            () => d1.query(sql).run(...(args as never[])).changes,
            0,
          ),
        },
      }),
    };
    return st;
  };
  const r2 = new Map<string, { body: string; type: string; name: string }>();
  const books = new Map<string, InstanceType<typeof Book>>();
  const sqls = new Map<string, Database>();
  const env = {
    SESSION_SECRET: "test",
    DB: {
      prepare,
      batch: async (sts: { run(): Promise<unknown> }[]) =>
        Promise.all(sts.map((st) => st.run())),
    },
    AGENT_LIMIT: { limit: async () => ({ success: !limited }) },
    FILES: {
      get: async (key: string) => {
        const o = r2.get(key);
        return o
          ? {
              body: o.body,
              httpMetadata: { contentType: o.type },
              customMetadata: { name: o.name },
            }
          : null;
      },
    },
    BOOK: { idFromName: (id: string) => id, get: (id: string) => bookOf(id) },
  } as unknown as Env;
  function bookOf(id: string) {
    const kept = books.get(id);
    if (kept) return kept;
    const db = new Database(":memory:");
    sqls.set(id, db);
    const sql = {
      exec(query: string, ...params: (string | number | null)[]) {
        const text = query.trim();
        if (!params.length && /;\s*\S/.test(text)) {
          db.exec(text);
          return cursor([]);
        }
        const statement = db.query(text);
        if (statement.columnNames.length)
          return cursor(statement.all(...params) as Record<string, unknown>[]);
        statement.run(...params);
        return cursor([]);
      },
    };
    const ctx = {
      storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
      waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
      getWebSockets: () => [],
      getTags: () => [],
      blockConcurrencyWhile: (fn: () => unknown) => fn(),
    };
    const book = new Book(
      ctx as unknown as ConstructorParameters<typeof Book>[0],
      env as ConstructorParameters<typeof Book>[1],
    );
    books.set(id, book);
    return book;
  }
  /** The Book's own SQLite (its storage), for a test's direct writes. */
  const roomSql = (room: string) => sqls.get(room)!;
  /** A file in the room (the Book's index) and its bytes (R2). */
  const file = (
    room: string,
    id: string,
    name: string,
    type = "text/html",
    body = APP_HTML,
  ) => {
    bookOf(room);
    roomSql(room).run(
      `INSERT INTO files (id, name, type, size, author, ts) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, type, body.length, OWNER, 1],
    );
    r2.set(`${room}/${id}`, { body, type, name });
  };
  file(ROOM, "a1", "apps/retro-2026-baby.html");
  file(ROOM, "b2", "notes.md", "text/markdown", "# notas");
  file(ROOM, "c3", "relatorio.html");
  const app = new Hono<Ctx>();
  mountPublicShares(app);
  const get = (path: string, headers: Record<string, string> = {}) =>
    app.request(`${ORIGIN}${path}`, { headers }, env, {
      waitUntil: (p: Promise<unknown>) => void p.catch(() => {}),
      passThroughOnException: () => {},
      props: {},
    });
  const share = (email: string, fid: string, room = ROOM) =>
    createShare(env, email, ORIGIN, room, fid, false);
  return { d1, env, file, get, share, roomSql };
}

const tokenOf = (r: unknown) => {
  if (!r || typeof r !== "object" || !("token" in r))
    throw Error(`no link: ${JSON.stringify(r)}`);
  return String(r.token);
};

test("a member gets a link to a room app; the same one again, and their own", async () => {
  const w = world();
  const first = await w.share(OWNER, "a1");
  const token = tokenOf(first);
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(first).toEqual({ url: `${ORIGIN}/s/${token}`, token });
  expect(await w.share(OWNER, "a1")).toEqual(first);
  expect(tokenOf(await w.share(OTHER, "a1"))).not.toBe(token);
  expect(w.d1.query(`SELECT count(*) AS n FROM file_shares`).get()).toEqual({
    n: 2,
  });
});

test("no link for a non-member, a file that is not a room app, a missing or deleted file, or over the limit", async () => {
  const w = world();
  expect(await w.share(OUTSIDER, "a1")).toEqual({
    error: "forbidden",
    status: 403,
  });
  expect(await w.share(OWNER, "b2")).toMatchObject({ status: 400 });
  expect(await w.share(OWNER, "c3")).toMatchObject({ status: 400 });
  expect(await w.share(OWNER, "ff")).toMatchObject({ status: 404 });
  w.roomSql(ROOM).run(`UPDATE files SET deleted = 1 WHERE id = ?`, ["a1"]);
  // Deleted is gone for a public link, also for the room's owner.
  expect(await w.share(OWNER, "a1")).toMatchObject({ status: 404 });
  expect(await world({ limited: true }).share(OWNER, "a1")).toMatchObject({
    status: 429,
  });
});

test("anyone opens the link: the app's name only, the app in a sandbox, no session, no tools", async () => {
  const w = world();
  const token = tokenOf(await w.share(OTHER, "a1"));
  const asks: Record<string, string>[] = [
    {},
    { cookie: "session=abc; vb_lang=pt" },
  ];
  for (const headers of asks) {
    const page = await w.get(`/s/${token}`, headers);
    expect(page.status).toBe(200);
    expect(page.headers.get("set-cookie")).toBeNull();
    expect(page.headers.get("referrer-policy")).toBe("no-referrer");
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
    const html = await page.text();
    expect(html).toContain("<title>retro-2026-baby</title>");
    expect(html).toContain(
      `<meta property="og:title" content="retro-2026-baby">`,
    );
    expect(html).toContain("Compartilhado via deco.chat");
    expect(html).toContain(`${ORIGIN}/og.png`);
    expect(html).toContain(
      `<iframe id="app" src="/s/${token}/raw" sandbox="allow-scripts"`,
    );
    // Never the room, its people or its ids.
    for (const secret of [TITLE, ROOM, OWNER, OTHER, 'a1"'])
      expect(html).not.toContain(secret);
  }
  const raw = await w.get(`/s/${token}/raw`, { cookie: "session=abc" });
  expect(raw.status).toBe(200);
  expect(await raw.text()).toBe(APP_HTML);
  expect(raw.headers.get("set-cookie")).toBeNull();
  expect(raw.headers.get("x-content-type-options")).toBe("nosniff");
  expect(raw.headers.get("referrer-policy")).toBe("no-referrer");
  const csp = raw.headers.get("content-security-policy") ?? "";
  expect(csp).toStartWith("sandbox allow-scripts;");
  expect(csp).toContain("connect-src 'none'");
  expect(csp).toContain("frame-ancestors 'self'");
  expect(raw.headers.get("cache-control")).toBe("private, max-age=60");
  // English for an English browser.
  const en = await w.get(`/s/${token}`, { "accept-language": "en-US" });
  expect(await en.text()).toContain("Shared via deco.chat");
});

test("a revoked link, an unknown one, a deleted app or room, and a maker who left all answer 404", async () => {
  const w = world();
  const gone = async (token: string) => {
    const page = await w.get(`/s/${token}`);
    expect(page.status).toBe(404);
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await page.text()).toContain("Ops, nada aqui ainda");
    expect((await w.get(`/s/${token}/raw`)).status).toBe(404);
  };
  await gone("x".repeat(43));
  await gone("short");
  // Only the maker or the room's owner turns it off.
  const mine = tokenOf(await w.share(OTHER, "a1"));
  expect(await revokeShare(w.env, OUTSIDER, mine)).toMatchObject({
    status: 404,
  });
  expect(await revokeShare(w.env, OWNER, mine)).toEqual({ book: ROOM });
  await gone(mine);
  expect(await revokeShare(w.env, OTHER, mine)).toMatchObject({ status: 404 });
  // A new share after a revoke is a new link.
  const again = tokenOf(await w.share(OTHER, "a1"));
  expect(again).not.toBe(mine);
  expect(await revokeShare(w.env, OTHER, again)).toEqual({ book: ROOM });
  await gone(again);
  // The maker left the room.
  const left = tokenOf(await w.share(OTHER, "a1"));
  expect((await w.get(`/s/${left}`)).status).toBe(200);
  w.d1.run(`DELETE FROM members WHERE email = ?`, [OTHER]);
  await gone(left);
  // The app was deleted.
  const app = tokenOf(await w.share(OWNER, "a1"));
  w.roomSql(ROOM).run(`UPDATE files SET deleted = 1 WHERE id = ?`, ["a1"]);
  await gone(app);
  // The room was deleted.
  const w2 = world();
  const room = tokenOf(await w2.share(OWNER, "a1"));
  w2.d1.run(`UPDATE books SET deleted_at = 1`);
  expect((await w2.get(`/s/${room}`)).status).toBe(404);
});

test("the top bar reads your live link, never makes one; none once it is off or for a non-member", async () => {
  const w = world();
  const find = (email: string) => findShare(w.env, email, ORIGIN, ROOM, "a1");
  expect(await find(OTHER)).toBeNull();
  const link = await w.share(OTHER, "a1");
  expect(await find(OTHER)).toEqual(link as { url: string; token: string });
  expect(await find(OWNER)).toBeNull();
  expect(await find(OUTSIDER)).toBeNull();
  await revokeShare(w.env, OTHER, tokenOf(link));
  expect(await find(OTHER)).toBeNull();
});

test("the owner of a receive-only chat channel shares its apps; nobody else does", async () => {
  const w = world();
  w.d1.run(`INSERT INTO users (email, name) VALUES (?, 'Ana')`, [OWNER]);
  const channel = await chatChannelRoom(w.env, OWNER);
  w.file(channel, "d4", "apps/retro-2026-ana.html");
  // POST /api/share and DELETE /api/share/:token are not routes of the room: the channel's write guard lets them by.
  expect(channelWrite("POST", "/api/share")).toBe(false);
  expect(channelWrite("DELETE", `/api/share/${"x".repeat(43)}`)).toBe(false);
  const token = tokenOf(await w.share(OWNER, "d4", channel));
  expect(await w.share(OTHER, "d4", channel)).toMatchObject({ status: 403 });
  const page = await w.get(`/s/${token}`);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain("<title>retro-2026-ana</title>");
  expect(await (await w.get(`/s/${token}/raw`)).text()).toBe(APP_HTML);
});
