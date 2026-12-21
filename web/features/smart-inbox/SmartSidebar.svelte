<script lang="ts" module>
  /** The two lists of the smart Inbox's sidebar on a computer (approved mock v5, item 3). */
  export type SmartSidebarTab = "all" | "dms";
</script>

<script lang="ts">
  import { tick, type ComponentProps, type Snippet } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import InboxSearchField from "../room-sidebar/InboxSearchField.svelte";
  import { NO_SEARCH, type SearchFilter } from "../chat/roomSearch";
  import SidebarHeader from "../../lib/components/SidebarHeader.svelte";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import SidebarBarButton from "../../lib/components/SidebarBarButton.svelte";
  import ListOrderMenu from "../list-order/ListOrderMenu.svelte";
  import ListOrderChips from "../list-order/ListOrderChips.svelte";
  /**
   * The home's sidebar on a computer with the smart Inbox (approved mock v5): one row of filter pills at its
   * top, Pra você | DMs (Gimenes #12814, #12842; it was Conversas | DMs and a +). The rail's cube is the Inbox (the smart Inbox's room), so the
   * sidebar has no Inbox row. Conversas is one flat list, newest first: the threads for you and your rooms
   * (InboxNav `rooms`). DMs is the DM list (DmNav `flat`: Pra você's pattern, one list by time). From the selector of Pamela's "uma navegação" (#1225), with two
   * tabs. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  let {
    mode,
    t,
    onpick,
    action,
    top,
    chats,
    dms,
    pinned,
    search,
    searchPeople,
    searchLabel = t("Buscar no Inbox"),
    searchTooltip = t("Buscar no Inbox (/)"),
    me,
  }: {
    /** "chat", the Inbox, pinned on top of both tabs (ChatPinned; mock chat-inbox-v3, item 4). */
    pinned?: Snippet;
    mode: SmartSidebarTab;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The + of a new DM (NewMessage), before the search on both tabs, never squeezed (Gimenes #12887). */
    action?: Snippet;
    /** A row above the lists (the welcome preview's "Boas-vindas", web/features/welcome). */
    top?: Snippet;
    /** The threads you follow and your DMs (InboxNav). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
    /** The search of the sidebar bar, always passed on a computer (AppShell): the open DM, else the smart Inbox. */
    search?: Snippet<[SearchFilter]>;
    searchPeople?: Pick<
      ComponentProps<typeof InboxSearchField>,
      "me" | "members" | "vb"
    >;
    /** The search's name and tooltip: the Inbox's, or the open DM's ("Buscar na conversa"; Gimenes, 2026-12-18). */
    searchLabel?: string;
    searchTooltip?: string;
    /** Your email: the ⇅ menu (list-order) keeps your choice for each tab (Pra você, DMs). None: no ⇅. */
    me?: string;
  } = $props();
  const orderList = $derived(
    mode === "dms" ? ("dms" as const) : ("inbox" as const),
  );
  // Pra você | DMs (Gimenes #12842: no Não lidas tab), then the + of a new DM, the ⇅ menu (list-order: Mostrar and
  // Ordenar, one choice per tab; approved mock "ordenar") and the search, always the last button
  // (#12887; Pra você is by time alone, thread 000df478). The buttons are the room sidebar's (SidebarBarButton, 26px),
  // in the same place (Gimenes, 2026-12-18). The tabs are the room sidebar's filter pills (FilterChip,
  // as InboxList's), with no summed unread number (Pamela, as the desktop app, chat-desktop#210): the rows keep their
  // own numbers and the rail's cube its badge. Each pill is as wide as its label, never squeezed (#12792); the + is a
  // 26px square before the search, never shrinking (#12873).
  // Where the list comes in from when the tab changes: from the right going to a tab on the right, else the left.
  let enter = $state<"left" | "right" | null>(null);
  let shown: SmartSidebarTab | null = null;
  $effect.pre(() => {
    const next = mode;
    if (shown && shown !== next) {
      const order = ["all", "dms"];
      enter = order.indexOf(next) > order.indexOf(shown) ? "right" : "left";
    }
    shown = next;
  });
  let searching = $state(false),
    searchValue = $state(NO_SEARCH),
    searchSurface = $state<HTMLDivElement | null>(null),
    searchTrigger = $state<HTMLButtonElement | null>(null);
  $effect(() => {
    if (!search) {
      searching = false;
      searchValue = NO_SEARCH;
    }
  });
  function closeSearch() {
    searching = false;
    searchValue = NO_SEARCH;
    void tick().then(() => searchTrigger?.focus({ preventScroll: true }));
  }
  function searchKey(event: KeyboardEvent) {
    if (
      !search ||
      searching ||
      event.defaultPrevented ||
      event.key !== "/" ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        "input, textarea, select, [contenteditable=true], [contenteditable=''], [role=dialog]",
      )
    )
      return;
    event.preventDefault();
    searching = true;
  }
  const tabs = $derived([
    {
      id: "all" as const,
      label: t("Pra você"),
      tooltip: t("Threads e conversas para você, de todas as salas"),
    },
    {
      id: "dms" as const,
      label: t("DMs"),
      tooltip: t("Suas mensagens diretas e grupos"),
    },
  ]);
</script>

<svelte:window onkeydown={searchKey} />

<div
  bind:this={searchSurface}
  data-home-sidebar={mode}
  class="flex min-h-0 flex-1 flex-col"
>
  <SidebarHeader class="relative md:px-3">
    {#if !searching}<div
        role="tablist"
        aria-label={t("Lista da barra lateral")}
        data-home-tabs
        class="flex w-fit shrink-0 gap-1"
      >
        {#each tabs as tab (tab.id)}<FilterChip
            active={mode === tab.id}
            tooltip={tab.tooltip}
            data-home-tab={tab.id}
            onclick={() => {
              if (tab.id !== mode) onpick(tab.id);
            }}>{tab.label}</FilterChip
          >{/each}
      </div>
      <div class="ml-auto flex shrink-0 gap-0.5">
        {#if action}<span
            data-home-tabs-action
            class="flex shrink-0 [&_button]:size-[26px] [&_button]:rounded-lg [&_button]:text-muted-foreground [&_button]:hover:bg-sidebar-accent [&_button]:hover:text-foreground [&_svg]:size-[15px]"
            >{@render action()}</span
          >{/if}{#if me}<ListOrderMenu
            list={orderList}
            {me}
            {t}
          />{/if}{#if search}<SidebarBarButton
            bind:ref={searchTrigger}
            label={searchLabel}
            tooltip={searchTooltip}
            data-inbox-search-open
            aria-expanded={searching}
            onclick={() => (searching = true)}
            ><Icon icon="search-md" size={15} /></SidebarBarButton
          >{/if}
      </div>{/if}
    {#if search && searchPeople}<InboxSearchField
        open={searching}
        surface={searchSurface}
        bind:value={searchValue}
        {...searchPeople}
        placeholder={searchLabel}
        onclose={closeSearch}
      />{/if}
  </SidebarHeader>
  {#if me && !(searching && search)}<ListOrderChips
      list={orderList}
      {me}
      {t}
      class="pt-2"
    />{/if}
  {#if top && !(searching && search)}{@render top()}{/if}
  {#if searching && search}<div
      data-smart-search-results
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3"
    >
      {@render search(searchValue)}
    </div>
  {:else}{#each tabs as tab (tab.id)}{#if mode === tab.id}<div
          data-home-pane={tab.id}
          data-active
          data-enter={enter ?? undefined}
          class={[
            "flex min-h-0 flex-1 flex-col pt-3",
            // The list comes in from the side of the tab you went to, fading in (Gimenes #12852). No motion with
            // prefers-reduced-motion, nor on the first draw.
            enter &&
              "animate-in duration-200 ease-out [--tw-enter-opacity:0] motion-reduce:animate-none",
            enter === "right" && "[--tw-enter-translate-x:0.75rem]",
            enter === "left" && "[--tw-enter-translate-x:-0.75rem]",
          ]}
        >
          {@render pinned?.()}{#if tab.id === "dms"}{@render dms()}{:else}{@render chats()}{/if}
        </div>{/if}{/each}{/if}
</div>
