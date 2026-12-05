// D1's schema on a new database (src/index.ts ensureSchema): SCHEMA, the ALTERs, then POST_ALTERS make the indexes on
// columns the ALTERs add; a second run is a no-op. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
// The MCP route imports a built bundle (dist-mcp/), not built for these tests.
mock.module("../src/mcp", () => ({
  handleMcp: () => {},
  isAdminMcp: () => false,
  isRoomSweep: () => false, // TEMPORARY: the room sweep,
}));
// A fresh copy of the module is a new cold isolate (ensureSchema remembers its run per isolate).
const isolate = async (n: number) =>
  (await import(`../src/index?isolate=${n}`)).ensureSchema as (
    db: D1Database,
  ) => Promise<unknown>;

function d1(sqlite: Database, writes: string[]) {
  const bound = (sql: string, args: unknown[]) => ({
    bind: (...values: unknown[]) => bound(sql, values),
    async first() {
      return sqlite.query(sql).get(...(args as never[])) ?? null;
    },
    async run() {
      writes.push(sql);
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
