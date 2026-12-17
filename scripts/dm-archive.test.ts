// Archive a DM (Cecilia, deco.chat thread caad2200): per person, like a room's archive (members.archived_at). The
// Archive names a DM after the other person, /api/me counts your archived DMs, and a new message brings it back.
// D1 is a bun:sqlite stand-in with the tables these queries read.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { pairKey } from "../shared/dm";
import { ARCHIVED_DMS_SQL, ARCHIVED_SQL } from "../src/archived";
import { unarchiveDm } from "../src/dm";

const DM = "dm" + "a".repeat(20),
  SELF = "dm" + "b".repeat(20),
  ROOM = "room1",
  GROUP = "group1";

function world() {
  const sqlite = new Database(":memory:");
  sqlite.run(`CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT)`);
  sqlite.run(
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, folder TEXT, summary TEXT, updated_at INTEGER, dm TEXT, last_msg_id INTEGER, grp INTEGER, archived_at INTEGER, archived_by TEXT)`,
  );
  sqlite.run(
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER)`,
  );
  sqlite.run(`INSERT INTO users VALUES ('ana@deco.cx', 'Ana Souza')`);
  const book = (id: string, title: string, dm: string | null) =>
    sqlite.run(
      `INSERT INTO books (id, title, folder, summary, updated_at, dm, last_msg_id, grp) VALUES (?, ?, NULL, '', 1, ?, 5, NULL)`,
      [id, title, dm],
    );
  book(DM, "Ana · camudo", pairKey("ana@deco.cx", "camudo@deco.cx"));
  book(SELF, "Ana", pairKey("ana@deco.cx", "ana@deco.cx"));
  book(ROOM, "Sala de teste", null);
  // A group conversation (src/rooms.ts openGroup): a room with books.grp = 1, and no message yet.
  sqlite.run(
    `INSERT INTO books (id, title, folder, summary, updated_at, dm, last_msg_id, grp) VALUES (?, 'Ana, Camudo e Bia', NULL, '', 1, NULL, NULL, 1)`,
    [GROUP],
  );
  for (const [id, email] of [
    [DM, "ana@deco.cx"],
    [DM, "camudo@deco.cx"],
    [SELF, "ana@deco.cx"],
    [ROOM, "ana@deco.cx"],
    [ROOM, "camudo@deco.cx"],
    [GROUP, "ana@deco.cx"],
    [GROUP, "camudo@deco.cx"],
  ])
    sqlite.run(`INSERT INTO members VALUES (?, ?, NULL)`, [id, email]);
  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          args = values;
          return statement;
        },
        async run() {
          sqlite.query(sql).run(...(args as never[]));
          return { success: true };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
  const archive = (id: string, email: string, at = 10) =>
    sqlite.run(
      `UPDATE members SET archived_at = ? WHERE book_id = ? AND email = ?`,
      [at, id, email],
    );
  const archivedAt = (id: string, email: string) =>
    (
      sqlite
        .query(
          `SELECT archived_at FROM members WHERE book_id = ? AND email = ?`,
        )
        .get(id, email) as { archived_at: number | null }
    ).archived_at;
  return { sqlite, db, archive, archivedAt };
}

test("the Archive names a DM after the other person, for each side", () => {
  const { sqlite, archive } = world();
  archive(DM, "ana@deco.cx", 20);
  archive(DM, "camudo@deco.cx", 20);
  archive(ROOM, "ana@deco.cx", 10);
  const ana = sqlite.query(ARCHIVED_SQL).all("ana@deco.cx", "Você") as {
    id: string;
    title: string;
    dm: number;
  }[];
  expect(ana.map((r) => [r.id, r.title, r.dm])).toEqual([
    [DM, "camudo@deco.cx", 1],
    [ROOM, "Sala de teste", 0],
  ]);
  const camudo = sqlite.query(ARCHIVED_SQL).all("camudo@deco.cx", "You") as {
    title: string;
  }[];
  expect(camudo.map((r) => r.title)).toEqual(["Ana Souza"]);
});

test("your own DM in the Archive is You", () => {
  const { sqlite, archive } = world();
  archive(SELF, "ana@deco.cx");
  const rows = sqlite.query(ARCHIVED_SQL).all("ana@deco.cx", "You") as {
    title: string;
  }[];
  expect(rows.map((r) => r.title)).toEqual(["You"]);
});

test("/api/me counts only your archived DMs, not rooms or the other side", () => {
  const { sqlite, archive } = world();
  const count = (email: string) =>
    Object.values(
      sqlite.query(ARCHIVED_DMS_SQL).get(email) as Record<string, number>,
    )[0];
  expect(count("ana@deco.cx")).toBe(0);
  archive(DM, "ana@deco.cx");
  archive(ROOM, "ana@deco.cx");
  expect(count("ana@deco.cx")).toBe(1);
  expect(count("camudo@deco.cx")).toBe(0);
});

test("a new message brings an archived DM back for whoever archived it", async () => {
  const { db, archive, archivedAt } = world();
  archive(DM, "ana@deco.cx");
  archive(DM, "camudo@deco.cx");
  await unarchiveDm(db, DM);
  expect(archivedAt(DM, "ana@deco.cx")).toBeNull();
  expect(archivedAt(DM, "camudo@deco.cx")).toBeNull();
});

test("a new message in a room leaves its archive alone", async () => {
  const { db, archive, archivedAt } = world();
  archive(ROOM, "ana@deco.cx");
  await unarchiveDm(db, ROOM);
  expect(archivedAt(ROOM, "ana@deco.cx")).toBe(10);
});

test("a group conversation is archived with the DMs, under its own title, and counts even with no message", () => {
  const { sqlite, archive } = world();
  archive(GROUP, "ana@deco.cx");
  const rows = sqlite.query(ARCHIVED_SQL).all("ana@deco.cx", "Você") as {
    id: string;
    title: string;
    dm: number;
    group: number;
  }[];
  expect(rows.map((r) => [r.id, r.title, r.dm, r.group])).toEqual([
    [GROUP, "Ana, Camudo e Bia", 0, 1],
  ]);
  expect(
    Object.values(
      sqlite.query(ARCHIVED_DMS_SQL).get("ana@deco.cx") as Record<
        string,
        number
      >,
    )[0],
  ).toBe(1);
});
