// remove_member / transfer_owner (src/rooms.ts, Gui #7545): the owner can't be removed, only the owner hands the room
// over, and only to someone already in it. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import type { Env } from "../src/index";
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { removeMember, transferOwner } = await import("../src/rooms");

function env() {
  const sqlite = new Database(":memory:");
  sqlite.run(`CREATE TABLE books (id TEXT PRIMARY KEY, owner TEXT, dm TEXT, archived_at INTEGER, archived_by TEXT)`);
  sqlite.run(`CREATE TABLE members (book_id TEXT, email TEXT)`);
  sqlite.run(`CREATE TABLE invites (book_id TEXT, email TEXT, declined_at INTEGER)`);
  sqlite.run(`CREATE TABLE for_you (book_id TEXT, thread TEXT, email TEXT)`);
  sqlite.run(`INSERT INTO books (id, owner, dm) VALUES ('r', 'old@gmail.com', NULL)`);
  for (const e of ["old@gmail.com", "gui@deco.cx", "ana@deco.cx"]) sqlite.run(`INSERT INTO members VALUES ('r', ?)`, [e]);
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      run: async () => ({ meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } }),
    };
    return st;
  };
  const DB = { prepare, batch: async (sts: { run(): Promise<unknown> }[]) => Promise.all(sts.map((s) => s.run())) };
  const BOOK = { idFromName: (n: string) => n, get: () => ({ fetch: async () => new Response("ok") }) };
  const owner = () => (sqlite.query(`SELECT owner FROM books`).get() as { owner: string }).owner;
  const members = () => (sqlite.query(`SELECT email FROM members ORDER BY email`).all() as { email: string }[]).map((m) => m.email);
  return { e: { DB, BOOK } as unknown as Env, owner, members };
}

test("the owner can't be removed; only the owner hands the room to a member, then leaves like anyone", async () => {
  const { e, owner, members } = env();
  expect((await removeMember(e, "r", "old@gmail.com"))?.status).toBe(400);
  expect(await transferOwner(e, "r", "gui@deco.cx", "gui@deco.cx")).toBe(false);
  expect(await transferOwner(e, "r", "old@gmail.com", "stranger@x.com")).toBe(false);
  expect(await transferOwner(e, "r", "old@gmail.com", "gui@deco.cx")).toBe(true);
  expect(owner()).toBe("gui@deco.cx");
  expect(await removeMember(e, "r", "old@gmail.com")).toBeNull();
  expect(members()).toEqual(["ana@deco.cx", "gui@deco.cx"]);
});
