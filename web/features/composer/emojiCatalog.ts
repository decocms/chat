// Every emoji for the picker (EmojiGrid): the list loads on the first open (emojiData.json, its own chunk, from
// emojibase-data: see scripts/emoji-catalog.ts), the search reads its Portuguese and English names and the
// :shortcodes:. Until it loads, the picker shows the fixed :shortcode: set of shared/emoji.ts (`fallbackCatalog`).
import type { IconName } from "../../lib/studio/icons";
import { EMOJI } from "../../../shared/emoji";

export type EmojiCategory =
  | "smileys"
  | "people"
  | "nature"
  | "food"
  | "activities"
  | "travel"
  | "objects"
  | "symbols"
  | "flags";
/** The picker's categories, in order, with the icon of the jump bar (EmojiGrid names them). */
export const EMOJI_CATEGORIES: readonly {
  key: EmojiCategory;
  icon: IconName;
}[] = [
  { key: "smileys", icon: "face-smile" },
  { key: "people", icon: "user-01" },
  { key: "nature", icon: "feather" },
  { key: "food", icon: "shopping-cart-01" },
  { key: "activities", icon: "trophy-01" },
  { key: "travel", icon: "plane" },
  { key: "objects", icon: "lightbulb-02" },
  { key: "symbols", icon: "heart" },
  { key: "flags", icon: "flag-01" },
];

export type EmojiItem = {
  emoji: string;
  /** The Portuguese name. */
  pt: string;
  /** The English name. */
  en: string;
  /** Its :shortcodes: (shared/emoji.ts first, then Slack's), without the colons. */
  codes: readonly string[];
  /** Its place in shared/emoji.ts (the emojis that people use most, the most used first), else Infinity. It goes
   *  first among equal matches. */
  common: number;
  /** Emoji version, only for the newest ones (13 and later): a system may not draw them. */
  version?: number;
  /** Folded names and words, for the search. */
  names: readonly string[];
  words: readonly string[];
  tags: readonly string[];
};
export type EmojiGroup = { key: EmojiCategory; items: EmojiItem[] };
export type EmojiCatalog = {
  groups: EmojiGroup[];
  all: EmojiItem[];
  byEmoji: ReadonlyMap<string, EmojiItem>;
};
/** emojiData.json: [emoji, Portuguese name, English name, search words, Slack shortcodes, version?]. */
export type EmojiData = {
  source: string;
  groups: {
    key: string;
    rows: (
      | [string, string, string, string, string]
      | [string, string, string, string, string, number]
    )[];
  }[];
};

/** Lower case, no accents: "Coração" and "coracao" are the same word. */
export const foldText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[_\s]+/g, " ")
    .trim();
const splitWords = (text: string) =>
  foldText(text)
    .split(/[^\p{L}\p{N}+-]+/u)
    .filter(Boolean);

/** The :shortcodes: of shared/emoji.ts, by emoji, in its order. */
const fixedCodes = (() => {
  const out = new Map<string, string[]>();
  for (const [name, emoji] of Object.entries(EMOJI))
    out.set(emoji, [...(out.get(emoji) ?? []), name]);
  return out;
})();
const fixedOrder = new Map(
  [...fixedCodes.keys()].map((emoji, i) => [emoji, i]),
);

function item(
  emoji: string,
  pt: string,
  en: string,
  tags: string,
  slack: readonly string[],
  version?: number,
): EmojiItem {
  const fixed = fixedCodes.get(emoji) ?? [];
  const codes = [...new Set([...fixed, ...slack])];
  return {
    emoji,
    pt,
    en,
    codes,
    common: fixedOrder.get(emoji) ?? Infinity,
    ...(version ? { version } : {}),
    names: [foldText(pt), foldText(en)],
    words: [...new Set([...splitWords(pt), ...splitWords(en)])],
    tags: tags ? tags.split(" ") : [],
  };
}

export function buildCatalog(
  data: EmojiData,
  supported: (emoji: string) => boolean = () => true,
): EmojiCatalog {
  const known = new Set<string>(EMOJI_CATEGORIES.map((c) => c.key));
  const groups: EmojiGroup[] = [];
  for (const group of data.groups) {
    if (!known.has(group.key)) continue;
    const items = group.rows
      .filter(([emoji, , , , , version]) => !version || supported(emoji))
      .map(([emoji, pt, en, tags, slack, version]) =>
        item(emoji, pt, en, tags, slack ? slack.split(" ") : [], version),
      );
    groups.push({ key: group.key as EmojiCategory, items });
  }
  const all = groups.flatMap((group) => group.items);
  return { groups, all, byEmoji: new Map(all.map((i) => [i.emoji, i])) };
}

/** The fixed :shortcode: set (shared/emoji.ts), while the full list loads or when it fails to load. */
export const fallbackCatalog = (): EmojiCatalog => {
  const all = [...fixedCodes].map(([emoji, names]) => {
    const name = names[0].replace(/_/g, " ");
    return item(emoji, name, name, "", []);
  });
  return { groups: [], all, byEmoji: new Map(all.map((i) => [i.emoji, i])) };
};

/** Best match first: an exact name or :shortcode:, then a name that starts with the text, a word of the name, a
 *  shortcode, a keyword, and last any part. Among equals, the common emojis first (in the order of shared/emoji.ts),
 *  then the Unicode order. */
function rank(entry: EmojiItem, needle: string, code: string) {
  if (entry.codes.includes(code) || entry.names.includes(needle)) return 0;
  if (entry.names.some((name) => name.startsWith(needle))) return 1;
  if (entry.words.some((word) => word.startsWith(needle))) return 2;
  if (entry.codes.some((name) => name.startsWith(code))) return 3;
  if (entry.tags.some((tag) => tag.startsWith(needle))) return 4;
  if (
    entry.names.some((name) => name.includes(needle)) ||
    entry.codes.some((name) => name.includes(code))
  )
    return 5;
  return -1;
}
export function searchEmoji(catalog: EmojiCatalog, query: string) {
  const needle = foldText(query.replace(/:/g, " "));
  if (!needle) return catalog.all;
  const code = needle.replace(/ /g, "_");
  const found: { entry: EmojiItem; tier: number; index: number }[] = [];
  catalog.all.forEach((entry, index) => {
    const tier = rank(entry, needle, code);
    if (tier >= 0) found.push({ entry, tier, index });
  });
  found.sort(
    (a, b) =>
      a.tier - b.tier ||
      (a.entry.common === b.entry.common
        ? 0
        : a.entry.common < b.entry.common
          ? -1
          : 1) ||
      a.index - b.index,
  );
  return found.map((hit) => hit.entry);
}

/** Splits a list into rows of `size`: the grid draws one row per line, so a row off screen costs nothing. */
export function emojiRows<T>(items: readonly T[], size: number) {
  const rows: T[][] = [];
  for (let at = 0; at < items.length; at += size)
    rows.push(items.slice(at, at + size));
  return rows;
}

/** Can this system draw the emoji as one color picture? Off for a newer emoji than its font (an empty box, or two
 *  pictures for a joined one). Without a canvas (tests), every emoji passes. */
export function emojiSupport(doc: Document | undefined = globalThis.document) {
  const width = 20,
    height = 25;
  let context: CanvasRenderingContext2D | null = null;
  try {
    const canvas = doc?.createElement("canvas");
    if (canvas) {
      canvas.width = width * 2;
      canvas.height = height;
      context = canvas.getContext("2d", { willReadFrequently: true });
    }
  } catch {
    context = null;
  }
  if (!context) return () => true;
  const ctx = context;
  ctx.font = "12px Arial, sans-serif";
  ctx.textBaseline = "top";
  return (emoji: string) => {
    try {
      ctx.clearRect(0, 0, width * 2, height);
      // A color picture keeps its colors; a missing glyph takes the fill color. Draw it red, then blue.
      ctx.fillStyle = "#f00";
      ctx.fillText(emoji, 0, 0);
      ctx.fillStyle = "#00f";
      ctx.fillText(emoji, width, 0);
      const left = ctx.getImageData(0, 0, width, height).data;
      let at = 0;
      while (at < left.length && !left[at + 3]) at += 4;
      if (at >= left.length) return false;
      const x = width + ((at / 4) % width),
        y = Math.floor(at / 4 / width);
      const right = ctx.getImageData(x, y, 1, 1).data;
      if (left[at] !== right[0] || left[at + 2] !== right[2]) return false;
      return ctx.measureText(emoji).width < width;
    } catch {
      return true;
    }
  };
}

let loaded: EmojiCatalog | null = null,
  pending: Promise<EmojiCatalog> | null = null;
/** The full list once it loaded (synchronous, for a picker that opens again). */
export const loadedEmojiCatalog = () => loaded;
/** Loads the full list once (its own chunk). A failure is not kept: the next open tries again. */
export function loadEmojiCatalog(
  load: () => Promise<{ default: EmojiData }> = () =>
    // JSON gives the rows as plain arrays; scripts/emoji-catalog.ts writes them in the EmojiData shape.
    import("./emojiData.json") as Promise<unknown> as Promise<{
      default: EmojiData;
    }>,
): Promise<EmojiCatalog> {
  if (loaded) return Promise.resolve(loaded);
  pending ??= load().then(
    (module) => (loaded = buildCatalog(module.default, emojiSupport())),
    (error: unknown) => {
      pending = null;
      throw error;
    },
  );
  return pending;
}
/** Tests: forget the loaded list. */
export function resetEmojiCatalog() {
  loaded = null;
  pending = null;
}
