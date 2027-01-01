<script lang="ts" module>
  /** The pills of the smart Inbox's sidebar on a computer (version B, list-pills/model.ts InboxPill). */
  import type { InboxPill } from "../list-pills/model";
  export type SmartSidebarTab = InboxPill;
  const NOBODY: [] = [];
</script>

<script lang="ts">
  import type { ComponentProps, Snippet } from "svelte";
  import {
    NO_SEARCH,
    searchActive,
    type SearchFilter,
  } from "../chat/roomSearch";
  import ListTopBar from "../list-pills/ListTopBar.svelte";
  import ListPills from "../list-pills/ListPills.svelte";
  import { PaneSide } from "./paneSide.svelte";
  import { plainNames, sidebarPills } from "./sidebarPills";
  import SidebarPane from "./SidebarPane.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { threadsBarShortcut } from "../app-navigation/shortcut";
  /**
   * The home's sidebar on a computer with the smart Inbox, version B (Gimenes, deco.chat df22340d msgs 4726, 4745):
   * the top bar (ListTopBar: the search, always open, and the +), then one row of pills (ListPills): Pra você, DMs,
   * Não lidas, Esperando você and Abertas. Pra você is one flat list, newest first: the threads for you and your DMs
   * (InboxNav); Não lidas, Esperando você and Abertas filter it (list-pills/model.ts, in place of #1554's ⇅ menu). DMs
   * is the DM list (DmNav `flat`). The rail's cube is the Inbox (the smart Inbox's room), so the sidebar has no Inbox
   * row. Only the chosen list is drawn: the other has no row in the page (no focus, no j/k, no screen reader).
   */
  const props: {
    /** "chat", the Inbox, pinned on top of every pill (ChatPinned; mock chat-inbox-v3, item 4). */
    pinned?: Snippet;
    mode: SmartSidebarTab;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    onpick: (tab: SmartSidebarTab) => void;
    /** The + (NewMessage: the Inbox's menu), after the search, never squeezed. */
    action?: Snippet;
    /** ◫ after the +: closes the box, as a room's (Sidebar `onclosebar`; Pamela, deco.chat thread a2bc8406). */
    onclose?: () => void;
    /** A row above the lists (the welcome preview's "Boas-vindas", web/features/welcome). */
    top?: Snippet;
    /** Pra você and its filters: the threads you follow and your DMs (InboxNav, with the pill's filter). */
    chats: Snippet;
    /** The DM list (DmNav). */
    dms: Snippet;
    /** The search's results, always passed on a computer (AppShell): the open DM, else the smart Inbox. */
    search?: Snippet<[SearchFilter]>;
    searchPeople?: Pick<
      ComponentProps<typeof ListTopBar>,
      "me" | "members" | "vb"
    >;
    /** What the search searches, for a screen reader: the Inbox's, or the open DM's ("Buscar na conversa"). */
    searchLabel?: string;
    /** The numbers of Não lidas and Esperando você (list-pills/model.ts listCounts over Pra você's rows). */
    counts?: { unread: number; waiting: number };
  } = $props();
  const side = new PaneSide(() => props.mode);
  let searchValue = $state(NO_SEARCH);
  $effect(() => {
    if (!props.search) searchValue = NO_SEARCH;
  });
  const searching = $derived(!!props.search && searchActive(searchValue));
</script>

{#snippet barActions()}{@render props.action?.()}{#if props.onclose}<IconButton
      label={`${props.t("Recolher threads")} (${threadsBarShortcut})`}
      tooltipSide="bottom"
      size="icon"
      data-threads-close
      onclick={props.onclose}><Icon icon="layout-left" /></IconButton
    >{/if}{/snippet}
<div data-home-sidebar={props.mode} class="flex min-h-0 flex-1 flex-col">
  <ListTopBar
    bind:value={searchValue}
    label={props.searchLabel ?? props.t("Buscar no Inbox")}
    members={props.searchPeople?.members ?? NOBODY}
    me={props.searchPeople?.me ?? ""}
    vb={props.searchPeople?.vb ?? plainNames(props.t)}
    action={barActions}
  />
  {#if !searching}<ListPills
      pills={sidebarPills(props.t, props.counts)}
      active={props.mode}
      onpick={props.onpick}
      label={props.t("Lista da barra lateral")}
      class="-mx-2 px-2 pt-2"
    />{/if}
  {#if props.top && !searching}{@render props.top()}{/if}
  {#if searching && props.search}<div
      data-smart-search-results
      class="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pt-3"
    >
      {@render props.search(searchValue)}
    </div>
  {:else}{#key props.mode}<SidebarPane
        dms={props.mode === "dms"}
        enter={side.enter}
        >{@render props.pinned?.()}{#if props.mode === "dms"}{@render props.dms()}{:else}{@render props.chats()}{/if}</SidebarPane
      >{/key}{/if}
</div>
