// The channel bot tests' room: a real Book over in-memory SQLite (the Durable Object's storage), a second in-memory
// SQLite standing in for D1, and a Map standing in for OAUTH_KV. The seat is a real room_agents row, made by the same
// createRoomAgent as any agent's. The rate limit is a fake.
import { Database } from "bun:sqlite";
import { mock } from "bun:test";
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
const { botAckRoute, botMembersRoute, botOps, botPostRoute, botThreadRoute } =
  await import("../src/channelBot");
const { channelBotEmail } = await import("../shared/channelBot");
const { CHANNEL_KIND } = await import("../shared/channelBot");
const { ROOM_AGENTS_TABLE, ROOM_AGENTS_INDEXES, AGENT_NAMES_SCHEMA } =
  await import("../src/roomAgents");
const { HANDLES_TABLE, HANDLES_OWNER_INDEX } = await import("../src/handles");
export const person = "member@example.test";
export const room = "abcdef";
export const other = "fedcba";

export function fixture() {
  const d1 = new Database(":memory:");
  d1.exec(
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, created_at INTEGER, kind TEXT, machine_id TEXT, folder TEXT, managed INTEGER, role TEXT, conn_id TEXT, prev_conn_id TEXT, claude_session_id TEXT, epoch INTEGER, state TEXT, started_at INTEGER, nonce TEXT, cli_version TEXT, launch_epoch INTEGER, ended_at INTEGER, end_reason TEXT, end_error TEXT, book_id TEXT);
     CREATE TABLE room_agents ${ROOM_AGENTS_TABLE};
     ${AGENT_NAMES_SCHEMA};
     CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER);
     CREATE TABLE books (id TEXT, title TEXT, dm TEXT, grp INTEGER);
     CREATE TABLE users (email TEXT, handle TEXT, name TEXT);
     INSERT INTO users (email, name) VALUES ('member@example.test', 'Maria');`,
  );
  for (const ix of ROOM_AGENTS_INDEXES) d1.exec(ix);
  // The @handles of people and bots (src/handles.ts): a bot's install takes one.
  d1.exec(HANDLES_TABLE);
  d1.exec(HANDLES_OWNER_INDEX);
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
  // R2 (FILES): the bot's picture, as the webhook's.
  const files = new Map<string, { body: ArrayBuffer; type: string }>();
  const env = {
    ...bookEnv,
    FILES: {
      get: async (k: string) => {
        const o = files.get(k);
        return o ? { body: o.body, type: o.type } : null;
      },
      put: async (
        k: string,
        body: ArrayBuffer,
        o: { httpMetadata: { contentType: string } },
      ) => void files.set(k, { body, type: o.httpMetadata.contentType }),
      delete: async (k: string) => void files.delete(k),
    },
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
  // The Book reads the same D1 (its channelOut sends events from it); a table it does not know here reads as empty.
  const lenient = (query: string) => {
    const real = prepare(query);
    const wrap =
      <T>(f: (...a: never[]) => Promise<T>, empty: T) =>
      async (...a: never[]) =>
        f(...a).catch(() => empty);
    const bound = (...args: unknown[]) => {
      const b = real.bind(...args);
      return {
        run: wrap(b.run, { meta: { changes: 0 } }),
        first: wrap(b.first, null),
        all: wrap(b.all, { results: [] }),
      };
    };
    return { bind: bound, ...bound() };
  };
  Object.assign(book, {
    env: { ...env, DB: { prepare: lenient, batch: async () => [] } },
  });
  const app = new Hono();
  app.get("/bot/:id/rooms/:room/members", botMembersRoute as never);
  app.post("/bot/:id/rooms/:room/post", botPostRoute as never);
  app.post("/bot/:id/rooms/:room/ack", botAckRoute as never);
  app.post("/bot/:id/rooms/:room/thread", botThreadRoute as never);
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
  const get = (path: string, token?: string) =>
    app.fetch(
      new Request(`https://chat.test${path}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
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
  const acks = () =>
    store
      .query(
        `SELECT msg_id, agent, email, who, status, kind FROM acks ORDER BY msg_id`,
      )
      .all() as Record<string, unknown>[];
  return {
    acks,
    d1,
    kv,
    files,
    env,
    book,
    store,
    post,
    get,
    lines,
    limit: (on: boolean) => (allow = on),
    ops: botOps(env as never, person),
  };
}
export const seats = (f: ReturnType<typeof fixture>) =>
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
export const install = async (
  f: ReturnType<typeof fixture>,
  name = "Slack",
  url = "https://hooks.example.com/deco",
) => {
  const r = await f.ops.install(room, { name, url });
  if ("error" in r) throw Error(r.error);
  return r;
};

export { channelBotEmail, CHANNEL_KIND };
