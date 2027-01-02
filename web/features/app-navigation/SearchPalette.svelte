<script lang="ts">
  import { tick } from "svelte";
  import { Dialog as DialogPrimitive } from "bits-ui";
  import type { MeResult } from "../../../shared/schemas";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/cn";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import { createApplicationCopy } from "../application/copy";
  import { homeText, type HomeLanguage } from "../home/copy";
  import type { AppNavigationSession } from "./controller";
  import { fitViewport } from "./fitViewport";
  import type { SearchSession } from "./search";
  import SearchField from "./search/SearchField.svelte";
  import SearchKeys from "./search/SearchKeys.svelte";
  import SearchResult from "./search/SearchResult.svelte";
  import SearchStatus from "./search/SearchStatus.svelte";
  import { wrapTab } from "./search/wrapTab";
  import { searchGroups, sessionRows } from "./searchRows";
  /**
   * Cmd+K: one field, the results in groups (rooms, DMs, epics, what was said),
   * a hint row for the keys. The session owns the query, the highlighted row and
   * where Enter goes; this draws it, with the rows in the session's own order.
   */
  const props: {
    search: SearchSession;
    /** Desktop: a room's row gets the star, to put it in your Favoritos from here. */
    controller?: AppNavigationSession;
    me: MeResult | null;
    lang: HomeLanguage;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    returnFocus: () => HTMLElement | null;
  } = $props();
  const view = $derived(props.search.state);
  const { open, query, only, selected } = $derived(view.current);
  // The same rows, in the same order, as the session's targets (searchRows.ts, shared with the phone home's search).
  const rows = $derived(
    sessionRows(props.me, props.lang, view.current, props.search.link(query)),
  );
  // "Outras salas (N)" (the rail's): one group, named like the chip.
  const others = (count: number) =>
    createApplicationCopy(props.lang)("Outras salas ({n})", { n: count });
  let input = $state.raw<HTMLInputElement | null>(null),
    list = $state.raw<HTMLElement | null>(null);
  // Keep the highlighted row in view as the arrows move it.
  async function showRow(index: number) {
    await tick();
    list?.querySelector(`#result-${index}`)?.scrollIntoView({
      block: "nearest",
    });
  }
  $effect(() => {
    void rows.length;
    void showRow(selected);
  });
  const focusField = () => input?.focus();
  const closed = (next: boolean) => {
    if (!next && props.live()) props.search.close();
  };
  const startInField = (event: Event) => {
    if (!input) return;
    event.preventDefault();
    input.focus();
  };
  const giveFocusBack = (event: Event) => {
    const target = props.returnFocus();
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus();
  };
  const keepTabInside = (event: KeyboardEvent) => wrapTab(event, input, list);
</script>

<Dialog {open} onOpenChange={closed}>
  <DialogContent
    data-search
    closeLabel={homeText(props.lang, "close")}
    closeButtonClassName="hidden"
    preventScroll={false}
    preventOverflowTextSelection={false}
    onkeydown={keepTabInside}
    onOpenAutoFocus={startInField}
    onCloseAutoFocus={giveFocusBack}
    class={cn(
      studioType,
      "top-[12dvh] flex max-h-[76dvh] translate-y-0 flex-col gap-0 overflow-hidden p-0 text-sm text-foreground md:max-w-[40rem]",
    )}
  >
    <DialogPrimitive.Title class="sr-only"
      >{only
        ? others(only.length)
        : homeText(props.lang, "search")}</DialogPrimitive.Title
    >
    <SearchField
      bind:ref={input}
      search={props.search}
      lang={props.lang}
      active={rows[selected] ? `result-${selected}` : undefined}
      live={props.live}
    />
    <div
      bind:this={list}
      use:fitViewport
      id="room-results"
      role="grid"
      aria-label={homeText(props.lang, "search")}
      class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-2 [scrollbar-width:thin]"
    >
      {#each searchGroups(rows, props.lang) as { group, label, rows: entries } (group)}{@const title =
          only ? others(rows.length) : label}
        <div role="rowgroup" aria-label={title} class="pb-1 not-first:pt-1">
          <div
            aria-hidden="true"
            class="px-2.5 pt-1.5 pb-1 text-xs font-medium text-muted-foreground"
          >
            {title}
          </div>
          {#each entries as { row, index } (row.key)}<SearchResult
              {row}
              {index}
              selected={selected === index}
              {query}
              others={!!only}
              search={props.search}
              controller={props.controller}
              lang={props.lang}
              live={props.live}
              onacted={focusField}
            />{/each}
        </div>{/each}
      <SearchStatus
        search={props.search}
        lang={props.lang}
        empty={!rows.length}
        live={props.live}
      />
    </div>
    <SearchKeys lang={props.lang} />
  </DialogContent>
</Dialog>
