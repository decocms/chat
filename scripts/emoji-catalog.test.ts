import { afterEach, expect, test } from "bun:test";
import { EMOJI } from "../shared/emoji";
import data from "../web/features/composer/emojiData.json";
import {
  EMOJI_CATEGORIES,
  buildCatalog,
  emojiRows,
  emojiSupport,
  fallbackCatalog,
  foldText,
  loadEmojiCatalog,
  loadedEmojiCatalog,
  resetEmojiCatalog,
  searchEmoji,
  type EmojiData,
} from "../web/features/composer/emojiCatalog";
import {
  RECENT_EMOJIS,
  recentEmojis,
  rememberEmoji,
} from "../web/features/composer/emojiRecent";
import { catalog as writeCatalog } from "./emoji-catalog";

const full = data as unknown as EmojiData;
const all = buildCatalog(full);
const first = (query: string) => searchEmoji(all, query)[0]?.emoji;
const found = (query: string) => searchEmoji(all, query).map((i) => i.emoji);

afterEach(() => resetEmojiCatalog());

test("the catalog has every emoji in the nine categories, in the order of Slack and Discord, without parts", () => {
  expect(all.groups.map((group) => group.key)).toEqual([
    "smileys",
    "people",
    "nature",
    "food",
    "activities",
    "travel",
    "objects",
    "symbols",
    "flags",
  ]);
  expect(EMOJI_CATEGORIES.map((c) => c.key)).toEqual(
    all.groups.map((group) => group.key),
  );
  expect(all.all.length).toBeGreaterThan(1900);
  const nature = all.groups.find((g) => g.key === "nature")!.items;
  for (const animal of ["🐱", "🐶", "🦊", "🐙", "🦈", "🦋", "🐢"])
    expect(nature.map((i) => i.emoji)).toContain(animal);
  expect(all.groups[0].items[0].emoji).toBe("😀");
  // Skin tone swatches, hair parts and lone regional letters are not emojis to pick.
  for (const part of ["🏻", "🦰", "🇦"])
    expect(all.byEmoji.has(part)).toBe(false);
  // The default (yellow) only: no skin tone variants.
  expect([...all.byEmoji.keys()].some((e) => /\u{1F3FB}/u.test(e))).toBe(false);
  // Every :shortcode: of shared/emoji.ts is in the catalog, with its code first.
  for (const [name, emoji] of Object.entries(EMOJI)) {
    expect(all.byEmoji.get(emoji)?.codes).toContain(name);
  }
  expect(all.byEmoji.get("🐱")).toMatchObject({
    pt: "rosto de gato",
    en: "cat face",
  });
});

test("the search finds Portuguese and English names, without accents, and the :shortcodes:", () => {
  expect(first("gato")).toBe("🐈");
  expect(found("gato")).toContain("🐱");
  expect(found("cat").slice(0, 2).sort()).toEqual(["🐈", "🐱"].sort());
  expect(first("cachorro")).toBe("🐕");
  expect(found("dog").slice(0, 2).sort()).toEqual(["🐕", "🐶"].sort());
  expect(first("coração")).toBe("❤️");
  expect(first("coracao")).toBe("❤️");
  expect(first("heart")).toBe("❤️");
  expect(first("foguete")).toBe("🚀");
  expect(first("brasil")).toBe("🇧🇷");
  // Shortcodes: shared/emoji.ts, Slack's, with or without the colons, and spaces for underscores.
  expect(first(":fire:")).toBe("🔥");
  expect(first("thumbsup")).toBe("👍");
  expect(first("+1")).toBe("👍");
  expect(first("thumbs up")).toBe("👍");
  expect(first("tada")).toBe("🎉");
  // Keywords count too, after the names.
  expect(found("kkk")).toContain("😂");
  expect(searchEmoji(all, "zzzz-not-an-emoji")).toEqual([]);
  expect(searchEmoji(all, "  ")).toBe(all.all);
  expect(foldText("Coração_Partido")).toBe("coracao partido");
});

test("before the list loads, the fixed :shortcode: set stands in and its search works", () => {
  const fixed = fallbackCatalog();
  expect(fixed.groups).toEqual([]);
  expect(fixed.all.map((i) => i.emoji)).toEqual([
    ...new Set(Object.values(EMOJI)),
  ]);
  expect(searchEmoji(fixed, ":thumbsup:").map((i) => i.emoji)).toContain("👍");
  expect(searchEmoji(fixed, "fire")[0].emoji).toBe("🔥");
});

test("the list loads once; a failed load keeps nothing and the next open tries again", async () => {
  let calls = 0;
  const failing = () => {
    calls++;
    return Promise.reject(new Error("offline"));
  };
  await expect(loadEmojiCatalog(failing)).rejects.toThrow("offline");
  expect(loadedEmojiCatalog()).toBeNull();
  const working = () => {
    calls++;
    return Promise.resolve({ default: full });
  };
  const [a, b] = await Promise.all([
    loadEmojiCatalog(working),
    loadEmojiCatalog(working),
  ]);
  expect(a).toBe(b);
  expect(calls).toBe(2);
  expect(loadedEmojiCatalog()).toBe(a);
  expect(await loadEmojiCatalog(failing)).toBe(a);
  expect(calls).toBe(2);
  // The default loader: the JSON chunk.
  resetEmojiCatalog();
  expect((await loadEmojiCatalog()).all.length).toBe(all.all.length);
});

test("a new emoji that the system cannot draw is left out; without a canvas every emoji stays", () => {
  const sample: EmojiData = {
    source: "test",
    groups: [
      {
        key: "nature",
        rows: [
          ["🐱", "rosto de gato", "cat face", "", "cat"],
          ["🫍", "orca", "orca", "", "", 17],
        ],
      },
    ],
  };
  expect(
    buildCatalog(sample, (emoji) => emoji !== "🫍").all.map((i) => i.emoji),
  ).toEqual(["🐱"]);
  // happy-dom and Bun have no 2D canvas.
  expect(emojiSupport(undefined)("🫍")).toBe(true);
  expect(buildCatalog(sample).all.map((i) => i.emoji)).toEqual(["🐱", "🫍"]);
});

test("the grid draws rows of eight", () => {
  expect(emojiRows([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 8)).toEqual([
    [1, 2, 3, 4, 5, 6, 7, 8],
    [9, 10],
  ]);
  expect(emojiRows([], 8)).toEqual([]);
});

test("recent emojis are kept per account, newest first, and a blocked storage loses only the row", () => {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
  expect(recentEmojis("ana@example.test", storage)).toEqual([]);
  rememberEmoji("ana@example.test", "🔥", storage);
  rememberEmoji("ana@example.test", "🐱", storage);
  rememberEmoji("ana@example.test", "🔥", storage);
  expect(recentEmojis("ana@example.test", storage)).toEqual(["🔥", "🐱"]);
  expect(recentEmojis("bruno@example.test", storage)).toEqual([]);
  for (let i = 0; i < 40; i++)
    rememberEmoji("ana@example.test", String(i), storage);
  expect(recentEmojis("ana@example.test", storage)).toHaveLength(RECENT_EMOJIS);
  expect(rememberEmoji(undefined, "🔥", storage)).toEqual([]);
  map.set("vb.emoji.recent.ana@example.test", "{not json");
  expect(recentEmojis("ana@example.test", storage)).toEqual([]);
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  expect(recentEmojis("ana@example.test", blocked)).toEqual([]);
  expect(rememberEmoji("ana@example.test", "🔥", blocked)).toEqual(["🔥"]);
});

test("the generator keeps the data compact: both names, the tags not in the names, Slack codes, new versions", () => {
  const out = writeCatalog(
    [
      {
        hexcode: "1F431",
        emoji: "🐱",
        label: "cat face",
        tags: ["cat", "face", "kitten"],
        group: 3,
        order: 2,
        version: 0.6,
      },
      {
        hexcode: "1FACD",
        emoji: "🫍",
        label: "orca",
        tags: ["whale"],
        group: 3,
        order: 1,
        version: 17,
      },
      {
        hexcode: "1F3FB",
        emoji: "🏻",
        label: "light skin tone",
        group: 2,
        order: 0,
        version: 1,
      },
    ],
    [
      {
        hexcode: "1F431",
        label: "rosto de gato",
        tags: ["gatinho", "Gato"],
      },
      { hexcode: "1FACD", label: "orca", tags: ["baleia"] },
      { hexcode: "1F3FB", label: "pele clara" },
    ],
    { "1F431": "cat", "1FACD": ["orca", "killer_whale"] },
  );
  const nature = out.groups.find((group) => group.key === "nature")!;
  expect(nature.rows).toEqual([
    ["🫍", "orca", "orca", "baleia whale", "orca killer_whale", 17],
    ["🐱", "rosto de gato", "cat face", "gatinho kitten", "cat"],
  ]);
  expect(out.groups.flatMap((g) => g.rows).length).toBe(2);
});
