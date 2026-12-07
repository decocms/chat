// The star on a room (members.favorite_at, per person): FAVORITE_SQL on a bun:sqlite stand-in for D1.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { FAVORITE_SQL } from "../src/favorite";

const ME = "ana@deco.cx";

function world() {
  const sqlite = new Database(":memory:");
  sqlite.run(
    `CREATE TABLE members (book_id TEXT, email TEXT, favorite_at INTEGER)`,
  );
  for (const id of ["aaaaaa", "bbbbbb", "cccccc"])
    sqlite.run(`INSERT INTO members VALUES (?, ?, NULL)`, [id, ME]);
  sqlite.run(`INSERT INTO members VALUES ('aaaaaa', 'bia@deco.cx', NULL)`);
  const star = (id: string, on: boolean, now: number, email = ME) =>
    sqlite.query(FAVORITE_SQL).run(on ? 1 : 0, now, email, id);
  const at = (id: string, email = ME) =>
    (
      sqlite
        .query(
          `SELECT favorite_at FROM members WHERE book_id = ? AND email = ?`,
        )
        .get(id, email) as { favorite_at: number | null }
    ).favorite_at;
  return { star, at };
}

test("a repeated star keeps the time of the first star, so the room does not move in Favoritos", () => {
  const { star, at } = world();
  star("aaaaaa", true, 100);
  star("bbbbbb", true, 200);
  star("aaaaaa", true, 300);
  expect(at("aaaaaa")).toBe(100);
  expect(at("bbbbbb")).toBe(200);
});

test("a new star comes after your last star, also when the clock is behind", () => {
  const { star, at } = world();
  star("aaaaaa", true, 500);
  star("bbbbbb", true, 400);
  expect(at("bbbbbb")).toBe(501);
});

test("taking the star away clears it for you only; a new star goes to the end", () => {
  const { star, at } = world();
  star("aaaaaa", true, 100, "bia@deco.cx");
  star("aaaaaa", true, 100);
  star("bbbbbb", true, 200);
  star("aaaaaa", false, 300);
  expect(at("aaaaaa")).toBeNull();
  expect(at("aaaaaa", "bia@deco.cx")).toBe(100);
  star("aaaaaa", true, 300);
  expect(at("aaaaaa")).toBe(300);
  expect(at("cccccc")).toBeNull();
});
