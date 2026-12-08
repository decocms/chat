import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Writes web/features/composer/emojiData.json, the picker's list of every emoji, from emojibase-data (MIT,
// https://github.com/milesj/emojibase). The files are copied from the npm package on jsDelivr at a pinned version
// and checked by SHA-256, so emojibase-data is not a dependency. The browser loads the JSON only when a picker opens.
// Run `bun scripts/emoji-catalog.ts` after you change the version or the format. `--check` fails if the committed
// JSON is different.
const VERSION = "18.0.0";
const SOURCES = {
  "en/data.json":
    "f8c561877ac08c3a33c96d1c02fd064b1dfbe24ddce8b6fd243ecb346ce96913",
  "pt/compact.json":
    "2f8a6cda5fb06a80bfefe17075d8389c6c2b0f5d123b1336df5b1ba96132836b",
  "en/shortcodes/iamcal.json":
    "15936541759b97092e1dc8d37f043ebec0a93105745a2c4ed7268f1388b72fb7",
} as const;
/** The picker's categories, in the order of Slack and Discord. The numbers are emojibase's groups. */
export const CATALOG_GROUPS = [
  ["smileys", 0],
  ["people", 1],
  ["nature", 3],
  ["food", 4],
  ["activities", 6],
  ["travel", 5],
  ["objects", 7],
  ["symbols", 8],
  ["flags", 9],
] as const;
/** Emoji versions from this one on get their version in the row: the picker hides them where the system cannot draw them. */
const NEW_FROM = 13;

const root = join(import.meta.dirname, "..");
export const catalogPath = join(root, "web/features/composer/emojiData.json");

type EnRow = {
  hexcode: string;
  emoji: string;
  label: string;
  tags?: string[];
  group?: number;
  order?: number;
  version: number;
};
type PtRow = { hexcode: string; label: string; tags?: string[] };

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (text: string) =>
  fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

async function source(path: keyof typeof SOURCES): Promise<unknown> {
  const url = `https://cdn.jsdelivr.net/npm/emojibase-data@${VERSION}/${path}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== SOURCES[path])
    throw new Error(`${url}: SHA-256 ${digest}, expected ${SOURCES[path]}`);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** One row: [emoji, Portuguese label, English label, search words, Slack shortcodes, version (new emojis only)]. */
export type CatalogRow =
  | [string, string, string, string, string]
  | [string, string, string, string, string, number];

export function catalog(
  en: EnRow[],
  pt: PtRow[],
  slack: Record<string, string | string[]>,
) {
  const ptByHex = new Map(pt.map((row) => [row.hexcode, row]));
  const groups = CATALOG_GROUPS.map(([key, group]) => {
    const rows = en
      .filter((row) => row.group === group)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((row): CatalogRow => {
        const local = ptByHex.get(row.hexcode);
        if (!local) throw new Error(`No Portuguese row for ${row.hexcode}`);
        const named = new Set([...words(local.label), ...words(row.label)]);
        // The tags in both languages, folded, without the words that the labels already have.
        const tags = [
          ...new Set(
            [...(local.tags ?? []), ...(row.tags ?? [])].flatMap(words),
          ),
        ].filter((word) => !named.has(word));
        const codes = slack[row.hexcode] ?? [];
        const out: CatalogRow = [
          row.emoji,
          local.label,
          row.label,
          tags.join(" "),
          (typeof codes === "string" ? [codes] : codes).join(" "),
        ];
        return row.version >= NEW_FROM ? [...out, row.version] : out;
      });
    return { key, rows };
  });
  return { source: `emojibase-data ${VERSION}`, groups };
}

export function serialize(value: ReturnType<typeof catalog>) {
  // One group per line, so a version bump shows a readable diff per category.
  const groups = value.groups.map(
    (group) =>
      `{"key":${JSON.stringify(group.key)},"rows":[${group.rows
        .map((row) => JSON.stringify(row))
        .join(",")}]}`,
  );
  return `{"source":${JSON.stringify(value.source)},"groups":[\n${groups.join(",\n")}\n]}\n`;
}

if (import.meta.main) {
  const [en, pt, slack] = await Promise.all([
    source("en/data.json"),
    source("pt/compact.json"),
    source("en/shortcodes/iamcal.json"),
  ]);
  const text = serialize(
    catalog(
      en as EnRow[],
      pt as PtRow[],
      slack as Record<string, string | string[]>,
    ),
  );
  if (process.argv.includes("--check")) {
    if (readFileSync(catalogPath, "utf8") !== text) {
      console.error(
        "web/features/composer/emojiData.json is out of date: run bun scripts/emoji-catalog.ts",
      );
      process.exit(1);
    }
  } else {
    writeFileSync(catalogPath, text);
    console.log(`wrote ${catalogPath} (${text.length} bytes)`);
  }
}
