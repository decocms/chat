// D1's schema on a new database (src/index.ts ensureSchema): SCHEMA, the ALTERs, then POST_ALTERS make the indexes on
// columns the ALTERs add; a second run is a no-op. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, mock, spyOn, test } from "bun:test";
import type { OAuthProviderOptions } from "@cloudflare/workers-oauth-provider";
import type { Env } from "../src/index";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
// The MCP route imports a built bundle (dist-mcp/), not built for these tests.
mock.module("../src/mcp", () => ({
  handleMcp: () => {},
  isAdminMcp: () => false,
}));
// A fresh copy of the module is a new cold isolate (ensureSchema remembers its run per isolate).
const isolate = async (n: number) =>
  (await import(`../src/index?isolate=${n}`)).ensureSchema as (
    db: D1Database,
  ) => Promise<unknown>;

function d1(
  sqlite: Database,
  writes: string[],
  beforeWrite?: (sql: string) => void,
) {
  const bound = (sql: string, args: unknown[]) => ({
    bind: (...values: unknown[]) => bound(sql, values),
    async first() {
      return sqlite.query(sql).get(...(args as never[])) ?? null;
    },
    async run() {
      writes.push(sql);
      beforeWrite?.(sql);
      sqlite.query(sql).run(...(args as never[]));
      return { meta: {} };
    },
  });
  return {
    prepare: (sql: string) => bound(sql, []),
    async batch(statements: { run(): Promise<unknown> }[]) {
      for (const s of statements) await s.run();
      return [];
    },
  } as unknown as D1Database;
}

test("the first OAuth MCP request initializes D1 after grant validation", async () => {
  const library = { ...(await import("@cloudflare/workers-oauth-provider")) };
  // Replace only bearer validation. Dispatch through the Worker and its configured MCP handler.
  mock.module("@cloudflare/workers-oauth-provider", () => ({
    ...library,
    OAuthProvider: class {
      constructor(private options: OAuthProviderOptions<Env>) {}
      fetch(request: Request, env: Env, ctx: ExecutionContext) {
        const handler = this.options.apiHandler;
        if (!handler || typeof handler === "function")
          throw new Error("expected a Worker API handler");
        return handler.fetch(request, env, ctx);
      }
    },
  }));
  const sqlite = new Database(":memory:");
  const writes: string[] = [];
  const table = () =>
    sqlite
      .query("SELECT name FROM sqlite_master WHERE name = 'thread_dismissals'")
      .get();
  try {
    const isolatedModule = "../src/index?isolate=11";
    const { default: worker } = (await import(
      isolatedModule
    )) as typeof import("../src/index");
    const request = new Request("https://mcp-cold-start.example.test/mcp");
    const env = { DB: d1(sqlite, writes) } as Env;
    const invalid = await worker.fetch(request, env, {
      props: { email: "invalid", client: "Test" },
    } as ExecutionContext);
    expect(invalid.status).toBe(401);
    expect(table()).toBeNull();
    const valid = await worker.fetch(request, env, {
      props: { email: "agent@example.test", client: "Test" },
    } as ExecutionContext);
    expect(valid.status).toBe(405);
    expect(table()).toEqual({ name: "thread_dismissals" });
  } finally {
    mock.module("@cloudflare/workers-oauth-provider", () => library);
    sqlite.close();
  }
});

test("a new database gets the indexes after the ALTERs, and a second cold isolate writes nothing", async () => {
  const sqlite = new Database(":memory:");
  const writes: string[] = [];
  await (
    await isolate(1)
  )(d1(sqlite, writes));
  const indexes = (
    sqlite
      .query(`SELECT name FROM sqlite_master WHERE type = 'index'`)
      .all() as { name: string }[]
  ).map((r) => r.name);
  expect(indexes).toEqual(
    expect.arrayContaining([
      "agents_conn",
      "room_agents_name_live",
      "users_uid",
    ]),
  );
  expect(
    sqlite.query(`SELECT v FROM schema_v WHERE k = 'main'`).get(),
  ).toBeTruthy();
  expect(sqlite.query(`SELECT count(*) AS n FROM schema_v`).get()).toEqual({
    n: 1,
  });

  writes.length = 0;
  await (
    await isolate(2)
  )(d1(sqlite, writes));
  expect(writes).toEqual([]);
});

test("a missing stalled-alerts column keeps the schema unready and retries only that migration", async () => {
  const sqlite = new Database(":memory:");
  const writes: string[] = [];
  const alter = "ALTER TABLE users ADD COLUMN vibe_stale_alerts INTEGER";
  const mark = "INSERT OR REPLACE INTO schema_v (k, v) VALUES ('main', ?)";
  const column = () =>
    sqlite
      .query(
        "SELECT name FROM pragma_table_info('users') WHERE name = 'vibe_stale_alerts'",
      )
      .get();
  const marked = () =>
    sqlite.query("SELECT v FROM schema_v WHERE k = 'main'").get();
  let unavailable = true;
  const db = d1(sqlite, writes, (sql) => {
    if (sql === alter && unavailable) throw Error("D1 overloaded");
  });
  const now = spyOn(Date, "now");
  const startedAt = Date.now();
  now.mockReturnValue(startedAt);
  try {
    const ensure = await isolate(3);
    await ensure(db);
    expect(column()).toBeNull();
    expect(marked()).toBeNull();

    writes.length = 0;
    await ensure(db);
    expect(writes).toEqual([]);

    now.mockReturnValue(startedAt + 60_000);
    await Promise.all([ensure(db), ensure(db)]);
    expect(writes).toEqual([alter]);
    expect(marked()).toBeNull();

    unavailable = false;
    writes.length = 0;
    now.mockReturnValue(startedAt + 120_000);
    await Promise.all([ensure(db), ensure(db)]);
    expect(writes).toEqual([alter, mark]);
    expect(column()).toEqual({ name: "vibe_stale_alerts" });
    expect(marked()).toBeTruthy();

    writes.length = 0;
    await ensure(db);
    await (
      await isolate(4)
    )(db);
    expect(writes).toEqual([]);
  } finally {
    now.mockRestore();
    sqlite.close();
  }
});

test("a previous schema mark cannot hide the missing column from concurrent cold isolates", async () => {
  const sqlite = new Database(":memory:");
  try {
    const writes: string[] = [];
    const db = d1(sqlite, writes);
    await (
      await isolate(5)
    )(db);
    sqlite.run("ALTER TABLE users DROP COLUMN vibe_stale_alerts");
    // Head 83dae7cb could write this version even when the ALTER failed.
    sqlite.run("UPDATE schema_v SET v = '-1783843346' WHERE k = 'main'");
    const [first, second] = await Promise.all([isolate(6), isolate(7)]);
    writes.length = 0;
    await Promise.all([first(db), second(db)]);
    expect(
      writes.filter(
        (sql) =>
          sql === "ALTER TABLE users ADD COLUMN vibe_stale_alerts INTEGER",
      ),
    ).toHaveLength(2);
    expect(
      sqlite
        .query(
          "SELECT name FROM pragma_table_info('users') WHERE name = 'vibe_stale_alerts'",
        )
        .get(),
    ).toEqual({ name: "vibe_stale_alerts" });
    const marked = sqlite
      .query("SELECT v FROM schema_v WHERE k = 'main'")
      .get();
    expect(marked).toBeTruthy();
    expect(marked).not.toEqual({ v: "-1783843346" });
  } finally {
    sqlite.close();
  }
});

test("a failed schema version write retries just that write once the column exists", async () => {
  const sqlite = new Database(":memory:");
  const writes: string[] = [];
  const mark = "INSERT OR REPLACE INTO schema_v (k, v) VALUES ('main', ?)";
  let refused = true;
  const db = d1(sqlite, writes, (sql) => {
    if (sql === mark && refused) throw Error("D1 overloaded");
  });
  const now = spyOn(Date, "now");
  const startedAt = Date.now();
  now.mockReturnValue(startedAt);
  try {
    const ensure = await isolate(8);
    await ensure(db);
    expect(
      sqlite
        .query(
          "SELECT name FROM pragma_table_info('users') WHERE name = 'vibe_stale_alerts'",
        )
        .get(),
    ).toEqual({ name: "vibe_stale_alerts" });
    expect(
      sqlite.query("SELECT v FROM schema_v WHERE k = 'main'").get(),
    ).toBeNull();

    writes.length = 0;
    await ensure(db);
    expect(writes).toEqual([]);

    refused = false;
    now.mockReturnValue(startedAt + 60_000);
    await Promise.all([ensure(db), ensure(db)]);
    expect(writes).toEqual([mark]);
    expect(
      sqlite.query("SELECT v FROM schema_v WHERE k = 'main'").get(),
    ).toBeTruthy();
  } finally {
    now.mockRestore();
    sqlite.close();
  }
});

test("a failed index cannot skip the stalled-alerts column or mark the schema complete", async () => {
  const sqlite = new Database(":memory:");
  const writes: string[] = [];
  const index = "CREATE UNIQUE INDEX IF NOT EXISTS users_uid ON users (uid)";
  const alter = "ALTER TABLE users ADD COLUMN vibe_stale_alerts INTEGER";
  const mark = "INSERT OR REPLACE INTO schema_v (k, v) VALUES ('main', ?)";
  let indexUnavailable = true;
  let columnUnavailable = true;
  const db = d1(sqlite, writes, (sql) => {
    if (sql === index && indexUnavailable) throw Error("D1 overloaded");
    if (sql === alter && columnUnavailable) throw Error("D1 overloaded");
  });
  const marked = () =>
    sqlite.query("SELECT v FROM schema_v WHERE k = 'main'").get();
  const now = spyOn(Date, "now");
  const startedAt = Date.now();
  now.mockReturnValue(startedAt);
  try {
    const ensure = await isolate(9);
    await ensure(db);
    expect(writes.slice(-2)).toEqual([index, alter]);
    expect(marked()).toBeNull();

    columnUnavailable = false;
    writes.length = 0;
    now.mockReturnValue(startedAt + 60_000);
    await Promise.all([ensure(db), ensure(db)]);
    expect(writes).toEqual([alter]);
    expect(marked()).toBeNull();
    sqlite.query("SELECT vibe_stale_alerts FROM users LIMIT 0").get();

    indexUnavailable = false;
    writes.length = 0;
    await (
      await isolate(10)
    )(db);
    expect(writes.slice(-3)).toEqual([index, alter, mark]);
    expect(marked()).toBeTruthy();
  } finally {
    now.mockRestore();
    sqlite.close();
  }
});
