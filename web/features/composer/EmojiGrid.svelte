<script lang="ts">
  // The emoji search and grid, inside EmojiPicker: a popover next to the 🙂 that opened it, or a phone's sheet.
  // Every emoji by category, with a jump bar like Slack's and Discord's; the list loads on the first open (its own
  // chunk) and the fixed :shortcode: set shows until then. One grid row per line: a row off screen skips layout and
  // paint (content-visibility), so the ~1900 emojis scroll smoothly.
  import { onMount } from "svelte";
  import Input from "../../lib/studio/Input.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import { cn } from "../../lib/studio/utils";
  import {
    EMOJI_CATEGORIES,
    emojiRows,
    fallbackCatalog,
    foldText,
    loadEmojiCatalog,
    loadedEmojiCatalog,
    searchEmoji,
    type EmojiCatalog,
    type EmojiItem,
  } from "./emojiCatalog";
  import { recentEmojis, rememberEmoji } from "./emojiRecent";
  import { companyEmoji, refreshCompanyEmoji } from "./companyEmoji";
  import ReactionEmoji from "./ReactionEmoji.svelte";
  import { settingsHref } from "../account/settings";
  import { parseCustomEmoji } from "../../../shared/customEmoji";
  let {
    t,
    onpick,
    account,
    company = false,
    sheet = false,
    search = $bindable(null),
    grid = $bindable(null),
  }: {
    t: (text: string) => string;
    onpick: (value: string) => void;
    /** Whose recent emojis to show and keep (Recentes). Without it, the picker has no Recentes. */
    account?: string;
    /** Also your company's custom emoji (src/customEmoji.ts): reactions only, a message's text does not draw them. */
    company?: boolean;
    /** In the phone's sheet (its background), not the popover. */
    sheet?: boolean;
    search?: HTMLInputElement | null;
    grid?: HTMLDivElement | null;
  } = $props();
  /** Emojis per grid row. */
  const COLUMNS = 8;
  const english =
    typeof document !== "undefined" &&
    document.documentElement.lang.startsWith("en");
  const names: Record<string, string> = $derived({
    recent: t("Recentes"),
    company: t("Da empresa"),
    smileys: t("Rostos e emoções"),
    people: t("Pessoas"),
    nature: t("Animais e natureza"),
    food: t("Comida e bebida"),
    activities: t("Atividades"),
    travel: t("Viagens e lugares"),
    objects: t("Objetos"),
    symbols: t("Símbolos"),
    flags: t("Bandeiras"),
  });
  const fallback = fallbackCatalog();
  let query = $state(""),
    catalog = $state.raw<EmojiCatalog | null>(loadedEmojiCatalog()),
    active = $state("");
  const recent = $derived(recentEmojis(account));
  let alive = true;
  onMount(() => {
    if (company) void refreshCompanyEmoji();
    if (!catalog)
      loadEmojiCatalog().then(
        (loaded) => {
          if (alive) catalog = loaded;
        },
        // The fixed set stays; the next open tries again.
        () => {},
      );
    return () => {
      alive = false;
    };
  });
  type Section = {
    key: string;
    icon?: IconName;
    items: EmojiItem[];
  };
  // Your company's custom emoji as picker items: the key is what a reaction carries, the :name: what you search.
  const custom = $derived(
    company
      ? ($companyEmoji?.emoji ?? []).map((e): EmojiItem => ({
          emoji: e.key,
          pt: `:${e.name}:`,
          en: `:${e.name}:`,
          codes: [],
          common: Infinity,
          names: [foldText(e.name.replace(/_/g, " "))],
          words: [],
          tags: [],
        }))
      : [],
  );
  const results = $derived.by(() => {
    if (!query.trim()) return null;
    const needle = foldText(query.replace(/[:_]/g, " ")).trim();
    return [
      ...custom.filter((item) => item.names[0]!.includes(needle)),
      ...searchEmoji(catalog ?? fallback, query),
    ];
  });
  const sections = $derived.by((): Section[] => {
    if (!catalog) return [{ key: "all", items: fallback.all }];
    const loaded = catalog;
    const mine = recent.flatMap((emoji) => loaded.byEmoji.get(emoji) ?? []);
    return [
      ...(mine.length
        ? [{ key: "recent", icon: "clock" as const, items: mine }]
        : []),
      // Shown with no emoji too, so its link to add one is there.
      ...(company && $companyEmoji?.org
        ? [{ key: "company", icon: "users-01" as const, items: custom }]
        : []),
      ...EMOJI_CATEGORIES.flatMap((category) => {
        const group = loaded.groups.find((g) => g.key === category.key);
        return group?.items.length
          ? [{ key: category.key, icon: category.icon, items: group.items }]
          : [];
      }),
    ];
  });
  const first = $derived(results ? results[0] : sections[0]?.items[0]);
  // The name a screen reader says and the tooltip: the name in your language and its :shortcode:. The fixed set has
  // only the shortcode.
  const label = (item: EmojiItem) =>
    catalog || !item.codes[0]
      ? english
        ? item.en
        : item.pt
      : `:${item.codes[0]}:`;
  const title = (item: EmojiItem) =>
    catalog && item.codes[0]
      ? `${label(item)} :${item.codes[0]}:`
      : label(item);
  function choose(item: EmojiItem) {
    // Recentes keeps only standard emoji: it is also the composer's, which has no custom ones.
    if (!parseCustomEmoji(item.emoji)) rememberEmoji(account, item.emoji);
    onpick(item.emoji);
  }
  const sectionsInGrid = () =>
    grid
      ? [...grid.querySelectorAll<HTMLElement>("[data-emoji-category]")]
      : [];
  function jump(key: string) {
    const section = sectionsInGrid().find(
      (el) => el.dataset.emojiCategory === key,
    );
    if (!grid || !section) return;
    grid.scrollTop = section.offsetTop;
    active = key;
  }
  /** The category at the top of the grid lights its button in the jump bar. */
  function track() {
    if (!grid || results) return;
    const top = grid.scrollTop + 1;
    let current = sections[0]?.key ?? "";
    for (const section of sectionsInGrid())
      if (section.offsetTop <= top) current = section.dataset.emojiCategory!;
    active = current;
  }
  /** The arrows move between the emojis (up and down by row, also across categories); up from the first row goes
   *  back to the search. */
  function arrows(event: KeyboardEvent) {
    const cell = event.target as HTMLElement;
    if (!grid || !cell.dataset.emoji) return;
    const row = cell.parentElement!,
      column = [...row.children].indexOf(cell);
    let next: Element | null | undefined = null;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      const cells = [...grid.querySelectorAll("[data-emoji]")];
      next = cells[cells.indexOf(cell) + (event.key === "ArrowRight" ? 1 : -1)];
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      const rows = [...grid.querySelectorAll("[data-emoji-row]")];
      const other =
        rows[rows.indexOf(row) + (event.key === "ArrowDown" ? 1 : -1)];
      next = other
        ? other.children[Math.min(column, other.children.length - 1)]
        : event.key === "ArrowUp"
          ? search
          : null;
    } else return;
    if (next instanceof HTMLElement) {
      event.preventDefault();
      next.focus();
    }
  }
  const CELL =
    "inline-flex size-full cursor-pointer scroll-mt-7 items-center justify-center rounded-md text-xl leading-none outline-none hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2";
  const ROW = `grid h-9 grid-cols-8 [content-visibility:auto]`;
</script>

{#snippet cells(items: EmojiItem[])}
  {#each emojiRows(items, COLUMNS) as row, index (index)}<div
      data-emoji-row
      class={ROW}
    >
      {#each row as item (item.emoji)}<button
          type="button"
          data-emoji={item.emoji}
          aria-label={label(item)}
          title={title(item)}
          class={CELL}
          onclick={() => choose(item)}
          ><ReactionEmoji emoji={item.emoji} class="size-6" /></button
        >{/each}
    </div>{/each}
{/snippet}

<Input
  type="text"
  inputmode="search"
  bind:ref={search}
  aria-label={t("Buscar emoji…")}
  placeholder={t("Buscar emoji…")}
  value={query}
  oninput={(event) => {
    query = event.currentTarget.value;
    if (grid) grid.scrollTop = 0;
  }}
  onkeydown={(event) => {
    if (event.key === "Enter" && first) {
      event.preventDefault();
      choose(first);
    } else if (event.key === "ArrowDown") {
      const cell = grid?.querySelector<HTMLElement>("[data-emoji]");
      if (cell) {
        event.preventDefault();
        cell.focus();
      }
    }
  }}
/>
{#if catalog && !results}<div
    role="group"
    aria-label={t("Categorias de emoji")}
    data-emoji-jump
    class="flex items-center justify-between"
  >
    {#each sections as section (section.key)}{#if section.icon}<IconButton
          label={names[section.key]}
          aria-pressed={(active || sections[0]?.key) === section.key}
          data-emoji-jump-to={section.key}
          class="text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
          onclick={() => jump(section.key)}
          ><Icon icon={section.icon} size={16} /></IconButton
        >{/if}{/each}
  </div>{/if}
<!-- svelte-ignore a11y_no_static_element_interactions: the arrows only move focus between the emoji buttons inside. -->
<div
  bind:this={grid}
  data-emoji-grid
  data-emoji-loaded={catalog ? "" : undefined}
  class={cn(
    "relative -mx-1 overflow-y-auto overscroll-contain px-1",
    sheet ? "h-96 max-h-[60dvh]" : "h-72",
  )}
  onscroll={track}
  onkeydown={arrows}
>
  {#if results}{#if results.length}{@render cells(results)}{:else}<p
        class="px-1 py-6 text-center text-sm text-muted-foreground"
      >
        {t("Nenhum emoji encontrado")}
      </p>{/if}{:else}{#each sections as section (section.key)}<section
        data-emoji-category={section.key}
      >
        {#if section.key in names}<h3
            class={cn(
              "sticky top-0 z-10 flex h-7 items-center px-1 text-xs font-medium text-muted-foreground",
              sheet ? "bg-background" : "bg-popover",
            )}
          >
            {names[section.key]}
          </h3>{/if}
        {@render cells(section.items)}
        {#if section.key === "company"}<a
            href={settingsHref("emoji")}
            data-nav
            data-add-custom-emoji
            class="flex h-8 items-center px-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >{t("Adicionar emoji da empresa")}</a
          >{/if}
      </section>{/each}{/if}
</div>
