// Channel bots (src/channelBot.ts): install, list and uninstall over in-memory SQLite standing in for D1, and a Map
// standing in for OAUTH_KV. The seat is a real room_agents row, made by the same createRoomAgent as any agent's.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { Hono } from "hono";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { botOps, botKey, checkBotUrl, getBot } =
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
  const env = {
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
  return { d1, kv, env, ops: botOps(env as never, person) };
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
