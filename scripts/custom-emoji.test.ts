// A company's custom emoji (src/customEmoji.ts, shared/customEmoji.ts): who adds and removes them, the key a reaction
// carries, and how an agent's `react` text becomes a reaction. D1 is a bun:sqlite stand-in, R2 a map.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import {
  addCustomEmoji,
  CUSTOM_EMOJI_SCHEMA,
  listCustomEmoji,
  reactionOf,
  removeCustomEmoji,
} from "../src/customEmoji";
import { ORG_DOMAINS_SCHEMA } from "../src/orgDomains";
import {
  customEmojiNameProblem,
  parseCustomEmoji,
  reactionLabel,
} from "../shared/customEmoji";

function d1(sqlite: Database) {
  return {
    prepare(sql: string) {
      let args: unknown[] = [];
      const statement = {
        bind(...values: unknown[]) {
          args = values;
          return statement;
        },
        async first() {
          return sqlite.query(sql).get(...(args as never[])) ?? null;
        },
        async all() {
          return { results: sqlite.query(sql).all(...(args as never[])) };
        },
        async run() {
          const r = sqlite.query(sql).run(...(args as never[]));
          return { meta: { changes: r.changes } };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
}

function world() {
  const sqlite = new Database(":memory:");
  sqlite.run(ORG_DOMAINS_SCHEMA);
  sqlite.run(CUSTOM_EMOJI_SCHEMA);
  // decocms.com is a verified alias of deco.cx: one company.
  sqlite.run(
    `INSERT INTO org_domains VALUES ('decocms.com', 'deco.cx', 't', 'a@deco.cx', 1, 2)`,
  );
  const files = new Map<string, ArrayBuffer>();
  const FILES = {
    put: async (key: string, value: ArrayBuffer) => void files.set(key, value),
    delete: async (key: string) => void files.delete(key),
  };
  return { store: { DB: d1(sqlite), FILES }, files };
}
const img = { type: "image/png", body: new ArrayBuffer(8) };

test("a company adds a custom emoji, its people see it, and its picture is at emoji/<org>/<name>", async () => {
  const { store, files } = world();
  const added = await addCustomEmoji(store, "hugo@deco.cx", "hugo", img, 5);
  expect(added).toEqual({
    name: "hugo",
    key: ":deco.cx/hugo:",
    added_by: "hugo@deco.cx",
    added_at: 5,
  });
  expect(files.has("emoji/deco.cx/hugo")).toBe(true);
  // The alias's people are the same company; another company and a free email see none.
  expect(
    (await listCustomEmoji(store.DB, "ana@decocms.com")).emoji.map(
      (e) => e.key,
    ),
  ).toEqual([":deco.cx/hugo:"]);
  expect(await listCustomEmoji(store.DB, "bia@farm.com.br")).toEqual({
    org: "farm.com.br",
    emoji: [],
  });
  expect(await listCustomEmoji(store.DB, "bia@gmail.com")).toEqual({
    org: null,
    emoji: [],
  });
});

test("a name in use, a bad name, a standard one and a free email are refused", async () => {
  const { store } = world();
  await addCustomEmoji(store, "hugo@deco.cx", "hugo", img);
  expect(await addCustomEmoji(store, "ana@deco.cx", "hugo", img)).toMatchObject(
    { status: 409 },
  );
  expect(
    await addCustomEmoji(store, "ana@deco.cx", "Hugo!", img),
  ).toMatchObject({ status: 400 });
  expect(await addCustomEmoji(store, "ana@deco.cx", "fire", img)).toMatchObject(
    { status: 400 },
  );
  expect(
    await addCustomEmoji(store, "ana@gmail.com", "ana", img),
  ).toMatchObject({ status: 400 });
  // Another company has its own :hugo:.
  expect(
    await addCustomEmoji(store, "bia@farm.com.br", "hugo", img),
  ).toMatchObject({ key: ":farm.com.br/hugo:" });
});

test("anyone of the company removes one; the picture goes with it", async () => {
  const { store, files } = world();
  await addCustomEmoji(store, "hugo@deco.cx", "hugo", img);
  expect(await removeCustomEmoji(store, "bia@farm.com.br", "hugo")).toBe(false);
  expect(await removeCustomEmoji(store, "ana@decocms.com", "hugo")).toBe(true);
  expect(files.size).toBe(0);
  expect(await removeCustomEmoji(store, "ana@deco.cx", "hugo")).toBe(false);
});

test("an agent's react text: an emoji as it is, a shortcode as its emoji, a :name: as its company's", async () => {
  const { store } = world();
  await addCustomEmoji(store, "hugo@deco.cx", "hugo", img);
  expect(await reactionOf(store.DB, "ana@deco.cx", "👍")).toBe("👍");
  expect(await reactionOf(store.DB, "ana@deco.cx", ":fire:")).toBe("🔥");
  expect(await reactionOf(store.DB, "ana@deco.cx", ":hugo:")).toBe(
    ":deco.cx/hugo:",
  );
  expect(await reactionOf(store.DB, "ana@deco.cx", ":deco.cx/hugo:")).toBe(
    ":deco.cx/hugo:",
  );
  expect(
    await reactionOf(store.DB, "bia@farm.com.br", ":hugo:"),
  ).toHaveProperty("error");
});

test("the key: only a domain and a name parse; the label is the :name:", () => {
  expect(parseCustomEmoji(":deco.cx/hugo:")).toEqual({
    org: "deco.cx",
    name: "hugo",
  });
  for (const bad of [
    "👍",
    ":hugo:",
    ":deco/hugo:",
    ":deco.cx/Hugo:",
    ":deco.cx/../x:",
    "deco.cx/hugo",
  ])
    expect(parseCustomEmoji(bad)).toBeNull();
  expect(reactionLabel(":deco.cx/hugo:")).toBe(":hugo:");
  expect(reactionLabel("👍")).toBe("👍");
  expect(customEmojiNameProblem("party_parrot")).toBeNull();
  expect(customEmojiNameProblem("100")).not.toBeNull();
});
