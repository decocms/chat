// Channel bots (src/channelBot.ts): install, list and uninstall over in-memory SQLite standing in for D1, and a Map
// standing in for OAUTH_KV. The seat is a real room_agents row, made by the same createRoomAgent as any agent's.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { Hono } from "hono";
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
const { botOps, botKey, botPostRoute, checkBotUrl, getBot } =
  await import("../src/channelBot");
const { botsApi } = await import("../src/api");
const { channelBotEmail, channelBotId, CHANNEL_KIND } =
  await import("../shared/channelBot");
const { ROOM_AGENTS_TABLE, ROOM_AGENTS_INDEXES, AGENT_NAMES_SCHEMA } =
  await import("../src/roomAgents");
const person = "member@example.test",
  room = "abcdef",
  other = "fedcba";

function fixture() {
  const d1 = new Database(":memory:");
  d1.exec(
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, created_at INTEGER, kind TEXT, machine_id TEXT, folder TEXT, managed INTEGER, role TEXT, conn_id TEXT, prev_conn_id TEXT, claude_session_id TEXT, epoch INTEGER, state TEXT, started_at INTEGER, nonce TEXT, cli_version TEXT, launch_epoch INTEGER, ended_at INTEGER, end_reason TEXT, end_error TEXT, book_id TEXT);
     CREATE TABLE room_agents ${ROOM_AGENTS_TABLE};
     ${AGENT_NAMES_SCHEMA};
     CREATE TABLE members (book_id TEXT, email TEXT);
     CREATE TABLE users (email TEXT, handle TEXT);`,
  );
  for (const ix of ROOM_AGENTS_INDEXES) d1.exec(ix);
  const prepare = (query: string) => {
    const bound = (...args: unknown[]) => ({
      run: async () => ({
        meta: {
          changes: query.includes("INTO events")
            ? 0
            : d1.query(query).run(...(args as never[])).changes,
        },
      }),
      first: async () =>
        query.includes("INTO events")
          ? null
          : (d1.query(query).get(...(args as never[])) ?? null),
      all: async () => ({ results: d1.query(query).all(...(args as never[])) }),
    });
    return { bind: bound, ...bound() };
  };
  const kv = new Map<string, string>();
  // The room: a real Book over a second in-memory database (the Durable Object's storage).
  const store = new Database(":memory:");
  const cursor = (rows: Record<string, unknown>[], written: number) => ({
    toArray: () => rows,
    one: () => rows[0]!,
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  });
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        store.exec(text);
        return cursor([], 0);
      }
      const st = store.query(text);
      if (st.columnNames.length)
        return cursor(st.all(...params) as Record<string, unknown>[], 0);
      return cursor([], st.run(...params).changes);
    },
  };
  const none = () => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const bookEnv = {
    DB: { prepare: none, batch: async () => [] },
    DOC_ROOMS: {
      idFromName: () => "doc",
      get: () => ({ setText: async () => {} }),
    },
  };
  const book = new Book(
    {
      storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
      waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
      getWebSockets: () => [],
      getTags: () => [person],
      blockConcurrencyWhile: (fn: () => unknown) => fn(),
    } as never,
    bookEnv as never,
  );
  book.set("book_id", room);
  book.wakeAt = async () => {};
  book.queueMentions = (async () => {}) as never;
  let allow = true;
  const env = {
    ...bookEnv,
    AGENT_LIMIT: { limit: async () => ({ success: allow }) },
    BOOK: { idFromName: (n: string) => n, get: () => book },
    DB: {
      prepare,
      batch: async (st: { run(): Promise<unknown> }[]) =>
        Promise.all(st.map((x) => x.run())),
    },
    OAUTH_KV: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
    },
    SESSION_SECRET: "test-secret",
  };
  const app = new Hono();
  app.post("/bot/:id/rooms/:room/post", botPostRoute as never);
  const post = (
    path: string,
    body: unknown,
    token?: string,
    headers: Record<string, string> = {},
  ) =>
    app.fetch(
      new Request(`https://chat.test${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      env,
      {
        waitUntil: (p: Promise<unknown>) => void p.catch(() => {}),
        passThroughOnException() {},
      } as never,
    );
  const lines = () =>
    store
      .query(
        `SELECT id, thread, author, kind, agent_name, agent_kind, agent_id, text, reply_to, quiet_line, private_to, for_who FROM messages ORDER BY id`,
      )
      .all() as Record<string, unknown>[];
  return {
    d1,
    kv,
    env,
    book,
    store,
    post,
    lines,
    limit: (on: boolean) => (allow = on),
    ops: botOps(env as never, person),
  };
}
const seats = (f: ReturnType<typeof fixture>) =>
  f.d1
    .query(
      `SELECT email, book_id, kind, machine_id, on_, removed_at FROM room_agents ORDER BY rowid`,
    )
    .all() as {
    email: string;
    book_id: string;
    kind: string;
    machine_id: string | null;
    on_: number;
    removed_at: number | null;
  }[];
const install = async (
  f: ReturnType<typeof fixture>,
  name = "Slack",
  url = "https://hooks.example.com/deco",
) => {
  const r = await f.ops.install(room, { name, url });
  if ("status" in r) throw Error(r.error);
  return r;
};

test("install: a bot seat with a synthetic email, kind channel, no machine, on; the token is shown once and only its hash is kept", async () => {
  const f = fixture();
  const b = await install(f);
  expect(b.token).toMatch(/^[\w-]{43}$/);
  expect(b.signing_secret).toMatch(/^[\w-]{43}$/);
  expect(b.token).not.toBe(b.signing_secret);
  expect(seats(f)).toEqual([
    {
      email: channelBotEmail(b.id),
      book_id: room,
      kind: CHANNEL_KIND,
      machine_id: null,
      on_: 1,
      removed_at: null,
    },
  ]);
  expect(channelBotId(channelBotEmail(b.id))).toBe(b.id);
  expect(channelBotEmail(b.id)).toMatch(/@channel\.invalid$/);
  expect(b.name).toBe("slack");
  const stored = [...f.kv.values()].join("");
  expect(f.kv.has(botKey(b.id))).toBe(true);
  // Neither secret is in the store in the clear; the token is not there at all.
  expect(stored).not.toContain(b.token!);
  expect(stored).not.toContain(b.signing_secret!);
  const rec = await getBot(f.env as never, b.id);
  expect(rec).toMatchObject({
    url: "https://hooks.example.com/deco",
    created_by: person,
    gen: 1,
  });
  expect(rec!.hash).toMatch(/^[0-9a-f]{64}$/);
  // It is in no room's members: nothing that works on people reaches it.
  expect(f.d1.query(`SELECT count(*) AS n FROM members`).get()).toEqual({
    n: 0,
  });
});

test("list shows the room's bots with no secret; another room sees none", async () => {
  const f = fixture();
  const b = await install(f);
  const l = await f.ops.list(room);
  expect(l.bots).toEqual([
    {
      id: b.id,
      agent_id: b.agent_id,
      name: "slack",
      url: "https://hooks.example.com/deco",
      created_by: person,
      created_at: expect.any(Number),
    },
  ]);
  expect(JSON.stringify(l)).not.toContain(b.token!);
  expect((await f.ops.list(other)).bots).toEqual([]);
});

test("the same bot in a second room needs its token; the email is the same and a wrong token is refused", async () => {
  const f = fixture();
  const b = await install(f);
  expect(await f.ops.install(other, { name: "x", bot_id: b.id })).toMatchObject(
    { status: 404 },
  );
  expect(
    await f.ops.install(other, { name: "x", bot_id: b.id, token: "wrong" }),
  ).toMatchObject({ status: 404 });
  expect(
    await f.ops.install(other, {
      name: "x",
      bot_id: "0123456789abcdef",
      token: b.token,
    }),
  ).toMatchObject({ status: 404 });
  const again = await f.ops.install(other, {
    name: "Slack",
    bot_id: b.id,
    token: b.token,
  });
  expect(again).toMatchObject({ id: b.id });
  expect("token" in again && again.token).toBeFalsy();
  expect(seats(f).map((s) => [s.email, s.book_id])).toEqual([
    [channelBotEmail(b.id), room],
    [channelBotEmail(b.id), other],
  ]);
  expect(
    await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token }),
  ).toMatchObject({ status: 409 });
});

test("uninstall removes the seat; the key stays while another room has the bot and goes with the last seat", async () => {
  const f = fixture();
  const b = await install(f);
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token: b.token });
  expect(await f.ops.uninstall(room, b.id)).toEqual({ ok: true });
  expect(seats(f)[0]!.removed_at).not.toBeNull();
  expect((await f.ops.list(room)).bots).toEqual([]);
  expect(f.kv.has(botKey(b.id))).toBe(true);
  expect(await f.ops.uninstall(room, b.id)).toMatchObject({ status: 404 });
  expect(await f.ops.uninstall(other, b.id)).toEqual({ ok: true });
  expect(f.kv.has(botKey(b.id))).toBe(false);
  expect(await f.ops.uninstall(room, "not-an-id")).toMatchObject({
    status: 404,
  });
});

test("a DM cannot have a bot", async () => {
  const f = fixture();
  expect(
    await f.ops.install(`dm${"a".repeat(20)}`, {
      name: "x",
      url: "https://hooks.example.com/",
    }),
  ).toMatchObject({ status: 400 });
  expect(seats(f)).toEqual([]);
});

test("bad input: reserved or long name, empty or oversized room, and every URL that is not a public https name on 443", async () => {
  const f = fixture();
  for (const name of ["", " ", "vibe", "@AI", "x".repeat(41)])
    expect(
      await f.ops.install(room, { name, url: "https://hooks.example.com/" }),
    ).toMatchObject({ status: 400 });
  expect(await f.ops.install(room, { name: "ok" })).toMatchObject({
    status: 400,
  });
  for (const url of [
    "http://hooks.example.com/",
    "https://localhost/",
    "https://127.0.0.1/",
    "https://169.254.169.254/latest/meta-data/",
    "https://10.0.0.5/",
    "https://192.168.1.1/",
    "https://[::1]/",
    "https://[fd00::1]/",
    "https://hooks.example.com:8443/",
    "https://hooks.example.com:80/",
    "https://user:pass@hooks.example.com/",
    "https://intranet/",
    "https://db.internal/",
    "https://printer.local/",
    "https://2130706433/",
    "ftp://hooks.example.com/",
    "javascript:alert(1)",
    "not a url",
    `https://hooks.example.com/${"a".repeat(2000)}`,
  ])
    expect(checkBotUrl(url), url).toHaveProperty("error");
  expect(checkBotUrl("https://hooks.example.com:443/x")).toHaveProperty("url");
  expect(seats(f)).toEqual([]);
  expect(f.kv.size).toBe(0);
  for (let i = 0; i < 10; i++) await install(f, `bot${"abcdefghij"[i]}`);
  expect(
    await f.ops.install(room, {
      name: "eleven",
      url: "https://hooks.example.com/",
    }),
  ).toMatchObject({ status: 400 });
});

test("the management API: a member lists, installs and uninstalls; a non-member gets 403 on all of it; a cross-origin call is refused", async () => {
  const f = fixture();
  const as = (member: boolean, sameOrigin = true) => {
    const app = new Hono();
    app.use("*", async (c, next) => {
      c.set(
        "svc" as never,
        { isMember: async () => member, sameOrigin, bots: f.ops } as never,
      );
      await next();
    });
    app.route("/", botsApi as never);
    return (method: string, path: string, body?: unknown) =>
      app.fetch(
        new Request(`https://chat.test/api/books/${room}/bots${path}`, {
          method,
          headers: { "content-type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        }),
      );
  };
  const outsider = as(false);
  for (const [method, path, body] of [
    ["GET", ""],
    ["POST", "", { name: "x", url: "https://hooks.example.com/" }],
    ["DELETE", "/0123456789abcdef"],
  ] as const)
    expect((await outsider(method, path, body)).status).toBe(403);
  expect(seats(f)).toEqual([]);
  expect(
    (
      await as(true, false)("POST", "", {
        name: "x",
        url: "https://hooks.example.com/",
      })
    ).status,
  ).toBe(403);
  const member = as(true);
  const res = await member("POST", "", {
    name: "CI",
    url: "https://hooks.example.com/",
  });
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  const made = (await res.json()) as { id: string; token: string };
  expect((await (await member("GET", "")).json()).bots).toHaveLength(1);
  expect(
    (await member("POST", "", { name: "CI", url: "http://hooks.example.com/" }))
      .status,
  ).toBe(400);
  expect((await member("DELETE", `/${made.id}`)).status).toBe(200);
  expect((await member("DELETE", `/${made.id}`)).status).toBe(404);
});

// ---- The reply route (POST /bot/:id/rooms/:room/post) ----
const path = (id: string, r = room) => `/bot/${id}/rooms/${r}/post`;
const ready = async () => {
  const f = fixture();
  const b = await install(f);
  return { f, b, url: path(b.id), token: b.token! };
};

test("a good token posts one line as the bot itself: its email, kind channel, its seat's name and agent id, not quiet", async () => {
  const { f, b, url, token } = await ready();
  const res = await f.post(url, { text: "oi da Slack" }, token);
  expect(res.status).toBe(200);
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(await res.json()).toEqual({ ok: true, id: expect.any(Number) });
  expect(f.lines()).toEqual([
    {
      id: expect.any(Number),
      thread: "main",
      author: channelBotEmail(b.id),
      kind: "agent",
      agent_name: "slack",
      agent_kind: CHANNEL_KIND,
      agent_id: b.agent_id,
      text: "oi da Slack",
      reply_to: null,
      quiet_line: null,
      private_to: null,
      for_who: null,
    },
  ]);
  // Not a person and not @vibe.
  expect(f.lines()[0]!.author).not.toBe("ai");
});

test("only the Authorization header carries the token: not the URL, not a query, not a cookie; wrong, empty and malformed are the same 404", async () => {
  const { f, b, url, token } = await ready();
  const wrong = await f.post(url, { text: "a" }, "x".repeat(43));
  const none = await f.post(url, { text: "a" });
  const unknownBot = await f.post(path("0".repeat(16)), { text: "a" }, token);
  const badId = await f.post(path("not-an-id"), { text: "a" }, token);
  expect([wrong.status, none.status, unknownBot.status, badId.status]).toEqual([
    404, 404, 404, 404,
  ]);
  const body = await wrong.text();
  for (const r of [none, unknownBot, badId]) expect(await r.text()).toBe(body);
  expect((await f.post(`${url}?token=${token}`, { text: "a" })).status).toBe(
    404,
  );
  expect((await f.post(`${url}/${token}`, { text: "a" }, token)).status).toBe(
    404,
  );
  expect(
    (await f.post(url, { text: "a" }, undefined, { cookie: `token=${token}` }))
      .status,
  ).toBe(404);
  expect(
    (
      await f.post(url, { text: "a" }, undefined, {
        authorization: `Basic ${token}`,
      })
    ).status,
  ).toBe(404);
  expect(f.lines()).toEqual([]);
  // A leaked token is a token: rotating is a new bot (the old key and seats go).
  expect((await f.post(url, { text: "a" }, token)).status).toBe(200);
  await f.ops.uninstall(room, b.id);
  expect((await f.post(url, { text: "a" }, token)).status).toBe(404);
});

test("the token is bound to the room where the bot has a seat; an uninstalled seat cuts at once, even with the KV key still there", async () => {
  const { f, b, token } = await ready();
  // Never installed in `other`: the right token, another room.
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    404,
  );
  await f.ops.install(other, { name: "Slack", bot_id: b.id, token });
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    200,
  );
  await f.ops.uninstall(room, b.id);
  expect(f.kv.has(botKey(b.id))).toBe(true);
  expect((await f.post(path(b.id, room), { text: "a" }, token)).status).toBe(
    404,
  );
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    200,
  );
  // A seat removed some other way (the agents pane) cuts too.
  f.d1
    .query(`UPDATE room_agents SET removed_at = 1 WHERE book_id = ?`)
    .run(other);
  expect((await f.post(path(b.id, other), { text: "a" }, token)).status).toBe(
    404,
  );
});

test("a DM is never reachable, even if a seat were forced into it", async () => {
  const { f, b, token } = await ready();
  const dm = `dm${"a".repeat(20)}`;
  f.d1
    .query(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('x', ?, ?, 'a_x', 'slack', 'channel', 1)`,
    )
    .run(channelBotEmail(b.id), dm);
  expect((await f.post(path(b.id, dm), { text: "a" }, token)).status).toBe(404);
});

test("over the rate limit is 429 with Retry-After; the key is bot:<id> (AGENT_LIMIT)", async () => {
  const { f, url, token } = await ready();
  const keys: string[] = [];
  (
    f.env as {
      AGENT_LIMIT: {
        limit: (o: { key: string }) => Promise<{ success: boolean }>;
      };
    }
  ).AGENT_LIMIT.limit = async (o) => (keys.push(o.key), { success: false });
  const res = await f.post(url, { text: "a" }, token);
  expect(res.status).toBe(429);
  expect(res.headers.get("retry-after")).toBe("60");
  expect(keys).toEqual([expect.stringMatching(/^bot:[0-9a-f]{16}$/)]);
  expect(f.lines()).toEqual([]);
});

test("a body over 16 KB is 413 (also by length alone), a bad body is 400, a secret is 422; nothing is stored", async () => {
  const { f, url, token } = await ready();
  expect(
    (await f.post(url, { text: "x".repeat(17 * 1024) }, token)).status,
  ).toBe(413);
  expect(
    (await f.post(url, "{", token, { "content-length": "999999" })).status,
  ).toBe(413);
  expect((await f.post(url, "not json", token)).status).toBe(400);
  expect((await f.post(url, { text: "   " }, token)).status).toBe(400);
  expect((await f.post(url, { nope: 1 }, token)).status).toBe(400);
  expect((await f.post(url, { text: "a", reply_to: "1" }, token)).status).toBe(
    400,
  );
  expect((await f.post(url, { text: "a", client_id: "x" }, token)).status).toBe(
    400,
  );
  expect(
    (
      await f.post(
        url,
        { text: "key: sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789" },
        token,
      )
    ).status,
  ).toBe(422);
  expect(f.lines()).toEqual([]);
});

test("a retry with the same client_id is one line", async () => {
  const { f, url, token } = await ready();
  const a = await (
    await f.post(url, { text: "uma vez", client_id: "abcdefgh1" }, token)
  ).json();
  const b = await (
    await f.post(url, { text: "uma vez", client_id: "abcdefgh1" }, token)
  ).json();
  expect(b).toMatchObject({ ok: true, id: a.id, repeat: true });
  expect(f.lines()).toHaveLength(1);
});

test("mentions are inert: no @ survives as a mention, so a bot cannot call an agent or another bot by name", async () => {
  const { f, b, url, token } = await ready();
  const other = await f.ops.install(room, {
    name: "Outro",
    url: "https://hooks.example.com/b",
  });
  if ("status" in other) throw Error(other.error);
  await f.post(
    url,
    {
      text: `@${other.name} @vibe @all cc @member@example.test [x](https://chat.test/agent/${other.agent_id})`,
    },
    token,
  );
  const text = String(f.lines()[0]!.text);
  expect(text).not.toMatch(/@(?!\u200b)/);
  expect(text.replaceAll("\u200b", "")).toContain("@outro");
  expect(b.id).not.toBe(other.id);
});

test("it answers in a thread, and as a reply to a public line; a reply to a private, a for-one-person or an unknown line is 404", async () => {
  const { f, url, token } = await ready();
  const epic = f.book.createEpic("Release", [], [person]);
  const pub = f.book.addMessage("main", person, "alguém aí?", {}).id;
  const priv = f.book.addMessage("main", person, "só eu", {
    forWho: person,
  }).id;
  f.store
    .query(`UPDATE messages SET private_to = ? WHERE id = ?`)
    .run(person, f.book.addMessage("main", person, "privado", {}).id);
  const hidden = Number(
    (
      f.store.query(`SELECT max(id) AS id FROM messages`).get() as {
        id: number;
      }
    ).id,
  );
  expect(
    (await f.post(url, { text: "no thread", thread: epic }, token)).status,
  ).toBe(200);
  expect(f.lines().at(-1)).toMatchObject({ thread: epic });
  const ok = await f.post(url, { text: "respondendo", reply_to: pub }, token);
  expect(ok.status).toBe(200);
  expect(f.lines().at(-1)).toMatchObject({ reply_to: pub });
  const before = f.lines().length;
  for (const reply_to of [priv, hidden, 99999])
    expect((await f.post(url, { text: "x", reply_to }, token)).status).toBe(
      404,
    );
  expect(
    (await f.post(url, { text: "x", thread: "deadbeef" }, token)).status,
  ).toBe(410);
  expect(f.lines()).toHaveLength(before);
});

test("a deleted line cannot be answered", async () => {
  const { f, url, token } = await ready();
  const id = f.book.addMessage("main", person, "apaguei", {}).id;
  f.store.query(`UPDATE messages SET deleted = 1 WHERE id = ?`).run(id);
  expect((await f.post(url, { text: "x", reply_to: id }, token)).status).toBe(
    404,
  );
});
