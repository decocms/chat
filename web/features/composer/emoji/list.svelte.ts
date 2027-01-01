import { untrack } from "svelte";
import type { IconName } from "../../../lib/studio/icons";
import {
  EMOJI_CATEGORIES,
  fallbackCatalog,
  loadedEmojiCatalog,
  loadEmojiCatalog,
  searchEmoji,
  type EmojiCatalog,
  type EmojiItem,
} from "../emojiCatalog";
import { recentEmojis } from "../emojiRecent";

/** One group of the grid: your recent ones, a category, or the fixed set while the list loads (no icon). */
export type EmojiGroup = {
  key: string;
  icon?: IconName;
  items: EmojiItem[];
};
function groupsOf(catalog: EmojiCatalog, recent: string[]): EmojiGroup[] {
  const mine = recent.flatMap((emoji) => catalog.byEmoji.get(emoji) ?? []);
  return [
    ...(mine.length
      ? [{ key: "recent", icon: "clock" as const, items: mine }]
      : []),
    ...EMOJI_CATEGORIES.flatMap((category) => {
      const group = catalog.groups.find((g) => g.key === category.key);
      return group?.items.length
        ? [{ key: category.key, icon: category.icon, items: group.items }]
        : [];
    }),
  ];
}
/** The emojis that the picker shows: the groups, or what the search finds. */
export class EmojiList {
  query = $state("");
  #loaded = $state.raw<EmojiCatalog | null>(loadedEmojiCatalog());
  #fixed = fallbackCatalog();
  #account: () => string | undefined;
  #recent = $derived.by(() => recentEmojis(this.#account()));
  results = $derived.by(() =>
    this.query.trim()
      ? searchEmoji(this.#loaded ?? this.#fixed, this.query)
      : null,
  );
  groups = $derived.by((): EmojiGroup[] =>
    this.#loaded
      ? groupsOf(this.#loaded, this.#recent)
      : [{ key: "all", items: this.#fixed.all }],
  );
  constructor(account: () => string | undefined) {
    this.#account = account;
    $effect(() => untrack(() => this.#load()));
  }
  /** Every emoji is here, with its names: not the fixed set. */
  get loaded() {
    return !!this.#loaded;
  }
  /** What Enter picks. */
  get first() {
    return this.results ? this.results[0] : this.groups[0]?.items[0];
  }
  #load() {
    let alive = true;
    if (!this.#loaded)
      loadEmojiCatalog().then(
        (catalog) => {
          if (alive) this.#loaded = catalog;
        },
        // The fixed set stays; the next open tries again.
        () => {},
      );
    return () => {
      alive = false;
    };
  }
}
