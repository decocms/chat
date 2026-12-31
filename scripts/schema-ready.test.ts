// The D1 schema of an isolate (src/index.ts ensureSchema): one failed run must not answer 500 until the isolate goes away.
//   bun test scripts/schema-ready.test.ts
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";

// The same stub as the other room tests: one module for every file of a `bun test` run.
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
  WorkflowEntrypoint: class {},
  env: {},
}));
mock.module("../dist-mcp/index.html", () => ({ default: "" }));

/** A new isolate: its own copy of the module, so its own memo. */
const isolate = async (name: string) =>
  (await import(
    `${"../src/index"}?schema-ready-${name}`
  )) as typeof import("../src/index");

/** A D1 shim on bun:sqlite. `fail` says which statements reject; `ran` lists the writes. */
function d1(raw: Database, fail: (sql: string) => boolean) {
  const ran: string[] = [];
  let batches = 0;
  const stmt = (sql: string, args: unknown[] = []) => {
    const guard = () => {
      if (fail(sql)) throw new Error("D1_ERROR: D1 DB is overloaded.");
    };
    return {
      sql,
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async () => {
        guard();
        return raw.query(sql).get(...(args as string[])) ?? null;
      },
      run: async () => {
        guard();
        ran.push(sql);
        return {
          results: [],
          meta: { changes: raw.query(sql).run(...(args as string[])).changes },
        };
      },
    };
  };
  return {
    ran,
    batches: () => batches,
    db: {
      prepare: (sql: string) => stmt(sql),
      batch: async (all: ReturnType<typeof stmt>[]) => {
        batches++;
        if (fail("BATCH")) throw new Error("D1_ERROR: D1 DB is overloaded.");
        for (const s of all) await s.run();
        return [];
      },
    } as never,
  };
}

for (const [name, broken] of [
  ["the schema batch", (sql: string) => sql === "BATCH"],
  [
    "the schema_v CREATE",
    (sql: string) => sql.startsWith("CREATE TABLE IF NOT EXISTS schema_v"),
  ],
] as const)
  test(`${name} rejects once: the isolate waits, then tries again and works`, async () => {
    const { ensureSchema } = await isolate(name.replaceAll(" ", "-"));
    const raw = new Database(":memory:");
    let down = true;
    const d = d1(raw, (sql) => down && broken(sql));
    await expect(ensureSchema(d.db)).rejects.toThrow("overloaded");
    down = false;
    // Inside the wait: no new DDL, whatever the number of requests.
    const before = d.batches();
    const early = await Promise.allSettled([
      ensureSchema(d.db),
      ensureSchema(d.db),
    ]);
    expect(early.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(d.batches()).toBe(before);
    await Bun.sleep(1_100);
    // After it: the requests share one migration.
    await Promise.all([
      ensureSchema(d.db),
      ensureSchema(d.db),
      ensureSchema(d.db),
    ]);
    expect(d.batches()).toBe(before + 1);
    expect(
      raw.query(`SELECT v FROM schema_v WHERE k = 'main'`).get(),
    ).not.toBeNull();
    raw.query(`SELECT icon_tint FROM books LIMIT 0`).all();
  });

test("the retry runs no DDL when another isolate finished the migration", async () => {
  const raw = new Database(":memory:");
  let down = true;
  const failed = d1(raw, (sql) => down && sql === "BATCH");
  const a = await isolate("a");
  await expect(a.ensureSchema(failed.db)).rejects.toThrow("overloaded");
  await (await isolate("b")).ensureSchema(d1(raw, () => false).db);
  down = false;
  await Bun.sleep(1_100);
  await a.ensureSchema(failed.db);
  expect(failed.batches()).toBe(1);
  expect(failed.ran).toEqual([]);
});

test("a read of the mark that fails for a moment runs no DDL: the isolate waits, then reads it again", async () => {
  const raw = new Database(":memory:");
  await (await isolate("marked")).ensureSchema(d1(raw, () => false).db);
  let down = true;
  const d = d1(raw, (sql) => down && sql.startsWith("SELECT v FROM schema_v"));
  const { ensureSchema } = await isolate("read");
  await expect(ensureSchema(d.db)).rejects.toThrow("overloaded");
  expect(d.batches()).toBe(0);
  expect(d.ran).toEqual([]);
  down = false;
  await Bun.sleep(1_100);
  await ensureSchema(d.db);
  expect(d.batches()).toBe(0);
  expect(d.ran).toEqual([]);
});

test("a new database has no mark table: the first request migrates it", async () => {
  const raw = new Database(":memory:");
  const d = d1(raw, () => false);
  await (await isolate("new")).ensureSchema(d.db);
  expect(d.batches()).toBe(1);
  expect(
    raw.query(`SELECT v FROM schema_v WHERE k = 'main'`).get(),
  ).not.toBeNull();
});
