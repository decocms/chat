<script lang="ts">
  // The GIF tab of the composer's emoji picker (EmojiPicker.svelte): the popular GIFs when it opens, a search (it waits
  // until you stop typing), and the next page when you scroll to the end. Each GIF shows its small preview file,
  // loaded only when it comes into view. A click hands the GIF to `onpick`, which puts it into the draft; the tile
  // shows a spinner until that is done. Without a provider key on the server (503) the tab says that GIFs are off.
  import { onMount } from "svelte";
  import Input from "../../lib/studio/Input.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import EmptyState from "../../lib/studio/EmptyState.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { Gif } from "../../../shared/schemas";
  import { loadGifs, type GifsLoad } from "./gifApi";
  let {
    t,
    onpick,
    load = loadGifs,
    sheet = false,
    search = $bindable(null),
    grid = $bindable(null),
  }: {
    t: (text: string) => string;
    /** Puts the GIF into the draft: null when done, else the error to show. */
    onpick: (gif: Gif) => Promise<string | null>;
    load?: GifsLoad;
    /** In the phone's sheet (its background), not the popover. */
    sheet?: boolean;
    search?: HTMLInputElement | null;
    grid?: HTMLDivElement | null;
  } = $props();
  /** The wait after the last key before the search goes. */
  const DEBOUNCE_MS = 300;
  let query = $state(""),
    // The text of the list on screen ("" = the popular GIFs).
    shown = "",
    items = $state.raw<Gif[]>([]),
    next = $state<string | null>(null),
    attribution = $state<string | null>(null),
    status = $state<"loading" | "ready" | "off" | "error">("loading"),
    more = $state<"idle" | "loading" | "error">("idle"),
    sending = $state<string | null>(null),
    issue = $state(""),
    sentinel = $state<HTMLElement | null>(null);
  let alive = true,
    asked = 0,
    controller: AbortController | null = null,
    timer: ReturnType<typeof setTimeout> | undefined;
  async function fetchPage(q: string, pos?: string) {
    controller?.abort();
    const mine = new AbortController(),
      ask = ++asked;
    controller = mine;
    if (pos) more = "loading";
    else {
      shown = q;
      status = "loading";
      more = "idle";
      items = [];
      next = null;
      if (grid) grid.scrollTop = 0;
    }
    const answer = await load(q, pos, mine.signal);
    if (!alive || ask !== asked) return;
    if (answer.kind === "off") {
      status = "off";
      more = "idle";
      return;
    }
    if (answer.kind === "error") {
      if (pos) more = "error";
      else status = "error";
      return;
    }
    const known = new Set(pos ? items.map((gif) => gif.id) : []);
    items = pos
      ? [...items, ...answer.page.results.filter((gif) => !known.has(gif.id))]
      : answer.page.results;
    next = answer.page.next;
    attribution = answer.page.attribution;
    status = "ready";
    more = "idle";
  }
  function loadMore() {
    if (status === "ready" && next && more !== "loading")
      void fetchPage(shown, next);
  }
  function searchNow() {
    clearTimeout(timer);
    if (query.trim() !== shown || status === "error")
      void fetchPage(query.trim());
  }
  onMount(() => {
    void fetchPage("");
    return () => {
      alive = false;
      clearTimeout(timer);
      controller?.abort();
    };
  });
  // The end of the list in view (or near it) asks for the next page. The button stays for the keyboard and for a
  // browser without IntersectionObserver.
  $effect(() => {
    const target = sentinel,
      root = grid;
    // A new page that leaves the end still in view asks again (observe fires at once).
    void items;
    if (!target || !root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { root, rootMargin: "200px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  });
  async function choose(gif: Gif) {
    if (sending) return;
    sending = gif.id;
    issue = "";
    const error = await onpick(gif);
    if (!alive) return;
    sending = null;
    if (error) issue = error;
  }
  const TILE =
    "relative flex h-28 cursor-pointer items-center justify-center overflow-hidden rounded-md bg-muted outline-none hover:opacity-90 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 disabled:cursor-not-allowed";
</script>

<div class="relative">
  <Input
    type="text"
    inputmode="search"
    bind:ref={search}
    aria-label={t("Buscar GIFs…")}
    placeholder={t("Buscar GIFs…")}
    data-gif-search
    class="pr-9"
    value={query}
    disabled={status === "off"}
    oninput={(event) => {
      query = event.currentTarget.value;
      clearTimeout(timer);
      timer = setTimeout(searchNow, DEBOUNCE_MS);
    }}
    onkeydown={(event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        searchNow();
      } else if (event.key === "ArrowDown") {
        const tile = grid?.querySelector<HTMLElement>("[data-gif]");
        if (tile) {
          event.preventDefault();
          tile.focus();
        }
      }
    }}
  />
  {#if query}<IconButton
      label={t("Limpar busca")}
      class="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
      onclick={() => {
        query = "";
        searchNow();
        search?.focus();
      }}><Icon icon="x" size={16} /></IconButton
    >{/if}
</div>
{#if issue}<p role="alert" class="m-0 px-1 text-xs text-destructive">
    {issue}
  </p>{/if}
<div
  bind:this={grid}
  data-gif-grid
  data-gif-status={status}
  aria-busy={status === "loading" || more === "loading" || undefined}
  class={cn(
    "relative -mx-1 overflow-y-auto overscroll-contain px-1",
    sheet ? "h-96 max-h-[60dvh]" : "h-72",
  )}
>
  {#if status === "off"}<EmptyState
      size="inline"
      title={t("GIFs ainda não estão disponíveis")}
      description={t(
        "Este servidor ainda não tem um serviço de GIFs. Os emojis continuam aqui.",
      )}
    >
      {#snippet icon()}<Icon icon="image-01" />{/snippet}
    </EmptyState>{:else if status === "error"}<EmptyState
      size="inline"
      tone="error"
      title={t("Não deu pra carregar os GIFs")}
      buttonProps={{
        variant: "outline",
        children: retryLabel,
        onclick: () => void fetchPage(query.trim()),
      }}
    >
      {#snippet icon()}<Icon icon="image-01" />{/snippet}
    </EmptyState>{:else if status === "loading"}<div
      class="flex h-full items-center justify-center"
    >
      <Spinner size="sm" />
    </div>{:else if !items.length}<p
      class="px-1 py-6 text-center text-sm text-muted-foreground"
    >
      {t("Nenhum GIF encontrado")}
    </p>{:else}<div
      class="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-1"
    >
      {#each items as gif (gif.id)}<button
          type="button"
          data-gif={gif.id}
          aria-label={gif.title || t("GIF")}
          title={gif.title || undefined}
          aria-busy={sending === gif.id || undefined}
          disabled={!!sending}
          class={TILE}
          onclick={() => void choose(gif)}
          ><img
            src={gif.preview.url}
            alt=""
            width={gif.preview.w}
            height={gif.preview.h}
            loading="lazy"
            decoding="async"
            class="size-full object-cover"
          />{#if sending === gif.id}<span
              class="absolute inset-0 flex items-center justify-center bg-background/60"
              ><Spinner size="sm" /></span
            >{/if}</button
        >{/each}
    </div>
    {#if next}<div bind:this={sentinel} class="flex justify-center py-2">
        {#if more === "loading"}<Spinner size="xs" />{:else}<Button
            variant="ghost"
            size="sm"
            data-gif-more
            onclick={loadMore}
            >{more === "error" ? t("Tentar de novo") : t("Mais GIFs")}</Button
          >{/if}
      </div>{/if}{/if}
</div>
<!-- The provider's terms ask for its name next to the results ("Powered by GIPHY"): it stays while a search loads. -->
{#if attribution && status !== "off"}<p
    data-gif-attribution
    class="m-0 px-1 text-right text-xs text-muted-foreground"
  >
    {attribution}
  </p>{/if}

{#snippet retryLabel()}{t("Tentar de novo")}{/snippet}
